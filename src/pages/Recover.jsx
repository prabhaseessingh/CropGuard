import { useEffect, useState, useMemo, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Icon from '../components/Icon';
import {
  CROP_AGRONOMIC_PROFILES,
  calculateRecoverAll,
  IPCC_F_PERM_100YR,
} from '../services/residueCalculator';
import {
  saveResidueLogWithNutrientCredits,
  getResidueLogsByFarm,
  deleteResidueLog,
  getPreference,
  getOrCreateActiveFarm,
  getNutrientLedgerByFarm,
  applyNutrientCredits,
  deleteNutrientLedgerEntry,
  clearNutrientLedgerByFarm,
} from '../db/indexedDB';
import { api } from '../services/api';
import { calculateFarmCircularityIndex, getAvailableNutrientCredits } from '../services/circularity';

export default function Recover() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const stepParam = searchParams.get('step'); // 'recover' | 'reuse' | 'measure'

  // Route-based active section ('recover', 'reuse', or 'measure')
  const activeSection = useMemo(() => {
    if (location.pathname === '/reuse' || stepParam === 'reuse') return 'reuse';
    if (location.pathname === '/measure' || stepParam === 'measure') return 'measure';
    return 'recover';
  }, [location.pathname, stepParam]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [activeSection]);

  const stepRecoverRef = useRef(null);
  const stepReuseRef = useRef(null);
  const stepMeasureRef = useRef(null);
  const userClearedHistoryRef = useRef(false);
  const locale = {
    en: 'en-IN',
    hi: 'hi-IN',
    pa: 'pa-IN',
    bn: 'bn-IN',
    ta: 'ta-IN',
  }[i18n.resolvedLanguage?.split('-')[0]] || 'en-IN';
  const formatNumber = (value, options = {}) => new Intl.NumberFormat(locale, options).format(value ?? 0);
  const formatDate = (value) => new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(value));
  const formatCropName = (crop) => t(`crop_${crop}`, {
    defaultValue: CROP_AGRONOMIC_PROFILES[crop]?.name || crop,
  });
  const formatStreamName = (stream) => t({
    compost: 'stream_composting',
    mulch: 'stream_mulching',
    biochar: 'stream_biochar',
  }[stream] || stream, { defaultValue: stream });

  // Input states with sessionStorage persistence
  const [selectedCrop, setSelectedCrop] = useState(() => sessionStorage.getItem('cg_crop') || 'rice');
  const [calcMode, setCalcMode] = useState(() => sessionStorage.getItem('cg_calcMode') || 'acreage');
  const [areaUnit, setAreaUnit] = useState(() => sessionStorage.getItem('cg_areaUnit') || 'acres');
  const [acreage, setAcreage] = useState(() => Number(sessionStorage.getItem('cg_acreage')) || 2.0);
  const [yieldPerArea, setYieldPerArea] = useState(() => Number(sessionStorage.getItem('cg_yield')) || 1.8);
  const [directProduction, setDirectProduction] = useState(() => Number(sessionStorage.getItem('cg_direct')) || 5.0);

  useEffect(() => {
    sessionStorage.setItem('cg_crop', selectedCrop);
    sessionStorage.setItem('cg_calcMode', calcMode);
    sessionStorage.setItem('cg_areaUnit', areaUnit);
    sessionStorage.setItem('cg_acreage', String(acreage));
    sessionStorage.setItem('cg_yield', String(yieldPerArea));
    sessionStorage.setItem('cg_direct', String(directProduction));
  }, [selectedCrop, calcMode, areaUnit, acreage, yieldPerArea, directProduction]);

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
  const [ledgerEntries, setLedgerEntries] = useState([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState('');
  const [ledgerError, setLedgerError] = useState('');
  const [cycleCrop, setCycleCrop] = useState('rice');
  const [requiredInputs, setRequiredInputs] = useState({ n: '', p2o5: '', k2o: '' });
  const [isApplyingCredits, setIsApplyingCredits] = useState(false);

  // Farm info
  const [farmId, setFarmId] = useState('default');

  // Load the active farm and its offline ledger.
  useEffect(() => {
    let cancelled = false;
    async function initFarm() {
      try {
        const id = await getOrCreateActiveFarm();
        if (!cancelled && id) setFarmId(id);
      } catch {
        const id = (await getPreference('activeFarmId')) || (await getPreference('farmId')) || 'default';
        if (!cancelled && id) setFarmId(id);
      }
    }
    initFarm();
    return () => { cancelled = true; };
  }, []);

  const loadFarmData = useCallback(async () => {
    try {
      const isPresentation = (await getPreference('presentationMode')) === true;
      const [logs, ledger] = await Promise.all([
        getResidueLogsByFarm(farmId),
        getNutrientLedgerByFarm(farmId),
      ]);
      const validLogs = (logs || []).filter((l) => isPresentation || l.source !== 'presentation');
      const validLedger = (ledger || []).filter((l) => isPresentation || l.source !== 'presentation');
      setSavedLogs(validLogs);
      setLedgerEntries(validLedger);
      setLedgerError('');
    } catch {
      setLedgerError(t('recover_ledger_load_failed', { defaultValue: 'Could not load the farm nutrient ledger.' }));
    }
  }, [farmId, t]);

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const isPresentation = (await getPreference('presentationMode')) === true;
        const [logs, ledger] = await Promise.all([
          getResidueLogsByFarm(farmId),
          getNutrientLedgerByFarm(farmId),
        ]);
        if (cancelled) return;
        const validLogs = (logs || []).filter((l) => isPresentation || l.source !== 'presentation');
        const validLedger = (ledger || []).filter((l) => isPresentation || l.source !== 'presentation');
        setSavedLogs(validLogs);
        setLedgerEntries(validLedger);
        setLedgerError('');
      } catch {
        if (!cancelled) {
          setLedgerError(t('recover_ledger_load_failed', { defaultValue: 'Could not load the farm nutrient ledger.' }));
        }
      }
    }
    load();
    const handlePresentationChange = () => { load(); };
    window.addEventListener('presentationModeChanged', handlePresentationChange);
    return () => {
      cancelled = true;
      window.removeEventListener('presentationModeChanged', handlePresentationChange);
    };
  }, [farmId, t]);

  useEffect(() => {
    if (stepParam === 'recover' && stepRecoverRef.current) {
      stepRecoverRef.current.scrollIntoView({ behavior: 'smooth' });
    } else if (stepParam === 'reuse' && stepReuseRef.current) {
      stepReuseRef.current.scrollIntoView({ behavior: 'smooth' });
    } else if (stepParam === 'measure' && stepMeasureRef.current) {
      stepMeasureRef.current.scrollIntoView({ behavior: 'smooth' });
    }
  }, [stepParam]);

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
  const availableCredits = useMemo(
    () => getAvailableNutrientCredits(ledgerEntries),
    [ledgerEntries],
  );
  const circularity = useMemo(
    () => calculateFarmCircularityIndex(savedLogs, ledgerEntries),
    [savedLogs, ledgerEntries],
  );
  const plannedRequirements = useMemo(
    () => Object.fromEntries(
      Object.entries(requiredInputs).map(([key, value]) => {
        const amount = Number.parseFloat(value);
        return [key, Number.isFinite(amount) && amount > 0 ? amount : 0];
      }),
    ),
    [requiredInputs],
  );
  const inputPlanPreview = useMemo(() => {
    const applied = Object.fromEntries(
      Object.keys(plannedRequirements).map((key) => [
        key,
        Math.min(plannedRequirements[key], availableCredits.totals[key]),
      ]),
    );
    return {
      applied,
      remaining: Object.fromEntries(
        Object.keys(plannedRequirements).map((key) => [key, plannedRequirements[key] - applied[key]]),
      ),
    };
  }, [plannedRequirements, availableCredits]);

  // Handle Save Batch
  async function handleSaveBatchInternal(silent = false) {
    if (biomass.suitableCleanDryTonnes <= 0) return null;
    setIsSaving(true);
    if (!silent) setSaveSuccessMsg('');
    const profile = CROP_AGRONOMIC_PROFILES[selectedCrop] || CROP_AGRONOMIC_PROFILES.rice;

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
      const nutrientCredits = {
        n: composting.nPlantAvailableKg,
        p2o5: composting.p2o5PlantAvailableKg,
        k2o: composting.k2oPlantAvailableKg,
      };
      const saved = await saveResidueLogWithNutrientCredits(logRecord, nutrientCredits);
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
      await loadFarmData();
      if (!silent) {
        setSaveSuccessMsg(t('recover_save_success', { defaultValue: 'Residue batch recorded successfully!' }));
      }
      return saved;
    } catch {
      if (!silent) {
        setSaveSuccessMsg(t('recover_save_failed', { defaultValue: 'Could not record residue batch.' }));
      }
      return null;
    } finally {
      setIsSaving(false);
      if (!silent) {
        setTimeout(() => setSaveSuccessMsg(''), 4000);
      }
    }
  }

  async function handleSaveBatch() {
    return handleSaveBatchInternal(false);
  }

  // Auto-record active calculation if entering MEASURE with empty ledger (only if user hasn't explicitly cleared history)
  useEffect(() => {
    if (userClearedHistoryRef.current) return;
    if (sessionStorage.getItem('cg_history_cleared') === 'true') return;
    if (activeSection === 'measure' && farmId && savedLogs.length === 0 && !isSaving && biomass.suitableCleanDryTonnes > 0) {
      handleSaveBatchInternal(true);
    }
  }, [activeSection, farmId, savedLogs.length, isSaving, biomass.suitableCleanDryTonnes]);

  async function handleDeleteLog(clientId) {
    userClearedHistoryRef.current = true;
    setSavedLogs((current) => current.filter((l) => l.clientId !== clientId));
    await deleteResidueLog(clientId);
    await loadFarmData();
  }

  async function handleDeleteLedgerEntry(clientId) {
    userClearedHistoryRef.current = true;
    setLedgerEntries((current) => current.filter((e) => e.clientId !== clientId));
    await deleteNutrientLedgerEntry(clientId);
    await loadFarmData();
  }

  async function handleClearAllLedger() {
    userClearedHistoryRef.current = true;
    try {
      sessionStorage.setItem('cg_history_cleared', 'true');
    } catch {}
    setRequiredInputs({ n: '', p2o5: '', k2o: '' });
    setSavedLogs([]);
    setLedgerEntries([]);
    try {
      await clearNutrientLedgerByFarm(farmId);
      if (farmId !== 'default') {
        await clearNutrientLedgerByFarm('default');
      }
    } catch (e) {
      console.warn('Could not clear ledger:', e);
    }
    await loadFarmData();
  }

  async function handleApplyCredits() {
    setLedgerError('');
    setIsApplyingCredits(true);
    try {
      // User is applying credits, reset the explicit cleared flag
      userClearedHistoryRef.current = false;
      try {
        sessionStorage.removeItem('cg_history_cleared');
      } catch {}
      await applyNutrientCredits(farmId, cycleCrop, plannedRequirements);
      await loadFarmData();
    } catch (error) {
      setLedgerError(error.message || t('recover_plan_failed', { defaultValue: 'Could not save the next-cycle input plan.' }));
    } finally {
      setIsApplyingCredits(false);
    }
  }

  const handleProceedToMeasure = () => {
    navigate('/measure');
  };

  return (
    <div className="page page-enter recover-page">
      {/* 1. RECOVER VIEW */}
      {activeSection === 'recover' && (
        <>
          {/* Header */}
          <div className="prevention-hero">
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



          {/* Main Parameters Card - RECOVER */}
          <div ref={stepRecoverRef} className="card" style={{ padding: '1.2rem' }}>
        <div className="card-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>{t('crop_selection', { defaultValue: 'QUANTIFY RESIDUE TONNAGE (RECOVER)' })}</span>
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
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '0.45rem', marginTop: '0.5rem' }}>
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
                <span>{formatCropName(key)}</span>
                <small style={{ fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                  {t(`crop_residue_${key}`, { defaultValue: profile.residueName.split(' ')[0] })}
                </small>
              </button>
            );
          })}
        </div>

        {/* Calculation Mode Toggle */}
        <div style={{ display: 'flex', gap: '0.5rem', marginTop: '1rem' }}>
          <button
            type="button"
            className={`btn ${calcMode === 'acreage' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1, padding: '0.7rem 0.5rem', fontSize: '0.94rem', fontWeight: 700, borderRadius: '12px', minHeight: '44px' }}
            onClick={() => setCalcMode('acreage')}
          >
            {t('mode_acreage', { defaultValue: 'Acreage & Yield' })}
          </button>
          <button
            type="button"
            className={`btn ${calcMode === 'direct' ? 'btn-primary' : 'btn-secondary'}`}
            style={{ flex: 1, padding: '0.7rem 0.5rem', fontSize: '0.94rem', fontWeight: 700, borderRadius: '12px', minHeight: '44px' }}
            onClick={() => setCalcMode('direct')}
          >
            {t('mode_direct', { defaultValue: 'Direct Production' })}
          </button>
        </div>

        {/* Input Fields based on Mode */}
        {calcMode === 'acreage' ? (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem', marginTop: '0.95rem' }}>
            <div>
              <label style={{ fontSize: '0.84rem', fontWeight: '800', color: '#475569', display: 'block', marginBottom: '0.35rem' }}>
                {t('area', { defaultValue: 'Area' })} ({areaUnit === 'acres' ? t('acres', { defaultValue: 'Acres' }) : t('hectares', { defaultValue: 'Hectares' })})
              </label>
              <div style={{ display: 'flex', gap: '0.35rem' }}>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={acreage}
                  onChange={(e) => setAcreage(Math.max(0.1, parseFloat(e.target.value) || 0.1))}
                  style={{ width: '100%', padding: '0.65rem 0.75rem', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '1rem', minHeight: '44px', boxSizing: 'border-box' }}
                />
                <select
                  value={areaUnit}
                  onChange={(e) => handleAreaUnitChange(e.target.value)}
                  style={{ borderRadius: '10px', border: '1.5px solid #cbd5e1', padding: '0 0.5rem', fontSize: '0.84rem', fontWeight: '800', background: '#f8fafc', minHeight: '44px', cursor: 'pointer' }}
                >
                  <option value="acres">ac</option>
                  <option value="hectares">ha</option>
                </select>
              </div>
            </div>

            <div>
              <label style={{ fontSize: '0.84rem', fontWeight: '800', color: '#475569', display: 'block', marginBottom: '0.35rem' }}>
                {t('primary_yield', { defaultValue: 'Primary Yield' })} (t/{areaUnit === 'acres' ? 'ac' : 'ha'})
              </label>
              <input
                type="number"
                step="0.1"
                min="0.1"
                value={yieldPerArea}
                onChange={(e) => setYieldPerArea(Math.max(0.1, parseFloat(e.target.value) || 0.1))}
                style={{ width: '100%', padding: '0.65rem 0.75rem', borderRadius: '10px', border: '1.5px solid #cbd5e1', fontSize: '1rem', minHeight: '44px', boxSizing: 'border-box' }}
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
        <div style={{ marginTop: '1rem', padding: '0.8rem', background: diseasePresent ? 'var(--red-soft)' : 'var(--surface-alt)', borderRadius: '10px' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={diseasePresent}
              onChange={(e) => setDiseasePresent(e.target.checked)}
              style={{ width: '18px', height: '18px', accentColor: 'var(--red-status)' }}
            />
            <span style={{ fontSize: '0.88rem', fontWeight: '700', color: diseasePresent ? 'var(--red-status)' : 'var(--ink)' }}>
              {t('disease_detected_toggle', { defaultValue: 'Crop showed disease symptoms (Blight / Blast / Spot)' })}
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
                <option value="rice_blast">{t('disease_rice_blast', { defaultValue: 'Rice Blast (Magnaporthe oryzae)' })}</option>
                <option value="bacterial_leaf_blight">{t('disease_bacterial_leaf_blight', { defaultValue: 'Bacterial Leaf Blight (Xanthomonas oryzae)' })}</option>
                <option value="brown_spot">{t('disease_brown_spot', { defaultValue: 'Brown Spot (Bipolaris oryzae)' })}</option>
                <option value="sheath_blight">{t('disease_sheath_blight', { defaultValue: 'Sheath Blight (Rhizoctonia solani)' })}</option>
                <option value="rice_tungro">{t('disease_rice_tungro', { defaultValue: 'Rice Tungro Virus (RTSV/RTBV)' })}</option>
                <option value="rice_hispa">{t('disease_rice_hispa', { defaultValue: 'Rice Hispa (Dicladispa armigera)' })}</option>
                <option value="bacterial_leaf_streak">{t('disease_bacterial_leaf_streak', { defaultValue: 'Bacterial Leaf Streak' })}</option>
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
                <label style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--ink-muted)' }}>{t('rpr_ratio', { defaultValue: 'RPR Ratio' })}</label>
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
                <label style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--ink-muted)' }}>{t('moisture_pct', { defaultValue: 'Moisture %' })}</label>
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
                <label style={{ fontSize: '0.72rem', fontWeight: '700', color: 'var(--ink-muted)' }}>{t('collectable_pct', { defaultValue: 'Collectable %' })}</label>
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
            <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
              {t('fresh_tonnes_note', { value: formatNumber(biomass.grossResidueFreshTonnes) })}
            </small>
          </div>

          <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '8px' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
              {t('collectable_residue', { defaultValue: 'Collectable' })}
            </span>
            <strong style={{ fontSize: '1.2rem', color: 'var(--vine)' }}>{biomass.collectableDryTonnes} t</strong>
            <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
              {t('field_baling_note', { percentage: formatNumber(biomass.collectableEfficiencyPct) })}
            </small>
          </div>

          <div style={{ padding: '0.5rem', background: 'var(--leaf-soft)', borderRadius: '8px' }}>
            <span style={{ fontSize: '0.7rem', color: 'var(--vine-deep)', textTransform: 'uppercase', display: 'block', fontWeight: '800' }}>
              {t('suitable_biomass', { defaultValue: 'Suitable Clean' })}
            </span>
            <strong style={{ fontSize: '1.25rem', color: 'var(--vine-deep)' }}>{biomass.suitableCleanDryTonnes} t</strong>
            <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--vine)' }}>{t('dry_matter_base')}</small>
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
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.2rem' }}>
          <span style={{ fontSize: '1.75rem', fontWeight: '800', color: 'var(--vine-deep)', fontFamily: 'var(--font-display)', lineHeight: 1.1 }}>
            {formatNumber(summary.totalEconomicValueInr, { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}
          </span>
          <span className="step-count" style={{ background: 'var(--vine)', color: '#fff', flexShrink: 0 }}>
            {t('net_co2e_total', { value: formatNumber(summary.totalCo2eClimateBenefitTonnes) })}
          </span>
        </div>
        <div style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', marginTop: '0.35rem', whiteSpace: 'nowrap' }}>
          {t('combined_economic_value', { defaultValue: 'fertilizer savings + carbon credit' })}
        </div>
      </div>

      {/* Sequential Next Step Banner: RECOVER -> REUSE */}
      <div className="next-step-card" style={{ background: 'linear-gradient(135deg, #451a03 0%, #78350f 100%)', margin: '1rem 0' }}>
        <span className="next-step-badge" style={{ color: '#fed7aa' }}>
          {t('next_step_badge', { defaultValue: 'Next in Farm Cycle' })}
        </span>
        <div className="next-step-title">
          {t('next_to_reuse_title', { defaultValue: 'Valorize & Sanitize Stubble (REUSE)' })}
        </div>
        <div className="next-step-desc">
          {t('next_to_reuse_desc', { defaultValue: 'Select a valorization stream below: aerobic composting (>55°C heat sanitizes fungal spores), mulching, or biochar pyrolysis.' })}
        </div>
        <button
          type="button"
          className="next-step-btn"
          style={{ background: '#f97316', color: '#ffffff' }}
          onClick={() => navigate('/reuse')}
        >
          <Icon name="recycle" size={19} /> {t('proceed_to_step_6', { defaultValue: 'Proceed to Composting & Reuse →' })}
        </button>
      </div>
    </>
  )}

  {/* 2. REUSE VIEW */}
  {activeSection === 'reuse' && (
    <>
      {/* Back link to Recover */}
      <button
        type="button"
        className="text-button"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem', fontSize: '0.85rem' }}
        onClick={() => navigate('/recover')}
      >
        {t('back_to_recover', { defaultValue: '← Biomass Recovery (RECOVER)' })}
      </button>

      {/* Hero Banner for Reuse */}
      <div className="prevention-hero" style={{ marginBottom: '1rem' }}>
        <div className="prevention-kicker" style={{ color: '#ea580c' }}>
          <Icon name="recycle" size={17} /> {t('reuse_kicker', { defaultValue: 'VALORIZATION & PATHOGEN SANITIZATION' })}
        </div>
        <h1 style={{ fontSize: '1.65rem' }}>{t('reuse_title', { defaultValue: 'Valorize & Sanitize Stubble' })}</h1>
        <p style={{ fontSize: '0.9rem' }}>
          {t('reuse_subtitle', { defaultValue: 'Convert crop residues into high-value organic inputs. Aerobic thermophilic composting (>55°C) kills overwintering fungal spores, returning balanced N-P-K.' })}
        </p>
      </div>

      {/* Current Batch Biomass Pill */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0.65rem 0.9rem',
          background: 'var(--surface-alt)',
          border: '1px solid var(--border)',
          borderRadius: '10px',
          marginBottom: '1rem',
          fontSize: '0.84rem'
        }}
      >
        <span>
          <strong>{formatCropName(selectedCrop)}:</strong> {formatNumber(biomass?.suitableCleanDryTonnes ?? calculationResult?.suitableResidueCleanTonnes ?? 0)} {t('tonnes_unit')} {t('suitable_biomass', { defaultValue: 'clean biomass available' })}
        </span>
      </div>

      {/* Three Streams Navigation Tabs - STEP 6: REUSE */}
      <div ref={stepReuseRef} style={{ display: 'flex', gap: '0.5rem', marginBottom: '0.85rem' }}>
        <button
          type="button"
          className={`btn ${activeStream === 'compost' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '0.75rem 0.4rem', fontSize: '0.92rem', fontWeight: 700, borderRadius: '12px', minHeight: '44px' }}
          onClick={() => setActiveStream('compost')}
        >
          <Icon name="flask" size={17} /> {t('stream_composting', { defaultValue: 'Composting' })}
        </button>

        <button
          type="button"
          className={`btn ${activeStream === 'mulch' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '0.75rem 0.4rem', fontSize: '0.92rem', fontWeight: 700, borderRadius: '12px', minHeight: '44px' }}
          onClick={() => setActiveStream('mulch')}
        >
          <Icon name="droplets" size={17} /> {t('stream_mulching', { defaultValue: 'Mulching' })}
        </button>

        <button
          type="button"
          className={`btn ${activeStream === 'biochar' ? 'btn-primary' : 'btn-secondary'}`}
          style={{ flex: 1, padding: '0.75rem 0.4rem', fontSize: '0.92rem', fontWeight: 700, borderRadius: '12px', minHeight: '44px' }}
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
              <Icon name="check" size={14} /> {formatNumber(composting.financialSavingsInr, { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })} {t('saved', { defaultValue: 'Saved' })}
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
                {t('finished_compost_yield')}
              </span>
              <strong style={{ fontSize: '1.15rem', color: 'var(--vine)' }}>{formatNumber(composting.finishedCompostMoistTonnes)} {t('tonnes_unit')}</strong>
              <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                {t('at_moisture', { percentage: formatNumber(composting.moisturePct) })}
              </small>
            </div>

            <div style={{ padding: '0.6rem', background: 'var(--leaf-soft)', borderRadius: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: 'var(--vine-deep)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                {t('financial_savings_inr')}
              </span>
              <strong style={{ fontSize: '1.25rem', color: 'var(--vine-deep)' }}>{formatNumber(composting.financialSavingsInr, { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}</strong>
              <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--vine)' }}>{t('subsidized_retail_value')}</small>
            </div>
          </div>

          {/* Plant Available Nutrients */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
              {t('season_one_nutrients')}
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', textAlign: 'center' }}>
              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>{t('nutrient_n')}</span>
                <strong>{formatNumber(composting.nPlantAvailableKg)} kg</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>{t('nutrient_total', { value: formatNumber(composting.nGrossKg) })}</small>
              </div>
              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>{t('nutrient_p2o5')}</span>
                <strong>{formatNumber(composting.p2o5PlantAvailableKg)} kg</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>{t('nutrient_total', { value: formatNumber(composting.p2o5GrossKg) })}</small>
              </div>
              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>{t('nutrient_k2o')}</span>
                <strong>{formatNumber(composting.k2oPlantAvailableKg)} kg</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>{t('nutrient_total', { value: formatNumber(composting.k2oGrossKg) })}</small>
              </div>
            </div>
          </div>

          {/* Commercial Fertilizer Bags Equivalent */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
              {t('fertilizer_substitution_equivalent')}
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', textAlign: 'center' }}>
              <div style={{ padding: '0.4rem', border: '1px solid var(--border)', borderRadius: '6px' }}>
                <strong style={{ fontSize: '1rem', color: 'var(--vine)' }}>{composting.equivalentUreaBags45kg}</strong>
                <span style={{ fontSize: '0.68rem', display: 'block', color: 'var(--ink-muted)' }}>{t('fertilizer_bags_urea')}</span>
                <small style={{ fontSize: '0.68rem', color: 'var(--ink)' }}>₹{composting.financialSavingsBreakdown.ureaInr}</small>
              </div>
              <div style={{ padding: '0.4rem', border: '1px solid var(--border)', borderRadius: '6px' }}>
                <strong style={{ fontSize: '1rem', color: 'var(--vine)' }}>{composting.equivalentDapBags50kg}</strong>
                <span style={{ fontSize: '0.68rem', display: 'block', color: 'var(--ink-muted)' }}>{t('fertilizer_bags_dap')}</span>
                <small style={{ fontSize: '0.68rem', color: 'var(--ink)' }}>₹{composting.financialSavingsBreakdown.dapInr}</small>
              </div>
              <div style={{ padding: '0.4rem', border: '1px solid var(--border)', borderRadius: '6px' }}>
                <strong style={{ fontSize: '1rem', color: 'var(--vine)' }}>{composting.equivalentMopBags50kg}</strong>
                <span style={{ fontSize: '0.68rem', display: 'block', color: 'var(--ink-muted)' }}>{t('fertilizer_bags_mop')}</span>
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
                <Icon name="droplets" size={14} /> {t('evap_cut', { count: mulching.evaporationReductionPct })}
              </span>
            ) : (
              <span className="status-pill" style={{ background: 'var(--red-soft)', color: 'var(--red-status)' }}>
                <Icon name="alert" size={14} /> {t('prohibited')}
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
                    {t('water_conserved')}
                  </span>
                  <strong style={{ fontSize: '1.2rem', color: '#1a5f7a' }}>
                    {formatNumber(mulching.waterSavedLiters / 1000)} kL
                  </strong>
                  <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>
                    ({formatNumber(mulching.waterSavedM3)} m³ total)
                  </small>
                </div>

                <div style={{ padding: '0.6rem', background: 'var(--leaf-soft)', borderRadius: '8px' }}>
                  <span style={{ fontSize: '0.72rem', color: 'var(--vine-deep)', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                    {t('irrigation_cycles_avoided')}
                  </span>
                  <strong style={{ fontSize: '1.25rem', color: 'var(--vine-deep)' }}>
                    {mulching.irrigationRoundsAvoided} {t('rounds_unit')}
                  </strong>
                  <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--vine)' }}>
                    {t('saves_electricity_pumping')}
                  </small>
                </div>
              </div>

              {/* Coverage and Weed Suppression Indicators */}
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', textAlign: 'center' }}>
                  <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>{t('soil_covered', { defaultValue: 'Soil Covered' })}</span>
                    <strong>{mulching.soilCoverAcres} {t('acres_unit', { defaultValue: 'Acres' })}</strong>
                    <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>({mulching.soilCoverHectares} ha)</small>
                  </div>

                  <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>{t('weed_suppression', { defaultValue: 'Weed Suppression' })}</span>
                    <strong>{mulching.weedSuppressionPct}%</strong>
                    <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>{t('biomass_reduction', { defaultValue: 'biomass reduction' })}</small>
                  </div>

                  <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                    <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>{t('soil_temp_damp', { defaultValue: 'Soil Temp Damp' })}</span>
                    <strong>2.5 - 4.5°C</strong>
                    <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>{t('cooling_at_noon', { defaultValue: 'cooling at noon' })}</small>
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
                {t('biochar_yield_label')}
              </span>
              <strong style={{ fontSize: '1.2rem', color: 'var(--vine)' }}>{biochar.biocharProducedTonnes} {t('tonnes_unit', { defaultValue: 'Tonnes' })}</strong>
              <small style={{ display: 'block', fontSize: '0.68rem', color: 'var(--ink-muted)' }}>({biochar.biocharYieldPct}% {t('dry_mass_yield_unit')})</small>
            </div>

            <div style={{ padding: '0.6rem', background: 'var(--turmeric-soft)', borderRadius: '8px' }}>
              <span style={{ fontSize: '0.72rem', color: '#6b4a0f', textTransform: 'uppercase', display: 'block', fontWeight: '700' }}>
                {t('carbon_credit_value_vcm', { defaultValue: 'Carbon Credit Value (VCM)' })}
              </span>
              <strong style={{ fontSize: '1.25rem', color: '#6b4a0f' }}>{formatNumber(biochar.carbonCreditPotentialInr, { style: 'currency', currency: 'INR', maximumFractionDigits: 0 })}</strong>
              <small style={{ display: 'block', fontSize: '0.68rem', color: '#6b4a0f' }}>{t('corc_rate_label', { defaultValue: '@ ₹1,800/tCO₂e (CORC)' })}</small>
            </div>
          </div>

          {/* IPCC 2019 Carbon Accounting Breakdown */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
              {t('carbon_accounting_heading', { defaultValue: 'Carbon Accounting (IPCC 2019 Refinement, Vol 4, Ch 5, App 4):' })}
            </span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.4rem', textAlign: 'center' }}>
              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>{t('organic_carbon', { defaultValue: 'Organic Carbon' })}</span>
                <strong>{biochar.totalOrganicCarbonTonnes} t C</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>({biochar.carbonContentPct}% Corg)</small>
              </div>

              <div style={{ padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--ink-muted)', display: 'block' }}>{t('stable_carbon_100yr', { defaultValue: '100-Yr Stable C' })}</span>
                <strong>{biochar.durableCarbonStored100yrTonnes} t C</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--ink-muted)', display: 'block' }}>(F_perm = {IPCC_F_PERM_100YR})</small>
              </div>

              <div style={{ padding: '0.5rem', background: 'var(--leaf-soft)', borderRadius: '6px' }}>
                <span style={{ fontSize: '0.7rem', color: 'var(--vine-deep)', display: 'block' }}>{t('net_sequestered', { defaultValue: 'Net Sequestered' })}</span>
                <strong style={{ color: 'var(--vine-deep)' }}>{biochar.netCo2eSequesteredTonnes} t CO₂e</strong>
                <small style={{ fontSize: '0.65rem', color: 'var(--vine)', display: 'block' }}>({biochar.co2ePerTonneBiochar} t/t biochar)</small>
              </div>
            </div>
          </div>

          {/* Avoided Open Burning Pollutants */}
          <div style={{ borderTop: '1px solid var(--border)', paddingTop: '0.75rem', marginTop: '0.75rem' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: 'var(--ink-muted)', textTransform: 'uppercase', display: 'block', marginBottom: '0.4rem' }}>
              {t('avoided_burning_heading', { defaultValue: 'Avoided Stubble Burning Emissions (IARI Baseline):' })}
            </span>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.5rem', background: 'var(--surface-alt)', borderRadius: '6px' }}>
              <span style={{ fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Icon name="flame" size={14} color="#ea580c" />
                <span><strong>{biochar.avoidedBurningEmissionsCo2eTonnes} t CO₂e</strong> {t('avoided_smoke_ghg', { defaultValue: 'avoided smoke GHG' })}</span>
              </span>
              <span style={{ fontSize: '0.85rem', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                <Icon name="wind" size={14} color="#0284c7" />
                <span><strong>{biochar.avoidedPm25SmokeKg} kg</strong> {t('pm25_prevented', { defaultValue: 'PM2.5 prevented' })}</span>
              </span>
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
              const dateStr = log.date ? formatDate(log.date) : '';
              const cropName = formatCropName(log.crop);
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
                    <strong style={{ fontSize: '0.95rem' }}>
                      {t('residue_batch_title', {
                        crop: cropName,
                        quantity: formatNumber(log.quantity, { maximumFractionDigits: 2 }),
                        unit: t('unit_tonnes_dry'),
                      })}
                    </strong>
                    <div style={{ fontSize: '0.75rem', color: 'var(--ink-muted)' }}>
                      {t('residue_batch_stream_date', { stream: formatStreamName(log.disposal), date: dateStr })}
                    </div>
                    {summaryData && (
                      <small style={{ fontSize: '0.72rem', color: 'var(--vine)', fontWeight: '700' }}>
                        {t('residue_batch_value', {
                          value: formatNumber(summaryData.totalEconomicValueInr, { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }),
                          co2e: formatNumber(summaryData.totalCo2eClimateBenefitTonnes, { maximumFractionDigits: 2 }),
                        })}
                      </small>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    style={{ minWidth: '36px', minHeight: '36px', borderRadius: '8px', color: 'var(--red-status)' }}
                    onClick={() => handleDeleteLog(log.clientId)}
                    aria-label={t('delete_residue_entry')}
                  >
                    <Icon name="trash" size={16} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Sequential Next Step Banner: REUSE -> MEASURE */}
      <div className="next-step-card" style={{ background: 'linear-gradient(135deg, #2e1065 0%, #4c1d95 100%)', margin: '1rem 0' }}>
        <span className="next-step-badge" style={{ color: '#ddd6fe' }}>
          {t('next_step_badge', { defaultValue: 'Next in Farm Cycle' })}
        </span>
        <div className="next-step-title">
          {t('next_to_measure_title', { defaultValue: 'Measure Soil Credits & Circularity (MEASURE)' })}
        </div>
        <div className="next-step-desc">
          {t('next_to_measure_desc', { defaultValue: 'Review your Farm Circularity Index (FCI) score and apply recovered N-P-K nutrient credits to your next crop cycle.' })}
        </div>
        <button
          type="button"
          className="next-step-btn"
          style={{ background: '#a855f7', color: '#ffffff' }}
          onClick={handleProceedToMeasure}
        >
          <Icon name="gauge" size={19} /> {t('proceed_to_step_7', { defaultValue: 'View Nutrient Ledger & FCI →' })}
        </button>
      </div>
    </>
  )}

  {/* 3. MEASURE VIEW */}
  {activeSection === 'measure' && (
    <>
      {/* Back link to Reuse */}
      <button
        type="button"
        className="text-button"
        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem', fontSize: '0.85rem' }}
        onClick={() => navigate('/reuse')}
      >
        {t('back_to_reuse', { defaultValue: '← Valorization Streams (REUSE)' })}
      </button>

      <section ref={stepMeasureRef} className="card circularity-dashboard" aria-labelledby="circularity-heading">
        <div className="circularity-heading">
          <div>
            <span className="eyebrow">{t('fci_kicker', { defaultValue: 'FARM CIRCULARITY INDEX' })}</span>
            <h2 id="circularity-heading">{t('fci_dashboard_title', { defaultValue: 'Your circular performance' })}</h2>
            <p>{t('fci_dashboard_subtitle', { defaultValue: 'A running view of recovered materials, reused nutrients, water saved and durable carbon stored.' })}</p>
          </div>
          <div
            className="fci-gauge"
            style={{ '--fci-angle': `${circularity.score * 3.6}deg` }}
            role="img"
            aria-label={t('fci_score_label', { defaultValue: 'Farm Circularity Index score' }) + ` ${circularity.score} out of 100`}
          >
            <div><strong>{circularity.score}</strong><span>/100</span></div>
          </div>
        </div>

        <div className="fci-components">
          {[
            { key: 'materialRecovery', label: t('fci_material_recovery', { defaultValue: 'Material recovery' }) },
            { key: 'nutrientReuse', label: t('fci_nutrient_reuse', { defaultValue: 'Nutrient reuse' }) },
            { key: 'waterConservation', label: t('fci_water_conservation', { defaultValue: 'Water conservation' }) },
            { key: 'durableCarbon', label: t('fci_durable_carbon', { defaultValue: 'Durable carbon' }) },
          ].map((component) => (
            <div className="fci-component" key={component.key}>
              <div><span>{component.label}</span><strong>{circularity.scores[component.key]}%</strong></div>
              <div className="fci-track" aria-hidden="true">
                <span style={{ width: `${circularity.scores[component.key]}%` }} />
              </div>
            </div>
          ))}
        </div>

        <div className="fci-stat-grid">
          <div><strong>{formatNumber(circularity.totals.suitableDryTonnes, { maximumFractionDigits: 1 })} t</strong><span>{t('fci_residue_recovered', { defaultValue: 'Suitable residue recorded' })}</span></div>
          <div><strong>{formatNumber(Object.values(circularity.totals.nutrientsAppliedKg).reduce((sum, value) => sum + value, 0), { maximumFractionDigits: 1 })} kg</strong><span>{t('fci_nutrients_reused', { defaultValue: 'Nutrients reused' })}</span></div>
          <div><strong>{formatNumber(circularity.totals.waterSavedLiters, { maximumFractionDigits: 0 })} L</strong><span>{t('fci_water_saved', { defaultValue: 'Water saved via mulch' })}</span></div>
          <div><strong>{formatNumber(circularity.totals.durableCarbonTonnes, { maximumFractionDigits: 2 })} t</strong><span>{t('fci_durable_carbon_stored', { defaultValue: 'Durable CO₂e stored' })}</span></div>
        </div>

        <div className="nutrient-planner">
          <div className="circularity-subheading">
            <div>
              <span className="eyebrow">{t('nutrient_carryover_kicker', { defaultValue: 'HISTORICAL NUTRIENT LEDGER' })}</span>
              <h3>{t('next_cycle_plan_title', { defaultValue: 'Plan the next planting cycle' })}</h3>
            </div>
            <Icon name="recycle" size={23} />
          </div>
          <p className="nutrient-planner-copy">
            {t('next_cycle_plan_help', { defaultValue: 'Available first-season compost nutrients are carried forward and deducted from the nutrient inputs you enter below. Enter crop nutrient requirements in kg.' })}
          </p>

          <div className="input-plan-fields">
            <label>
              <span>{t('next_crop_label', { defaultValue: 'Next crop' })}</span>
              <select value={cycleCrop} onChange={(event) => setCycleCrop(event.target.value)}>
                {Object.keys(CROP_AGRONOMIC_PROFILES).map((key) => (
                  <option key={key} value={key}>{formatCropName(key)}</option>
                ))}
              </select>
            </label>
            {[
              { key: 'n', label: 'N', name: t('nitrogen_required', { defaultValue: 'Nitrogen (N) required' }) },
              { key: 'p2o5', label: 'P₂O₅', name: t('phosphorus_required', { defaultValue: 'Phosphorus (P₂O₅) required' }) },
              { key: 'k2o', label: 'K₂O', name: t('potassium_required', { defaultValue: 'Potassium (K₂O) required' }) },
            ].map((nutrient) => (
              <label key={nutrient.key}>
                <span>{nutrient.name} · {formatNumber(availableCredits.totals[nutrient.key], { maximumFractionDigits: 1 })} kg {t('available', { defaultValue: 'available' })}</span>
                <div className="input-plan-number">
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={requiredInputs[nutrient.key]}
                    onChange={(event) => setRequiredInputs((current) => ({ ...current, [nutrient.key]: event.target.value }))}
                    aria-label={nutrient.name}
                  />
                  <span>kg</span>
                </div>
              </label>
            ))}
          </div>

          <div className="input-plan-preview" aria-live="polite">
            {[
              { key: 'n', label: 'N' },
              { key: 'p2o5', label: 'P₂O₅' },
              { key: 'k2o', label: 'K₂O' },
            ].map((nutrient) => (
              <div key={nutrient.key}>
                <span>{nutrient.label}</span>
                <strong>{formatNumber(inputPlanPreview.remaining[nutrient.key], { maximumFractionDigits: 1 })} kg {t('inputs_remaining', { defaultValue: 'to source' })}</strong>
                <small>{formatNumber(inputPlanPreview.applied[nutrient.key], { maximumFractionDigits: 1 })} kg {t('credit_applied', { defaultValue: 'credit applied' })}</small>
              </div>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleApplyCredits}
            disabled={isApplyingCredits || !Object.values(plannedRequirements).some((value) => value > 0)}
          >
            {isApplyingCredits
              ? t('applying_credits', { defaultValue: 'Applying credits...' })
              : t('apply_credits_button', { defaultValue: 'Apply credits & save cycle plan' })}
          </button>
          {ledgerError && <p className="input-plan-error" role="alert">{ledgerError}</p>}
        </div>

        <div className="nutrient-ledger-history">
          <div className="circularity-subheading">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <h3>{t('nutrient_ledger_history', { defaultValue: 'Credit and input history' })}</h3>
              <span className="ledger-count-pill">{ledgerEntries.length}</span>
            </div>
            {ledgerEntries.length > 0 && (
              <button
                type="button"
                className="ledger-clear-all-btn"
                onClick={handleClearAllLedger}
              >
                <Icon name="trash" size={13} /> {t('clear_all_ledger', { defaultValue: 'Clear history' })}
              </button>
            )}
          </div>
          {ledgerEntries.length === 0 ? (
            <p className="ledger-empty">{t('nutrient_ledger_empty', { defaultValue: 'Record a recovered residue batch to add its plant-available nutrient credits here.' })}</p>
          ) : (
            <div className="ledger-entry-list">
              {ledgerEntries.slice(0, 10).map((entry) => {
                const entryDate = formatDate(entry.date);
                const isCredit = entry.type === 'credit';
                const remaining = isCredit
                  ? (availableCredits.byCredit.get(entry.clientId) || { n: 0, p2o5: 0, k2o: 0 })
                  : (entry.remainingInputsKg || { n: 0, p2o5: 0, k2o: 0 });
                const nutrients = isCredit
                  ? (entry.nutrientsKg || { n: 0, p2o5: 0, k2o: 0 })
                  : (entry.appliedNutrientsKg || { n: 0, p2o5: 0, k2o: 0 });

                return (
                  <div className={`ledger-card-item ${isCredit ? 'is-credit' : 'is-plan'}`} key={entry.clientId}>
                    <div className="ledger-card-header">
                      <div className="ledger-card-title-group">
                        <span className={`ledger-card-badge-icon ${isCredit ? 'credit' : 'plan'}`}>
                          <Icon name={isCredit ? 'plus' : 'check'} size={15} />
                        </span>
                        <div>
                          <strong className="ledger-card-title">
                            {isCredit
                              ? (entry.sourceCrop ? formatCropName(entry.sourceCrop) : t('residue_credit', { defaultValue: 'Residue nutrient credit' }))
                              : `${t('cycle_plan_for', { defaultValue: 'Next-cycle plan' })} · ${formatCropName(entry.crop)}`}
                          </strong>
                          <div className="ledger-card-meta-line">
                            <span className={`ledger-type-chip ${isCredit ? 'chip-credit' : 'chip-plan'}`}>
                              {isCredit ? t('credit_added', { defaultValue: 'Credit added' }) : t('credits_applied', { defaultValue: 'Credits applied' })}
                            </span>
                            <span className="ledger-dot-separator">•</span>
                            <span className="ledger-date-text">{entryDate}</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="ledger-item-delete-btn"
                        onClick={() => handleDeleteLedgerEntry(entry.clientId)}
                        aria-label={t('delete_entry', { defaultValue: 'Delete entry' })}
                        title={t('delete_entry', { defaultValue: 'Delete entry' })}
                      >
                        <Icon name="trash" size={14} />
                      </button>
                    </div>

                    <div className="ledger-card-body">
                      <div className="ledger-metrics-grid">
                        <div className="ledger-metric-pill metric-n">
                          <span className="metric-sym">N</span>
                          <span className="metric-val">{formatNumber(nutrients.n, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg</span>
                        </div>
                        <div className="ledger-metric-pill metric-p">
                          <span className="metric-sym">P₂O₅</span>
                          <span className="metric-val">{formatNumber(nutrients.p2o5, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg</span>
                        </div>
                        <div className="ledger-metric-pill metric-k">
                          <span className="metric-sym">K₂O</span>
                          <span className="metric-val">{formatNumber(nutrients.k2o, { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kg</span>
                        </div>
                      </div>

                      <div className={`ledger-summary-pill ${isCredit ? 'pill-available' : 'pill-source'}`}>
                        <span className="summary-pill-label">
                          {isCredit ? t('credit_balance', { defaultValue: 'Available' }) : t('inputs_remaining', { defaultValue: 'To source' })}:
                        </span>
                        <span className="summary-pill-nums">
                          N {formatNumber(remaining.n, { maximumFractionDigits: 1 })} · P {formatNumber(remaining.p2o5, { maximumFractionDigits: 1 })} · K {formatNumber(remaining.k2o, { maximumFractionDigits: 1 })} kg
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <p className="fci-method-note">
          {t('fci_method_note', { defaultValue: 'FCI is an indicative 0–100 farm score: material recovery 30%, nutrient reuse 40%, water conservation 15%, and durable carbon 15%. It reflects recorded estimates and ledger applications, not a certified sustainability rating.' })}
        </p>
      </section>

      {/* Final Farm Cycle Completion Banner: MEASURE -> DETECT */}
      <div className="next-step-card" style={{ background: 'linear-gradient(135deg, #0d3822 0%, #174d32 100%)', margin: '1.5rem 0' }}>
        <span className="next-step-badge" style={{ color: '#86efac' }}>
          {t('loop_complete_badge', { defaultValue: 'Farm Cycle' })} ↺
        </span>
        <div className="next-step-title">
          {t('cycle_complete_title', { defaultValue: 'Farm Cycle Completed!' })}
        </div>
        <div className="next-step-desc">
          {t('cycle_complete_desc', { defaultValue: 'Nutrient credits are stored in your offline farm ledger for the next season. Return to start the cycle to detect early environmental conditions for the new planting.' })}
        </div>
        <button
          type="button"
          className="next-step-btn"
          onClick={() => navigate('/risk-score')}
        >
          <Icon name="refreshCw" size={18} /> {t('restart_cycle_cta', { defaultValue: 'Start Next Farm Cycle →' })}
        </button>
        <div style={{ textAlign: 'center', marginTop: '0.2rem' }}>
          <button
            type="button"
            onClick={() => navigate('/')}
            style={{ background: 'none', border: 'none', color: '#86efac', fontSize: '0.82rem', cursor: 'pointer', textDecoration: 'underline' }}
          >
            {t('back_to_farm_cycle')}
          </button>
        </div>
      </div>
    </>
  )}

  {/* Scientific Sources & Assumptions Modal */}
      {showSourcesModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="flow-modal-overlay sources-modal-overlay"
          onClick={() => setShowSourcesModal(false)}
        >
          <div
            className="card flow-modal-card sources-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem', width: '100%' }}>
              <h2 className="flow-modal-title" style={{ fontSize: '1.2rem', textAlign: 'left', margin: 0 }}>{t('sources_methodology_title', { defaultValue: 'Scientific Sources & Methodology' })}</h2>
              <button
                type="button"
                className="btn-icon"
                style={{ minWidth: '32px', minHeight: '32px', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                onClick={() => setShowSourcesModal(false)}
                aria-label={t('close')}
              >
                <Icon name="close" size={16} />
              </button>
            </div>

            <div style={{ fontSize: '0.84rem', lineHeight: '1.48', color: 'var(--ink)' }}>
              <p style={{ marginBottom: '0.6rem' }}>
                {t('methodology_intro', { defaultValue: 'Every conversion parameter in CropGuard Recover is derived from peer-reviewed literature and national research institutions:' })}
              </p>

              <h4 style={{ color: 'var(--vine)', marginTop: '0.7rem' }}>{t('method_biomass_baselines_title', { defaultValue: '1. Biomass & RPR Baselines:' })}</h4>
              <p style={{ color: 'var(--ink-muted)' }}>
                • <strong>{t('method_paddy_straw_rpr_label', { defaultValue: 'Paddy Straw RPR (1.50):' })}</strong> {t('method_paddy_straw_rpr_desc', { defaultValue: 'MNRE National Biomass Resource Assessment (2018); Hiloidhari et al. (Renewable & Sustainable Energy Reviews, 2014).' })}<br />
                • <strong>{t('method_rice_husk_rpr_label', { defaultValue: 'Rice Husk & Stubble RPR (0.25 - 1.50):' })}</strong> {t('method_rice_husk_rpr_desc', { defaultValue: 'MNRE & ICAR National Biomass Assessment.' })}<br />
                • <strong>{t('method_wheat_bhusa_label', { defaultValue: 'Wheat Bhusa (1.30):' })}</strong> {t('method_wheat_bhusa_desc', { defaultValue: 'ICAR-IARI (Pathak et al., 2010).' })}
              </p>

              <h4 style={{ color: 'var(--vine)', marginTop: '0.7rem' }}>{t('method_composting_nutrient_title', { defaultValue: '2. Composting & Nutrient Credits:' })}</h4>
              <p style={{ color: 'var(--ink-muted)' }}>
                • <strong>{t('method_pusa_decomposer_label', { defaultValue: 'Pusa Decomposer:' })}</strong> {t('method_pusa_decomposer_desc', { defaultValue: 'ICAR-IARI (2021) technology documentation.' })}<br />
                • <strong>{t('method_nutrient_recovery_label', { defaultValue: 'Nutrient Recovery (N: 1.5%, P₂O₅: 0.8%, K₂O: 1.8%):' })}</strong> {t('method_nutrient_recovery_desc', { defaultValue: 'ICAR-NRRI & IARI residue compost analyses.' })}<br />
                • <strong>{t('method_season1_availability_label', { defaultValue: 'Season-1 Plant Availability:' })}</strong> {t('method_season1_availability_desc', { defaultValue: 'N: 30%, P: 50%, K: 80% mineralization factors per Singh et al. (2018).' })}
              </p>

              <h4 style={{ color: 'var(--vine)', marginTop: '0.7rem' }}>{t('method_mulching_water_title', { defaultValue: '3. Mulching & Water Retention:' })}</h4>
              <p style={{ color: 'var(--ink-muted)' }}>
                • <strong>{t('method_evaporation_savings_label', { defaultValue: 'Evaporation Cut & Water Savings (65 mm / 650,000 L/ha):' })}</strong> {t('method_evaporation_savings_desc', { defaultValue: 'Punjab Agricultural University (PAU) trials (Prihar et al., 1996; Jalota & Arora, 2002; Sidhu et al., 2015).' })}
              </p>

              <h4 style={{ color: 'var(--vine)', marginTop: '0.7rem' }}>{t('method_biochar_sequestration_title', { defaultValue: '4. Biochar Carbon Sequestration:' })}</h4>
              <p style={{ color: 'var(--ink-muted)' }}>
                • <strong>{t('method_ipcc_refinement_label', { defaultValue: 'IPCC 2019 Refinement (Vol 4, Ch 5, App 4):' })}</strong> {t('method_ipcc_refinement_desc', { defaultValue: 'Default 100-year carbon permanence factor F_perm = 0.80 for slow pyrolysis ≥ 450°C with H/C < 0.40.' })}<br />
                • <strong>{t('method_avoided_stubble_label', { defaultValue: 'Avoided Stubble Burning Emissions (1.565 t CO₂e/t):' })}</strong> {t('method_avoided_stubble_desc', { defaultValue: 'IARI combustion emissions inventories (Pathak et al., 2012; Jain et al., 2014).' })}
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%', marginTop: '1.1rem' }}
              onClick={() => setShowSourcesModal(false)}
            >
              {t('close_sources')}
            </button>
          </div>
        </div>
      )}

    </div>
  );
}
