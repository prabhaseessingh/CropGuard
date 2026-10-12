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
  high: 'Mark the affected patch today and contact your local KVK or agriculture extension worker promptly.',
  critical: 'Seek same-day local extension advice, especially if symptoms are spreading or the crop is near heading. Do not apply a pesticide without field confirmation and label guidance.',
};

const RICE_REMEDY_MATRIX = {
  rice_blast: {
    low: ['Use a locally recommended blast-resistant variety for the next planting and keep a record of new spindle-shaped lesions.'],
    moderate: ['Avoid excess or late nitrogen; follow split rates guided by a leaf-colour chart or local nutrient recommendation. Inspect leaves and panicle necks twice a week.'],
    high: ['Avoid carrying wet, suspect leaves between plots. Ask the KVK to confirm the diagnosis and recommend a locally adapted resistant variety.'],
    critical: ['Get urgent advice if lesions reach the necks or whiteheads appear. Keep infected straw away from seed and nursery beds; do not burn or spray by default.'],
  },
  brown_spot: {
    low: ['Maintain soil fertility with available mature compost and monitor whether oval brown lesions are increasing.'],
    moderate: ['Request a soil test; correct potassium or zinc only when a local recommendation confirms a deficiency. Keep irrigation and drainage even.'],
    high: ['Have the field and soil condition checked promptly. Avoid unverified fertilizer additions; use a locally recommended tolerant variety next season.'],
    critical: ['Seek prompt extension advice if lesions are spreading to grain husks or seedlings. Save a sample and check for nutrient stress before buying inputs.'],
  },
  bacterial_leaf_blight: {
    low: ['Use a locally recommended resistant variety and avoid injuring leaves during field work.'],
    moderate: ['Avoid excess nitrogen and prevent drainage or irrigation water from carrying suspect plant material into neighboring plots.'],
    high: ['Mark affected rows, minimize movement through wet foliage, and ask the KVK to confirm the disease; systemic infection is not cured by a foliar spray.'],
    critical: ['Contact the KVK promptly if leaf-edge lesions are advancing or seedlings wilt. Do not use antibiotic mixtures or copper sprays without locally authorized advice.'],
  },
  rice_tungro: {
    low: ['Check young plants weekly for stunting and yellow-to-orange leaf discoloration; use a locally recommended tolerant variety.'],
    moderate: ['Remove volunteer rice and ratoon hosts where practical, and coordinate planting timing with nearby growers to reduce overlapping host crops.'],
    high: ['Ask the KVK to confirm suspected tungro and check for leafhoppers. Rogue clearly affected plants only with local guidance; avoid blanket insecticide spraying.'],
    critical: ['Seek same-day extension advice for rapidly spreading stunting or yellowing. There is no curative spray for the virus; focus on confirmed diagnosis and vector/host management.'],
  },
  sheath_blight: {
    low: ['Inspect lower sheaths near the waterline weekly and avoid excess nitrogen that creates a dense canopy.'],
    moderate: ['Follow locally recommended plant spacing and split nitrogen rates; check whether lesions are moving upward from lower sheaths.'],
    high: ['Mark affected patches and get advice on canopy density and irrigation. Avoid prolonged stagnant deep water where feasible without stressing the crop.'],
    critical: ['Contact the KVK promptly if sheath lesions are climbing toward the flag leaf or lodging begins. Keep field operations and water movement from spreading infested residues.'],
  },
  rice_hispa: {
    low: ['Inspect seedlings and leaves weekly; hand-remove visible beetles or mined leaves on small patches.'],
    moderate: ['Clip seedling leaf tips before transplanting only when eggs are visible and local extension recommends it; inspect new growth for mines.'],
    high: ['Check neighboring rows and remove beetles or heavily mined leaves by hand where practical; ask the KVK to verify the pest before any input is used.'],
    critical: ['Seek prompt field advice if mining is widespread. Do not drag kerosene-treated ropes through paddies; they can contaminate water and harm aquatic life.'],
  },
};

const UNKNOWN_RISK_ACTIONS = {
  rice_blast: ['Check new lesions weekly and follow locally recommended split nitrogen rates; no rice-specific risk score is available for this result.'],
  brown_spot: ['Monitor lesions and soil condition; ask for a soil test before adding nutrients. No rice-specific risk score is available for this result.'],
  bacterial_leaf_blight: ['Avoid leaf injury and excess nitrogen while seeking local confirmation. No rice-specific risk score is available for this result.'],
  rice_tungro: ['Watch young plants for stunting and yellowing and seek confirmation before managing leafhoppers. No rice-specific risk score is available for this result.'],
  sheath_blight: ['Check lower sheaths and avoid excess nitrogen. No rice-specific risk score is available for this result.'],
  rice_hispa: ['Inspect leaves for parallel feeding scars and mines; hand-remove visible beetles on small patches. No rice-specific risk score is available for this result.'],
};

const BIOLOGICAL_OPTIONS = {
  rice_blast: 'Prefer resistant seed and balanced nutrient management. Ask the KVK whether a locally tested biological seed treatment is available.',
  brown_spot: 'Use mature compost and soil-test-guided nutrient correction; avoid unverified foliar mixtures.',
  bacterial_leaf_blight: 'Choose a locally recommended resistant variety and rely on sanitation and balanced nitrogen rather than unverified sprays.',
  rice_tungro: 'Use tolerant varieties, remove volunteer/ratoon rice where practical, and coordinate planting; insecticides do not cure the virus.',
  sheath_blight: 'Use recommended spacing and balanced nitrogen to open the canopy before considering any purchased input.',
  rice_hispa: 'Use hand removal and seedling-tip clipping where locally advised; avoid broad-spectrum sprays that also harm beneficial insects.',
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
      urgency: 'Rice-specific risk data is unavailable. Use the cautious monitoring steps below and ask your local KVK for field guidance.',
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
