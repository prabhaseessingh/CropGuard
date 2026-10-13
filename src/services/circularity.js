const NUTRIENT_KEYS = ['n', 'p2o5', 'k2o'];

export const FCI_WEIGHTS = {
  materialRecovery: 0.30,
  nutrientReuse: 0.40,
  waterConservation: 0.15,
  durableCarbon: 0.15,
};

function positiveNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

function scoreRatio(numerator, denominator) {
  return denominator > 0 ? Math.min(100, (numerator / denominator) * 100) : 0;
}

export function getAvailableNutrientCredits(ledgerEntries = []) {
  const availableByCredit = new Map();
  const totals = { n: 0, p2o5: 0, k2o: 0 };

  ledgerEntries
    .filter((entry) => entry.type === 'credit')
    .forEach((entry) => {
      availableByCredit.set(entry.clientId, {
        n: positiveNumber(entry.nutrientsKg?.n),
        p2o5: positiveNumber(entry.nutrientsKg?.p2o5),
        k2o: positiveNumber(entry.nutrientsKg?.k2o),
      });
    });

  ledgerEntries
    .filter((entry) => entry.type === 'application')
    .forEach((entry) => {
      (entry.allocations || []).forEach((allocation) => {
        const balance = availableByCredit.get(allocation.creditId);
        if (!balance) return;
        NUTRIENT_KEYS.forEach((key) => {
          balance[key] = Math.max(0, balance[key] - positiveNumber(allocation.nutrientsKg?.[key]));
        });
      });
    });

  availableByCredit.forEach((balance) => {
    NUTRIENT_KEYS.forEach((key) => { totals[key] += balance[key]; });
  });

  return { totals, byCredit: availableByCredit };
}

export function calculateFarmCircularityIndex(residueLogs = [], ledgerEntries = []) {
  const totals = {
    suitableDryTonnes: 0,
    grossDryTonnes: 0,
    waterSavedLiters: 0,
    waterPotentialLiters: 0,
    durableCarbonTonnes: 0,
    durableCarbonPotentialTonnes: 0,
    nutrientsGeneratedKg: { n: 0, p2o5: 0, k2o: 0 },
    nutrientsAppliedKg: { n: 0, p2o5: 0, k2o: 0 },
  };

  residueLogs.forEach((log) => {
    const data = log.calculationData || {};
    const biomass = data.biomass || {};
    const mulching = data.mulching || {};
    const biochar = data.biochar || {};
    totals.suitableDryTonnes += positiveNumber(log.quantity ?? biomass.suitableCleanDryTonnes);
    totals.grossDryTonnes += positiveNumber(biomass.grossResidueDryTonnes);
    totals.waterPotentialLiters += positiveNumber(mulching.waterSavedLiters);
    totals.durableCarbonPotentialTonnes += positiveNumber(biochar.netCo2eSequesteredTonnes);

    if (log.disposal === 'mulch' && mulching.isSuitable) {
      totals.waterSavedLiters += positiveNumber(mulching.waterSavedLiters);
    }
    if (log.disposal === 'biochar') {
      totals.durableCarbonTonnes += positiveNumber(biochar.netCo2eSequesteredTonnes);
    }
  });

  ledgerEntries.forEach((entry) => {
    if (entry.type === 'credit') {
      NUTRIENT_KEYS.forEach((key) => {
        totals.nutrientsGeneratedKg[key] += positiveNumber(entry.nutrientsKg?.[key]);
      });
    } else if (entry.type === 'application') {
      NUTRIENT_KEYS.forEach((key) => {
        totals.nutrientsAppliedKg[key] += positiveNumber(entry.appliedNutrientsKg?.[key]);
      });
    }
  });

  const nutrientScores = NUTRIENT_KEYS
    .filter((key) => totals.nutrientsGeneratedKg[key] > 0)
    .map((key) => scoreRatio(totals.nutrientsAppliedKg[key], totals.nutrientsGeneratedKg[key]));
  const scores = {
    materialRecovery: scoreRatio(totals.suitableDryTonnes, totals.grossDryTonnes),
    nutrientReuse: nutrientScores.length
      ? nutrientScores.reduce((sum, score) => sum + score, 0) / nutrientScores.length
      : 0,
    waterConservation: scoreRatio(totals.waterSavedLiters, totals.waterPotentialLiters),
    durableCarbon: scoreRatio(totals.durableCarbonTonnes, totals.durableCarbonPotentialTonnes),
  };

  const score = Object.entries(FCI_WEIGHTS)
    .reduce((sum, [key, weight]) => sum + scores[key] * weight, 0);

  return {
    score: Math.round(score),
    scores: Object.fromEntries(Object.entries(scores).map(([key, value]) => [key, Math.round(value)])),
    totals,
  };
}
