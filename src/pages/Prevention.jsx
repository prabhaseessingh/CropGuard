import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import Icon from '../components/Icon';
import { getSensorDataHistory } from '../db/indexedDB';
import { getDiseaseGuide } from '../services/diseaseGuide';
import { getOnlineFarmerGuidance } from '../services/onlineAi.js';

function GuideText({ children }) {
  const parts = children.split(/(\*\*.+?\*\*)/g);
  return parts.map((part, index) => part.startsWith('**')
    ? <strong key={index}>{part.slice(2, -2)}</strong>
    : part);
}

function Prevention() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const guide = useMemo(() => getDiseaseGuide(i18n.language), [i18n.language]);
  const [openSection, setOpenSection] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [shareHistory, setShareHistory] = useState(false);
  const [guidance, setGuidance] = useState(null);
  const [guidanceStatus, setGuidanceStatus] = useState(null);
  const [guidanceBusy, setGuidanceBusy] = useState(false);
  const [isOnline, setIsOnline] = useState(() => navigator.onLine);
  const activeLanguage = i18n.resolvedLanguage || i18n.language;

  useEffect(() => {
    const updateNetworkStatus = () => setIsOnline(navigator.onLine);
    window.addEventListener('online', updateNetworkStatus);
    window.addEventListener('offline', updateNetworkStatus);
    return () => {
      window.removeEventListener('online', updateNetworkStatus);
      window.removeEventListener('offline', updateNetworkStatus);
    };
  }, []);

  const diseaseSections = guide.sections.slice(0, -1);
  const generalSection = guide.sections.at(-1);
  const visibleSections = showAll ? diseaseSections : diseaseSections.slice(0, 4);

  function toggleSection(title) {
    setOpenSection((current) => current === title ? null : title);
  }

  async function requestGuidance() {
    if (!shareHistory || guidanceBusy) return;
    if (!navigator.onLine) {
      setGuidanceStatus({ language: activeLanguage, message: t('ai_guide_offline') });
      return;
    }

    setGuidanceBusy(true);
    setGuidanceStatus(null);
    setGuidance(null);
    const requestLanguage = activeLanguage;
    try {
      const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const readings = (await getSensorDataHistory())
        .filter((reading) => (
          reading.source !== 'presentation'
          && Number.isFinite(Date.parse(reading.timestamp))
          && Date.parse(reading.timestamp) >= cutoff
        ))
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp))
        .slice(-30)
        .map((reading) => ({
          timestamp: new Date(reading.timestamp).toISOString(),
          temperature: reading.temperature,
          humidity: reading.humidity,
          soil_moisture: reading.soil_moisture,
          rain_raw: reading.rain_raw,
          leaf_wet_raw: reading.leaf_wet_raw,
          flow_lpm: reading.flow_lpm,
        }))
        .filter((reading) => Object.entries(reading).some(
          ([key, value]) => key !== 'timestamp' && Number.isFinite(value),
        ));
      if (readings.length === 0) {
        setGuidanceStatus({ language: requestLanguage, message: t('ai_guide_no_history') });
        return;
      }
      const result = await getOnlineFarmerGuidance(
        readings,
        requestLanguage,
      );
      if ((i18n.resolvedLanguage || i18n.language) !== requestLanguage) return;
      setGuidance({ ...result, language: requestLanguage });
    } catch {
      if ((i18n.resolvedLanguage || i18n.language) === requestLanguage) {
        setGuidanceStatus({ language: requestLanguage, message: t('ai_guide_error') });
      }
    } finally {
      setGuidanceBusy(false);
    }
  }

  return (
    <div className="page page-enter prevention-page">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
        <div className="step-tracker-pill">
          <Icon name="shield" size={14} /> PREVENT: Field Hygiene & Habits
        </div>
        <button
          type="button"
          onClick={() => navigate('/result')}
          style={{ background: 'none', border: 'none', fontSize: '0.8rem', fontWeight: 700, color: 'var(--green-deep)', cursor: 'pointer' }}
        >
          ← Diagnosis Result
        </button>
      </div>

      <div className="prevention-hero">
        <div className="prevention-kicker"><Icon name="leaf" size={17} /> {t('prevention_kicker')}</div>
        <h1>{t('prevention_title')}</h1>
        <p>{guide.intro || t('prevention_subtitle')}</p>
      </div>

      <div className="prevention-alert">
        <Icon name="alert" size={24} />
        <div>
          <strong>{t('prevention_safety_title')}</strong>
          <p>{guide.warning}</p>
        </div>
      </div>

      <section className="card" aria-labelledby="ai-guide-title">
        <div className="card-label" id="ai-guide-title">{t('ai_guide_title')}</div>
        <p className="settings-note">{t('ai_guide_intro')}</p>
        <label style={{ display: 'flex', gap: '0.6rem', alignItems: 'flex-start' }}>
          <input
            type="checkbox"
            checked={shareHistory}
            onChange={(event) => setShareHistory(event.target.checked)}
            disabled={guidanceBusy}
          />
          <span>{t('ai_guide_consent')}</span>
        </label>
        <p className="settings-note">{t('ai_guide_safety')}</p>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={requestGuidance}
          disabled={!shareHistory || guidanceBusy}
          style={{ marginTop: '0.75rem' }}
        >
          {guidanceBusy ? t('ai_guide_generating') : t('ai_guide_generate')}
        </button>
        {!isOnline && <p role="status" className="settings-note">{t('ai_guide_offline')}</p>}
        {guidanceStatus?.language === activeLanguage && (
          <p role="status" className="settings-note">{guidanceStatus.message}</p>
        )}
        {guidance?.language === activeLanguage && (
          <div className="guide-content" aria-live="polite">
            <p>{guidance.suggestion}</p>
            {guidance.actions.length > 0 && (
              <div className="action-list">
                {guidance.actions.map((action, index) => (
                  <div className="guide-action" key={`${index}-${action}`}>
                    <Icon name="check" size={17} />
                    <p>{action}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="prevention-now" aria-labelledby="prevention-now-title">
        <div className="section-heading-row">
          <div>
            <span className="eyebrow">{t('prevention_now_eyebrow')}</span>
            <h2 id="prevention-now-title">{t('prevention_now_title')}</h2>
          </div>
          <span className="step-count">{Math.min(3, generalSection?.actions.length || 0)} {t('prevention_steps')}</span>
        </div>
        <div className="now-list">
          {(generalSection?.actions || []).slice(0, 3).map((action, index) => (
            <div className="now-step" key={action}>
              <span className="step-number">{index + 1}</span>
              <p><GuideText>{action}</GuideText></p>
            </div>
          ))}
        </div>
        <button className="text-button" type="button" onClick={() => generalSection && toggleSection(generalSection.title)}>
          <Icon name="search" size={17} /> {t('prevention_open_basics')}
        </button>
      </section>

      <div className="prevention-list-header">
        <div>
          <span className="eyebrow">{t('prevention_library_eyebrow')}</span>
          <h2>{t('prevention_library_title')}</h2>
        </div>
        <button className="compact-toggle" type="button" onClick={() => setShowAll((current) => !current)}>
          {showAll ? t('prevention_show_less') : t('prevention_show_all')}
        </button>
      </div>

      <div className="guide-accordion" aria-label={t('prevention_library_title')}>
        {visibleSections.map((section, index) => {
          const isOpen = openSection === section.title;
          return (
            <article className={`guide-item ${isOpen ? 'is-open' : ''}`} key={section.title}>
              <button
                className="guide-trigger"
                type="button"
                aria-expanded={isOpen}
                onClick={() => toggleSection(section.title)}
              >
                <span className="guide-index">0{index + 1}</span>
                <span className="guide-trigger-copy">
                  <strong>{section.title}</strong>
                  <small>{section.paragraphs[0]?.slice(0, 74)}...</small>
                </span>
                <Icon name="plus" size={20} className={isOpen ? 'rotate-45' : ''} />
              </button>
              {isOpen && (
                <div className="guide-content">
                  {section.paragraphs.map((paragraph) => <p key={paragraph}><GuideText>{paragraph}</GuideText></p>)}
                  {section.actions.length > 0 && (
                    <div className="action-list">
                      {section.actions.map((action) => (
                        <div className="guide-action" key={action}><Icon name="check" size={17} /><p><GuideText>{action}</GuideText></p></div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}

        {generalSection && (
          <article className={`guide-item guide-item-general ${openSection === generalSection.title ? 'is-open' : ''}`}>
            <button className="guide-trigger" type="button" aria-expanded={openSection === generalSection.title} onClick={() => toggleSection(generalSection.title)}>
              <span className="guide-index"><Icon name="leaf" size={17} /></span>
              <span className="guide-trigger-copy"><strong>{generalSection.title}</strong><small>{t('prevention_general_hint')}</small></span>
              <Icon name="plus" size={20} className={openSection === generalSection.title ? 'rotate-45' : ''} />
            </button>
            {openSection === generalSection.title && (
              <div className="guide-content">
                {generalSection.paragraphs.map((paragraph) => <p key={paragraph}><GuideText>{paragraph}</GuideText></p>)}
                {generalSection.actions.map((action) => <div className="guide-action" key={action}><Icon name="check" size={17} /><p><GuideText>{action}</GuideText></p></div>)}
              </div>
            )}
          </article>
        )}
      </div>

      <div className="prevention-footer">
        <p>{t('prevention_footer')}</p>
      </div>

      {/* Sequential Next Step Banner: PREVENT -> OPTIMIZE */}
      <div className="next-step-card" style={{ background: 'linear-gradient(135deg, #1e3a47 0%, #2f5666 100%)' }}>
        <span className="next-step-badge">
          {t('next_step_badge', { defaultValue: 'Next in Farm Cycle' })}
        </span>
        <div className="next-step-title">
          {t('next_to_optimize_title', { defaultValue: 'Low-Input Optimization (OPTIMIZE)' })}
        </div>
        <div className="next-step-desc">
          {t('next_to_optimize_desc', { defaultValue: 'Apply biological fungicides (Pseudomonas fluorescens) and balanced nitrogen to nurture crops with low chemical inputs.' })}
        </div>
        <button
          type="button"
          className="next-step-btn"
          onClick={() => navigate('/optimize')}
        >
          <Icon name="sprout" size={19} /> {t('proceed_to_step_4', { defaultValue: 'Proceed to Bio-Remedies (OPTIMIZE) →' })}
        </button>
      </div>
    </div>
  );
}

export default Prevention;
