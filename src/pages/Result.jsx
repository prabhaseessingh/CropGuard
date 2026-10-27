import { useEffect, useState } from 'react'
import { Link, useSearchParams, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { getCachedRiskScores, getRecentPredictions, getPrediction, getPreference, savePrediction, clearPresentationData } from '../db/indexedDB'
import { submitPredictionFeedback } from '../services/api'
import { getRiceRemedyPlan, normalizeRiceDiseaseLabel } from '../services/riceRemedies'
import Icon from '../components/Icon'
import { PRESENTATION_RISK_SCORES } from '../services/presentationData'

function Result() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const targetScanId = searchParams.get('id') || location.state?.clientId;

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
        getRecentPredictions(20),
        getCachedRiskScores(),
        getPreference('presentationMode'),
      ]);
      if (!active) return;

      const isPresentation = presentationModeResult.status === 'fulfilled' && presentationModeResult.value === true;

      if (!isPresentation) {
        clearPresentationData().catch(() => {});
      }

      if (predictionResult.status === 'fulfilled') {
        const predictions = predictionResult.value || [];
        const validPredictions = predictions.filter(
          (p) => isPresentation || (p.source !== 'presentation' && !p.clientId?.startsWith('presentation'))
        );
        let selected = null;
        if (targetScanId) {
          selected = validPredictions.find((p) => p.clientId === targetScanId) || null;
          if (!selected) {
            try {
              const direct = await getPrediction(targetScanId);
              if (direct) selected = direct;
            } catch {}
          }
        }
        setPrediction(selected || validPredictions[0] || null);
      } else {
        setLoadError(predictionResult.reason instanceof Error
          ? predictionResult.reason.message
          : 'The saved scan could not be loaded.');
      }

      if (riskResult.status === 'fulfilled') {
        const rawScores = riskResult.value || [];
        const validScores = rawScores.filter((r) => isPresentation || r.source !== 'presentation');
        setRiskScores(isPresentation ? [...validScores, ...PRESENTATION_RISK_SCORES] : validScores);
      } else {
        setRiskLoadFailed(true);
      }
      setLoading(false);
    }
    loadResult();
    return () => { active = false; };
  }, [targetScanId]);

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
  const remedyUrgency = remedyPlan?.urgency;
  const remedyActions = remedyPlan?.actions || [];
  const remedyLowInputOption = remedyPlan?.lowInputOption;

  return (
    <div className="page page-enter">
      {/* Unified Stage Header Bar */}
      <div className="stage-header-bar">
        <div className="step-tracker-pill step-tracker-predict">
          <Icon name="camera" size={14} /> {t('predict_step_pill')}
        </div>
        <Link to="/risk-score" className="stage-nav-link">
          {t('back_to_detect_link')}
        </Link>
      </div>

      <h1>{t('result_title')}</h1>
      <p className="page-subtitle">{t('result_subtitle')}</p>

      <div className="card">
        <div className="card-label">
          {t('detected_disease')}
          {prediction.source === 'online_llm' && ` · ${t('result_source_online')}`}
          {prediction.source === 'offline_onnx' && ` · ${t('result_source_offline')}`}
        </div>
        <h2 style={{ color: 'var(--vine)', fontSize: '1.45rem', fontWeight: 800, margin: '0.35rem 0 0.45rem' }}>
          {t(`disease_${prediction.diseaseLabel}`, { defaultValue: prediction.diseaseLabel })}
        </h2>
        <p className="result-confidence" style={{ fontSize: '0.96rem', fontWeight: 600, color: '#475569', margin: '0 0 0.2rem' }}>
          {t(prediction.source === 'online_llm' ? 'probability_estimate' : 'confidence')}: {prediction.confidence}%
        </p>
        <Link
          to="/camera"
          className="btn btn-primary"
          style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', marginTop: '1rem', minHeight: '46px', fontSize: '1rem', fontWeight: 700, borderRadius: '9999px' }}
        >
          <Icon name="scan" size={19} /> {t('scan_again')}
        </Link>
      </div>

      {remedyPlan ? (
        <section className="rice-remedy-section" aria-labelledby="rice-remedy-title">
          <div className="rice-remedy-heading">
            <div className="rice-remedy-heading-copy">
              <h2 id="rice-remedy-title">{t('recommended_treatment')}</h2>
              <p>{t(`disease_${remedyPlan.disease}`, { defaultValue: remedyPlan.disease.replaceAll('_', ' ') })}</p>
            </div>
          </div>

          {riskLoadFailed && (
            <p className="rice-risk-load-warning" role="status">{t('rice_risk_load_error')}</p>
          )}

          <div className="rice-urgency-card">
            <Icon name={remedyPlan.riskLevel === 'critical' || remedyPlan.riskLevel === 'high' ? 'alert' : 'info'} size={19} />
            <p>{t(`remedy_urgency_${remedyPlan.riskLevel}`, { defaultValue: remedyUrgency })}</p>
          </div>

          <div className="rice-action-list">
            {remedyActions.map((action, index) => (
              <article className="rice-action-card" key={`${remedyPlan.disease}-${index}`}>
                <span className="rice-action-number">{index + 1}</span>
                <div>
                  <span className="rice-action-label">{t('rice_field_action')}</span>
                  <p>{t(`remedy_action_${remedyPlan.disease}_${remedyPlan.riskLevel}_${index}`, { defaultValue: action })}</p>
                </div>
              </article>
            ))}
            <article className="rice-action-card rice-biological-card">
              <span className="rice-action-icon"><Icon name="leaf" size={19} /></span>
              <div>
                <span className="rice-action-label">{t('rice_low_input_option')}</span>
                <p>{t(`remedy_bio_${remedyPlan.disease}`, { defaultValue: remedyLowInputOption })}</p>
              </div>
            </article>
          </div>
        </section>
      ) : null}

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

    </div>
  )
}

export default Result
