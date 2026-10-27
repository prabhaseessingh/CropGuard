// src/services/risk/riskEngine.js
// One generic evaluator for every rule table. Pure JS (worker-safe, testable in node).
import {
  CULTIVAR_MULTIPLIER, CONFIDENCE, MIN_EVALUABLE_FRACTION,
  normalizeInput, scoreToBand,
} from './riskContract.js';
import { RULES } from './riskRules.js';
import { CONFIG } from './riskConfig.js';

// Dev guard: every disease's rule weights must sum to exactly 100.
for (const [d, def] of Object.entries(RULES)) {
  const sum = def.rules.reduce((a, r) => a + r.max, 0);
  if (sum !== 100) throw new Error(`riskRules: ${d} weights sum to ${sum}, expected 100`);
}

/** Add derived inputs. Null stays null. */
function derive(inp) {
  const both = inp.tempMinC !== null && inp.tempMaxC !== null;

  // Combine rainfall and irrigation depth into total water input (mm)
  const rain = inp.rainfallMm ?? null;
  const irrig = inp.irrigationDepthMm ?? null;
  const totalWaterMm = (rain !== null || irrig !== null)
    ? (rain ?? 0) + (irrig ?? 0)
    : null;

  // Auto-confirm standing water if soil moisture probe confirms saturation (>= 85%)
  const autoStandingWater = inp.standingWater !== null
    ? inp.standingWater
    : (inp.soilMoisturePct !== null && inp.soilMoisturePct >= 85 ? true : null);

  return {
    ...inp,
    tempMeanC: both ? (inp.tempMinC + inp.tempMaxC) / 2 : null,
    diurnalRangeC: both ? inp.tempMaxC - inp.tempMinC : null,
    rainfallMm: totalWaterMm !== null ? totalWaterMm : inp.rainfallMm,
    standingWater: autoStandingWater,
  };
}

function stepMatches(s, v) {
  if (s.is !== undefined) return v === s.is;
  if (typeof v !== 'number') return false;
  if (s.gte !== undefined && !(v >= s.gte)) return false;
  if (s.gt !== undefined && !(v > s.gt)) return false;
  if (s.lte !== undefined && !(v <= s.lte)) return false;
  if (s.lt !== undefined && !(v < s.lt)) return false;
  return true;
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** @returns {import('./riskContract.js').RiskOutput} */
export function calculateRisk(disease, rawInput) {
  const def = RULES[disease];
  if (!def) throw new Error(`Unknown disease '${disease}'. Valid: ${Object.keys(RULES).join(', ')}`);

  const inp = derive(normalizeInput(rawInput));
  let earned = 0;
  let available = 0;
  const drivers = [];
  const missingInputs = [];

  for (const r of def.rules) {
    const v = inp[r.input];
    if (v === null || v === undefined) { missingInputs.push(r.input); continue; } // skipped, NOT defaulted
    available += r.max;
    const step = r.steps.find((s) => stepMatches(s, v));
    const pts = step ? step.pts : 0;
    earned += pts;
    drivers.push({ factor: r.id, points: pts, maxPoints: r.max, note: `${r.label}: ${typeof v === 'number' ? Math.round(v * 10) / 10 : v}` });
  }
  drivers.sort((a, b) => b.points - a.points);

  const base = {
    disease, drivers, missingInputs, evidence: def.evidence, capped: false,
    source: inp.source, computedAt: Date.now(),
    dataAgeHours: Math.max(0, Math.round(((Date.now() - inp.fetchedAt) / 3.6e6) * 10) / 10),
  };

  if (available / 100 < MIN_EVALUABLE_FRACTION) {
    return { ...base, score: null, band: null, confidence: CONFIDENCE.INSUFFICIENT, multiplier: 1 };
  }

  let multiplier = CULTIVAR_MULTIPLIER[inp.cultivarResistance];
  let cap = def.maxScore ?? null;

  if (def.conditionGate && inp[def.conditionGate.input] !== def.conditionGate.value) {
    cap = Math.min(cap ?? 100, def.conditionGate.otherwiseMaxScore);
  }

  if (def.gate) {
    const seen = inp.observations?.vectorSeen;
    if (seen == null) cap = Math.min(cap ?? 100, def.gate.unknownCap);
    else multiplier *= def.gate.multipliers[seen] ?? 1;
    if (inp.observations?.neighbourInfected) multiplier *= def.gate.neighbourBoost ?? 1;
  }

  const raw = earned + CONFIG.missingFill * (100 - available);  // A9: unknown inputs count as missingFill x max
  if (def.moistureGate) {                                       // A10
    const rh = inp[def.moistureGate.input];
    if (rh !== null && rh < def.moistureGate.min) cap = Math.min(cap ?? 100, CONFIG.moistureCap);
  }
  let score = raw * multiplier;
  let capped = false;
  if (cap !== null && score > cap) { score = cap; capped = true; }
  score = Math.round(clamp(score, 0, 100) * 10) / 10;

  return {
    ...base, score, band: scoreToBand(score), capped, multiplier: Math.round(multiplier * 100) / 100,
    confidence: (available === 100 && !inp.rainApproximated && !inp.rhUncertain && inp.source !== 'sensor')
      ? CONFIDENCE.FULL
      : CONFIDENCE.PARTIAL,
  };
}

/** All ENABLED diseases at once (CONFIG.enabledDiseases = the 6 with remedy cards). */
export const calculateAllRisks = (input) => CONFIG.enabledDiseases.map((d) => calculateRisk(d, input));
export { RULES };
