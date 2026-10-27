import { useState, useRef, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { setPreference } from '../db/indexedDB';
import Icon from '../components/Icon';
import BrandLogo from '../components/BrandLogo';

// ── Supported Indian Languages in CropGuard ──────────────────────────────────
const ONBOARDING_LANGUAGES = [
  { code: 'hi', native: 'हिंदी', tagline: 'अपनी भाषा में खेती' },
  { code: 'pa', native: 'ਪੰਜਾਬੀ', tagline: 'ਆਪਣੀ ਬੋਲੀ ਵਿੱਚ ਖੇਤੀ' },
  { code: 'en', native: 'English', tagline: 'Farming in your language' },
  { code: 'bn', native: 'বাংলা', tagline: 'আপনার ভাষায় চাষবাস' },
  { code: 'ta', native: 'தமிழ்', tagline: 'உங்கள் மொழியில் விவசாயம்' },
];

// Unified Header with Centered BrandLogo (Matching Login Page) & Top-Right Step Badge
function OnboardingHeader({ currentStep, totalSteps }) {
  return (
    <div style={{
      position: 'relative',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      width: '100%',
      marginTop: '0.35rem',
      marginBottom: '0.65rem',
      flexShrink: 0,
    }}>
      {totalSteps && (
        <div style={{ position: 'absolute', right: 0, top: '4px' }}>
          <span style={{
            background: 'rgba(22, 163, 74, 0.1)',
            color: 'var(--green-deep)',
            fontSize: '0.75rem',
            fontWeight: 800,
            padding: '0.2rem 0.6rem',
            borderRadius: '9999px',
            letterSpacing: '0.04em',
            display: 'inline-block',
          }}>
            {currentStep} / {totalSteps}
          </span>
        </div>
      )}
      <div style={{
        marginTop: 0,
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}>
        <BrandLogo size="lg" text="CropGuard" layout="vertical" />
      </div>
    </div>
  );
}

// Mobile-Optimized Pager & Bottom Navigation
function SlideFooter({ currentSlide, totalSlides, onBack, onSkip, onNext, onGoToSlide, isLast }) {
  const { t } = useTranslation();

  return (
    <div style={{
      padding: '0.2rem 0.15rem 0.05rem',
      marginTop: 'auto',
      width: '100%',
      flexShrink: 0,
      display: 'flex',
      flexDirection: 'column',
      gap: '0.35rem',
      boxSizing: 'border-box',
    }}>
      {/* Interactive Pager Dots */}
      <div
        role="tablist"
        aria-label={t('onboarding_slides')}
        style={{
          display: 'flex',
          gap: '0.3rem',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {Array.from({ length: totalSlides }).map((_, i) => {
          const isActive = i === currentSlide;
          return (
            <button
              key={i}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-label={t('slide_n', { count: i + 1 })}
              onClick={() => onGoToSlide && onGoToSlide(i)}
              style={{
                background: 'transparent',
                border: 'none',
                padding: '2px 2px',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  width: isActive ? 16 : 4,
                  height: 4,
                  borderRadius: isActive ? '3px' : '50%',
                  background: isActive ? 'var(--green-primary)' : '#cbd5e1',
                  transition: 'all 0.25s cubic-bezier(0.4, 0, 0.2, 1)',
                }}
              />
            </button>
          );
        })}
      </div>

      {/* Bottom Three Actions: Back, Skip, Next */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        width: '100%',
        gap: '0.75rem',
      }}>
        <button
          type="button"
          onClick={onBack}
          style={{
            background: 'none',
            border: 'none',
            color: '#64748b',
            fontSize: '0.9rem',
            fontWeight: 700,
            cursor: 'pointer',
            padding: '0.45rem 0.75rem',
            borderRadius: '10px',
            minHeight: '35px',
            display: 'flex',
            alignItems: 'center',
          }}
        >
          ← {t('back', { defaultValue: 'Back' })}
        </button>

        <button
          type="button"
          onClick={onSkip}
          style={{
            background: 'none',
            border: 'none',
            color: '#94a3b8',
            fontSize: '0.88rem',
            fontWeight: 600,
            cursor: 'pointer',
            padding: '0.45rem 0.75rem',
            borderRadius: '10px',
            minHeight: '35px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {t('skip', { defaultValue: 'Skip' })}
        </button>

        <button
          type="button"
          onClick={onNext}
          style={{
            background: 'var(--green-primary)',
            color: 'white',
            border: 'none',
            borderRadius: '9999px',
            padding: isLast ? '0.45rem 1.15rem' : '0.45rem 1.35rem',
            fontSize: '0.86rem',
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 3px 12px rgba(22, 163, 74, 0.3)',
            transition: 'all 0.15s ease',
            minHeight: '35px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.35rem',
          }}
        >
          {isLast ? t('get_started', { defaultValue: 'Get Started' }) : t('next', { defaultValue: 'Next →' })}
        </button>
      </div>
    </div>
  );
}

// ── Slide 0: Select Language ─────────────────────────────────────────────────
function LanguageSlide({ selected, onSelect, onAccept, onSkip }) {
  const { t } = useTranslation();

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      flex: 1,
      minHeight: '100%',
      justifyContent: 'space-between',
      alignItems: 'center',
      width: '100%',
      boxSizing: 'border-box',
    }}>
      <OnboardingHeader />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        maxWidth: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <h1 style={{ fontSize: '1.4rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', letterSpacing: '-0.3px', textAlign: 'center', width: '100%' }}>
          {t('greeting', { defaultValue: 'Namaste!' })}
        </h1>
        <p style={{ color: 'var(--ink-muted)', fontSize: '0.86rem', margin: '0 0 0.65rem', lineHeight: 1.35, textAlign: 'center', width: '100%' }}>
          {t('select_language_app', { defaultValue: 'Select your preferred language' })}
        </p>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', width: '100%', alignItems: 'center' }}>
          {ONBOARDING_LANGUAGES.map((lang) => {
            const isSelected = selected === lang.code;
            return (
              <button
                key={lang.code}
                type="button"
                onClick={() => onSelect(lang.code)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '0.52rem 0.95rem',
                  borderRadius: '12px',
                  border: isSelected ? '2px solid var(--green-primary)' : '1.5px solid #e2e8f0',
                  background: isSelected ? 'var(--green-mist)' : '#ffffff',
                  width: '100%',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  boxShadow: isSelected ? '0 3px 12px rgba(22, 163, 74, 0.15)' : 'none',
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ width: 18, flexShrink: 0 }} aria-hidden="true" />
                <div style={{ flex: 1, textAlign: 'center' }}>
                  <div style={{ fontSize: '0.98rem', fontWeight: 700, color: 'var(--ink)', lineHeight: 1.15 }}>
                    {lang.native}
                  </div>
                  <div style={{ fontSize: '0.74rem', color: isSelected ? 'var(--green-deep)' : '#64748b', marginTop: '0.04rem' }}>
                    {lang.tagline}
                  </div>
                </div>

                <div style={{
                  width: 18,
                  height: 18,
                  borderRadius: '50%',
                  border: isSelected ? '5px solid var(--green-primary)' : '2px solid #cbd5e1',
                  background: isSelected ? 'white' : 'transparent',
                  flexShrink: 0,
                }} />
              </button>
            );
          })}
        </div>
      </div>

      <div style={{ width: '100%', maxWidth: '100%', margin: '0 auto', paddingTop: '0.45rem', flexShrink: 0, textAlign: 'center' }}>
        <button
          type="button"
          disabled={!selected}
          onClick={onAccept}
          style={{
            width: '100%',
            padding: '0.65rem',
            borderRadius: '9999px',
            fontSize: '1rem',
            fontWeight: 700,
            border: 'none',
            background: selected ? 'var(--green-primary)' : '#e2e8f0',
            color: selected ? 'white' : '#94a3b8',
            cursor: selected ? 'pointer' : 'not-allowed',
            boxShadow: selected ? '0 3px 12px rgba(22, 163, 74, 0.25)' : 'none',
            minHeight: '44px',
          }}
        >
          {t('accept', { defaultValue: 'Continue →' })}
        </button>
      </div>
    </div>
  );
}

// ── Slide 1: Farm Cycle Overview ─────────────────────────────────────────────
function CycleOverviewSlide({ onBack, onSkip, onNext, onGoToSlide, current, total }) {
  const { t } = useTranslation();
  const [activeStage, setActiveStage] = useState(0);

  const STAGES = [
    { num: 1, label: t('step_1_detect', { defaultValue: '1. DETECT' }), title: t('stage_iot_sensors', { defaultValue: 'IoT Sensors' }), icon: 'sensor', color: '#10b981', desc: t('stage_1_desc', { defaultValue: 'Predict risk before visual lesions appear' }) },
    { num: 2, label: t('step_2_predict', { defaultValue: '2. PREDICT' }), title: t('stage_vision_ai', { defaultValue: 'Vision AI' }), icon: 'camera', color: '#0284c7', desc: t('stage_2_desc', { defaultValue: 'Instant rice leaf blast diagnosis' }) },
    { num: 3, label: t('step_3_prevent', { defaultValue: '3. PREVENT' }), title: t('stage_biosecurity', { defaultValue: 'Biosecurity' }), icon: 'shield', color: '#6366f1', desc: t('stage_3_desc', { defaultValue: 'Seed treatment & clean bund weeds' }) },
    { num: 4, label: t('step_4_optimize', { defaultValue: '4. OPTIMIZE' }), title: t('stage_bio_remedies', { defaultValue: 'Bio-Remedies' }), icon: 'sprout', color: '#16a34a', desc: t('stage_4_desc', { defaultValue: 'Zero-chemical bio-fungicide sprays' }) },
    { num: 5, label: t('step_5_recover', { defaultValue: '5. RECOVER' }), title: t('stage_biomass', { defaultValue: 'Biomass' }), icon: 'wheat', color: '#d97706', desc: t('stage_5_desc', { defaultValue: 'Stop stubble burning & quantify straw' }) },
    { num: 6, label: t('step_6_reuse', { defaultValue: '6. REUSE' }), title: t('stage_composting_title', { defaultValue: 'Composting' }), icon: 'recycle', color: '#b45309', desc: t('stage_6_desc', { defaultValue: 'Heat kill (>55°C) destroys spores' }) },
    { num: 7, label: t('step_7_measure', { defaultValue: '7. MEASURE' }), title: t('stage_soil_credits', { defaultValue: 'Soil Credits' }), icon: 'gauge', color: '#059669', desc: t('stage_7_desc', { defaultValue: 'Track circularity & fertilizer savings' }) },
  ];

  const currentStage = STAGES[activeStage];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      {/* Main Centralized Content Covering Majority of Screen */}
      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#dcfce7',
          color: '#166534',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('overview_continuous_loop', { defaultValue: 'Overview · Farm Cycle' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_cycle_title', { defaultValue: '7-Stage Farm Cycle' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_cycle_desc', { defaultValue: 'Connecting disease detection with stubble recovery in one continuous farm cycle.' })}
        </p>

        {/* Big Interactive Stage Card */}
        <div style={{
          width: '100%',
          background: 'linear-gradient(145deg, #ffffff 0%, #f8fafc 100%)',
          border: '1.5px solid #e2e8f0',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 6px 20px rgba(0,0,0,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}>
          {/* Active Stage Hero Display */}
          <div style={{
            width: 42,
            height: 42,
            borderRadius: '12px',
            background: `${currentStage.color}18`,
            color: currentStage.color,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '0.25rem',
          }}>
            <Icon name={currentStage.icon} size={22} />
          </div>

          <div style={{
            fontSize: '0.82rem',
            fontWeight: 800,
            color: currentStage.color,
            textTransform: 'uppercase',
            letterSpacing: '0.04em',
          }}>
            {currentStage.label}
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#1e293b', marginTop: '0.08rem' }}>
            {currentStage.title}
          </div>
          <div style={{ fontSize: '0.82rem', color: '#64748b', marginTop: '0.12rem', maxWidth: '380px', minHeight: '2em', lineHeight: 1.35 }}>
            {currentStage.desc}
          </div>

          {/* 7 Stage Selector Buttons in One Single Row */}
          <div style={{
            display: 'flex',
            gap: '0.35rem',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginTop: '0.45rem',
            width: '100%',
            boxSizing: 'border-box',
          }}>
            {STAGES.map((s, idx) => {
              const isActive = activeStage === idx;
              return (
                <button
                  key={s.num}
                  type="button"
                  onClick={() => setActiveStage(idx)}
                  style={{
                    flex: '1 1 0',
                    minWidth: 0,
                    maxWidth: '42px',
                    height: 28,
                    borderRadius: '8px',
                    border: isActive ? `2px solid ${s.color}` : '1.5px solid #e2e8f0',
                    background: isActive ? `${s.color}20` : '#ffffff',
                    color: isActive ? s.color : '#64748b',
                    fontWeight: 800,
                    fontSize: '0.85rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0,
                    transition: 'all 0.15s ease',
                    boxSizing: 'border-box',
                  }}
                >
                  {s.num}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onNext}
        onGoToSlide={onGoToSlide}
      />
    </div>
  );
}

// ── Slide 2: Stage 1 · DETECT (Hardware IoT Outbreak Detection) ───────────────
function DetectSlide({ onBack, onSkip, onNext, onGoToSlide, current, total }) {
  const { t } = useTranslation();
  const [humidity, setHumidity] = useState(90);
  const isHighRisk = humidity >= 85;
  const riskScore = isHighRisk ? 78 : 32;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#dcfce7',
          color: '#166534',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('stage_1_badge', { defaultValue: 'Stage 1 · DETECT' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_feature_1_title', { defaultValue: 'IoT Telemetry & Outbreak Warning' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_feature_1_desc', { defaultValue: 'Field sensors track temperature, humidity, and leaf wetness before visible lesions appear.' })}
        </p>

        {/* Big Centered Visual Gauge Demo */}
        <div style={{
          width: '100%',
          background: isHighRisk ? 'linear-gradient(145deg, #fff5f5 0%, #fee2e2 100%)' : 'linear-gradient(145deg, #f0fdf4 0%, #dcfce7 100%)',
          border: `1.5px solid ${isHighRisk ? '#fca5a5' : '#86efac'}`,
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 6px 20px rgba(0,0,0,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          transition: 'all 0.3s ease',
          boxSizing: 'border-box',
        }}>
          {/* Compact Risk Indicator Circle */}
          <div style={{
            width: 46,
            height: 46,
            borderRadius: '50%',
            background: isHighRisk ? '#dc2626' : '#16a34a',
            color: 'white',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '3px',
            boxSizing: 'border-box',
            boxShadow: isHighRisk ? '0 0 10px rgba(220, 38, 38, 0.35)' : '0 0 10px rgba(22, 163, 74, 0.25)',
            marginBottom: '0.2rem',
            transition: 'all 0.3s ease',
            flexShrink: 0,
          }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 900, lineHeight: 1 }}>{riskScore}</span>
            <span style={{ fontSize: '0.38rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.02em', marginTop: '2px', lineHeight: 1, maxWidth: '38px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center' }}>{t('risk_badge', { defaultValue: 'Risk' })}</span>
          </div>

          <div style={{
            fontSize: '0.92rem',
            fontWeight: 800,
            color: isHighRisk ? '#991b1b' : '#166534',
            marginBottom: '0.12rem',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}>
            <Icon name={isHighRisk ? 'alert' : 'check'} size={17} color={isHighRisk ? '#dc2626' : '#16a34a'} />
            <span>{isHighRisk ? t('high_blast_risk', { defaultValue: 'High Rice Blast Outbreak Risk' }) : t('safe_weather_conditions', { defaultValue: 'Safe Weather Conditions' })}</span>
          </div>

          <div style={{ fontSize: '0.78rem', color: isHighRisk ? '#b91c1c' : '#15803d', fontWeight: 600, marginBottom: '0.45rem' }}>
            {t('detected_risk', { defaultValue: 'Predicted Disease Risk' })}: {isHighRisk ? 'Pyricularia oryzae' : t('none_detected', { defaultValue: 'None detected' })}
          </div>

          {/* Interactive Humidity Slider */}
          <div style={{ width: '100%', background: 'rgba(255,255,255,0.92)', padding: '0.45rem 0.75rem', borderRadius: '12px', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
              <span>{t('simulate_field_humidity', { defaultValue: 'Adjust Field Humidity' })}</span>
              <strong style={{ color: isHighRisk ? '#dc2626' : '#16a34a', fontSize: '0.95rem' }}>{humidity}%</strong>
            </div>
            <input
              type="range"
              min="60"
              max="98"
              value={humidity}
              onChange={(e) => setHumidity(Number(e.target.value))}
              style={{ width: '100%', accentColor: isHighRisk ? '#dc2626' : 'var(--green-primary)' }}
            />
          </div>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onNext}
        onGoToSlide={onGoToSlide}
      />
    </div>
  );
}

// ── Slide 3: Stage 2 · PREDICT (Dual-Engine AI Rice Leaf Diagnosis) ───────────
function PredictSlide({ onBack, onSkip, onNext, onGoToSlide, current, total }) {
  const { t } = useTranslation();
  const [diagnosed, setDiagnosed] = useState(true);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#e0f2fe',
          color: '#0369a1',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('stage_2_badge', { defaultValue: 'Stage 2 · PREDICT' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_feature_2_title', { defaultValue: 'Dual-Engine AI Rice Leaf Doctor' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_feature_2_desc', { defaultValue: 'Local offline ONNX model in browser + Cloud AI visual confirmation.' })}
        </p>

        {/* Big Centered Leaf Scanner Viewfinder */}
        <div style={{
          width: '100%',
          background: 'linear-gradient(145deg, #0f172a 0%, #1e293b 100%)',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          color: 'white',
          boxShadow: '0 8px 24px rgba(15, 23, 42, 0.3)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}>
          {/* Viewfinder Target */}
          <div style={{
            width: '100%',
            maxWidth: '340px',
            height: '84px',
            border: '2px dashed rgba(56, 189, 248, 0.65)',
            borderRadius: '14px',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(56, 189, 248, 0.06)',
            marginBottom: '0.35rem',
          }}>
            <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'rgba(56, 189, 248, 0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="wheat" size={18} color="#38bdf8" />
            </div>
            <span style={{ fontSize: '0.84rem', color: '#38bdf8', fontWeight: 700, marginTop: '0.18rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
              {diagnosed ? (
                <>
                  <Icon name="check" size={14} color="#38bdf8" />
                  <span>{t('lesions_detected_conf', { defaultValue: 'Lesions Detected · 94% Confidence' })}</span>
                </>
              ) : (
                <span>{t('targeting_leaf_lesions', { defaultValue: 'Targeting leaf lesions...' })}</span>
              )}
            </span>
          </div>

          <div style={{ fontSize: '0.78rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.04em' }}>
            {t('diagnosed_condition', { defaultValue: 'Diagnosed Condition' })}
          </div>
          <div style={{ fontSize: '1.05rem', fontWeight: 800, color: '#f8fafc', marginTop: '0.08rem' }}>
            {diagnosed ? t('rice_blast_pyricularia', { defaultValue: 'Rice Blast (Pyricularia oryzae)' }) : t('leaf_clear', { defaultValue: 'Leaf clear' })}
          </div>

          <button
            type="button"
            onClick={() => setDiagnosed(!diagnosed)}
            style={{
              marginTop: '0.45rem',
              width: '100%',
              background: diagnosed ? '#334155' : '#0284c7',
              color: 'white',
              border: 'none',
              borderRadius: '12px',
              padding: '0.52rem',
              fontSize: '0.88rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
            }}
          >
            <Icon name="camera" size={17} color="white" />
            {diagnosed ? t('reset_scan_preview', { defaultValue: 'Reset Scan Preview' }) : t('test_ai_diagnosis', { defaultValue: 'Test AI Vision Diagnosis' })}
          </button>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onNext}
        onGoToSlide={onGoToSlide}
      />
    </div>
  );
}

// ── Slide 4: Stage 3 · PREVENT (Biosecurity & Field Hygiene) ──────────────────
function PreventSlide({ onBack, onSkip, onNext, onGoToSlide, current, total }) {
  const { t } = useTranslation();
  const [checks, setChecks] = useState({ seed: true, bund: true, water: false });
  const completedCount = Object.values(checks).filter(Boolean).length;
  const score = Math.round((completedCount / 3) * 100);

  const toggle = (k) => setChecks((prev) => ({ ...prev, [k]: !prev[k] }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#e0e7ff',
          color: '#4338ca',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('stage_3_badge', { defaultValue: 'Stage 3 · PREVENT' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_prevent_title', { defaultValue: 'Biosecurity & Field Hygiene' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_prevent_desc', { defaultValue: 'Stop pathogens before they spread: clean seed treatments & water control.' })}
        </p>

        {/* Centered Biosecurity Score Card */}
        <div style={{
          width: '100%',
          background: 'linear-gradient(145deg, #ffffff 0%, #f5f3ff 100%)',
          border: '1.5px solid #ddd6fe',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 6px 20px rgba(0,0,0,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}>
          <div style={{
            width: 46,
            height: 46,
            borderRadius: '50%',
            background: score === 100 ? '#10b981' : '#6366f1',
            color: 'white',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '3px',
            boxSizing: 'border-box',
            marginBottom: '0.25rem',
            boxShadow: '0 3px 10px rgba(99, 102, 241, 0.25)',
            transition: 'all 0.3s ease',
            flexShrink: 0,
          }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 900, lineHeight: 1 }}>{score}%</span>
            <span style={{ fontSize: '0.38rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.02em', marginTop: '2px', lineHeight: 1, maxWidth: '38px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center' }}>{t('shield_badge', { defaultValue: 'Shield' })}</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', width: '100%', textAlign: 'left' }}>
            <label style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.42rem 0.75rem',
              background: checks.seed ? '#f0fdf4' : '#f8fafc',
              border: checks.seed ? '1.5px solid #86efac' : '1.5px solid #e2e8f0',
              borderRadius: '12px',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: '#334155',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}>
              <input type="checkbox" checked={checks.seed} onChange={() => toggle('seed')} style={{ accentColor: 'var(--green-primary)', width: 17, height: 17 }} />
              <span>{t('trichoderma_seed_treatment', { defaultValue: 'Trichoderma seed treatment (4g/kg)' })}</span>
            </label>

            <label style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.42rem 0.75rem',
              background: checks.bund ? '#f0fdf4' : '#f8fafc',
              border: checks.bund ? '1.5px solid #86efac' : '1.5px solid #e2e8f0',
              borderRadius: '12px',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: '#334155',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}>
              <input type="checkbox" checked={checks.bund} onChange={() => toggle('bund')} style={{ accentColor: 'var(--green-primary)', width: 17, height: 17 }} />
              <span>{t('clear_grassy_bund_weeds', { defaultValue: 'Clear grassy bund weed hosts' })}</span>
            </label>

            <label style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.42rem 0.75rem',
              background: checks.water ? '#f0fdf4' : '#f8fafc',
              border: checks.water ? '1.5px solid #86efac' : '1.5px solid #e2e8f0',
              borderRadius: '12px',
              fontSize: '0.85rem',
              fontWeight: 600,
              color: '#334155',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}>
              <input type="checkbox" checked={checks.water} onChange={() => toggle('water')} style={{ accentColor: 'var(--green-primary)', width: 17, height: 17 }} />
              <span>{t('awd_practice', { defaultValue: 'Alternate Wetting & Drying (AWD)' })}</span>
            </label>
          </div>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onNext}
        onGoToSlide={onGoToSlide}
      />
    </div>
  );
}

// ── Slide 5: Stage 4 · OPTIMIZE (Bio-Remedies & Smart Dosages) ────────────────
function OptimizeSlide({ onBack, onSkip, onNext, onGoToSlide, current, total }) {
  const { t } = useTranslation();
  const [tankLiters, setTankLiters] = useState(16);
  const bioDosageGrams = tankLiters * 5;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#dcfce7',
          color: '#15803d',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('stage_4_badge', { defaultValue: 'Stage 4 · OPTIMIZE' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_optimize_title', { defaultValue: 'Bio-Remedies & Smart Dosages' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_optimize_desc', { defaultValue: 'Calibrated biological fungicides with zero chemical residues and 0-day harvest intervals.' })}
        </p>

        {/* Centered Smart Sprayer Card */}
        <div style={{
          width: '100%',
          background: 'linear-gradient(145deg, #ffffff 0%, #f0fdf4 100%)',
          border: '1.5px solid #86efac',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 6px 20px rgba(0,0,0,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}>
          <span style={{
            background: '#15803d',
            color: 'white',
            padding: '0.28rem 0.75rem',
            borderRadius: '9999px',
            fontSize: '0.78rem',
            fontWeight: 800,
            marginBottom: '0.35rem',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}>
            <Icon name="leaf" size={14} color="white" />
            <span>{t('zero_day_harvest_organic', { defaultValue: '0-Day Harvest Interval · 100% Organic' })}</span>
          </span>

          <div style={{ display: 'flex', gap: '0.65rem', width: '100%', justifyContent: 'center', marginBottom: '0.45rem' }}>
            <div style={{ background: '#ffffff', padding: '0.45rem 0.55rem', borderRadius: '12px', border: '1.5px solid #e2e8f0', flex: 1, textAlign: 'center' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b', display: 'block', fontWeight: 600 }}>{t('tank_water', { defaultValue: 'Tank Water' })}</span>
              <strong style={{ fontSize: '1.2rem', color: '#0284c7' }}>{tankLiters} L</strong>
            </div>
            <div style={{ background: '#ffffff', padding: '0.45rem 0.55rem', borderRadius: '12px', border: '1.5px solid #e2e8f0', flex: 1, textAlign: 'center' }}>
              <span style={{ fontSize: '0.78rem', color: '#64748b', display: 'block', fontWeight: 600 }}>{t('pseudomonas_bio_dosage', { defaultValue: 'Pseudomonas Bio-Dosage' })}</span>
              <strong style={{ fontSize: '1.2rem', color: '#16a34a' }}>{bioDosageGrams} g</strong>
            </div>
          </div>

          <div style={{ width: '100%', background: 'rgba(255,255,255,0.9)', padding: '0.45rem 0.75rem', borderRadius: '12px', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
              <span>{t('adjust_knapsack_sprayer', { defaultValue: 'Adjust Knapsack Sprayer:' })}</span>
              <strong style={{ fontSize: '0.95rem' }}>{tankLiters} {t('liters_unit', { defaultValue: 'Liters' })}</strong>
            </div>
            <input
              type="range"
              min="10"
              max="25"
              value={tankLiters}
              onChange={(e) => setTankLiters(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--green-primary)' }}
            />
          </div>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onNext}
        onGoToSlide={onGoToSlide}
      />
    </div>
  );
}

// ── Slide 6: Stage 5 · RECOVER (Zero-Burn Stubble Recovery) ───────────────────
function RecoverSlide({ onBack, onSkip, onNext, onGoToSlide, current, total }) {
  const { t } = useTranslation();
  const [acreage, setAcreage] = useState(3);
  const cleanBiomass = (acreage * 2.4).toFixed(1);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#ffedd5',
          color: '#c2410c',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('stage_5_badge', { defaultValue: 'Stage 5 · RECOVER' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_recover_title', { defaultValue: 'Zero-Burn Stubble Recovery' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_recover_desc', { defaultValue: 'Eliminate stubble burning by quantifying paddy straw biomass from field harvest.' })}
        </p>

        {/* Centered Biomass Card */}
        <div style={{
          width: '100%',
          background: 'linear-gradient(145deg, #ffffff 0%, #fff7ed 100%)',
          border: '1.5px solid #fed7aa',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 6px 20px rgba(0,0,0,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}>
          <span style={{
            background: '#ea580c',
            color: 'white',
            padding: '0.28rem 0.75rem',
            borderRadius: '9999px',
            fontSize: '0.78rem',
            fontWeight: 800,
            marginBottom: '0.35rem',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}>
            <Icon name="ban" size={14} color="white" />
            <span>{t('zero_stubble_burning', { defaultValue: 'Zero Field Stubble Burning' })}</span>
          </span>

          <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#c2410c', lineHeight: 1 }}>
            {cleanBiomass} <span style={{ fontSize: '1.05rem', fontWeight: 700 }}>{t('tonnes_unit', { defaultValue: 'Tonnes' })}</span>
          </div>
          <div style={{ fontSize: '0.84rem', color: '#9a3412', marginTop: '0.2rem', fontWeight: 600 }}>
            {t('straw_diverted_wealth', { defaultValue: 'Clean Paddy Straw Diverted to Soil Wealth' })}
          </div>

          <div style={{ width: '100%', background: 'rgba(255,255,255,0.92)', padding: '0.45rem 0.75rem', borderRadius: '12px', marginTop: '0.45rem', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
              <span>{t('farm_paddy_acreage', { defaultValue: 'Farm Paddy Acreage:' })}</span>
              <strong style={{ color: '#ea580c', fontSize: '0.95rem' }}>{acreage} {t('acres_unit', { defaultValue: 'Acres' })}</strong>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={acreage}
              onChange={(e) => setAcreage(Number(e.target.value))}
              style={{ width: '100%', accentColor: '#ea580c' }}
            />
          </div>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onNext}
        onGoToSlide={onGoToSlide}
      />
    </div>
  );
}

// ── Slide 7: Stage 6 · REUSE (Thermophilic Composting & Biochar) ──────────────
function ReuseSlide({ onBack, onSkip, onNext, onGoToSlide, current, total }) {
  const { t } = useTranslation();
  const [temp, setTemp] = useState(58);
  const isSanitized = temp >= 55;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#fef3c7',
          color: '#b45309',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('stage_6_badge', { defaultValue: 'Stage 6 · REUSE' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_reuse_title', { defaultValue: 'Composting & Biochar Wealth' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_reuse_desc', { defaultValue: 'Pusa Decomposer heat kill destroys fungal spores and produces nutrient compost.' })}
        </p>

        {/* Centered Heat Kill Thermometer Card */}
        <div style={{
          width: '100%',
          background: isSanitized ? 'linear-gradient(145deg, #ffffff 0%, #f0fdf4 100%)' : 'linear-gradient(145deg, #ffffff 0%, #fffbeb 100%)',
          border: `1.5px solid ${isSanitized ? '#86efac' : '#fde68a'}`,
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 6px 20px rgba(0,0,0,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}>
          <div style={{
            width: 46,
            height: 46,
            borderRadius: '50%',
            background: isSanitized ? '#15803d' : '#d97706',
            color: 'white',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '3px',
            boxSizing: 'border-box',
            marginBottom: '0.25rem',
            boxShadow: isSanitized ? '0 0 10px rgba(22, 163, 74, 0.35)' : 'none',
            transition: 'all 0.3s ease',
            flexShrink: 0,
          }}>
            <span style={{ fontSize: '0.82rem', fontWeight: 900, lineHeight: 1 }}>{temp}°C</span>
            <span style={{ fontSize: '0.38rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.02em', marginTop: '2px', lineHeight: 1, maxWidth: '38px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textAlign: 'center' }}>{t('compost_badge', { defaultValue: 'Compost' })}</span>
          </div>

          <div style={{
            fontSize: '0.92rem',
            fontWeight: 800,
            color: isSanitized ? '#15803d' : '#92400e',
            marginBottom: '0.12rem',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}>
            <Icon name={isSanitized ? 'check' : 'clock'} size={16} color={isSanitized ? '#15803d' : '#92400e'} />
            <span>{isSanitized ? t('spores_destroyed', { defaultValue: 'Fungal Spores Destroyed (>55°C)' }) : t('pile_warming_stage', { defaultValue: 'Pile Warming Stage' })}</span>
          </div>
          <div style={{ fontSize: '0.80rem', color: '#64748b', lineHeight: 1.35, maxWidth: '360px' }}>
            {t('pusa_decomposer_action', { defaultValue: 'Pusa Decomposer thermophilic action creates safe soil amendment' })}
          </div>

          <div style={{ width: '100%', background: 'rgba(255,255,255,0.92)', padding: '0.45rem 0.75rem', borderRadius: '12px', marginTop: '0.45rem', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
              <span>{t('simulate_pile_temp', { defaultValue: 'Adjust Pile Temp:' })}</span>
              <strong style={{ color: isSanitized ? '#15803d' : '#d97706', fontSize: '0.95rem' }}>{temp}°C</strong>
            </div>
            <input
              type="range"
              min="35"
              max="70"
              value={temp}
              onChange={(e) => setTemp(Number(e.target.value))}
              style={{ width: '100%', accentColor: isSanitized ? 'var(--green-primary)' : '#d97706' }}
            />
          </div>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onNext}
        onGoToSlide={onGoToSlide}
      />
    </div>
  );
}

// ── Slide 8: Stage 7 · MEASURE (Circularity Index & Soil Credits) ─────────────
function MeasureSlide({ onBack, onSkip, onNext, onGoToSlide, current, total }) {
  const { t } = useTranslation();
  const [acreage, setAcreage] = useState(3);
  const savings = Math.round(acreage * 2125);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#ecfdf5',
          color: '#047857',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('stage_7_badge', { defaultValue: 'Stage 7 · MEASURE' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_measure_title', { defaultValue: 'Soil Credits & Fertilizer Savings' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_measure_desc', { defaultValue: 'Earn soil N-P-K nutrient credits and calculate direct cash savings on commercial fertilizers.' })}
        </p>

        {/* Centered Fertilizer Savings Card */}
        <div style={{
          width: '100%',
          background: 'linear-gradient(145deg, #ffffff 0%, #ecfdf5 100%)',
          border: '1.5px solid #a7f3d0',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 6px 20px rgba(0,0,0,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}>
          <span style={{
            background: '#047857',
            color: 'white',
            padding: '0.28rem 0.75rem',
            borderRadius: '9999px',
            fontSize: '0.78rem',
            fontWeight: 800,
            marginBottom: '0.35rem',
          }}>
            {t('fci_grade_sample', { defaultValue: 'FCI 88/100 (Grade A Circular Farm)' })}
          </span>

          <div style={{ fontSize: '2.2rem', fontWeight: 900, color: '#047857', lineHeight: 1 }}>
            ₹{savings}
          </div>
          <div style={{ fontSize: '0.84rem', color: '#065f46', marginTop: '0.2rem', fontWeight: 700 }}>
            {t('saved_fertilizers_next_season', { defaultValue: 'Saved on Urea + DAP Fertilizers Next Season' })}
          </div>

          <div style={{ width: '100%', background: 'rgba(255,255,255,0.92)', padding: '0.45rem 0.75rem', borderRadius: '12px', marginTop: '0.45rem', boxSizing: 'border-box' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
              <span>{t('farm_size_label', { defaultValue: 'Farm Size:' })}</span>
              <strong style={{ color: '#047857', fontSize: '0.95rem' }}>{acreage} {t('acres_unit', { defaultValue: 'Acres' })}</strong>
            </div>
            <input
              type="range"
              min="1"
              max="10"
              value={acreage}
              onChange={(e) => setAcreage(Number(e.target.value))}
              style={{ width: '100%', accentColor: 'var(--green-primary)' }}
            />
          </div>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onNext}
        onGoToSlide={onGoToSlide}
      />
    </div>
  );
}

// ── Slide 9: 100% Offline PWA & Voice Guidance ───────────────────────────────
function OfflineVoiceSlide({ onBack, onSkip, onFinish, onGoToSlide, current, total }) {
  const { t, i18n } = useTranslation();
  const [offlineSim, setOfflineSim] = useState(true);
  const [speaking, setSpeaking] = useState(false);

  const VOICE_SAMPLES = {
    pa: 'ਰਾਈਸ ਬਲਾਸਟ ਜੋਖਮ ਚੇਤਾਵਨੀ: ਖੇਤ ਵਿੱਚ ਨਮੀ 90% ਹੈ।',
    hi: 'धान का झुलसा रोग चेतावनी: खेत में नमी 90% है।',
    bn: 'ধানের ব্লাস্ট রোগের সতর্কতা: জমিতে আর্দ্রতা ৯০%।',
    ta: 'நெல் குலை நோய் எச்சரிக்கை: வயலில் ஈரப்பதம் 90%.',
    en: 'Rice Blast Outbreak Warning: Field humidity is 90%.',
  };

  const sampleText = VOICE_SAMPLES[i18n.language] || VOICE_SAMPLES.en;

  function speakDemo() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(sampleText);
      utterance.lang = i18n.language || 'en';
      setSpeaking(true);
      utterance.onend = () => setSpeaking(false);
      utterance.onerror = () => setSpeaking(false);
      window.speechSynthesis.speak(utterance);
    } else {
      setSpeaking(true);
      setTimeout(() => setSpeaking(false), 2000);
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: '100%', justifyContent: 'space-between', alignItems: 'center', width: '100%', boxSizing: 'border-box' }}>
      <OnboardingHeader currentStep={current + 1} totalSteps={total} />

      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        width: '100%',
        margin: '0.25rem auto 0.45rem',
      }}>
        <span style={{
          background: '#fef3c7',
          color: '#92400e',
          padding: '0.25rem 0.85rem',
          borderRadius: '9999px',
          fontSize: '0.74rem',
          fontWeight: 800,
          textTransform: 'uppercase',
          marginBottom: '0.25rem',
        }}>
          {t('built_for_rural_fields', { defaultValue: 'Built for Rural Fields' })}
        </span>

        <h2 style={{ fontSize: '1.35rem', fontWeight: 800, color: 'var(--ink)', margin: '0 0 0.2rem', lineHeight: 1.25, letterSpacing: '-0.3px' }}>
          {t('onboard_rural_title', { defaultValue: '100% Offline & Voice Powered' })}
        </h2>
        <p style={{ color: '#64748b', fontSize: '0.85rem', margin: '0 0 0.55rem', lineHeight: 1.35, maxWidth: '420px' }}>
          {t('onboard_rural_desc', { defaultValue: 'Zero mobile tower signal needed. Diagnose leaves & listen to voice alerts.' })}
        </p>

        {/* Centered Offline & Voice Card */}
        <div style={{
          width: '100%',
          background: 'linear-gradient(145deg, #ffffff 0%, #faf5ff 100%)',
          border: '1.5px solid #e9d5ff',
          borderRadius: '18px',
          padding: '0.95rem 1rem',
          boxShadow: '0 6px 20px rgba(0,0,0,0.05)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          boxSizing: 'border-box',
        }}>
          {/* Offline Pill Toggle */}
          <button
            type="button"
            onClick={() => setOfflineSim(!offlineSim)}
            style={{
              background: offlineSim ? '#fef2f2' : '#f0fdf4',
              color: offlineSim ? '#b91c1c' : '#15803d',
              border: `1.5px solid ${offlineSim ? '#fca5a5' : '#86efac'}`,
              borderRadius: '9999px',
              padding: '0.35rem 0.85rem',
              fontSize: '0.82rem',
              fontWeight: 800,
              cursor: 'pointer',
              marginBottom: '0.35rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <Icon name={offlineSim ? 'wifiOff' : 'wifi'} size={15} color={offlineSim ? '#b91c1c' : '#15803d'} />
            <span>{offlineSim ? t('offline_mode_label', { defaultValue: '100% Offline Mode (No Internet)' }) : t('online_sync_label', { defaultValue: 'Online (Cloud Sync)' })}</span>
          </button>

          {/* Voice Speaker Button */}
          <button
            type="button"
            onClick={speakDemo}
            style={{
              width: '100%',
              background: 'linear-gradient(135deg, #a21caf 0%, #86198f 100%)',
              color: 'white',
              border: 'none',
              borderRadius: '14px',
              padding: '0.58rem',
              fontSize: '0.92rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              boxShadow: '0 3px 12px rgba(162, 28, 175, 0.25)',
            }}
          >
            <Icon name="microphone" size={18} color="white" />
            <span>{speaking ? t('playing_voice_alert', { defaultValue: 'Playing Voice Alert...' }) : t('listen_in_voice', { defaultValue: 'Listen in Voice' })}</span>
          </button>

          <div style={{ fontSize: '0.82rem', color: '#6b21a8', marginTop: '0.35rem', fontStyle: 'italic', maxWidth: '380px', lineHeight: 1.35 }}>
            "{sampleText}"
          </div>
        </div>
      </div>

      <SlideFooter
        currentSlide={current}
        totalSlides={total}
        onBack={onBack}
        onSkip={onSkip}
        onNext={onFinish}
        onGoToSlide={onGoToSlide}
        isLast={true}
      />
    </div>
  );
}

// ── Main Onboarding Flow ─────────────────────────────────────────────────────
const TOTAL_FEATURE_SLIDES = 9;

export default function Onboarding({ onComplete }) {
  const { i18n } = useTranslation();
  const [slide, setSlide] = useState(0);
  const [selectedLang, setSelectedLang] = useState(i18n.language || 'en');
  const shellRef = useRef(null);

  // Automatically reset scroll position to the very top whenever slide changes
  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    if (shellRef.current) {
      shellRef.current.scrollTop = 0;
    }
    if (document.documentElement) document.documentElement.scrollTop = 0;
    if (document.body) document.body.scrollTop = 0;
  }, [slide]);

  // Touch Swipe Gesture Tracking for Mobile
  const touchStartX = useRef(0);
  const touchEndX = useRef(0);

  function handleTouchStart(e) {
    touchStartX.current = e.changedTouches[0].screenX;
  }

  function handleTouchEnd(e) {
    touchEndX.current = e.changedTouches[0].screenX;
    handleSwipe();
  }

  function handleSwipe() {
    const diff = touchStartX.current - touchEndX.current;
    if (Math.abs(diff) > 48) {
      if (diff > 0) {
        // Swiped Left -> Next
        handleNext();
      } else {
        // Swiped Right -> Back
        handleBack();
      }
    }
  }

  async function handleLangSelect(code) {
    setSelectedLang(code);
    const i18nCode = ['hi', 'pa', 'bn', 'ta', 'en'].includes(code) ? code : 'en';
    await i18n.changeLanguage(i18nCode);
    await setPreference('userLang', i18nCode);
  }

  function handleNext() {
    if (slide < TOTAL_FEATURE_SLIDES) {
      setSlide((s) => s + 1);
    } else {
      finish();
    }
  }

  function handleBack() {
    if (slide > 0) {
      setSlide((s) => s - 1);
    }
  }

  function handleGoToSlide(idx) {
    // idx is 0-indexed for feature slides (1 to 9)
    setSlide(idx + 1);
  }

  async function finish() {
    await setPreference('onboardingDone', true);
    if (onComplete) onComplete();
  }

  return (
    <div
      ref={shellRef}
      className="onboarding-shell"
      onTouchStart={slide > 0 ? handleTouchStart : undefined}
      onTouchEnd={slide > 0 ? handleTouchEnd : undefined}
      style={{
        flex: 1,
        minHeight: '100dvh',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: 'var(--surface)',
        maxWidth: '100%',
        width: '100%',
        margin: '0 auto',
        padding: '1.35rem 1rem 0.35rem',
        boxSizing: 'border-box',
        overflowX: 'hidden',
        overflowY: 'auto',
        userSelect: 'none',
      }}
    >
      {slide === 0 && (
        <LanguageSlide
          selected={selectedLang}
          onSelect={handleLangSelect}
          onAccept={handleNext}
          onSkip={finish}
        />
      )}
      {slide === 1 && (
        <CycleOverviewSlide
          onBack={handleBack}
          onSkip={finish}
          onNext={handleNext}
          onGoToSlide={handleGoToSlide}
          current={0}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
      {slide === 2 && (
        <DetectSlide
          onBack={handleBack}
          onSkip={finish}
          onNext={handleNext}
          onGoToSlide={handleGoToSlide}
          current={1}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
      {slide === 3 && (
        <PredictSlide
          onBack={handleBack}
          onSkip={finish}
          onNext={handleNext}
          onGoToSlide={handleGoToSlide}
          current={2}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
      {slide === 4 && (
        <PreventSlide
          onBack={handleBack}
          onSkip={finish}
          onNext={handleNext}
          onGoToSlide={handleGoToSlide}
          current={3}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
      {slide === 5 && (
        <OptimizeSlide
          onBack={handleBack}
          onSkip={finish}
          onNext={handleNext}
          onGoToSlide={handleGoToSlide}
          current={4}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
      {slide === 6 && (
        <RecoverSlide
          onBack={handleBack}
          onSkip={finish}
          onNext={handleNext}
          onGoToSlide={handleGoToSlide}
          current={5}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
      {slide === 7 && (
        <ReuseSlide
          onBack={handleBack}
          onSkip={finish}
          onNext={handleNext}
          onGoToSlide={handleGoToSlide}
          current={6}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
      {slide === 8 && (
        <MeasureSlide
          onBack={handleBack}
          onSkip={finish}
          onNext={handleNext}
          onGoToSlide={handleGoToSlide}
          current={7}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
      {slide === 9 && (
        <OfflineVoiceSlide
          onBack={handleBack}
          onSkip={finish}
          onFinish={finish}
          onGoToSlide={handleGoToSlide}
          current={8}
          total={TOTAL_FEATURE_SLIDES}
        />
      )}
    </div>
  );
}
