/**
 * residueCalculator.js
 *
 * Deterministic Client-side & Offline-First Crop Residue Conversion Calculator.
 * Operates with 100% fidelity offline in the browser, with optional online API sync.
 *
 * Models:
 * 1. Biomass estimation (Acreage & Yield or Direct Production)
 * 2. Composting (Macronutrient credits N-P-K, Urea/DAP/MOP bags, INR savings)
 * 3. Mulching (Soil evaporation reduction, water conserved m3/liters, irrigation cycles, pathogen carryover check)
 * 4. Biochar (Pyrolysis yield, IPCC 2019 F_perm durable carbon, avoided burning emissions, VCM credits)
 *
 * Sourced from ICAR, IARI, MNRE, IPCC 2019 Refinement, PAU Ludhiana.
 */

export const CROP_AGRONOMIC_PROFILES = {
  rice: {
    key: 'rice',
    name: 'Paddy Rice',
    scientificName: 'Oryza sativa',
    residueName: 'Paddy Straw & Stubble',
    defaultRpr: 1.50,            // 1.50 t straw per t grain (MNRE 2018)
    defaultMoisture: 0.15,       // 15% air-dry field moisture
    harvestIndex: 0.40,
    defaultCollectable: 0.75,    // 75% baler efficiency (25% stubble left)
    defaultPurity: 0.95,
    typicalYieldTonnesHa: 4.5,
    typicalYieldTonnesAcre: 1.82,
    compostDryRetention: 0.50,
    compostFinishedMoisture: 0.30,
    compostNPct: 1.50,
    compostPPct: 0.80,          // P2O5 equivalent
    compostKPct: 1.80,          // K2O equivalent
    mulchOptimalRateTonnesHa: 4.0,
    mulchEvaporationReductionPct: 35.0,
    mulchWaterSavedMm: 65.0,
    mulchWeedSuppressionPct: 55.0,
    biocharYieldRatio: 0.30,
    biocharCPct: 0.68,
    diseaseTypes: ['rice_blast', 'bacterial_leaf_blight'],
  },
  tomato: {
    key: 'tomato',
    name: 'Tomato',
    scientificName: 'Solanum lycopersicum',
    residueName: 'Vines, Stems & Haulm',
    defaultRpr: 0.35,            // 0.35 fresh vine per fresh fruit (CBI 2021, FAO)
    defaultMoisture: 0.80,       // 80% moisture in succulent green haulm
    harvestIndex: 0.74,
    defaultCollectable: 0.85,
    defaultPurity: 0.95,
    typicalYieldTonnesHa: 40.0,
    typicalYieldTonnesAcre: 16.19,
    compostDryRetention: 0.48,
    compostFinishedMoisture: 0.30,
    compostNPct: 1.80,
    compostPPct: 0.65,
    compostKPct: 2.20,
    mulchOptimalRateTonnesHa: 3.5,
    mulchEvaporationReductionPct: 30.0,
    mulchWaterSavedMm: 55.0,
    mulchWeedSuppressionPct: 50.0,
    biocharYieldRatio: 0.28,
    biocharCPct: 0.72,
    diseaseTypes: ['late_blight', 'early_blight', 'septoria_leaf_spot', 'bacterial_spot'],
  },
  wheat: {
    key: 'wheat',
    name: 'Wheat',
    scientificName: 'Triticum aestivum',
    residueName: 'Wheat Straw (Bhusa)',
    defaultRpr: 1.30,
    defaultMoisture: 0.12,
    harvestIndex: 0.43,
    defaultCollectable: 0.80,
    defaultPurity: 0.95,
    typicalYieldTonnesHa: 4.2,
    typicalYieldTonnesAcre: 1.70,
    compostDryRetention: 0.50,
    compostFinishedMoisture: 0.30,
    compostNPct: 1.40,
    compostPPct: 0.70,
    compostKPct: 1.60,
    mulchOptimalRateTonnesHa: 3.5,
    mulchEvaporationReductionPct: 32.0,
    mulchWaterSavedMm: 60.0,
    mulchWeedSuppressionPct: 50.0,
    biocharYieldRatio: 0.30,
    biocharCPct: 0.72,
    diseaseTypes: ['rust', 'blight'],
  },
  maize: {
    key: 'maize',
    name: 'Maize',
    scientificName: 'Zea mays',
    residueName: 'Stover & Cob Husk',
    defaultRpr: 1.50,
    defaultMoisture: 0.18,
    harvestIndex: 0.40,
    defaultCollectable: 0.75,
    defaultPurity: 0.95,
    typicalYieldTonnesHa: 5.0,
    typicalYieldTonnesAcre: 2.02,
    compostDryRetention: 0.52,
    compostFinishedMoisture: 0.30,
    compostNPct: 1.30,
    compostPPct: 0.60,
    compostKPct: 1.70,
    mulchOptimalRateTonnesHa: 4.5,
    mulchEvaporationReductionPct: 34.0,
    mulchWaterSavedMm: 62.0,
    mulchWeedSuppressionPct: 55.0,
    biocharYieldRatio: 0.32,
    biocharCPct: 0.74,
    diseaseTypes: ['leaf_blight', 'stalk_rot'],
  },
  cotton: {
    key: 'cotton',
    name: 'Cotton',
    scientificName: 'Gossypium hirsutum',
    residueName: 'Cotton Stalks',
    defaultRpr: 2.75,
    defaultMoisture: 0.15,
    harvestIndex: 0.27,
    defaultCollectable: 0.85,
    defaultPurity: 0.95,
    typicalYieldTonnesHa: 2.2,
    typicalYieldTonnesAcre: 0.89,
    compostDryRetention: 0.45,
    compostFinishedMoisture: 0.30,
    compostNPct: 1.20,
    compostPPct: 0.50,
    compostKPct: 1.50,
    mulchOptimalRateTonnesHa: 4.0,
    mulchEvaporationReductionPct: 28.0,
    mulchWaterSavedMm: 50.0,
    mulchWeedSuppressionPct: 45.0,
    biocharYieldRatio: 0.34,
    biocharCPct: 0.78,
    diseaseTypes: ['wilt', 'bacterial_blight'],
  },
  sugarcane: {
    key: 'sugarcane',
    name: 'Sugarcane',
    scientificName: 'Saccharum officinarum',
    residueName: 'Trash & Cane Tops',
    defaultRpr: 0.18,
    defaultMoisture: 0.22,
    harvestIndex: 0.85,
    defaultCollectable: 0.80,
    defaultPurity: 0.95,
    typicalYieldTonnesHa: 80.0,
    typicalYieldTonnesAcre: 32.38,
    compostDryRetention: 0.50,
    compostFinishedMoisture: 0.30,
    compostNPct: 1.10,
    compostPPct: 0.45,
    compostKPct: 1.40,
    mulchOptimalRateTonnesHa: 5.0,
    mulchEvaporationReductionPct: 38.0,
    mulchWaterSavedMm: 75.0,
    mulchWeedSuppressionPct: 60.0,
    biocharYieldRatio: 0.30,
    biocharCPct: 0.70,
    diseaseTypes: ['red_rot', 'smut'],
  },
};

// Conversions
export const ACRE_TO_HECTARE = 0.404686;
export const HECTARE_TO_ACRE = 2.47105;

// First-season availability factors (Singh et al. 2018, IARI 2021)
export const AVAILABILITY_FACTOR_N = 0.30;
export const AVAILABILITY_FACTOR_P = 0.50;
export const AVAILABILITY_FACTOR_K = 0.80;

// Commercial Fertilizer Standards
export const UREA_N_PCT = 0.46;
export const UREA_BAG_KG = 45.0;
export const UREA_PRICE_INR = 270.0;

export const DAP_P2O5_PCT = 0.46;
export const DAP_BAG_KG = 50.0;
export const DAP_PRICE_INR = 1350.0;

export const MOP_K2O_PCT = 0.60;
export const MOP_BAG_KG = 50.0;
export const MOP_PRICE_INR = 1700.0;

// IPCC 2019 Refinement Biochar Factors
export const IPCC_F_PERM_100YR = 0.80;
export const CO2_TO_C_RATIO = 44.01 / 12.011; // 3.6642

// Avoided Open-Burning Baseline Emissions per Dry Tonne (Pathak et al. 2012)
export const AVOIDED_BURNING_CO2E_PER_DRY_TONNE = 1.565;
export const AVOIDED_PM25_KG_PER_DRY_TONNE = 6.5;

// Carbon credit pricing (Puro.earth / CORC standard)
export const CARBON_CREDIT_INR_PER_TCO2E = 1800.0;

/**
 * Computes biomass estimation modeling
 */
export function calculateBiomass(params) {
  const {
    crop = 'rice',
    acreage,
    yieldPerArea,
    areaUnit = 'acres',
    directProductionTonnes,
    customRpr,
    customMoisture,
    customCollectable,
    diseasePresent = false,
    diseaseName = '',
  } = params;

  const profile = CROP_AGRONOMIC_PROFILES[crop] || CROP_AGRONOMIC_PROFILES.rice;

  let areaHa = 0;
  let primaryProductionT = 0;

  if (directProductionTonnes != null && Number(directProductionTonnes) > 0) {
    primaryProductionT = Number(directProductionTonnes);
    if (yieldPerArea && Number(yieldPerArea) > 0) {
      areaHa = areaUnit === 'hectares'
        ? primaryProductionT / Number(yieldPerArea)
        : (primaryProductionT / Number(yieldPerArea)) * ACRE_TO_HECTARE;
    } else {
      areaHa = primaryProductionT / profile.typicalYieldTonnesHa;
    }
  } else {
    const acc = Number(acreage) || 1.0;
    const defaultYpa = areaUnit === 'acres' ? profile.typicalYieldTonnesAcre : profile.typicalYieldTonnesHa;
    const ypa = Number(yieldPerArea) || defaultYpa;
    if (areaUnit === 'acres') {
      areaHa = acc * ACRE_TO_HECTARE;
      primaryProductionT = acc * ypa;
    } else {
      areaHa = acc;
      primaryProductionT = acc * ypa;
    }
  }

  const areaAcres = areaHa * HECTARE_TO_ACRE;
  const rpr = customRpr != null && Number(customRpr) > 0 ? Number(customRpr) : profile.defaultRpr;
  const moisture = customMoisture != null && Number(customMoisture) >= 0 && Number(customMoisture) < 1 ? Number(customMoisture) : profile.defaultMoisture;
  const collectable = customCollectable != null && Number(customCollectable) > 0 ? Number(customCollectable) : profile.defaultCollectable;
  const purity = profile.defaultPurity;

  // Gross residue
  const grossResidueFreshT = primaryProductionT * rpr;
  const grossResidueDryT = grossResidueFreshT * (1.0 - moisture);

  // Collectable residue
  const collectableFreshT = grossResidueFreshT * collectable;
  const collectableDryT = grossResidueDryT * collectable;

  // Suitable clean residue
  const cleanDryT = collectableDryT * purity;
  const cleanFreshT = collectableFreshT * purity;

  return {
    cropKey: crop,
    cropName: profile.name,
    residueName: profile.residueName,
    areaHectares: roundNum(areaHa, 2),
    areaAcres: roundNum(areaAcres, 2),
    primaryProductionTonnes: roundNum(primaryProductionT, 2),
    rprApplied: roundNum(rpr, 3),
    moistureContentPct: roundNum(moisture * 100, 1),
    collectableEfficiencyPct: roundNum(collectable * 100, 1),
    grossResidueFreshTonnes: roundNum(grossResidueFreshT, 2),
    grossResidueDryTonnes: roundNum(grossResidueDryT, 2),
    collectableFreshTonnes: roundNum(collectableFreshT, 2),
    collectableDryTonnes: roundNum(collectableDryT, 2),
    suitableCleanDryTonnes: roundNum(cleanDryT, 2),
    suitableCleanFreshTonnes: roundNum(cleanFreshT, 2),
    diseasePresent: Boolean(diseasePresent),
    diseaseName: diseaseName || '',
    mulchSuitableDryTonnes: diseasePresent ? 0.0 : roundNum(cleanDryT, 2),
    compostSuitableDryTonnes: roundNum(cleanDryT, 2),
    biocharSuitableDryTonnes: roundNum(cleanDryT, 2),
  };
}

/**
 * Computes composting nutrient credits stream
 */
export function calculateComposting(dryResidueT, crop = 'rice') {
  const profile = CROP_AGRONOMIC_PROFILES[crop] || CROP_AGRONOMIC_PROFILES.rice;
  const dryRetention = profile.compostDryRetention;
  const finishedMoisture = profile.compostFinishedMoisture;

  const compostDryT = dryResidueT * dryRetention;
  const compostMoistT = compostDryT / (1.0 - finishedMoisture);

  const compostDryKg = compostDryT * 1000.0;
  const nGrossKg = compostDryKg * (profile.compostNPct / 100.0);
  const pGrossKg = compostDryKg * (profile.compostPPct / 100.0);
  const kGrossKg = compostDryKg * (profile.compostKPct / 100.0);

  const nAvailKg = nGrossKg * AVAILABILITY_FACTOR_N;
  const pAvailKg = pGrossKg * AVAILABILITY_FACTOR_P;
  const kAvailKg = kGrossKg * AVAILABILITY_FACTOR_K;

  const ureaBags = nAvailKg / (UREA_BAG_KG * UREA_N_PCT);
  const dapBags = pAvailKg / (DAP_BAG_KG * DAP_P2O5_PCT);
  const mopBags = kAvailKg / (MOP_BAG_KG * MOP_K2O_PCT);

  const savingsUreaInr = ureaBags * UREA_PRICE_INR;
  const savingsDapInr = dapBags * DAP_PRICE_INR;
  const savingsMopInr = mopBags * MOP_PRICE_INR;
  const totalSavingsInr = savingsUreaInr + savingsDapInr + savingsMopInr;

  return {
    finishedCompostMoistTonnes: roundNum(compostMoistT, 2),
    finishedCompostDryTonnes: roundNum(compostDryT, 2),
    moisturePct: roundNum(finishedMoisture * 100, 1),
    nGrossKg: roundNum(nGrossKg, 1),
    p2o5GrossKg: roundNum(pGrossKg, 1),
    k2oGrossKg: roundNum(kGrossKg, 1),
    nPlantAvailableKg: roundNum(nAvailKg, 1),
    p2o5PlantAvailableKg: roundNum(pAvailKg, 1),
    k2oPlantAvailableKg: roundNum(kAvailKg, 1),
    equivalentUreaBags45kg: roundNum(ureaBags, 1),
    equivalentDapBags50kg: roundNum(dapBags, 1),
    equivalentMopBags50kg: roundNum(mopBags, 1),
    financialSavingsInr: roundNum(totalSavingsInr, 0),
    financialSavingsBreakdown: {
      ureaInr: roundNum(savingsUreaInr, 0),
      dapInr: roundNum(savingsDapInr, 0),
      mopInr: roundNum(savingsMopInr, 0),
    },
  };
}

/**
 * Computes mulching soil moisture retention stream
 */
export function calculateMulching(dryResidueT, crop = 'rice', diseasePresent = false, diseaseName = '') {
  const profile = CROP_AGRONOMIC_PROFILES[crop] || CROP_AGRONOMIC_PROFILES.rice;
  const rateTHa = profile.mulchOptimalRateTonnesHa;
  const evapReductionPct = profile.mulchEvaporationReductionPct;
  const waterSavedMm = profile.mulchWaterSavedMm;
  const weedSuppressionPct = profile.mulchWeedSuppressionPct;

  if (diseasePresent) {
    return {
      isSuitable: false,
      prohibitionReason: `Disease detected (${diseaseName || 'Active foliar/bacterial disease'}). Surface mulching carries spores and inoculum to new crops. Divert residue to high-heat composting or biochar instead.`,
      effectiveMulchTonnes: 0.0,
      soilCoverHectares: 0.0,
      soilCoverAcres: 0.0,
      applicationRateTonnesHa: rateTHa,
      evaporationReductionPct: 0.0,
      waterSavedLiters: 0.0,
      waterSavedM3: 0.0,
      irrigationRoundsAvoided: 0.0,
      weedSuppressionPct: 0.0,
    };
  }

  const coveredHa = rateTHa > 0 ? dryResidueT / rateTHa : 0.0;
  const coveredAcres = coveredHa * HECTARE_TO_ACRE;

  // 1 mm water depth over 1 ha = 10 m3 = 10,000 liters
  const waterSavedM3 = coveredHa * waterSavedMm * 10.0;
  const waterSavedLiters = waterSavedM3 * 1000.0;
  const irrigationRoundsAvoided = waterSavedMm / 55.0;

  return {
    isSuitable: true,
    effectiveMulchTonnes: roundNum(dryResidueT, 2),
    soilCoverHectares: roundNum(coveredHa, 2),
    soilCoverAcres: roundNum(coveredAcres, 2),
    applicationRateTonnesHa: roundNum(rateTHa, 1),
    evaporationReductionPct: roundNum(evapReductionPct, 1),
    waterSavedLiters: roundNum(waterSavedLiters, 0),
    waterSavedM3: roundNum(waterSavedM3, 1),
    irrigationRoundsAvoided: roundNum(irrigationRoundsAvoided, 1),
    weedSuppressionPct: roundNum(weedSuppressionPct, 1),
  };
}

/**
 * Computes biochar carbon sequestration stream
 */
export function calculateBiochar(dryResidueT, crop = 'rice') {
  const profile = CROP_AGRONOMIC_PROFILES[crop] || CROP_AGRONOMIC_PROFILES.rice;
  const yieldRatio = profile.biocharYieldRatio;
  const cPct = profile.biocharCPct;

  const biocharT = dryResidueT * yieldRatio;
  const totalCT = biocharT * cPct;
  const stableCT = totalCT * IPCC_F_PERM_100YR;
  const netCo2eSequesteredT = stableCT * CO2_TO_C_RATIO;

  const avoidedBurningCo2eT = dryResidueT * AVOIDED_BURNING_CO2E_PER_DRY_TONNE;
  const avoidedPm25Kg = dryResidueT * AVOIDED_PM25_KG_PER_DRY_TONNE;
  const totalClimateBenefitCo2eT = netCo2eSequesteredT + avoidedBurningCo2eT;

  const carbonCreditInr = netCo2eSequesteredT * CARBON_CREDIT_INR_PER_TCO2E;

  return {
    biocharProducedTonnes: roundNum(biocharT, 2),
    biocharYieldPct: roundNum(yieldRatio * 100, 1),
    totalOrganicCarbonTonnes: roundNum(totalCT, 2),
    carbonContentPct: roundNum(cPct * 100, 1),
    ipccPermanenceFactor: IPCC_F_PERM_100YR,
    durableCarbonStored100yrTonnes: roundNum(stableCT, 2),
    netCo2eSequesteredTonnes: roundNum(netCo2eSequesteredT, 2),
    co2ePerTonneBiochar: biocharT > 0 ? roundNum(netCo2eSequesteredT / biocharT, 2) : 0.0,
    avoidedBurningEmissionsCo2eTonnes: roundNum(avoidedBurningCo2eT, 2),
    avoidedPm25SmokeKg: roundNum(avoidedPm25Kg, 1),
    totalClimateImpactCo2eTonnes: roundNum(totalClimateBenefitCo2eT, 2),
    carbonCreditPotentialInr: roundNum(carbonCreditInr, 0),
  };
}

/**
 * Master calculation runner combining all streams
 */
export function calculateRecoverAll(params) {
  const biomass = calculateBiomass(params);
  const dryT = biomass.suitableCleanDryTonnes;

  const composting = calculateComposting(dryT, params.crop);
  const mulching = calculateMulching(dryT, params.crop, params.diseasePresent, params.diseaseName);
  const biochar = calculateBiochar(dryT, params.crop);

  const totalEconomicInr = composting.financialSavingsInr + biochar.carbonCreditPotentialInr;

  return {
    biomass,
    composting,
    mulching,
    biochar,
    summary: {
      totalSuitableDryBiomassTonnes: dryT,
      totalFertilizerSavingsInr: composting.financialSavingsInr,
      totalCarbonCreditValueInr: biochar.carbonCreditPotentialInr,
      totalWaterConservedLiters: mulching.isSuitable ? mulching.waterSavedLiters : 0,
      totalWaterConservedM3: mulching.isSuitable ? mulching.waterSavedM3 : 0,
      totalCo2eClimateBenefitTonnes: biochar.totalClimateImpactCo2eTonnes,
      totalEconomicValueInr: roundNum(totalEconomicInr, 0),
    },
  };
}

function roundNum(val, decimals = 2) {
  if (val == null || isNaN(val)) return 0;
  const factor = Math.pow(10, decimals);
  return Math.round(Number(val) * factor) / factor;
}
