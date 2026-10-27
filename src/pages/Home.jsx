import { useEffect, useState, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { getCachedRiskScores, getPreference, getRecentPredictions } from '../db/indexedDB'
import Icon from '../components/Icon'
import { PRESENTATION_RISK_SCORES } from '../services/presentationData'

const BAND_ORDER = { low: 0, moderate: 1, high: 2, critical: 3 };

// The 7 Farm Cycle Stages positioned in between 7 directional connecting arrows (cx: 210, cy: 210, R: 136)
export const CIRCULARITY_STEPS = [
  {
    id: 'detect',
    label: 'DETECT',
    stepNumber: 1,
    path: '/risk-score',
    color: '#15803d',
    iconName: 'sensor',
    title: 'Hardware & Weather Sensing',
    desc: 'Hardware sensor telemetry detects environmental disease risk possibilities.',
    cx: 210,
    cy: 74,
    arrowPath: 'M 236.84 88.94 A 124 124 0 0 1 276.63 105.42 L 272.86 111.32 L 298.32 106.58 L 293.28 79.27 L 289.52 85.18 A 148 148 0 0 0 242.03 65.51 Z',
  },
  {
    id: 'predict',
    label: 'PREDICT',
    stepNumber: 2,
    path: '/camera',
    color: '#0284c7',
    iconName: 'camera',
    title: 'Visual AI Diagnosis',
    desc: 'Capture leaf photo to confirm symptoms diagnosed by CNN model.',
    cx: 316.33,
    cy: 125.21,
    arrowPath: 'M 321.38 155.51 A 124 124 0 0 1 333.30 196.89 L 326.34 197.63 L 345.92 214.58 L 364.13 193.61 L 357.17 194.35 A 148 148 0 0 0 342.94 144.96 Z',
  },
  {
    id: 'prevent',
    label: 'PREVENT',
    stepNumber: 3,
    path: '/prevention',
    color: '#4f46e5',
    iconName: 'shield',
    title: 'Field Sanitation & Habits',
    desc: 'Agronomic hygiene, seed treatment, and pathogen barrier practices.',
    cx: 342.59,
    cy: 240.27,
    arrowPath: 'M 322.05 263.11 A 124 124 0 0 1 297.13 298.23 L 292.21 293.25 L 291.16 319.13 L 318.91 320.29 L 313.99 315.31 A 148 148 0 0 0 343.74 273.39 Z',
  },
  {
    id: 'optimize',
    label: 'OPTIMIZE',
    stepNumber: 4,
    path: '/result',
    color: '#0d9488',
    iconName: 'sprout',
    title: 'Low-Input Bio-Remedies',
    desc: 'Pseudomonas bio-fungicides & balanced nitrogen application.',
    cx: 269,
    cy: 332.54,
    arrowPath: 'M 238.34 330.72 A 124 124 0 0 1 195.34 333.13 L 196.17 326.18 L 175.28 341.49 L 191.67 363.91 L 192.50 356.96 A 148 148 0 0 0 243.82 354.08 Z',
  },
  {
    id: 'recover',
    label: 'RECOVER',
    stepNumber: 5,
    path: '/recover',
    color: '#d97706',
    iconName: 'wheat',
    title: 'Residue Biomass Recovery',
    desc: 'Quantify harvest stubble, paddy straw & crop biomass tonnage.',
    cx: 151,
    cy: 332.54,
    arrowPath: 'M 133.30 307.43 A 124 124 0 0 1 104.60 275.32 L 110.55 271.64 L 85.56 264.86 L 78.25 291.66 L 84.20 287.97 A 148 148 0 0 0 118.46 326.29 Z',
  },
  {
    id: 'reuse',
    label: 'REUSE',
    stepNumber: 6,
    path: '/reuse',
    color: '#ea580c',
    iconName: 'reuse',
    title: 'Compost & Biochar Reuse',
    desc: 'Pusa Decomposer heat sanitization (>55°C) & pyrolysis.',
    cx: 77.41,
    cy: 240.27,
    arrowPath: 'M 86.00 210.78 A 124 124 0 0 1 93.21 168.32 L 99.81 170.68 L 89.52 146.91 L 64.02 157.90 L 70.61 160.26 A 148 148 0 0 0 62.00 210.93 Z',
  },
  {
    id: 'measure',
    label: 'MEASURE',
    stepNumber: 7,
    path: '/measure',
    color: '#059669',
    iconName: 'gauge',
    title: 'Nutrient Credits & FCI',
    desc: 'Farm Circularity Index score & soil N-P-K credit ledger.',
    cx: 103.67,
    cy: 125.21,
    arrowPath: 'M 132.08 113.54 A 124 124 0 0 1 169.77 92.71 L 172.04 99.33 L 184.21 76.47 L 159.72 63.38 L 161.99 70.00 A 148 148 0 0 0 117.00 94.87 Z',
  },
];

function Home() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [topRisk, setTopRisk] = useState(null);
  const [hasRiskData, setHasRiskData] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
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
    if (s.id === 'detect' || s.path === '/risk-score') {
      try { sessionStorage.removeItem('cg_dismissed_detect_modal'); } catch {}
    }
    expandTimerRef.current = setTimeout(() => {
      navigate(s.path);
    }, 280);
  };

  const handleCenterClick = () => {
    if (expandingNode) return;
    setExpandingNode('center');
    try { sessionStorage.removeItem('cg_dismissed_detect_modal'); } catch {}
    expandTimerRef.current = setTimeout(() => {
      navigate('/risk-score');
    }, 280);
  };

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const presentationMode = (await getPreference('presentationMode')) === true;
      try {
        const scans = await getRecentPredictions(10);
        if (!cancelled && scans) {
          const validScans = scans.filter((s) => presentationMode || (s.source !== 'presentation' && !s.clientId?.startsWith('presentation')));
          setLatestScan(validScans[0] || null);
        }
      } catch {
        // non-blocking
      }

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

      const validScores = (riskScores || []).filter(
        (r) => presentationMode || (r.source !== 'presentation' && r.source !== 'baseline')
      );
      if (validScores.length > 0) {
        setHasRiskData(true);
        const worst = validScores.reduce((a, b) =>
          (BAND_ORDER[b.band] ?? 0) > (BAND_ORDER[a.band] ?? 0) ? b : a
        );
        setTopRisk(worst);
      } else {
        setHasRiskData(false);
        setTopRisk(null);
      }
    }

    load();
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

  const stageLabels = {
    detect: t('stage_detect_label', { defaultValue: 'DETECT' }),
    predict: t('stage_predict_label', { defaultValue: 'PREDICT' }),
    prevent: t('stage_prevent_label', { defaultValue: 'PREVENT' }),
    optimize: t('stage_optimize_label', { defaultValue: 'OPTIMIZE' }),
    recover: t('stage_recover_label', { defaultValue: 'RECOVER' }),
    reuse: t('stage_reuse_label', { defaultValue: 'REUSE' }),
    measure: t('stage_measure_label', { defaultValue: 'MEASURE' }),
  };

  return (
    <div className="page page-enter">
      {/* 2. CIRCULARITY LOOP INFOGRAPHIC (INSPIRED BY REFERENCE 3-ARROW RECYCLE CYCLE) */}
      <div className="circularity-loop-card">
        {/* Interactive SVG Circularity Wheel */}
        <div className="loop-svg-container">
          <svg
            viewBox="38 38 344 344"
            width="100%"
            height="auto"
            style={{ overflow: 'visible', userSelect: 'none', WebkitUserSelect: 'none' }}
          >
            <defs>
              <linearGradient id="arrowGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#224235" />
                <stop offset="100%" stopColor="#375a4b" />
              </linearGradient>

              <filter id="arrowShadow" x="-20%" y="-20%" width="140%" height="140%">
                <feDropShadow dx="0" dy="3.5" stdDeviation="3.5" floodColor="#0d2419" floodOpacity="0.25" />
              </filter>
              <filter id="nodeDropShadow" x="-30%" y="-30%" width="160%" height="160%">
                <feDropShadow dx="0" dy="3.5" stdDeviation="3.5" floodColor="#000000" floodOpacity="0.25" />
              </filter>
            </defs>

            {/* Background Subtle Track Guide Ring */}
            <circle
              cx="210"
              cy="210"
              r="136"
              fill="none"
              stroke="rgba(22, 101, 52, 0.08)"
              strokeWidth="32"
            />

            {/* 7 Curved Directional Arrows Positioned in Between the Stages (inspired by reference image) */}
            {CIRCULARITY_STEPS.map((s) => (
              <path
                key={`arrow-${s.id}`}
                d={s.arrowPath}
                fill="url(#arrowGrad)"
                filter="url(#arrowShadow)"
                className="loop-sector-arrow"
                aria-hidden="true"
              />
            ))}

            {/* Center Farm Cycle Agricultural Renewal Hub */}
            <g
              className="loop-center-hub"
              role="button"
              tabIndex={0}
              aria-label={t('start_farm_cycle_detect')}
              onClick={handleCenterClick}
              onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleCenterClick(); } }}
            >
              <circle cx="210" cy="210" r="45" fill="#ffffff" stroke="#86efac" strokeWidth="2.5" filter="url(#nodeDropShadow)" />
              <circle cx="210" cy="210" r="38" fill="#f0fdf4" stroke="#dcfce7" strokeWidth="1" />

              {/* Crisp Agricultural Farm Cycle Renewal Icon */}
              <g transform="translate(210, 194)">
                {/* Upper Clockwise Renewal Arrow */}
                <path
                  d="M -11,-2 A 12 12 0 0 1 10,-6"
                  fill="none"
                  stroke="#16a34a"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M 6,-9 L 11,-6 L 8,-1"
                  fill="none"
                  stroke="#16a34a"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Lower Clockwise Renewal Arrow */}
                <path
                  d="M 11,2 A 12 12 0 0 1 -10,6"
                  fill="none"
                  stroke="#16a34a"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                />
                <path
                  d="M -6,9 L -11,6 L -8,1"
                  fill="none"
                  stroke="#16a34a"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {/* Center Sprout / Seedling */}
                <path
                  d="M 0,5.5 C 0,2 0,-0.5 0,-3.5 M 0,-0.5 C -3.5,-0.5 -5,-3 -3.5,-5.5 C -1,-5.5 0,-3 0,-0.5 M 0,-2 C 3.5,-2 5,-4.5 3.5,-7 C 1,-7 0,-4.5 0,-2"
                  fill="none"
                  stroke="#15803d"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </g>

              <text x="210" y="223" textAnchor="middle" fontSize="7.6" fontWeight="900" fill="#1e362d" letterSpacing="0.06em">
                {t('farm_cycle_wheel')}
              </text>
              <text x="210" y="234" textAnchor="middle" fontSize="6.8" fontWeight="800" fill="#15803d">
                {t('start_detect_btn')}
              </text>
            </g>

            {/* 7 Farm Cycle Symmetrical Nodes with Crisp Accurate Icons and Labels */}
            {CIRCULARITY_STEPS.map((s, idx) => {
              const isExpanding = expandingNode === s.id;
              const stageLabel = stageLabels[s.id] || s.label;
              return (
                <g
                  key={s.id}
                  className={`loop-node-group ${isExpanding ? 'is-expanding' : ''}`}
                  transform={`translate(${s.cx}, ${s.cy})`}
                  role="button"
                  tabIndex={0}
                  aria-label={t(`stage_${s.id}_title`, { defaultValue: s.title })}
                  onClick={() => handleNodeClick(s)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleNodeClick(s); } }}
                >
                  {isExpanding && (
                    <circle
                      cx="0"
                      cy="0"
                      r="32"
                      fill="none"
                      stroke={s.color}
                      strokeWidth="3.5"
                      className="node-ripple-ring"
                    />
                  )}

                  <g
                    className="loop-node-inner"
                    transform={isExpanding ? 'scale(1.25)' : undefined}
                  >
                    {/* Crisp circular node badge with white ring */}
                    <circle
                      cx="0"
                      cy="0"
                      r={isExpanding ? 26 : 22}
                      fill={s.color}
                      stroke="#ffffff"
                      strokeWidth={isExpanding ? 3.4 : 2.5}
                      filter="url(#nodeDropShadow)"
                      className="node-main-circle"
                    />

                    {/* Step number badge at top-right */}
                    <g transform="translate(12, -12)">
                      <circle cx="0" cy="0" r="6" fill="#ffffff" stroke={s.color} strokeWidth="1.4" />
                      <text x="0" y="2.2" textAnchor="middle" fill={s.color} fontSize="5.8" fontWeight="900">
                        {idx + 1}
                      </text>
                    </g>

                    {/* Accurate razor-sharp vector icon centered */}
                    <g transform="translate(-8.5, -13)">
                      <Icon name={s.iconName} size={17} color="#ffffff" strokeWidth={2.4} />
                    </g>

                    {/* Sharp, highly legible uppercase label with adaptive sizing for Indic scripts */}
                    <text
                      x="0"
                      y={stageLabel.length > 7 ? '10.5' : '11'}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize={stageLabel.length > 7 ? '4.8' : stageLabel.length > 5 ? '5.4' : '6.2'}
                      fontWeight="800"
                      letterSpacing={stageLabel.length > 6 ? '0.01em' : '0.03em'}
                      textLength={stageLabel.length > 6 ? '34' : undefined}
                      lengthAdjust={stageLabel.length > 6 ? 'spacingAndGlyphs' : undefined}
                      style={{ pointerEvents: 'none', userSelect: 'none' }}
                    >
                      {stageLabel}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>
        </div>
      </div>

      {/* 3. DETECTION WORKFLOW CALLOUT: HARDWARE FIRST -> IMAGE CONFIRM SECOND */}
      <div
        className="card"
        style={{
          background: 'linear-gradient(135deg, #0d3822 0%, #174d32 100%)',
          color: '#ffffff',
          padding: '1rem 1.15rem',
          borderRadius: '18px',
          boxShadow: '0 4px 18px rgba(13, 56, 34, 0.28)',
          marginBottom: '1rem',
        }}
      >
        <h3 style={{ fontSize: '1.08rem', fontWeight: 800, margin: '0 0 0.35rem', color: '#ffffff' }}>
          {t('detection_pipeline_title')}
        </h3>
        <p style={{ fontSize: '0.86rem', color: '#d1fae5', lineHeight: 1.4, margin: '0 0 0.75rem' }}>
          {t('detection_pipeline_desc')}
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <button
            type="button"
            className="btn"
            onClick={() => navigate('/risk-score')}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.55rem',
              background: '#22c55e',
              color: '#064e1f',
              fontWeight: 800,
              fontSize: '0.94rem',
              padding: '0.72rem 1rem',
              minHeight: '46px',
              whiteSpace: 'nowrap',
              borderRadius: '12px',
              border: 'none',
              boxSizing: 'border-box',
              cursor: 'pointer',
            }}
          >
            <Icon name="sensor" size={18} /> {t('check_hardware_risk')}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => navigate('/camera')}
            style={{
              width: '100%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.55rem',
              background: 'rgba(255,255,255,0.15)',
              color: '#ffffff',
              border: '1.5px solid rgba(255,255,255,0.35)',
              fontWeight: 700,
              fontSize: '0.94rem',
              padding: '0.72rem 1rem',
              minHeight: '46px',
              whiteSpace: 'nowrap',
              borderRadius: '12px',
              boxSizing: 'border-box',
              cursor: 'pointer',
            }}
          >
            <Icon name="camera" size={18} /> {t('scan_leaf_photo')}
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
              {t('leaf_diagnosis_confirmed')}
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
          <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#451a03' }}>
            {t('residue_recovery_soil_credits')}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#78350f', marginTop: '0.15rem' }}>
            {t('residue_recovery_desc')}
          </div>
        </div>
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => navigate('/recover')}
          style={{ padding: '0.45rem 0.8rem', fontSize: '0.82rem', whiteSpace: 'nowrap', borderColor: '#b07449', color: '#b07449', fontWeight: 700 }}
        >
          {t('open_recover')}
        </button>
      </div>

    </div>
  );
}

export default Home;
