import { useEffect, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, Link } from 'react-router-dom'
import { getCachedRiskScores, getPreference, getRecentPredictions } from '../db/indexedDB'
import { speak } from '../services/voiceGuidance'
import Icon from '../components/Icon'
import { PRESENTATION_RISK_SCORES } from '../services/presentationData'

const BAND_ORDER = { low: 0, moderate: 1, high: 2, critical: 3 };

// The 7 Farm Cycle Elements distributed symmetrically around (cx: 190, cy: 190, R: 122)
export const CIRCULARITY_STEPS = [
  {
    id: 'detect',
    label: 'DETECT',
    path: '/risk-score',
    color: '#15803d',
    iconName: 'sensor',
    title: 'Hardware & Weather Sensing',
    desc: 'ESP32 IoT telemetry detects environmental disease risk possibilities.',
    cx: 190,
    cy: 68,
  },
  {
    id: 'predict',
    label: 'PREDICT',
    path: '/camera',
    color: '#0284c7',
    iconName: 'camera',
    title: 'Visual AI Diagnosis',
    desc: 'Capture leaf photo to confirm symptoms diagnosed by CNN model.',
    cx: 285,
    cy: 114,
  },
  {
    id: 'prevent',
    label: 'PREVENT',
    path: '/prevention',
    color: '#059669',
    iconName: 'shield',
    title: 'Field Sanitation & Habits',
    desc: 'Agronomic hygiene, seed treatment, and pathogen barrier practices.',
    cx: 309,
    cy: 217,
  },
  {
    id: 'optimize',
    label: 'OPTIMIZE',
    path: '/optimize',
    color: '#0d9488',
    iconName: 'sprout',
    title: 'Low-Input Bio-Remedies',
    desc: 'Pseudomonas bio-fungicides & balanced nitrogen application.',
    cx: 243,
    cy: 300,
  },
  {
    id: 'recover',
    label: 'RECOVER',
    path: '/recover',
    color: '#b07449',
    iconName: 'wheat',
    title: 'Residue Biomass Recovery',
    desc: 'Quantify harvest stubble, paddy straw & crop biomass tonnage.',
    cx: 137,
    cy: 300,
  },
  {
    id: 'reuse',
    label: 'REUSE',
    path: '/reuse',
    color: '#ea580c',
    iconName: 'recycle',
    title: 'Compost & Biochar Reuse',
    desc: 'Pusa Decomposer heat sanitization (>55°C) & pyrolysis.',
    cx: 71,
    cy: 217,
  },
  {
    id: 'measure',
    label: 'MEASURE',
    path: '/measure',
    color: '#2e4737',
    iconName: 'gauge',
    title: 'Nutrient Credits & FCI',
    desc: 'Farm Circularity Index score & soil N-P-K credit ledger.',
    cx: 95,
    cy: 114,
  },
];

function Home() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [topRisk, setTopRisk] = useState(null);
  const [hasRiskData, setHasRiskData] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [latestScan, setLatestScan] = useState(null);
  const [expandingNode, setExpandingNode] = useState(null);
  const expandTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (expandTimerRef.current) clearTimeout(expandTimerRef.current);
    };
  }, []);

  const handleNodeClick = (s) => {
    if (expandingNode) return;
    setExpandingNode(s.id);
    expandTimerRef.current = setTimeout(() => {
      navigate(s.path);
    }, 200);
  };

  const handleSectorClick = (sectorId, path) => {
    if (expandingNode) return;
    setExpandingNode(sectorId);
    expandTimerRef.current = setTimeout(() => {
      navigate(path);
    }, 200);
  };

  const handleCenterClick = () => {
    if (expandingNode) return;
    setExpandingNode('center');
    expandTimerRef.current = setTimeout(() => {
      navigate('/risk-score');
    }, 200);
  };

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const scans = await getRecentPredictions(1);
        if (!cancelled && scans && scans[0]) {
          setLatestScan(scans[0]);
        }
      } catch {
        // non-blocking
      }

      const presentationMode = await getPreference('presentationMode');
      if (cancelled) return;
      if (presentationMode) {
        const demoRisk = PRESENTATION_RISK_SCORES.reduce((worst, current) =>
          (BAND_ORDER[current.band] ?? 0) > (BAND_ORDER[worst.band] ?? 0) ? current : worst
        );
        setHasRiskData(true);
        setTopRisk(demoRisk);
        return;
      }

      const riskScores = await getCachedRiskScores();
      if (cancelled) return;

      if (riskScores.length > 0) {
        setHasRiskData(true);
        const worst = riskScores.reduce((a, b) =>
          (BAND_ORDER[b.band] ?? 0) > (BAND_ORDER[a.band] ?? 0) ? b : a
        );
        setTopRisk(worst);
      } else {
        setHasRiskData(false);
        setTopRisk(null);
      }
    }

    load();
    getPreference('voiceGuidance').then((enabled) => setVoiceEnabled(enabled === true));
    window.addEventListener('sensorDataUpdated', load);
    window.addEventListener('presentationModeChanged', load);
    return () => {
      cancelled = true;
      window.removeEventListener('sensorDataUpdated', load);
      window.removeEventListener('presentationModeChanged', load);
    };
  }, []);

  const bandClass = topRisk ? `level-${topRisk.band}` : 'level-low';
  const bandIcon = { low: 'check', moderate: 'eye', high: 'alert', critical: 'alert' }[topRisk?.band] || 'check';
  const title = !hasRiskData
    ? t('risk_data_unavailable', { defaultValue: 'Micro-climate risk check pending' })
    : BAND_ORDER[topRisk?.band] >= 2
      ? `${t(`disease_${topRisk.disease}`, { defaultValue: topRisk.disease })} — ${t(`risk_band_${topRisk.band}`, { defaultValue: topRisk.band })}`
      : t(`risk_band_${topRisk.band}`, { defaultValue: t('all_clear_title') });
  const explanation = !hasRiskData
    ? t('risk_data_unavailable_body', { defaultValue: 'Connect field sensor or fetch local weather forecast in Continuous Detection.' })
    : t(`risk_explanation_${topRisk.disease}`, { defaultValue: topRisk.explanation });

  function readRisk() {
    speak(`${title}. ${explanation}`, i18n.language);
  }

  return (
    <div className="page page-enter">
      {/* 2. CIRCULARITY LOOP INFOGRAPHIC (CLEAN 7-STAGE CLOSED-LOOP WHEEL) */}
      <div className="circularity-loop-card">
        {/* Interactive SVG Circularity Wheel */}
        <div className="loop-svg-container">
          <svg
            viewBox="0 0 380 380"
            width="100%"
            height="auto"
            style={{ overflow: 'visible', userSelect: 'none', WebkitUserSelect: 'none' }}
          >
            <defs>
              <linearGradient id="sweepTrack1" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#15803d" />
                <stop offset="50%" stopColor="#22c55e" />
                <stop offset="100%" stopColor="#0284c7" />
              </linearGradient>

              <linearGradient id="sweepTrack2" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#0284c7" />
                <stop offset="50%" stopColor="#0d9488" />
                <stop offset="100%" stopColor="#b07449" />
              </linearGradient>

              <linearGradient id="sweepTrack3" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#b07449" />
                <stop offset="50%" stopColor="#ea580c" />
                <stop offset="100%" stopColor="#16a34a" />
              </linearGradient>

              <filter id="nodeDropShadow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="3.5" stdDeviation="3.5" floodOpacity="0.22" />
              </filter>
            </defs>

            {/* Background Circular Ring Track */}
            <circle
              cx="190"
              cy="190"
              r="122"
              fill="none"
              stroke="rgba(255, 255, 255, 0.65)"
              strokeWidth="24"
            />

            {/* 3 Flowing Curved Ribbon Track Arrows (NO text stamped on arrows) */}
            {/* Sector 1: GROW & PROTECT */}
            <path
              d="M 102,108 A 122 122 0 0 1 278,108"
              fill="none"
              stroke="url(#sweepTrack1)"
              strokeWidth="16"
              strokeLinecap="round"
            />

            {/* Sector 2: OPTIMIZE & RECOVER */}
            <path
              d="M 288,124 A 122 122 0 0 1 148,296"
              fill="none"
              stroke="url(#sweepTrack2)"
              strokeWidth="16"
              strokeLinecap="round"
            />

            {/* Sector 3: REUSE & MEASURE */}
            <path
              d="M 126,290 A 122 122 0 0 1 85,124"
              fill="none"
              stroke="url(#sweepTrack3)"
              strokeWidth="16"
              strokeLinecap="round"
            />

            {/* Directional Flow Chevrons along the Track */}
            {[
              { x: 242, y: 76, rot: 52 },
              { x: 308, y: 165, rot: 102 },
              { x: 278, y: 265, rot: 148 },
              { x: 190, y: 312, rot: 180 },
              { x: 102, y: 265, rot: 212 },
              { x: 72, y: 165, rot: 258 },
              { x: 138, y: 76, rot: 308 },
            ].map((chev, idx) => (
              <polygon
                key={idx}
                points="-4,-3 5,0 -4,3"
                fill="#ffffff"
                filter="url(#nodeDropShadow)"
                transform={`translate(${chev.x}, ${chev.y}) rotate(${chev.rot})`}
              />
            ))}

            {/* Center Closed-Loop Recycling Hub */}
            <g
              className="loop-center-hub"
              role="button"
              tabIndex={0}
              aria-label="Start Farm Cycle at Detect"
              onClick={handleCenterClick}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCenterClick(); } }}
            >
              <circle cx="190" cy="190" r="44" fill="#ffffff" stroke="#93c5aa" strokeWidth="2.5" filter="url(#nodeDropShadow)" />
              <circle cx="190" cy="190" r="37" fill="#f0fdf4" stroke="#dcfce7" strokeWidth="1" />

              {/* Razor-sharp Universal 3-Arrow Recycling Symbol */}
              <g transform="translate(177, 163)">
                <Icon name="recycle" size={26} color="#15803d" strokeWidth={2.4} />
              </g>

              <text x="190" y="206" textAnchor="middle" fontSize="7.6" fontWeight="900" fill="#1e362d" letterSpacing="0.06em">
                FARM CYCLE
              </text>
              <text x="190" y="217" textAnchor="middle" fontSize="6.8" fontWeight="800" fill="#15803d">
                START DETECT →
              </text>
            </g>

            {/* 7 Farm Cycle Symmetrical Nodes with Crisp Accurate Icons */}
            {CIRCULARITY_STEPS.map((s) => {
              const isExpanding = expandingNode === s.id;
              return (
                <g
                  key={s.id}
                  className={`loop-node-group ${isExpanding ? 'is-expanding' : ''}`}
                  transform={`translate(${s.cx}, ${s.cy})`}
                  role="button"
                  tabIndex={0}
                  aria-label={s.title}
                  onClick={() => handleNodeClick(s)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleNodeClick(s); } }}
                >
                  {isExpanding && (
                    <circle
                      cx="0"
                      cy="0"
                      r="26"
                      fill="none"
                      stroke={s.color}
                      strokeWidth="3.5"
                      className="node-ripple-ring"
                    />
                  )}

                  <g
                    className={`loop-node-inner ${isExpanding ? 'is-expanding' : ''}`}
                    transform={isExpanding ? 'scale(1.18)' : undefined}
                  >
                    {/* Crisp circular node badge with white ring */}
                    <circle
                      cx="0"
                      cy="0"
                      r={isExpanding ? 27 : 24}
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth={isExpanding ? 3.2 : 2.5}
                      filter="url(#nodeDropShadow)"
                      className="node-main-circle"
                    />

                    {/* Accurate razor-sharp vector icon centered */}
                    <g transform="translate(-9, -15)">
                      <Icon name={s.iconName} size={18} color="#ffffff" strokeWidth={2.4} />
                    </g>

                    {/* Sharp, highly legible uppercase label */}
                    <text
                      x="0"
                      y="13"
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="6.8"
                      fontWeight="800"
                      letterSpacing="0.04em"
                      style={{ pointerEvents: 'none', userSelect: 'none' }}
                    >
                      {s.label}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>

        {/* 7-Step Farm Cycle Sequential Pipeline Strip */}
        <div className="farm-cycle-pipeline">
          <div className="pipeline-header">
            <span>{t('continuous_cycle_pipeline', { defaultValue: 'Full Farm Cycle Sequence' })}</span>
            <span className="pipeline-hint">{t('click_stage_hint', { defaultValue: 'Click any stage to view' })}</span>
          </div>
          <div className="pipeline-strip">
            {CIRCULARITY_STEPS.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                className="pipeline-step-chip"
                onClick={() => handleNodeClick(s)}
                style={{ '--step-color': s.color }}
              >
                <span className="step-chip-num">{idx + 1}</span>
                <Icon name={s.iconName} size={13} />
                <span className="step-chip-label">{s.label}</span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 3. DETECTION WORKFLOW CALLOUT: HARDWARE FIRST -> IMAGE CONFIRM SECOND */}
      <div
        className="card"
        style={{
          background: 'linear-gradient(135deg, #0d3822 0%, #174d32 100%)',
          color: '#ffffff',
          padding: '1.15rem',
          borderRadius: '16px',
          boxShadow: '0 4px 16px rgba(13, 56, 34, 0.25)',
          marginBottom: '1rem',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.4rem' }}>
          <span style={{ background: 'rgba(255,255,255,0.2)', padding: '0.2rem 0.55rem', borderRadius: '12px', fontSize: '0.72rem', fontWeight: 800, letterSpacing: '0.05em' }}>
            CONTINUOUS DETECTION WORKFLOW
          </span>
        </div>
        <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0.2rem 0 0.35rem', color: '#ffffff' }}>
          Hardware Telemetry ➔ Leaf Photo Confirmation
        </h3>
        <p style={{ fontSize: '0.84rem', color: '#d1fae5', lineHeight: 1.4, margin: '0 0 0.85rem' }}>
          Environmental conditions (humidity, leaf moisture, temperature) create risk possibilities first. The AI vision model then confirms the exact leaf diagnosis.
        </p>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            type="button"
            className="btn"
            onClick={() => navigate('/risk-score')}
            style={{
              flex: 1,
              background: '#22c55e',
              color: '#064e1f',
              fontWeight: 800,
              fontSize: '0.86rem',
              padding: '0.65rem 0.5rem',
            }}
          >
            <Icon name="sensor" size={17} /> Check Hardware Risk
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/camera')}
            style={{
              flex: 1,
              background: 'rgba(255,255,255,0.15)',
              color: '#ffffff',
              border: '1px solid rgba(255,255,255,0.3)',
              fontWeight: 700,
              fontSize: '0.86rem',
              padding: '0.65rem 0.5rem',
            }}
          >
            <Icon name="camera" size={17} /> Scan Leaf Photo
          </button>
        </div>
      </div>

      {/* 4. LIVE RISK STATUS BANNER */}
      <div className={`alert-banner ${bandClass}`} style={{ marginBottom: '1rem' }}>
        <Icon name={bandIcon} className="alert-icon" size={22} />
        <div style={{ flex: 1 }}>
          <div className="alert-title">{title}</div>
          <div className="alert-body">{detailsOpen ? explanation : t('risk_expand_hint')}</div>
          <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', marginTop: '0.45rem' }}>
            <button
              className="text-button"
              type="button"
              onClick={() => setDetailsOpen((open) => !open)}
            >
              {detailsOpen ? t('risk_show_less') : t('risk_show_more')}
            </button>
          </div>
        </div>
      </div>

      {/* 5. LATEST DIAGNOSIS SUMMARY (IF ANY) */}
      {latestScan?.diseaseLabel && (
        <div
          className="card"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.8rem',
            padding: '0.85rem 1rem',
            marginBottom: '1rem',
            background: 'var(--surface)',
            border: '1px solid var(--border)',
          }}
        >
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#507682', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
              Leaf Diagnosis Confirmed
            </div>
            <div style={{ fontWeight: 800, fontSize: '0.98rem', color: 'var(--ink)', marginTop: '0.15rem' }}>
              {t(`disease_${latestScan.diseaseLabel}`, { defaultValue: latestScan.diseaseLabel })}
              {latestScan.confidence ? ` (${latestScan.confidence}%)` : ''}
            </div>
          </div>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => navigate('/result')}
            style={{ padding: '0.4rem 0.75rem', fontSize: '0.82rem', whiteSpace: 'nowrap' }}
          >
            {t('prevention_steps', { defaultValue: 'View Plan' })} →
          </button>
        </div>
      )}

      {/* 6. POST-HARVEST VALORIZATION SHORTCUT */}
      <div
        className="card"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.9rem 1rem',
          background: 'linear-gradient(135deg, #fef7ee 0%, #fff 100%)',
          border: '1px solid #f3d4b7',
        }}
      >
        <div>
          <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#b07449', textTransform: 'uppercase' }}>
            Downstream Circularity
          </div>
          <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#451a03', marginTop: '0.15rem' }}>
            Crop Residue Recovery & Soil Credits
          </div>
          <div style={{ fontSize: '0.78rem', color: '#78350f', marginTop: '0.15rem' }}>
            Calculate stubble tonnage, compost pathogen sanitization & FCI.
          </div>
        </div>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => navigate('/recover')}
          style={{ padding: '0.45rem 0.8rem', fontSize: '0.82rem', whiteSpace: 'nowrap', borderColor: '#b07449', color: '#b07449', fontWeight: 700 }}
        >
          Open Recover →
        </button>
      </div>

    </div>
  );
}

export default Home;
