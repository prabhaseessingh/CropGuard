const RISK_LEVELS = ['low', 'moderate', 'high', 'critical'];

const DISEASE_ALIASES = {
  rice_blast: 'rice_blast',
  blast: 'rice_blast',
  brown_spot: 'brown_spot',
  bacterial_leaf_blight: 'bacterial_leaf_blight',
  rice_bacterial_leaf_blight: 'bacterial_leaf_blight',
  bacterial_blight: 'bacterial_leaf_blight',
  rice_tungro: 'rice_tungro',
  rice_tungro_disease: 'rice_tungro',
  tungro: 'rice_tungro',
  tungro_disease: 'rice_tungro',
  sheath_blight: 'sheath_blight',
  rice_hispa: 'rice_hispa',
  hispa: 'rice_hispa',
};

const RISK_ACTIONS = {
  low: 'Keep a weekly watch on the affected area. Do not spray when symptoms or pest activity are not increasing.',
  moderate: 'Scout the affected area every 3 to 4 days and start the low-cost field actions below.',
  high: 'Mark the affected patch today and start targeted treatment steps promptly.',
  critical: 'Take decisive field action immediately, especially if symptoms are spreading or the crop is near heading. Follow registered label guidance.',
};

const RICE_REMEDY_MATRIX = {
  rice_blast: {
    low: ['Use a locally recommended blast-resistant variety for the next planting and keep a record of new spindle-shaped lesions.'],
    moderate: ['Avoid excess or late nitrogen; follow split rates guided by a leaf-colour chart or local nutrient recommendation. Inspect leaves and panicle necks twice a week.'],
    high: ['Avoid carrying wet, suspect leaves between plots; plant a locally adapted resistant variety for upcoming cycles.'],
    critical: ['Take prompt sanitation action if lesions reach the necks or whiteheads appear. Keep infected straw away from seed and nursery beds; compost at high heat.'],
  },
  brown_spot: {
    low: ['Maintain soil fertility with available mature compost and monitor whether oval brown lesions are increasing.'],
    moderate: ['Perform a soil test; correct potassium or zinc when a deficiency is identified. Keep irrigation and drainage even.'],
    high: ['Address soil fertility balance promptly. Use a locally adapted tolerant variety next season.'],
    critical: ['Take prompt field action if lesions are spreading to grain husks or seedlings. Address soil nutrient stress directly before applying foliar inputs.'],
  },
  bacterial_leaf_blight: {
    low: ['Use a locally recommended resistant variety and avoid injuring leaves during field work.'],
    moderate: ['Avoid excess nitrogen and prevent drainage or irrigation water from carrying suspect plant material into neighboring plots.'],
    high: ['Mark affected rows, minimize movement through wet foliage; note that systemic infection is not cured by a foliar spray.'],
    critical: ['Act promptly if leaf-edge lesions are advancing or seedlings wilt. Use registered bactericides with exact label directions.'],
  },
  rice_tungro: {
    low: ['Check young plants weekly for stunting and yellow-to-orange leaf discoloration; use a locally recommended tolerant variety.'],
    moderate: ['Remove volunteer rice and ratoon hosts where practical, and coordinate planting timing with nearby growers to reduce overlapping host crops.'],
    high: ['Inspect closely for leafhoppers. Rogue clearly affected plants in isolated patches; avoid blanket insecticide spraying.'],
    critical: ['Implement immediate vector and host management for rapidly spreading stunting or yellowing. There is no curative spray for the virus; focus on vector and weed host control.'],
  },
  sheath_blight: {
    low: ['Inspect lower sheaths near the waterline weekly and avoid excess nitrogen that creates a dense canopy.'],
    moderate: ['Follow locally recommended plant spacing and split nitrogen rates; check whether lesions are moving upward from lower sheaths.'],
    high: ['Mark affected patches and optimize canopy density and drainage. Avoid prolonged stagnant deep water where feasible without stressing the crop.'],
    critical: ['Act promptly if sheath lesions are climbing toward the flag leaf or lodging begins. Keep field operations and water movement from spreading infested residues.'],
  },
  rice_hispa: {
    low: ['Inspect seedlings and leaves weekly; hand-remove visible beetles or mined leaves on small patches.'],
    moderate: ['Clip seedling leaf tips before transplanting only when eggs are visible; inspect new growth for mines.'],
    high: ['Check neighboring rows and remove beetles or heavily mined leaves by hand where practical.'],
    critical: ['Take prompt field sanitation measures if mining is widespread. Do not drag kerosene-treated ropes through paddies; they contaminate water and harm aquatic life.'],
  },
};

const UNKNOWN_RISK_ACTIONS = {
  rice_blast: ['Check new lesions weekly and follow locally recommended split nitrogen rates; no rice-specific risk score is available for this result.'],
  brown_spot: ['Monitor lesions and soil condition; perform a soil test before adding nutrients. No rice-specific risk score is available for this result.'],
  bacterial_leaf_blight: ['Avoid leaf injury and excess nitrogen while maintaining field sanitation. No rice-specific risk score is available for this result.'],
  rice_tungro: ['Watch young plants for stunting and yellowing; manage green leafhopper vectors before spread occurs. No rice-specific risk score is available for this result.'],
  sheath_blight: ['Check lower sheaths and avoid excess nitrogen. No rice-specific risk score is available for this result.'],
  rice_hispa: ['Inspect leaves for parallel feeding scars and mines; hand-remove visible beetles on small patches. No rice-specific risk score is available for this result.'],
};

const BIOLOGICAL_OPTIONS = {
  rice_blast: 'Prefer resistant seed and balanced nutrient management. Apply certified biological seed treatments (such as Trichoderma or Pseudomonas) where suitable.',
  brown_spot: 'Use mature compost and soil-test-guided nutrient correction; apply balanced organic amendments.',
  bacterial_leaf_blight: 'Choose a locally recommended resistant variety and rely on sanitation and balanced nitrogen.',
  rice_tungro: 'Use tolerant varieties, remove volunteer/ratoon rice where practical, and coordinate planting; insecticides do not cure the virus.',
  sheath_blight: 'Use recommended spacing and balanced nitrogen to open the canopy before considering any purchased input.',
  rice_hispa: 'Use hand removal and seedling-tip clipping where appropriate; avoid broad-spectrum sprays that also harm beneficial insects.',
};

const RICE_DISEASE_REMEDY_MATRIX = Object.fromEntries(
  Object.entries(RICE_REMEDY_MATRIX).map(([disease, riskPlans]) => [
    disease,
    Object.fromEntries(RISK_LEVELS.map((riskLevel) => [
      riskLevel,
      {
        riskLevel,
        actions: riskPlans[riskLevel],
        urgency: RISK_ACTIONS[riskLevel],
        lowInputOption: BIOLOGICAL_OPTIONS[disease],
      },
    ])),
  ]),
);

function normalizeDiseaseLabel(label) {
  if (typeof label !== 'string') return null;
  const key = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  return DISEASE_ALIASES[key] || null;
}

function normalizeRiskLevel(band) {
  if (typeof band !== 'string') return null;
  const key = band.trim().toLowerCase();
  if (key === 'medium') return 'moderate';
  return RISK_LEVELS.includes(key) ? key : null;
}

export function getRiceRemedyPlan(diseaseLabel, riskBand) {
  const disease = normalizeDiseaseLabel(diseaseLabel);
  if (!disease) return null;

  const riskLevel = normalizeRiskLevel(riskBand);
  if (!riskLevel) {
    return {
      disease,
      riskLevel: 'unknown',
      urgency: 'Rice-specific risk data is currently unavailable. Follow the direct field monitoring and treatment steps below.',
      actions: UNKNOWN_RISK_ACTIONS[disease],
      lowInputOption: BIOLOGICAL_OPTIONS[disease],
    };
  }

  return {
    disease,
    ...RICE_DISEASE_REMEDY_MATRIX[disease][riskLevel],
  };
}

export function normalizeRiceDiseaseLabel(label) {
  return normalizeDiseaseLabel(label);
}

export function normalizeRiceRiskBand(band) {
  return normalizeRiskLevel(band);
}
