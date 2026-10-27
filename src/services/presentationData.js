import { calculateRecoverAll } from './residueCalculator.js';

export const PRESENTATION_SCENARIOS = [
  { id: 'cool-wet', temperature: 19, humidity: 92, soilMoisture: 84, topDisease: 'rice_blast', topScore: 86, band: 'critical' },
  { id: 'warm-humid', temperature: 27, humidity: 88, soilMoisture: 76, topDisease: 'bacterial_leaf_blight', topScore: 78, band: 'high' },
  { id: 'moderate-rain', temperature: 23, humidity: 86, soilMoisture: 68, topDisease: 'brown_spot', topScore: 72, band: 'high' },
  { id: 'hot-dry', temperature: 31, humidity: 48, soilMoisture: 32, topDisease: 'sheath_blight', topScore: 42, band: 'moderate' },
];

export const PRESENTATION_RISK_SCORES = [
  { disease: 'rice_blast', score: 86, band: 'critical', explanation: 'Cool night temperatures, high morning humidity (>85%), and prolonged leaf wetness create critical conditions for rice blast.' },
  { disease: 'bacterial_leaf_blight', score: 78, band: 'high', explanation: 'Warm temperatures with high humidity and rain splash promote bacterial leaf blight infection and dispersal.' },
  { disease: 'brown_spot', score: 72, band: 'high', explanation: 'Persistent high relative humidity and overcast skies elevate brown spot fungal pressure.' },
  { disease: 'sheath_blight', score: 42, band: 'moderate', explanation: 'Moderate temperatures and high relative humidity within dense crop canopies favor sheath blight development.' },
];

function makeResidueLog({ farmId, id, crop, acreage, disposal, date }) {
  const calculationData = calculateRecoverAll({
    crop,
    acreage,
    yieldPerArea: undefined,
    areaUnit: 'acres',
  });

  return {
    clientId: id,
    farmId,
    source: 'presentation',
    crop,
    cropName: calculationData.biomass.cropName,
    residueType: calculationData.biomass.residueName,
    quantity: calculationData.biomass.suitableCleanDryTonnes,
    unit: 'tonnes_dry',
    freshQuantity: calculationData.biomass.suitableCleanFreshTonnes,
    disposal,
    date,
    diseasePresent: false,
    diseaseName: '',
    calculationData,
  };
}

export function createPresentationRecoveryData(farmId) {
  const now = Date.now();
  const riceLog = makeResidueLog({
    farmId,
    id: 'presentation-residue-rice',
    crop: 'rice',
    acreage: 2,
    disposal: 'compost',
    date: new Date(now - 7 * 86400000).toISOString(),
  });
  const wheatLog = makeResidueLog({
    farmId,
    id: 'presentation-residue-wheat',
    crop: 'wheat',
    acreage: 1.5,
    disposal: 'biochar',
    date: new Date(now - 3 * 86400000).toISOString(),
  });

  const composting = riceLog.calculationData.composting;
  const nutrientsKg = {
    n: composting.nPlantAvailableKg,
    p2o5: composting.p2o5PlantAvailableKg,
    k2o: composting.k2oPlantAvailableKg,
  };
  const appliedNutrientsKg = Object.fromEntries(
    Object.entries(nutrientsKg).map(([key, amount]) => [key, Math.round(amount * 0.35 * 10) / 10]),
  );
  const requiredNutrientsKg = {
    n: appliedNutrientsKg.n + 12,
    p2o5: appliedNutrientsKg.p2o5 + 5,
    k2o: appliedNutrientsKg.k2o + 8,
  };

  return {
    residueLogs: [riceLog, wheatLog],
    ledgerEntries: [
      {
        clientId: 'presentation-credit-rice',
        farmId,
        source: 'presentation',
        date: riceLog.date,
        type: 'credit',
        sourceLogId: riceLog.clientId,
        sourceCrop: riceLog.crop,
        nutrientsKg,
      },
      {
        clientId: 'presentation-plan-wheat',
        farmId,
        source: 'presentation',
        date: new Date(now - 2 * 86400000).toISOString(),
        type: 'application',
        crop: 'wheat',
        requiredNutrientsKg,
        appliedNutrientsKg,
        remainingInputsKg: Object.fromEntries(
          Object.keys(requiredNutrientsKg).map((key) => [key, requiredNutrientsKg[key] - appliedNutrientsKg[key]]),
        ),
        allocations: [{
          creditId: 'presentation-credit-rice',
          sourceLogId: riceLog.clientId,
          sourceCrop: riceLog.crop,
          nutrientsKg: appliedNutrientsKg,
        }],
      },
    ],
  };
}
