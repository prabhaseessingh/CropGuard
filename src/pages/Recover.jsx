import { useEffect, useState, useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon';
import {
  CROP_AGRONOMIC_PROFILES,
  calculateRecoverAll,
  IPCC_F_PERM_100YR,
} from '../services/residueCalculator';
import {
  saveResidueLog,
  getAllResidueLogs,
  deleteResidueLog,
  getPreference,
} from '../db/indexedDB';
import { api } from '../services/api';

export default function Recover() {
  const { t } = useTranslation();

  // Input states
  const [selectedCrop, setSelectedCrop] = useState('rice');
  const [calcMode, setCalcMode] = useState('acreage'); // 'acreage' or 'direct'
  const [areaUnit, setAreaUnit] = useState('acres'); // 'acres' or 'hectares'
  const [acreage, setAcreage] = useState(2.0);
  const [yieldPerArea, setYieldPerArea] = useState(1.8);
  const [directProduction, setDirectProduction] = useState(5.0);

  // Advanced overrides
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [customRpr, setCustomRpr] = useState('');
  const [customMoisture, setCustomMoisture] = useState('');
  const [customCollectable, setCustomCollectable] = useState('');

  // Disease status
  const [diseasePresent, setDiseasePresent] = useState(false);
  const [selectedDisease, setSelectedDisease] = useState('');

  // UI tabs & modals
  const [activeStream, setActiveStream] = useState('compost'); // 'compost' | 'mulch' | 'biochar'
  const [showSourcesModal, setShowSourcesModal] = useState(false);
  const [savedLogs, setSavedLogs] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');

  // Farm info
  const [farmId, setFarmId] = useState('default');

  // Load defaults and saved logs
  useEffect(() => {
    getPreference('farmId').then((id) => {
      if (id) setFarmId(id);
    });
    loadSavedLogs();
  }, []);

  async function loadSavedLogs() {
    const logs = await getAllResidueLogs();
    setSavedLogs(logs);
  }

  function handleSelectCrop(key) {
    setSelectedCrop(key);
    const profile = CROP_AGRONOMIC_PROFILES[key] || CROP_AGRONOMIC_PROFILES.rice;
    setYieldPerArea(areaUnit === 'acres' ? profile.typicalYieldTonnesAcre : profile.typicalYieldTonnesHa);
    setCustomRpr('');
    setCustomMoisture('');
    setCustomCollectable('');
  }

  function handleAreaUnitChange(newUnit) {
    setAreaUnit(newUnit);
    const profile = CROP_AGRONOMIC_PROFILES[selectedCrop] || CROP_AGRONOMIC_PROFILES.rice;
    setYieldPerArea(newUnit === 'acres' ? profile.typicalYieldTonnesAcre : profile.typicalYieldTonnesHa);
  }

  // Compute live calculation
  const calculationResult = useMemo(() => {
    const profile = CROP_AGRONOMIC_PROFILES[selectedCrop] || CROP_AGRONOMIC_PROFILES.rice;
    const rprVal = customRpr ? parseFloat(customRpr) : profile.defaultRpr;
    const moistureVal = customMoisture ? parseFloat(customMoisture) / 100 : profile.defaultMoisture;
    const collectableVal = customCollectable ? parseFloat(customCollectable) / 100 : profile.defaultCollectable;

    return calculateRecoverAll({
      crop: selectedCrop,
      acreage: calcMode === 'acreage' ? acreage : undefined,
      yieldPerArea: calcMode === 'acreage' ? yieldPerArea : undefined,
      areaUnit,
      directProductionTonnes: calcMode === 'direct' ? directProduction : undefined,
      customRpr: rprVal,
      customMoisture: moistureVal,
      customCollectable: collectableVal,
      diseasePresent,
      diseaseName: selectedDisease || (diseasePresent ? 'Foliar Infection' : ''),
    });
  }, [
    selectedCrop,
    calcMode,
    acreage,
    yieldPerArea,
    areaUnit,
    directProduction,
    customRpr,
    customMoisture,
    customCollectable,
    diseasePresent,
    selectedDisease,
  ]);

  const { biomass, composting, mulching, biochar, summary } = calculationResult;

  // Handle Save Batch
  async function handleSaveBatch() {
    setIsSaving(true);
    setSaveSuccessMsg('');
    const profile = CROP_AGRONOMIC_PROFILES[selectedCrop];

    const logRecord = {
      farmId,
      crop: selectedCrop,
      cropName: profile.name,
      residueType: profile.residueName,
      quantity: biomass.suitableCleanDryTonnes,
      unit: 'tonnes_dry',
      freshQuantity: biomass.suitableCleanFreshTonnes,
      disposal: activeStream,
      date: new Date().toISOString(),
      diseasePresent,
      diseaseName: selectedDisease,
      calculationData: {
        biomass,
        composting,
        mulching,
        biochar,
        summary,
      },
    };

    try {
      await saveResidueLog(logRecord);
      // Try optional cloud sync if online
      if (navigator.onLine) {
        try {
          await api('/residue/calculate/', {
            method: 'POST',
            body: JSON.stringify({
              crop: selectedCrop,
              acreage: calcMode === 'acreage' ? acreage : undefined,
              yield_per_area: calcMode === 'acreage' ? yieldPerArea : undefined,
              area_unit: areaUnit,
              direct_production_tonnes: calcMode === 'direct' ? directProduction : undefined,
              disease_present: diseasePresent,
              disease_name: selectedDisease,
            }),
          });
        } catch {
          // Cloud sync failed or offline; local record is safely preserved
        }
      }
      setSaveSuccessMsg(t('recover_save_success', { defaultValue: 'Residue batch recorded successfully!' }));
      await loadSavedLogs();
    } catch {
      setSaveSuccessMsg(t('recover_save_failed', { defaultValue: 'Could not record residue batch.' }));
    } finally {
      setIsSaving(false);
      setTimeout(() => setSaveSuccessMsg(''), 4000);
    }
  }

  async function handleDeleteLog(clientId) {
    await deleteResidueLog(clientId);
    await loadSavedLogs();
  }

  return (
    <div className="page page-enter recover-page">
      {/* Header */}
      <div className="prevention-hero" style={{ background: 'linear-gradient(135deg, #1b3d1d 0%, #2c5e2e 100%)' }}>
        <div className="prevention-kicker">
          <Icon name="recover" size={17} /> {t('recover_kicker', { defaultValue: 'CIRCULAR RESOURCE RECOVERY' })}
        </div>
        <h1>{t('recover_title', { defaultValue: 'Crop Residue Calculator' })}</h1>
        <p>
          {t(
            'recover_subtitle',
            { defaultValue: 'Quantify agricultural waste tonnage and model recovery values across composting, mulching, and biochar.' }
          )}
        </p>
      </div>

      {/* Main Parameters Card */}
      <div className="card" style={{ padding: '1.2rem' }}>
        <div className="card-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{t('crop_selection', { defaultValue: '1. SELECT CROP & PARAMETERS' })}</span>
          <button
            type="button"
            className="text-button"
            style={{ fontSize: '0.78rem' }}
            onClick={() => setShowSourcesModal(true)}
          >
            <Icon name="info" size={15} /> {t('view_sources', { defaultValue: 'Scientific Sources' })}
          </button>
        </div>

        {/* Crop Selector Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.45rem', marginTop: '0.5rem' }}>
          {Object.entries(CROP_AGRONOMIC_PROFILES).map(([key, profile]) => {
            const isSelected = selectedCrop === key;
            return (
              <button
                key={key}
                type="button"
                className={`btn btn-secondary ${isSelected ? 'is-active-crop' : ''}`}
                style={{
                  padding: '0.6rem 0.3rem',
                  fontSize: '0.85rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.15rem',
                  border: isSelected ? '2px solid var(--vine)' : '1px solid var(--border)',
                  background: isSelected ? 'var(--vine-soft)' : 'var(--surface)',
                  color: isSelected ? 'var(--vine-deep)' : 'var(--ink)',
                  fontWeight: isSelected ? '700' : '500',
                  borderRadius: '10px',
                }}
                onClick={() => handleSelectCrop(key)}
              >
                <span>{profile.name}</span>
                <small style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>{profile.residueName.split(' ')[0]}</small>
              </button>
            );
          })}
        </div>

        {/* Calculation Mode Toggle */}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
          <button
            type="button"
            className={`btn ${calcMode === 'acreage' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1, padding: '0.55rem', fontSize: '0.85rem' }}
            onClick={() => setCalcMode('acreage')}
          >
            {t('mode_acreage', { defaultValue: 'Acreage & Yield' })}
          </button>
          <button
            type="button"
            className={`btn ${calcMode === 'direct' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1, padding: '0.55rem', fontSize: '0.85rem' }}
            onClick={() => setCalcMode('direct')}
          >
            {t('mode_direct', { defaultValue: 'Direct Production' })}
          </button>
        </div>

        {/* Input Fields based on Mode */}
        {calcMode === 'acreage' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem', marginTop: '0.9rem' }}>
            <div>
              <label style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--ink-muted)', display: 'block', marginBottom: '0.25rem' }}>
                {t('area', { defaultValue: 'Area' })} ({areaUnit === 'acres' ? t('acres', { defaultValue: 'Acres' }) : t('hectares', { defaultValue: 'Hectares' })})
              </label>
              <div style={{ display: 'flex', gap: '0.3rem' }}>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={acreage}
                  onChange={(e) => setAcreage(Math.max(0.1, parseFloat(e.target.value) || 0.1))}
                  style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.95rem' }}
                />
                <select
                  value={areaUnit}
                  onChange={(e) => handleAreaUnitChange(e.target.value)}
                  style={{ borderRadius: '8px', border: '1px solid var(--border)', padding: '0 0.3rem', fontSize: '0.75rem', fontWeight: '700' }}
                >
                  <option value="acres">ac</option>
                  <option value="hectares">ha</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--ink-muted)', display: 'block', marginBottom: '0.25rem' }}>
                {t('primary_yield', { defaultValue: 'Primary Yield' })} (t/{areaUnit === 'acres' ? 'ac' : 'ha'})
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={yieldPerArea}
                onChange={(e) => setYieldPerArea(Math.max(0.1, parseFloat(e.target.value) || 0.1))}
                style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.95rem' }}
              />
            </div>
          </div>
        ) : (
          <div style={{ marginTop: '0.9rem' }}>
            <label style={{ fontSize: '0.8rem', fontWeight: '700', color: 'var(--ink-muted)', display: 'block', marginBottom: '0.25rem' }}>
              {t('total_harvest_tonnes', { defaultValue: 'Total Primary Crop Harvested (Tonnes)' })}
            </label>
            <input
              type="number"
              step="0.5"
              min="0.5"
              value={directProduction}
              onChange={(e) => setDirectProduction(Math.max(0.1, parseFloat(e.target.value) || 0.1))}
              style={{ width: '100%', padding: '0.55rem', borderRadius: '8px', border: '1px solid var(--border)', fontSize: '0.95rem' }}
            />
          </div>
        )}

        {/* Disease / Pathogen Screening Integration */}
        <div style={{ marginTop: '1rem', padding: '0.8rem', background: diseasePresent ? 'var(--tomato-soft)' : 'var(--surface-alt)', borderRadius: '10px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={diseasePresent}
              onChange={(e) => setDiseasePresent(e.target.checked)}
              style={{ width: '18px', height: '18px', accentColor: 'var(--tomato)' }}
            />
            <span style={{ fontSize: '0.88rem', fontWeight: '700', color: diseasePresent ? 'var(--tomato)' : 'var(--ink)' }}>
              {t('disease_detected_toggle', { defaultValue: 'Crop showed disease symptoms (Blight / Spot / Rot)' })}
            </span>
          </label>

          {diseasePresent && (
            <div style={{ marginTop: '0.5rem', animation: 'guide-open 0.2s ease-out' }}>
              <p style={{ fontSize: '0.8rem', color: '#7a2415', lineHeight: '1.35', marginBottom: '0.4rem' }}>
                <Icon name="alert" size={14} />{' '}
                <strong>{t('pathogen_warning_title', { defaultValue: 'Agronomic Pathogen Rule:' })}</strong>{' '}
                {t('pathogen_warning_body', {
                  defaultValue: 'In-situ surface mulching carries pathogen inoculum to the next crop cycle. Mulching will be disqualified and biomass diverted to sanitized thermophilic composting (>=55°C) or thermal biochar (>450°C).'
                })}
              </p>
              <select
                value={selectedDisease}
                onChange={(e) => setSelectedDisease(e.target.value)}
                style={{ width: '100%', padding: '0.45rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.82rem' }}
              >
                <option value="">{t('select_disease_optional', { defaultValue: '-- Select Detected Disease --' })}</option>
                <option value="late_blight">Late Blight (Phytophthora infestans)</option>
                <option value="early_blight">Early Blight (Alternaria solani)</option>
                <option value="bacterial_spot">Bacterial Spot (Xanthomonas)</option>
                <option value="rice_blast">Rice Blast (Magnaporthe oryzae)</option>
                <option value="bacterial_leaf_blight">Bacterial Leaf Blight (Xanthomonas oryzae)</option>
              </select>
            </div>
          )}
        </div>

        {/* Advanced Assumptions Dropdown */}
        <div style={{ marginTop: '0.8rem' }}>
          <button
            type="button"
            className="text-button"
            style={{ fontSize: '0.78rem' }}
            onClick={() => setShowAdvanced(!showAdvanced)}
          >
            <Icon name="plus" size={14} className={showAdvanced ? 'rotate-45' : ''} />
            {showAdvanced ? t('hide_advanced', { defaultValue: 'Hide Advanced Factors' }) : t('show_advanced', { defaultValue: 'Adjust Agronomic Factors (RPR, Moisture, Baler %)' })}
          </button>

          {showAdvanced && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem', marginTop: '0.6rem', padding: '0.6rem', background: 'var(--surface-alt)', borderRadius: '8px' }}>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--ink-muted)' }}>RPR Ratio</label>
                <input
                  type="number"
                  step="0.05"
                  placeholder={String(CROP_AGRONOMIC_PROFILES[selectedCrop].defaultRpr)}
                  value={customRpr}
                  onChange={(e) => setCustomRpr(e.target.value)}
                  style={{ width: '100%', padding: '0.35rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.8rem' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--ink-muted)' }}>Moisture %</label>
                <input
                  type="number"
                  step="1"
                  min="5"
                  max="90"
                  placeholder={String(Math.round(CROP_AGRONOMIC_PROFILES[selectedCrop].defaultMoisture * 100))}
                  value={customMoisture}
                  onChange={(e) => setCustomMoisture(e.target.value)}
                  style={{ width: '100%', padding: '0.35rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.8rem' }}
                />
              </div>
              <div>
                <label style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--ink-muted)' }}>Collectable %</label>
                <input
                  type="number"
                  step="1"
                  min="20"
                  max="100"
                  placeholder={String(Math.round(CROP_AGRONOMIC_PROFILES[selectedCrop].defaultCollectable * 100))}
                  value={customCollectable}
                  onChange={(e) => setCustomCollectable(e.target.value)}
                  style={{ width: '100%', padding: '0.35rem', borderRadius: '6px', border: '1px solid var(--border)', fontSize: '0.8rem' }}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Biomass Estimation Tier Card */}
      <div className="card" style={{ padding: '1rem', borderLeft: '4px solid var(--vine)' }}>
        <div className="card-label">{t('biomass_estimation_tier', { defaultValue: '2. ESTIMATED RESIDUE TONNAGE' })}</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', textAlign: 'center', marginTop: '0.4rem' }}>
          <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '8px' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
              {t('gross_theoretical', { defaultValue: 'Gross Residue' })}
            </span>
            <strong style={{ fontSize: '1.2rem', color: 'var(--vine-deep)' }}>{biomass.grossResidueDryTonnes} t</strong>
            <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>({biomass.grossResidueFreshTonnes} t fresh)</small>
          </div>

          <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '8px' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
              {t('collectable_residue', { defaultValue: 'Collectable' })}
            </span>
            <strong style={{ fontSize: '1.2rem', color: 'var(--vine)' }}>{biomass.collectableDryTonnes} t</strong>
            <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>({biomass.collectableEfficiencyPct}% field baling)</small>
          </div>

          <div style={{ padding: '0.5rem', background: 'var(--leaf-soft)', borderRadius: '8px' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--vine-deep)', textTransform: 'uppercase', display: 'block', fontWeight: '800' }}>
              {t('suitable_biomass', { defaultValue: 'Suitable Clean' })}
            </span>
            <strong style={{ fontSize: '1.25rem', color: 'var(--vine-deep)' }}>{biomass.suitableCleanDryTonnes} t</strong>
            <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--vine)' }}>Dry Matter Base</small>
          </div>
        </div>
      </div>

      {/* Aggregate Circular Benefits Overview Bar */}
      <div
        className="card"
        style={{
          background: 'linear-gradient(135deg, #e4ecdd 0%, #eaf3e2 100%)',
          border: '1px solid #c2d6b7',
          padding: '1rem',
        }}
      >
        <div className="card-label" style={{ color: 'var(--vine-deep)' }}>
          {t('circular_economic_potential', { defaultValue: 'VALORIZATION VALUE POTENTIAL' })}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: '0.2rem' }}>
          <div>
            <span style={{ fontSize: '1.7rem', fontWeight: '800', color: 'var(--vine-deep)', fontFamily: 'var(--font-display)' }}>
              ₹{summary.totalEconomicValueInr.toLocaleString('en-IN')}
            </span>
            <span style={{ fontSize: '0.8rem', color: 'var(--ink-muted)', marginLeft: '0.4rem' }}>
              {t('combined_economic_value', { defaultValue: 'fertilizer savings + carbon credit' })}
            </span>
          </div>
          <span className="step-count" style={{ background: 'var(--vine)', color: '#fff' }}>
            {summary.totalCo2eClimateBenefitTonnes} t CO₂e Net
          </span>
        </div>
      </div>

      {/* Three Streams Navigation Tabs */}
      <div style={{ display: 'flex', gap: '0.4rem', marginBottom: '0.8rem' }}>
        <button
          type="button"
          className={`btn ${activeStream === 'compost' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '0.65rem 0.3rem', fontSize: '0.85rem', borderRadius: '10px' }}
          onClick={() => setActiveStream('compost')}
        >
          <Icon name="flask" size={17} /> {t('stream_composting', { defaultValue: 'Composting' })}
        </button>

        <button
          type="button"
          className={`btn ${activeStream === 'mulch' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '0.65rem 0.3rem', fontSize: '0.85rem', borderRadius: '10px' }}
          onClick={() => setActiveStream('mulch')}
        >
          <Icon name="droplets" size={17} /> {t('stream_mulching', { defaultValue: 'Mulching' })}
        </button>

        <button
          type="button"
          className={`btn ${activeStream === 'biochar' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '0.65rem 0.3rem', fontSize: '0.85rem', borderRadius: '10px' }}
          onClick={() => setActiveStream('biochar')}
        >
          <Icon name="flame" size={17} /> {t('stream_biochar', { defaultValue: 'Biochar' })}
        </button>
      </div>

      {/* Stream 1: Composting Details */}
      {activeStream === 'compost' && (
        <div className="card" style={{ padding: '1.2rem', animation: 'guide-open 0.2s ease-out' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <span className="eyebrow">{t('stream_1_title', { defaultValue: 'ORGANIC NUTRIENT RECOVERY' })}</span>
              <h2 style={{ fontSize: '1.3rem', marginTop: '0.15rem' }}>{t('compost_manure_credits', { defaultValue: 'Compost & Fertilizer Credits' })}</h2>
            </div>
            <span className="status-pill status-synced">
              <Icon name="check" size={14} /> ₹{composting.financialSavingsInr.toLocaleString('en-IN')} {t('saved', { defaultValue: 'Saved' })}
            </span>
          </div>

          <p style={{ fontSize: '0.88rem', color: 'var(--ink-muted)', marginTop: '0.4rem', lineHeight: '1.4' }}>
            {t('compost_desc', {
              defaultValue: 'Microbial decomposition (Pusa Decomposer) retains 50% dry matter into enriched humus, returning organic N-P-K to the soil profile.'
            })}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', margin: '0.9rem 0' }}>
            <div style={{ padding: '0.6rem', background: 'var(--surface-alt)', borderRadius: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                Finished Compost Yield
              </span>
              <strong style={{ fontSize: '1.15rem', color: 'var(--vine)' }}>{composting.finishedCompostMoistTonnes} Tonnes</strong>
              <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>at {composting.moisturePct}% moisture</small>
            </div>

            <div style={{ padding: '0.6rem', background: 'var(--leaf-soft)', borderRadius: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--vine-deep)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                Financial Savings (INR)
              </span>
              <strong style={{ fontSize: '1.25rem', color: 'var(--vine-deep)' }}>₹{composting.financialSavingsInr.toLocaleString('en-IN')}</strong>
              <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--vine)' }}>subsidized retail value</small>
            </div>
          </div>

          {/* Plant Available Nutrients */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
              Season 1 Plant-Available Nutrients (ICAR-IARI Mineralization):
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', textAlign: 'center' }}>
              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>Nitrogen (N)</span>
                <strong>{composting.nPlantAvailableKg} kg</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>({composting.nGrossKg} kg total)</small>
              </div>
              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>Phosphorus (P₂O₅)</span>
                <strong>{composting.p2o5PlantAvailableKg} kg</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>({composting.p2o5GrossKg} kg total)</small>
              </div>
              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>Potassium (K₂O)</span>
                <strong>{composting.k2oPlantAvailableKg} kg</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>({composting.k2oGrossKg} kg total)</small>
              </div>
            </div>
          </div>

          {/* Commercial Fertilizer Bags Equivalent */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
              Commercial Fertilizer Substitution Equivalent:
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', textAlign: 'center' }}>
              <div style={{ padding: '0.4rem', border: '1px solid var(--border)', borderRadius: '6px' }}>
                <strong style={{ fontSize: '1rem', color: 'var(--vine)' }}>{composting.equivalentUreaBags45kg}</strong>
                <span style={{ fontSize: '0.68rem', display: 'block', color: 'var(--ink-muted)' }}>Bags Urea (45kg)</span>
                <small style={{ fontSize: '0.68rem', color: 'var(--ink)' }}>₹{composting.financialSavingsBreakdown.ureaInr}</small>
              </div>
              <div style={{ padding: '0.4rem', border: '1px solid var(--border)', borderRadius: '6px' }}>
                <strong style={{ fontSize: '1rem', color: 'var(--vine)' }}>{composting.equivalentDapBags50kg}</strong>
                <span style={{ fontSize: '0.68rem', display: 'block', color: 'var(--ink-muted)' }}>Bags DAP (50kg)</span>
                <small style={{ fontSize: '0.68rem', color: 'var(--ink)' }}>₹{composting.financialSavingsBreakdown.dapInr}</small>
              </div>
              <div style={{ padding: '0.4rem', border: '1px solid var(--border)', borderRadius: '6px' }}>
                <strong style={{ fontSize: '1rem', color: 'var(--vine)' }}>{composting.equivalentMopBags50kg}</strong>
                <span style={{ fontSize: '0.68rem', display: 'block', color: 'var(--ink-muted)' }}>Bags MOP (50kg)</span>
                <small style={{ fontSize: '0.68rem', color: 'var(--ink)' }}>₹{composting.financialSavingsBreakdown.mopInr}</small>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Stream 2: Mulching Details */}
      {activeStream === 'mulch' && (
        <div className="card" style={{ padding: '1.2rem', animation: 'guide-open 0.2s ease-out' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <span className="eyebrow">{t('stream_2_title', { defaultValue: 'SOIL MOISTURE CONSERVATION' })}</span>
              <h2 style={{ fontSize: '1.3rem', marginTop: '0.15rem' }}>{t('surface_mulching_water', { defaultValue: 'Mulch & Water Conservation' })}</h2>
            </div>
            {mulching.isSuitable ? (
              <span className="status-pill status-synced">
                <Icon name="droplets" size={14} /> {mulching.evaporationReductionPct}% Evap Cut
              </span>
            ) : (
              <span className="status-pill" style={{ background: 'var(--tomato-soft)', color: 'var(--tomato)' }}>
                <Icon name="alert" size={14} /> Prohibited
              </span>
            )}
          </div>

          {!mulching.isSuitable ? (
            <div className="quality-warning" style={{ marginTop: '0.8rem' }}>
              <strong>{t('mulch_prohibited_alert', { defaultValue: 'Pathogen Carryover Alert:' })}</strong>
              <p style={{ marginTop: '0.3rem', fontSize: '0.85rem' }}>{mulching.prohibitionReason}</p>
            </div>
          ) : (
            <>
              <p style={{ fontSize: '0.88rem', color: 'var(--ink-muted)', marginTop: '0.4rem', lineHeight: '1.4' }}>
                {t('mulch_desc', {
                  defaultValue: 'Retaining dry straw as surface mulch creates a physical thermal vapor barrier, dampening soil evaporation by 30-35% and suppressing weed transpiration.'
                })}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', margin: '0.9rem 0' }}>
                <div style={{ padding: '0.6rem', background: 'var(--surface-alt)', borderRadius: '8px' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                    Water Conserved
                  </span>
                  <strong style={{ fontSize: '1.2rem', color: '#1a5f7a' }}>
                    {(mulching.waterSavedLiters / 1000).toLocaleString('en-IN')} kL
                  </strong>
                  <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                    ({mulching.waterSavedM3.toLocaleString('en-IN')} m³ total)
                  </small>
                </div>

                <div style={{ padding: '0.6rem', background: 'var(--leaf-soft)', borderRadius: '8px' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--vine-deep)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                    Irrigation Cycles Avoided
                  </span>
                  <strong style={{ fontSize: '1.25rem', color: 'var(--vine-deep)' }}>
                    {mulching.irrigationRoundsAvoided} Rounds
                  </strong>
                  <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--vine)' }}>
                    saves electricity & pumping
                  </small>
                </div>
              </div>

              {/* Coverage and Weed Suppression Indicators */}
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', textAlign: 'center' }}>
                  <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>Soil Covered</span>
                    <strong>{mulching.soilCoverAcres} Acres</strong>
                    <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>({mulching.soilCoverHectares} ha)</small>
                  </div>

                  <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>Weed Suppression</span>
                    <strong>{mulching.weedSuppressionPct}%</strong>
                    <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>biomass reduction</small>
                  </div>

                  <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>Soil Temp Damp</span>
                    <strong>2.5 - 4.5°C</strong>
                    <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>cooling at noon</small>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Stream 3: Biochar Details */}
      {activeStream === 'biochar' && (
        <div className="card" style={{ padding: '1.2rem', animation: 'guide-open 0.2s ease-out' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <span className="eyebrow">{t('stream_3_title', { defaultValue: 'CARBON SEQUESTRATION & CDR' })}</span>
              <h2 style={{ fontSize: '1.3rem', marginTop: '0.15rem' }}>{t('biochar_carbon_credits', { defaultValue: 'Biochar & Carbon Removal' })}</h2>
            </div>
            <span className="status-pill status-synced">
              <Icon name="leaf" size={14} /> {biochar.netCo2eSequesteredTonnes} t CO₂e
            </span>
          </div>

          <p style={{ fontSize: '0.88rem', color: 'var(--ink-muted)', marginTop: '0.4rem', lineHeight: '1.4' }}>
            {t('biochar_desc', {
              defaultValue: 'Controlled slow pyrolysis converts raw residue into recalcitrant aromatic carbon persisting in mineral soil over 100 years, compliant with IPCC 2019 Refinement methodology.'
            })}
          </p>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', margin: '0.9rem 0' }}>
            <div style={{ padding: '0.6rem', background: 'var(--surface-alt)', borderRadius: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                Biochar Yield
              </span>
              <strong style={{ fontSize: '1.2rem', color: 'var(--vine)' }}>{biochar.biocharProducedTonnes} Tonnes</strong>
              <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>({biochar.biocharYieldPct}% dry mass yield)</small>
            </div>

            <div style={{ padding: '0.6rem', background: 'var(--turmeric-soft)', borderRadius: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: '#6b4a0f', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                Carbon Credit Value (VCM)
              </span>
              <strong style={{ fontSize: '1.25rem', color: '#6b4a0f' }}>₹{biochar.carbonCreditPotentialInr.toLocaleString('en-IN')}</strong>
              <small style={{ display: 'block', fontSize: '0.68rem', color: '#6b4a0f' }}>@ ₹1,800/tCO₂e (CORC)</small>
            </div>
          </div>

          {/* IPCC 2019 Carbon Accounting Breakdown */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
              Carbon Accounting (IPCC 2019 Refinement, Vol 4, Ch 5, App 4):
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', textAlign: 'center' }}>
              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>Organic Carbon</span>
                <strong>{biochar.totalOrganicCarbonTonnes} t C</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>({biochar.carbonContentPct}% Corg)</small>
              </div>

              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>100-Yr Stable C</span>
                <strong>{biochar.durableCarbonStored100yrTonnes} t C</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>(F_perm = {IPCC_F_PERM_100YR})</small>
              </div>

              <div style={{ padding: '0.5rem', background: 'var(--leaf-soft)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--vine-deep)', display: 'block' }}>Net Sequestered</span>
                <strong style={{ color: 'var(--vine-deep)' }}>{biochar.netCo2eSequesteredTonnes} t CO₂e</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--vine)', display: 'block' }}>({biochar.co2ePerTonneBiochar} t/t biochar)</small>
              </div>
            </div>
          </div>

          {/* Avoided Open Burning Pollutants */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
              Avoided Stubble Burning Emissions (IARI Baseline):
            </span>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
              <span style={{ fontSize: '0.85rem' }}>🔥 <strong>{biochar.avoidedBurningEmissionsCo2eTonnes} t CO₂e</strong> avoided smoke GHG</span>
              <span style={{ fontSize: '0.85rem' }}>💨 <strong>{biochar.avoidedPm25SmokeKg} kg</strong> PM2.5 prevented</span>
            </div>
          </div>
        </div>
      )}

      {/* Action Button: Save Residue Batch */}
      <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        <button
          type="button"
          className="btn btn-primary"
          style={{ minHeight: '52px', fontSize: '1.05rem', fontWeight: '700' }}
          disabled={isSaving || biomass.suitableCleanDryTonnes <= 0}
          onClick={handleSaveBatch}
        >
          <Icon name="recycle" size={20} />{' '}
          {isSaving ? t('saving', { defaultValue: 'Recording Batch...' }) : t('record_batch_cta', { defaultValue: 'Record Residue Batch in Farm Ledger' })}
        </button>

        {saveSuccessMsg && (
          <p style={{ textAlign: 'center', fontSize: '0.9rem', color: 'var(--vine)', fontWeight: '700' }}>
            {saveSuccessMsg}
          </p>
        )}
      </div>

      {/* Historical Log Entries */}
      {savedLogs.length > 0 && (
        <div className="card" style={{ marginTop: '1.5rem', padding: '1.1rem' }}>
          <div className="card-label">{t('recorded_residue_ledger', { defaultValue: 'RECORDED RESIDUE BATCHES' })}</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.5rem' }}>
            {savedLogs.map((log) => {
              const summaryData = log.calculationData?.summary;
              const dateStr = log.date ? new Date(log.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
              return (
                <div
                  key={log.clientId}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    padding: '0.75rem',
                    background: 'var(--surface-alt)',
                    borderRadius: '8px',
                    border: '1px solid var(--border)',
                  }}
                >
                  <div>
                    <strong style={{ fontSize: '0.95rem' }}>{log.cropName || log.crop} ({log.quantity} t dry)</strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                      <span>Stream: {log.disposal}</span> • <span>{dateStr}</span>
                    </div>
                    {summaryData && (
                      <small style={{ fontSize: '0.72rem', color: 'var(--vine)', fontWeight: '700' }}>
                        Value: ₹{summaryData.totalEconomicValueInr?.toLocaleString('en-IN')} • {summaryData.totalCo2eClimateBenefitTonnes} t CO₂e
                      </small>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ minWidth: '36px', minHeight: '36px', borderRadius: '8px', color: 'var(--tomato)' }}
                    onClick={() => handleDeleteLog(log.clientId)}
                    aria-label="Delete entry"
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Scientific Sources & Assumptions Modal */}
      {showSourcesModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.6)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1rem',
            zIndex: 1000,
          }}
          onClick={() => setShowSourcesModal(false)}
        >
          <div
            className="card"
            style={{
              maxWidth: '440px',
              maxHeight: '85vh',
              overflowY: 'auto',
              background: 'var(--surface)',
              padding: '1.4rem',
              borderRadius: '16px',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem' }}>
              <h2 style={{ fontSize: '1.25rem' }}>Scientific Sources & Methodology</h2>
              <button
                type="button"
                className="btn-icon"
                style={{ minWidth: '32px', minHeight: '32px', borderRadius: '50%' }}
                onClick={() => setShowSourcesModal(false)}
              >
                ✕
              </button>
            </div>

            <div style={{ fontSize: '0.84rem', lineHeight: '1.48', color: 'var(--ink)' }}>
              <p style={{ marginBottom: '0.6rem' }}>
                Every conversion parameter in CropGuard Recover is derived from peer-reviewed literature and national research institutions:
              </p>

              <h4 style={{ color: 'var(--vine)', marginTop: '0.7rem' }}>1. Biomass & RPR Baselines:</h4>
              <p style={{ color: 'var(--ink-muted)' }}>
                • <strong>Paddy Straw RPR (1.50):</strong> MNRE National Biomass Resource Assessment (2018); Hiloidhari et al. (Renewable & Sustainable Energy Reviews, 2014).<br />
                • <strong>Tomato Vines RPR (0.35 fresh / 0.088 dry):</strong> CBI Market Intelligence (2021); FAO Agro-waste bulletins; MDPI Agronomy (2020).<br />
                • <strong>Wheat Bhusa (1.30):</strong> ICAR-IARI (Pathak et al., 2010).
              </p>

              <h4 style={{ color: 'var(--vine)', marginTop: '0.7rem' }}>2. Composting & Nutrient Credits:</h4>
              <p style={{ color: 'var(--ink-muted)' }}>
                • <strong>Pusa Decomposer:</strong> ICAR-IARI (2021) technology documentation.<br />
                • <strong>Nutrient Recovery (N: 1.5%, P₂O₅: 0.8%, K₂O: 1.8%):</strong> ICAR-NRRI & IARI residue compost analyses.<br />
                • <strong>Season-1 Plant Availability:</strong> N: 30%, P: 50%, K: 80% mineralization factors per Singh et al. (2018).
              </p>

              <h4 style={{ color: 'var(--vine)', marginTop: '0.7rem' }}>3. Mulching & Water Retention:</h4>
              <p style={{ color: 'var(--ink-muted)' }}>
                • <strong>Evaporation Cut & Water Savings (65 mm / 650,000 L/ha):</strong> Punjab Agricultural University (PAU) trials (Prihar et al., 1996; Jalota & Arora, 2002; Sidhu et al., 2015).
              </p>

              <h4 style={{ color: 'var(--vine)', marginTop: '0.7rem' }}>4. Biochar Carbon Sequestration:</h4>
              <p style={{ color: 'var(--ink-muted)' }}>
                • <strong>IPCC 2019 Refinement (Vol 4, Ch 5, App 4):</strong> Default 100-year carbon permanence factor F_perm = 0.80 for slow pyrolysis &ge; 450°C with H/C &lt; 0.40.<br />
                • <strong>Avoided Stubble Burning Emissions (1.565 t CO₂e/t):</strong> IARI combustion emissions inventories (Pathak et al., 2012; Jain et al., 2014).
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '1.1rem' }}
              onClick={() => setShowSourcesModal(false)}
            >
              Close Sources
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
