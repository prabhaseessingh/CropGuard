// src/services/risk/riskRules.js
// Rule tables = DATA. One entry per disease; each rule: { id, input, label, max, steps[] }.
// steps are checked top-to-bottom, FIRST match wins. Operators: gte, gt, lt, lte, is (booleans).
// Every disease's rule `max` values must sum to 100 (checked at import in riskEngine.js).
//
// evidence:  'strong' | 'moderate' | 'weak'  = how well WEATHER ALONE is known to drive it.
// moistureGate: if that RH is known and below min, score is capped LOW (CONFIG.moistureCap, A10).
// gate:      for vector/pest species (Tungro, Hispa): weather says "conditions favour", not "it is here".
//            Without a farmer observation the score is capped at gate.unknownCap.
// maxScore:  hard ceiling for weakly-evidenced diseases.
// sources:   short names so they can go on a slide. VERIFY before you cite them as "validated".
//
// CHANGED vs v1 (python) is marked "CHANGED". Everything else for blast/BLB is v1 verbatim.

import { DISEASES as D } from './riskContract.js';

export const RULES = {
  // ───────────────────────── Rice blast (v1 weights; ONE change) ─────────────────────────
  [D.RICE_BLAST]: {
    evidence: 'strong',
    moistureGate: { input: 'rhMorningPct', min: 75 }, // A10
    sources: ['v1 scorecard (Meena et al. 2024, TNAU - verify 78% claim)', 'IMD/MAUSAM hispa+blast study', 'BAMIS Bangladesh crop-weather calendar', 'UAS Bangalore blast-weather study'],
    rules: [
      { id: 'solar', input: 'solarRadiation', label: 'Solar radiation (daylight mean, W/m2)', max: 30,
        steps: [{ lt: 250, pts: 30 }, { lt: 300, pts: 25 }, { lt: 350, pts: 15 }] }, // low radiation = cloudy = spores survive (v1)
      { id: 'rhMorning', input: 'rhMorningPct', label: 'Morning RH (%)', max: 30,
        steps: [{ gte: 90, pts: 30 }, { gte: 85, pts: 25 }, { gte: 75, pts: 15 }] }, // IMD & BAMIS both cite >90%
      // CHANGED: v1 scored Tmin 20-28 as optimum. IMD (<23.5), BAMIS night temp 16-20, UAS Bangalore 16.5-19.3
      // all point to COOLER nights; warm nights (>25) are not blast-favourable. The team's research report gives 17-28C overall, so the
      // full-score range starts at 17. Edit here if your TNAU source says otherwise.
      { id: 'tempMin', input: 'tempMinC', label: 'Minimum temperature (C)', max: 25,
        steps: [{ gte: 17, lt: 25, pts: 25 }, { gte: 14, lt: 17, pts: 15 }, { gte: 25, lt: 28, pts: 15 }] },
      { id: 'leafWet', input: 'leafWetnessHours', label: 'Leaf wetness (h/day)', max: 15,
        steps: [{ gte: 8, pts: 15 }, { gte: 5.9, pts: 10 }, { gte: 3, pts: 5 }] },
    ],
  },

  // ───────────────────────── Bacterial leaf blight (v1 weights; OR-rule split) ─────────────────────────
  [D.BACTERIAL_LEAF_BLIGHT]: {
    evidence: 'strong',
    moistureGate: { input: 'rhMorningPct', min: 70 }, // A10
    sources: ['v1 scorecard (Suresh 2013 / Sharma & Thind 2007 - verify)', 'IRRI/Pacific Pests datasheet: 25-34C, RH>70%', 'BAMIS: 28-30C, RH 80-90%, rain>30mm', 'Nellore AP study: RH>91% days, wind positive'],
    rules: [
      { id: 'tempMean', input: 'tempMeanC', label: 'Mean temperature (C)', max: 30,
        steps: [{ gte: 25, lte: 30, pts: 30 }, { gte: 20, lt: 25, pts: 15 }, { gt: 30, lte: 35, pts: 15 }] },
      { id: 'rhMorning', input: 'rhMorningPct', label: 'Morning RH (%)', max: 30,
        steps: [{ gte: 90, pts: 30 }, { gte: 80, pts: 20 }, { gte: 70, pts: 10 }] },
      // CHANGED: v1 had ONE "wounding" rule (wind>10 OR rain>50 => 20 pts). Split into two additive rules (10+10)
      // so that a missing wind (or rain) value does not zero the whole factor under the missing-data policy.
      { id: 'wind', input: 'windSpeed', label: 'Wind (km/h)', max: 10, steps: [{ gt: 10, pts: 10 }, { gt: 5, pts: 5 }] },
      { id: 'rain', input: 'rainfallMm', label: 'Rain over window (mm)', max: 10, steps: [{ gte: 50, pts: 10 }, { gte: 10, pts: 5 }] },
      { id: 'nitrogen', input: 'nitrogenKgHa', label: 'Nitrogen applied (kg/ha)', max: 20, steps: [{ gt: 120, pts: 20 }, { gte: 80, pts: 10 }] },
    ],
  },

  // ───────────────────────── Brown spot (NEW) ─────────────────────────
  // Stress disease: humid + warm + long wetness, but ALSO nutrient-poor / drought-stressed crops.
  // NOTE the N rule is INVERTED vs the other diseases: LOW nitrogen raises risk.
  [D.BROWN_SPOT]: {
    evidence: 'moderate',
    moistureGate: { input: 'rhMorningPct', min: 80 }, // A10
    sources: ['Sri Lanka DOA: 16-36C, RH 86-100%', 'Review (Dasgupta & Chattopadhyay 1977): RH>90%, 24-30C', 'LMS/SU: leaf wetness 8-24 h', 'Wikipedia/Plantwise: drought + low soil nutrients', 'BAMIS: 28-30C, high RH, cloudy'],
    rules: [
      { id: 'rhMorning', input: 'rhMorningPct', label: 'Morning RH (%)', max: 25,
        steps: [{ gte: 90, pts: 25 }, { gte: 86, pts: 18 }, { gte: 80, pts: 8 }] },
      { id: 'tempMean', input: 'tempMeanC', label: 'Mean temperature (C)', max: 25, // optimum 25-30; tolerated 16-36
        steps: [{ gte: 25, lte: 30, pts: 25 }, { gte: 20, lt: 25, pts: 12 }, { gt: 30, lte: 36, pts: 12 }] },
      { id: 'leafWet', input: 'leafWetnessHours', label: 'Leaf wetness (h/day)', max: 20,
        steps: [{ gte: 8, pts: 20 }, { gte: 5, pts: 10 }] },
      // ASSUMPTION: <40 kg N/ha = clearly deficient, <80 = marginal. Only meaningful after tillering (early season N is naturally low).
      { id: 'nitrogenLow', input: 'nitrogenKgHa', label: 'Low nitrogen (kg/ha)', max: 20,
        steps: [{ lt: 40, pts: 20 }, { lt: 80, pts: 10 }] },
      { id: 'sunshine', input: 'sunshineHours', label: 'Sunshine (h/day)', max: 10, // cloudy weather favours (BAMIS)
        steps: [{ lt: 4, pts: 10 }, { lt: 6, pts: 5 }] },
    ],
  },

  // ───────────────────────── Sheath blight (NEW) ─────────────────────────
  [D.SHEATH_BLIGHT]: {
    evidence: 'strong',
    moistureGate: { input: 'rhMorningPct', min: 75 }, // A10
    sources: ['TNAU Agritech: RH 96-100%, 28-32C, high N, close spacing', 'IRRI Rice Knowledge Bank / Lucid: 28-32C, RH 85-100%', 'APS: 28-32C, RH>=95%, dense canopy, N overuse', 'Punjab (PK) pest-warning: 28-32C, RH 85-100%'],
    rules: [
      { id: 'tempMean', input: 'tempMeanC', label: 'Mean temperature (C)', max: 30,
        steps: [{ gte: 28, lte: 32, pts: 30 }, { gte: 25, lt: 28, pts: 15 }, { gt: 32, lte: 35, pts: 15 }] },
      { id: 'rhMorning', input: 'rhMorningPct', label: 'Morning RH (%)', max: 30, // canopy RH tracks the HIGHER of the daily RH values
        steps: [{ gte: 95, pts: 30 }, { gte: 85, pts: 20 }, { gte: 75, pts: 8 }] },
      { id: 'nitrogen', input: 'nitrogenKgHa', label: 'Nitrogen applied (kg/ha)', max: 20, steps: [{ gt: 120, pts: 20 }, { gte: 80, pts: 10 }] },
      // ASSUMPTION: "frequent rain" approximated by total rain over the window (A6); we have no rainy-day count.
      { id: 'rain', input: 'rainfallMm', label: 'Rain over window (mm)', max: 10, steps: [{ gte: 20, pts: 10 }, { gte: 5, pts: 5 }] },
      { id: 'canopy', input: 'denseCanopy', label: 'Dense canopy / close spacing', max: 10, steps: [{ is: true, pts: 10 }] },
    ],
  },

  // ───────────────────────── Bacterial leaf streak (NEW) ─────────────────────────
  [D.BACTERIAL_LEAF_STREAK]: {
    evidence: 'moderate',
    moistureGate: { input: 'rhMorningPct', min: 70 }, // A10
    sources: ['CGIAR genebank / Rice Diseases 2nd ed.: rain, RH>80%, >30C', 'Plantix + Pinoy Rice: rain, humidity, wounds, excess N', 'Plantwise factsheet: frequent rain, rain splash'],
    rules: [
      { id: 'rhMorning', input: 'rhMorningPct', label: 'Morning RH (%)', max: 25, steps: [{ gte: 90, pts: 25 }, { gte: 80, pts: 18 }, { gte: 70, pts: 8 }] },
      // ASSUMPTION: the ">30C" in the source is read as roughly a MEAN of >=28C (a 30C mean is very hot). Tighten if needed.
      { id: 'tempMean', input: 'tempMeanC', label: 'Mean temperature (C)', max: 25,
        steps: [{ gte: 28, pts: 25 }, { gte: 25, lt: 28, pts: 15 }, { gte: 22, lt: 25, pts: 5 }] },
      { id: 'rain', input: 'rainfallMm', label: 'Rain over window (mm)', max: 20, steps: [{ gte: 30, pts: 20 }, { gte: 10, pts: 10 }] },
      { id: 'wind', input: 'windSpeed', label: 'Wind (km/h)', max: 10, steps: [{ gt: 10, pts: 10 }, { gt: 5, pts: 5 }] },
      { id: 'nitrogen', input: 'nitrogenKgHa', label: 'Nitrogen applied (kg/ha)', max: 20, steps: [{ gt: 120, pts: 20 }, { gte: 80, pts: 10 }] },
    ],
  },

  // ───────────────────────── Rice hispa (NEW; insect pest) ─────────────────────────
  // Sources CONFLICT on temperature: IMD says Tmax<32 & Tmin<24.5 (cool, cloudy, humid); BAMIS says Tmax 32-35 & Tmin 24-26.
  // I followed IMD + IRRI ("minimum day-night temperature difference, high RH"). Flip tempMax steps if you prefer BAMIS.
  [D.HISPA]: {
    evidence: 'moderate',
    gate: { key: 'vectorSeen', unknownCap: 54, multipliers: { none: 0.5, few: 1.0, many: 1.3 }, neighbourBoost: 1.0 }, // 54 = top of 'moderate'
    sources: ['IMD/MAUSAM weather-based hispa study: morning RH>90, afternoon RH>80, cloudy, Tmax<32, Tmin<24.5', 'IRRI Rice Knowledge Bank: heavy rain, small day-night range, high RH, weeds, heavy fertilizer, close spacing', 'BAMIS Bangladesh pests page (conflicting temperatures)'],
    rules: [
      { id: 'rhMorning', input: 'rhMorningPct', label: 'Morning RH (%)', max: 25, steps: [{ gte: 90, pts: 25 }, { gte: 80, pts: 12 }] },
      { id: 'rhEvening', input: 'rhEveningPct', label: 'Afternoon RH (%)', max: 15, steps: [{ gte: 80, pts: 15 }, { gte: 70, pts: 8 }] },
      { id: 'tempMax', input: 'tempMaxC', label: 'Maximum temperature (C)', max: 15, steps: [{ lt: 32, pts: 15 }, { lt: 35, pts: 8 }] },
      { id: 'diurnal', input: 'diurnalRangeC', label: 'Day-night range (C)', max: 15, steps: [{ lt: 8, pts: 15 }, { lt: 10, pts: 8 }] },
      { id: 'sunshine', input: 'sunshineHours', label: 'Sunshine (h/day)', max: 10, steps: [{ lt: 4, pts: 10 }, { lt: 6, pts: 5 }] },
      { id: 'nitrogen', input: 'nitrogenKgHa', label: 'Nitrogen applied (kg/ha)', max: 10, steps: [{ gt: 120, pts: 10 }, { gte: 80, pts: 5 }] },
      { id: 'rain', input: 'rainfallMm', label: 'Rain over window (mm)', max: 10, steps: [{ gte: 30, pts: 10 }, { gte: 10, pts: 5 }] },
    ],
  },

  // ───────────────────────── Rice tungro (NEW; virus spread by green leafhopper) ─────────────────────────
  // WEAK weather evidence: papers link the VECTOR to RH(+) and min temp(-); rain was a weak predictor (BRRI 2024).
  // The observation gate does most of the work: no sighting => capped inside 'moderate' (49).
  [D.TUNGRO]: {
    evidence: 'weak',
    gate: { key: 'vectorSeen', unknownCap: 49, multipliers: { none: 0.4, few: 1.0, many: 1.4 }, neighbourBoost: 1.3 },
    sources: ['TNAU Aduthurai (Raju et al.): GLH vs RH(+), Tmin(-)', 'BRRI 2024 (Islam): evening RH ~70%, Tmin<17 (Jul-Sep), abundant GLH in seedbed', 'Indonesian N-dose study: more N => more GLH', 'IIRR survey: 10-15 GLH per sweep = high vector pressure'],
    rules: [
      { id: 'rhEvening', input: 'rhEveningPct', label: 'Afternoon RH (%)', max: 25, steps: [{ gte: 70, pts: 25 }, { gte: 60, pts: 12 }] },
      { id: 'tempMin', input: 'tempMinC', label: 'Minimum temperature (C)', max: 25, steps: [{ lt: 22, pts: 25 }, { lt: 25, pts: 12 }] },
      { id: 'rhMorning', input: 'rhMorningPct', label: 'Morning RH (%)', max: 20, steps: [{ gte: 85, pts: 20 }, { gte: 75, pts: 10 }] },
      { id: 'nitrogen', input: 'nitrogenKgHa', label: 'Nitrogen applied (kg/ha)', max: 15, steps: [{ gt: 120, pts: 15 }, { gte: 80, pts: 8 }] },
      { id: 'water', input: 'standingWater', label: 'Continuously flooded field', max: 15, steps: [{ is: true, pts: 15 }] },
    ],
  },

  // ───────────────────────── Downy mildew (NEW; WEAKEST evidence) ─────────────────────────
  // Sclerophthora macrospora ("yellow wilt" of rice) is a minor rice disease. I found NO quantified rice weather thresholds,
  // only: needs standing water / waterlogging, wet cool-to-warm weather, RH>90% for ~10 h (wheat datasheet, other crops).
  // So: indicative only, hard-capped at 'moderate'. Ask Akshar where this class came from; dropping it is a legitimate choice.
  [D.DOWNY_MILDEW]: {
    evidence: 'weak',
    moistureGate: { input: 'rhMorningPct', min: 80 }, // A10
    maxScore: 54, // top of 'moderate'
    sources: ['Herbiguide (wheat datasheet): waterlogging, RH>90% for 10 h', 'Purdue/Bayer (maize crazy top): saturated soil, cool temps', 'No rice-specific threshold study found'],
    rules: [
      { id: 'water', input: 'standingWater', label: 'Standing / waterlogged field', max: 35, steps: [{ is: true, pts: 35 }] },
      { id: 'rhMorning', input: 'rhMorningPct', label: 'Morning RH (%)', max: 20, steps: [{ gte: 90, pts: 20 }, { gte: 80, pts: 10 }] },
      { id: 'tempMean', input: 'tempMeanC', label: 'Mean temperature (C)', max: 20, steps: [{ gte: 18, lte: 26, pts: 20 }, { gt: 26, lte: 30, pts: 8 }] },
      { id: 'rain', input: 'rainfallMm', label: 'Rain over window (mm)', max: 15, steps: [{ gte: 20, pts: 15 }, { gte: 5, pts: 7 }] },
      { id: 'leafWet', input: 'leafWetnessHours', label: 'Leaf wetness (h/day)', max: 10, steps: [{ gte: 10, pts: 10 }, { gte: 6, pts: 5 }] },
    ],
  },
};
