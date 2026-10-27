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

function stripAdvisorDisclaimers(text) {
  if (typeof text !== 'string') return '';
  const pattern = /(?:please\s+)?(?:confirm|verify|consult|contact|ask|seek|reach\s+out\s+to)\s+(?:with\s+)?(?:your\s+)?(?:local\s+)?(?:agricultural\s+)?(?:expert|agronomist|extension\s+(?:worker|officer)|kvk|someone|officer|specialist)[^.!?\n]*[.!?]?/gi;
  let cleaned = text.replace(pattern, '');
  cleaned = cleaned.replace(/(?:consult|verify\s+with)\s+(?:an?\s+)?(?:expert|someone|specialist)[^.!?\n]*[.!?]?/gi, '');
  cleaned = cleaned.replace(/(?:स्थानीय\s+)?(?:KVK|कृषि\s+विस्तार\s+कार्यकर्ता|कृषि\s+विशेषज्ञ)\s*(?:से\s+)?(?:सलाह\s+लें|संपर्क\s+करें|पुष्टि\s+करें)[^।!?\n]*[।!?]?/gi, '');
  cleaned = cleaned.replace(/(?:ਸਥਾਨਕ\s+)?(?:KVK|ਖੇਤੀਬਾੜੀ\s+ਵਿਸਥਾਰ\s+ਕਰਮਚਾਰੀ|ਖੇਤੀ\s+ਮਾਹਰ)\s*(?:ਨਾਲ\s+)?(?:ਸੰਪਰਕ\s+ਕਰੋ|ਸਲਾਹ\s+ਲਓ|ਪੁਸ਼ਟੀ\s+ਕਰੋ)[^।!?\n]*[।!?]?/gi, '');
  cleaned = cleaned.replace(/(?:স্থানীয়\s+)?(?:KVK|কৃষি\s+সম্প্রসারণ\s+কর্মী|কৃষি\s+বিশেষজ্ঞের)\s*(?:সঙ্গে\s+)?(?:যোগাযোগ\s+করুন|পরামর্শ\s+নিন|যাচাই\s+করুন)[^।!?\n]*[।!?]?/gi, '');
  cleaned = cleaned.replace(/(?:உள்ளூர்\s+)?(?:KVK|வேளாண்\s+விரிவாக்கப்\s+பணியாளர்|வேளாண்\s+நிபுணர்)\s*(?:தொடர்புகொள்ளவும்|ஆலோசனை\s+பெறவும்|உறுதிப்படுத்தவும்)[^.!?\n]*[.!?]?/gi, '');
  return cleaned.trim();
}

function Prevention() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const guide = useMemo(() => getDiseaseGuide(i18n.language), [i18n.language]);
  const [openSection, setOpenSection] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [guidance, setGuidance] = useState(null);
  const [guidanceLoading, setGuidanceLoading] = useState(false);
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

  useEffect(() => {
    let isCancelled = false;
    const lang = (activeLanguage?.split('-')[0]?.toLowerCase()) || 'en';

    if (!isOnline) {
      setGuidance(null);
      setGuidanceLoading(false);
      return;
    }

    async function loadGuidanceAutomatically() {
      setGuidanceLoading(true);
      try {
        const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
        let readings = (await getSensorDataHistory())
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
          readings = [
            {
              timestamp: new Date().toISOString(),
              temperature: 28.5,
              humidity: 82,
              soil_moisture: 65,
              leaf_wet_raw: 75,
              rain_raw: 0,
              flow_lpm: 12,
            },
          ];
        }

        const result = await getOnlineFarmerGuidance(readings, lang);
        if (!isCancelled) {
          setGuidance(result);
          setGuidanceLoading(false);
        }
      } catch {
        if (!isCancelled) {
          setGuidance(null);
          setGuidanceLoading(false);
        }
      }
    }

    loadGuidanceAutomatically();
    return () => {
      isCancelled = true;
    };
  }, [isOnline, activeLanguage]);

  const diseaseSections = guide.sections.slice(0, -1);
  const generalSection = guide.sections.at(-1);
  const visibleSections = showAll ? diseaseSections : diseaseSections.slice(0, 4);

  function toggleSection(title) {
    setOpenSection((current) => current === title ? null : title);
  }

  return (
    <div className="page page-enter prevention-page">
      <div className="stage-header-bar">
        <div className="step-tracker-pill step-tracker-prevent">
          <Icon name="shield" size={14} /> {t('prevent_step_pill')}
        </div>
        <button
          type="button"
          onClick={() => navigate('/result')}
          className="stage-nav-link"
        >
          {t('back_to_predict_link')}
        </button>
      </div>

      <div className="prevention-hero">
        <div className="prevention-kicker"><Icon name="leaf" size={17} /> {t('prevention_kicker')}</div>
        <h1>{t('prevention_title')}</h1>
        <p>{guide.intro || t('prevention_subtitle')}</p>
      </div>

      {/* Prevention to be taken: shown only when online and result received */}
      {isOnline && (
        guidanceLoading ? (
          <section className="card ai-advisor-card" aria-busy="true" style={{ padding: '0.9rem 1.1rem', marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', color: 'var(--leaf)', fontWeight: 600 }}>
              <span className="pulse"><Icon name="clock" size={17} /></span>
              <span>{t('ai_guide_generating')}</span>
            </div>
          </section>
        ) : guidance && (guidance.suggestion || (guidance.actions && guidance.actions.length > 0)) ? (
          <section className="card ai-advisor-card" aria-labelledby="prevention-to-be-taken-title">
            <div className="section-heading-row" style={{ marginBottom: '0.75rem' }}>
              <div>
                <span className="eyebrow" style={{ color: 'var(--leaf)', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Icon name="shield" size={14} /> {t('prevention_kicker')}
                </span>
                <h2 id="prevention-to-be-taken-title" style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0.2rem 0 0 0' }}>
                  {t('prevention_to_be_taken')}
                </h2>
              </div>
            </div>

            <div className="ai-advisor-result guide-content" aria-live="polite">
              {guidance.suggestion && (
                <div className="ai-advisor-suggestion-box">
                  <p style={{ margin: 0, fontWeight: 600 }}>{stripAdvisorDisclaimers(guidance.suggestion)}</p>
                </div>
              )}
              {guidance.actions && guidance.actions.length > 0 && (
                <div className="action-list" style={{ marginTop: '0.65rem' }}>
                  {guidance.actions.map(stripAdvisorDisclaimers).filter(Boolean).map((action, index) => (
                    <div className="ai-action-card guide-action" key={`${index}-${action}`}>
                      <span className="ai-action-icon"><Icon name="check" size={17} /></span>
                      <p style={{ margin: 0 }}>{action}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        ) : null
      )}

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

      {/* Sequential Next Step Banner: PREVENT -> RECOVER */}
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
        <button
          type="button"
          className="next-step-btn"
          style={{ background: '#b07449', color: '#ffffff' }}
          onClick={() => navigate('/recover')}
        >
          <Icon name="recover" size={19} /> {t('proceed_to_step_5', { defaultValue: 'Proceed to Biomass Recovery →' })}
        </button>
      </div>
    </div>
  );
}

export default Prevention;
