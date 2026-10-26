import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getCachedRiskScores, getRecentPredictions, getPreference, savePrediction } from '../db/indexedDB'
import { submitPredictionFeedback } from '../services/api'
import { getRiceRemedyPlan, normalizeRiceDiseaseLabel } from '../services/riceRemedies'
import Icon from '../components/Icon'
import { PRESENTATION_RISK_SCORES } from '../services/presentationData'

function Result({ mode }) {
  const { t } = useTranslation();
  const location = useLocation();
  const isOptimize = mode === 'optimize' || location.pathname === '/optimize';
  const [prediction, setPrediction] = useState(null);
  const [loading, setLoading] = useState(true);
  const [feedbackGiven, setFeedbackGiven] = useState(false);
  const [riskScores, setRiskScores] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [riskLoadFailed, setRiskLoadFailed] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadResult() {
      const [predictionResult, riskResult, presentationModeResult] = await Promise.allSettled([
        getRecentPredictions(1),
        getCachedRiskScores(),
        getPreference('presentationMode'),
      ]);
      if (!active) return;

      if (predictionResult.status === 'fulfilled') {
        setPrediction(predictionResult.value[0] || null);
      } else {
        setLoadError(predictionResult.reason instanceof Error
          ? predictionResult.reason.message
          : 'The saved scan could not be loaded.');
      }

      if (riskResult.status === 'fulfilled') {
        setRiskScores(presentationModeResult.status === 'fulfilled' && presentationModeResult.value
          ? [...riskResult.value, ...PRESENTATION_RISK_SCORES]
          : riskResult.value);
      } else {
        setRiskLoadFailed(true);
      }
      setLoading(false);
    }
    loadResult();
    return () => { active = false; };
  }, []);

  async function giveFeedback(wasCorrect) {
    setFeedbackGiven(true);
    if (!prediction || prediction.source === 'presentation') return;
    try {
      await submitPredictionFeedback(prediction.clientId, wasCorrect);
    } catch {
      // Offline -- stash the feedback locally so it isn't lost; a real sync
      // pass can pick up any prediction whose feedback field is set but
      // hasn't reached the server yet.
    }
    await savePrediction({ ...prediction, feedback: wasCorrect ? 'correct' : 'incorrect' });
  }

  if (loading) return <div className="page page-enter" />;

  if (loadError) {
    return (
      <div className="page page-enter">
        <h1>{t('result_title')}</h1>
        <div className="quality-warning" role="alert">{loadError}</div>
        <Link to="/camera" className="btn btn-primary" style={{ textDecoration: 'none', marginTop: '1rem' }}>
          {t('go_to_scan')}
        </Link>
      </div>
    );
  }

  if (!prediction) {
    return (
      <div className="page page-enter">
        <h1>{t('result_title')}</h1>
        <div className="empty-state">
          <Icon name="result" className="empty-icon" size={34} />
          <p>{t('no_result_title')}</p>
          <p style={{ marginTop: '0.4rem' }}>{t('no_result_body')}</p>
        </div>
        <Link to="/camera" className="btn btn-primary" style={{ textDecoration: 'none', marginTop: '1rem' }}>
          {t('go_to_scan')}
        </Link>
      </div>
    );
  }

  if (prediction.confidence == null) {
    if (prediction.analysisStatus === 'needs_retake') {
      return (
        <div className="page page-enter">
          <h1>{t('result_title')}</h1>
          <div className="card">
            <div className="card-label">{t('analysis_not_confident_title')}</div>
            <p style={{ marginTop: '0.6rem', color: 'var(--ink-muted)' }}>{t('analysis_not_confident_body')}</p>
            {prediction.onlineFallback && (
              <p className="settings-note">{t('online_fallback_notice')}</p>
            )}
            {prediction.source === 'online_llm' && (
              <p className="settings-note">{t('online_result_notice')}</p>
            )}
          </div>
          <Link to="/camera" className="btn btn-primary" style={{ textDecoration: 'none', marginTop: '1rem' }}>
            {t('scan_again')}
          </Link>
        </div>
      );
    }
    return (
      <div className="page page-enter">
        <h1>{t('result_title')}</h1>
        <div className="card">
          <span className="status-pill status-pending pulse"><Icon name="clock" size={14} /> {t('analysis_pending')}</span>
          <p style={{ marginTop: '0.6rem', color: 'var(--ink-muted)' }}>{t('saved_pending')}</p>
        </div>
      </div>
    );
  }

  const riceDisease = normalizeRiceDiseaseLabel(prediction.diseaseLabel);
  const diseaseRisk = riceDisease && riskScores.find((risk) => (
    normalizeRiceDiseaseLabel(risk.disease) === riceDisease
  ));
  const remedyPlan = riceDisease
    ? getRiceRemedyPlan(
      prediction.diseaseLabel,
      diseaseRisk?.band || diseaseRisk?.risk_band || diseaseRisk?.riskLevel || diseaseRisk?.riskBand,
    )
    : null;
  const isPresentationPrediction = prediction.source === 'presentation';
  const isPresentationRiceBlast = isPresentationPrediction && remedyPlan?.disease === 'rice_blast';
  const remedyUrgency = isPresentationRiceBlast
    ? t('presentation_blast_high_urgency')
    : remedyPlan?.urgency;
  const remedyActions = isPresentationRiceBlast
    ? [t('presentation_blast_high_action')]
    : remedyPlan?.actions || [];
  const remedyLowInputOption = isPresentationRiceBlast
    ? t('presentation_blast_low_input')
    : remedyPlan?.lowInputOption;

  return (
    <div className="page page-enter">
      {/* Unified Stage Header Bar */}
      <div className="stage-header-bar">
        {isOptimize ? (
          <>
            <div className="step-tracker-pill step-tracker-optimize">
              <Icon name="sprout" size={14} /> OPTIMIZE: Low-Input Bio-Remedies
            </div>
            <Link to="/prevention" className="stage-nav-link">
              ← Prevention Habits (PREVENT)
            </Link>
          </>
        ) : (
          <>
            <div className="step-tracker-pill step-tracker-predict">
              <Icon name="camera" size={14} /> PREDICT: Visual AI Diagnosis
            </div>
            <Link to="/risk-score" className="stage-nav-link">
              ← Telemetry & Risk (DETECT)
            </Link>
          </>
        )}
      </div>

      <h1>{isOptimize ? t('optimize_title', { defaultValue: 'Low-Input Bio-Remedies' }) : t('result_title')}</h1>
      <p className="page-subtitle">
        {isOptimize
          ? t('optimize_subtitle', { defaultValue: 'Targeted biological treatments (Pseudomonas fluorescens) and balanced nitrogen to nurture crops with minimal chemical inputs.' })
          : t('result_subtitle')}
      </p>

      {/* Hardware Risk Correlation Badge */}
      <div className="card" style={{ background: '#f0f9ff', border: '1px solid #bae6fd', padding: '0.75rem 0.9rem', marginBottom: '0.85rem' }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#0369a1', textTransform: 'uppercase' }}>
          {t('pipeline_status', { defaultValue: 'Detection Rule: Hardware ➔ Visual Confirmation' })}
        </div>
        <div style={{ fontSize: '0.84rem', color: '#0c4a6e', marginTop: '0.2rem', lineHeight: 1.35 }}>
          {diseaseRisk
            ? `Hardware risk (${t(`risk_band_${diseaseRisk.band}`, { defaultValue: diseaseRisk.band })} for ${t(`disease_${diseaseRisk.disease}`, { defaultValue: diseaseRisk.disease })}) confirmed by leaf scan.`
            : `Leaf vision scan confirmed disease presence with ${prediction.confidence}% confidence.`}
        </div>
      </div>

      {isPresentationPrediction && (
        <div className="quality-warning" role="note">{t('presentation_result_help')}</div>
      )}

      {prediction.source === 'online_llm' && (
        <div className="quality-warning" role="note">
          {t('online_result_notice')}
        </div>
      )}
      {prediction.onlineFallback && (
        <div className="quality-warning" role="status">
          {t('online_fallback_notice')}
        </div>
      )}

      <div className="card">
        <div className="card-label">
          {t('detected_disease')}
          {prediction.source === 'online_llm' && ` · ${t('result_source_online')}`}
          {prediction.source === 'offline_onnx' && ` · ${t('result_source_offline')}`}
        </div>
        <h2 style={{ color: 'var(--vine)', margin: '0.3rem 0' }}>
          {t(`disease_${prediction.diseaseLabel}`, { defaultValue: prediction.diseaseLabel })}
        </h2>
        <p className="result-confidence">
          {t(prediction.source === 'online_llm' ? 'probability_estimate' : 'confidence')}: {prediction.confidence}%
        </p>
        <Link
          to="/camera"
          className="btn btn-primary"
          style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginTop: '0.9rem' }}
        >
          <Icon name="scan" size={18} /> {t('scan_again')}
        </Link>
      </div>

      {remedyPlan ? (
        <section className="rice-remedy-section" aria-labelledby="rice-remedy-title">
          <div className="rice-remedy-heading">
            <div className="rice-remedy-heading-copy">
              <span className="rice-remedy-kicker"><Icon name="leaf" size={16} /> {t('rice_low_input_kicker')}</span>
              <h2 id="rice-remedy-title">{t('recommended_treatment')}</h2>
              <p>{t(`disease_${remedyPlan.disease}`, { defaultValue: remedyPlan.disease.replaceAll('_', ' ') })}</p>
            </div>
            <span className={`rice-risk-chip rice-risk-${remedyPlan.riskLevel}`}>
              {remedyPlan.riskLevel === 'unknown'
                ? t('rice_risk_unknown')
                : t(`risk_band_${remedyPlan.riskLevel}`, { defaultValue: remedyPlan.riskLevel })}
            </span>
          </div>

          {riskLoadFailed && (
            <p className="rice-risk-load-warning" role="status">{t('rice_risk_load_error')}</p>
          )}

          <div className="rice-urgency-card">
            <Icon name={remedyPlan.riskLevel === 'critical' || remedyPlan.riskLevel === 'high' ? 'alert' : 'info'} size={19} />
            <p>{remedyUrgency}</p>
          </div>

          <div className="rice-action-list">
            {remedyActions.map((action, index) => (
              <article className="rice-action-card" key={`${remedyPlan.disease}-${index}`}>
                <span className="rice-action-number">{index + 1}</span>
                <div>
                  <span className="rice-action-label">{t('rice_field_action')}</span>
                  <p>{action}</p>
                </div>
              </article>
            ))}
            <article className="rice-action-card rice-biological-card">
              <span className="rice-action-icon"><Icon name="leaf" size={19} /></span>
              <div>
                <span className="rice-action-label">{t('rice_low_input_option')}</span>
                <p>{remedyLowInputOption}</p>
              </div>
            </article>
          </div>

          <p className="rice-remedy-safety"><Icon name="info" size={15} /> {t('rice_remedy_safety')}</p>
        </section>
      ) : (
        <div className="model-readiness-warning" role="note">
          <Icon name="alert" size={18} />
          <p>{t('rice_remedy_model_mismatch')}</p>
        </div>
      )}

      {prediction.modelScores?.length > 0 && (
        <div className="card" style={{ marginTop: '1.25rem' }}>
          <div className="card-label">{t('model_scores')}</div>
          {prediction.modelScores.map((score) => (
            <div className="model-score-row" key={score.label}>
              <span>{t(`disease_${score.label}`, { defaultValue: score.label })}</span>
              <strong>{score.confidence}%</strong>
            </div>
          ))}
          <p className="settings-note">{t('model_scores_note')}</p>
        </div>
      )}

      {!isPresentationPrediction && !feedbackGiven ? (
        <div style={{ display: 'flex', gap: '0.6rem', marginTop: '1rem' }}>
          <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => giveFeedback(true)}>
            <Icon name="thumbsUp" size={18} /> {t('correct')}
          </button>
          <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => giveFeedback(false)}>
            <Icon name="thumbsDown" size={18} /> {t('incorrect')}
          </button>
        </div>
      ) : !isPresentationPrediction ? (
        <p style={{ color: 'var(--ink-muted)', fontSize: '0.9rem', marginTop: '0.8rem' }}>{t('feedback_thanks')}</p>
      ) : null}

      {/* Sequential Next Step Banner */}
      {isOptimize ? (
        <div className="next-step-card" style={{ background: 'linear-gradient(135deg, #1e3a47 0%, #2f5666 100%)' }}>
          <span className="next-step-badge">
            {t('next_step_badge', { defaultValue: 'Next in Farm Cycle' })}
          </span>
          <div className="next-step-title">
            {t('next_to_recover_title', { defaultValue: 'Crop Residue Recovery (RECOVER)' })}
          </div>
          <div className="next-step-desc">
            {t('next_to_recover_desc', { defaultValue: 'Quantify harvest stubble, paddy straw & crop biomass tonnage for biological recovery instead of burning.' })}
          </div>
          <Link to="/recover" className="next-step-btn" style={{ background: '#b07449', color: '#ffffff' }}>
            <Icon name="recover" size={19} /> {t('proceed_to_step_5', { defaultValue: 'Quantify Harvest Biomass →' })}
          </Link>
        </div>
      ) : (
        <div className="next-step-card" style={{ background: 'linear-gradient(135deg, #1c3628 0%, #29523c 100%)' }}>
          <span className="next-step-badge">
            {t('next_step_badge', { defaultValue: 'Next in Farm Cycle' })}
          </span>
          <div className="next-step-title">
            {t('next_to_prevent_title', { defaultValue: 'Field Hygiene & Cultural Habits (PREVENT)' })}
          </div>
          <div className="next-step-desc">
            {t('next_to_prevent_desc', { defaultValue: 'View sanitation protocols, seed treatments, water aeration, and preventative habits to stop disease recurrence.' })}
          </div>
          <Link to="/prevention" className="next-step-btn">
            <Icon name="shield" size={19} /> {t('proceed_to_step_3', { defaultValue: 'View Prevention Habits →' })}
          </Link>
        </div>
      )}
    </div>
  )
}

export default Result
