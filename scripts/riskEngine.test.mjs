// scripts/riskEngine.test.mjs
// Run with: node scripts/riskEngine.test.mjs
// Tests that scoring behaviour is unchanged after UI-only changes.
import { calculateAllRisks, RULES } from '../src/services/risk/riskEngine.js';
import { normalizeInput, toRiskScoreRecord, CONFIDENCE } from '../src/services/risk/riskContract.js';
import { CONFIG } from '../src/services/risk/riskConfig.js';

let pass = 0, fail = 0;
const assert = (label, actual, expected) => {
  if (actual === expected) { console.log(`  ✅ ${label}`); pass++; }
  else { console.error(`  ❌ ${label}\n     expected: ${JSON.stringify(expected)}\n     got:      ${JSON.stringify(actual)}`); fail++; }
};
const approx = (label, actual, expected, tol = 0.5) => {
  if (typeof actual === 'number' && Math.abs(actual - expected) <= tol) { console.log(`  ✅ ${label} (${actual})`); pass++; }
  else { console.error(`  ❌ ${label}\n     expected: ~${expected} (±${tol})\n     got:      ${actual}`); fail++; }
};

// ── Rule integrity (engine throws on import if weights ≠ 100) ─────────────────
console.log('\n[1] Rule weight integrity');
for (const [d, def] of Object.entries(RULES)) {
  const sum = def.rules.reduce((a, r) => a + r.max, 0);
  assert(`${d} weights sum to 100`, sum, 100);
}

// ── No input → insufficient for all ─────────────────────────────────────────
console.log('\n[2] Empty input → all insufficient');
const emptyResults = calculateAllRisks({});
for (const r of emptyResults) {
  assert(`${r.disease} confidence=insufficient`, r.confidence, CONFIDENCE.INSUFFICIENT);
  assert(`${r.disease} score=null`, r.score, null);
}

// ── Moisture gate: low RH → score capped at 29 ────────────────────────────────
console.log('\n[3] Moisture gate: arid conditions cap all diseases at ≤29');
const arid = calculateAllRisks({ tempMinC: 18, tempMaxC: 38, rhMorningPct: 45, rainfallMm: 0, windSpeed: 8, solarRadiation: 600, sunshineHours: 10, leafWetnessHours: 0 });
for (const r of arid) {
  if (r.score !== null) assert(`${r.disease} capped or low`, r.score <= 29, true);
}

// ── v1 default values: blast should be ~75 ────────────────────────────────────
console.log('\n[4] v1 default values: blast ≈75, band=high or critical');
const v1 = calculateAllRisks({ solarRadiation: 330, rhMorningPct: 85, tempMinC: 22, leafWetnessHours: 6 });
const blast = v1.find(r => r.disease === 'rice_blast');
approx('blast score ≈75', blast?.score, 75, 3);

// ── Downy mildew conditionGate: without standing water → capped at 29 ─────────
console.log('\n[5] Downy mildew conditionGate: no standing water → score ≤29');
const mildewNoWater = calculateAllRisks({ tempMinC: 20, tempMaxC: 28, rhMorningPct: 92, rainfallMm: 30, leafWetnessHours: 10, standingWater: false });
const dmNoWater = mildewNoWater.find(r => r.disease === 'downy_mildew');
if (dmNoWater?.score !== null) assert('downy_mildew score ≤29 without standing water', dmNoWater.score <= 29, true);

// ── Downy mildew: with standing water → can exceed 29 ─────────────────────────
console.log('\n[6] Downy mildew conditionGate: standing water present → score can exceed 29');
const mildewWater = calculateAllRisks({ tempMinC: 20, tempMaxC: 28, rhMorningPct: 92, rainfallMm: 30, leafWetnessHours: 10, standingWater: true });
const dmWater = mildewWater.find(r => r.disease === 'downy_mildew');
assert('downy_mildew score >29 with standing water', dmWater?.score > 29, true);

// ── Sheath blight: denseCanopy=true adds 12.5 pts vs null ─────────────────────
console.log('\n[7] Sheath blight: denseCanopy adds 12.5 pts');
const sheathBase = { tempMinC: 26, tempMaxC: 32, rhMorningPct: 96, rainfallMm: 25 };
const sbNoCanopy = calculateAllRisks({ ...sheathBase, denseCanopy: false }).find(r => r.disease === 'sheath_blight');
const sbCanopy   = calculateAllRisks({ ...sheathBase, denseCanopy: true  }).find(r => r.disease === 'sheath_blight');
const diff = (sbCanopy?.score ?? 0) - (sbNoCanopy?.score ?? 0);
approx('denseCanopy adds ~12.5 pts to sheath_blight', diff, 12.5, 1.5);

// ── Cultivar multiplier ────────────────────────────────────────────────────────
// Use a moderate-RH input so scores don't all clamp to 100 before we can compare them.
console.log('\n[8] Cultivar multiplier: resistant < medium < susceptible');
const base = { tempMinC: 17, tempMaxC: 26, rhMorningPct: 78, rainfallMm: 10, solarRadiation: 280, leafWetnessHours: 5 };
const med  = calculateAllRisks({ ...base, cultivarResistance: 'medium'      }).find(r => r.disease === 'rice_blast');
const susc = calculateAllRisks({ ...base, cultivarResistance: 'susceptible' }).find(r => r.disease === 'rice_blast');
const res  = calculateAllRisks({ ...base, cultivarResistance: 'resistant'   }).find(r => r.disease === 'rice_blast');
assert('susceptible > medium', susc?.score > med?.score, true);
assert('medium > resistant',   med?.score  > res?.score, true);

// ── toRiskScoreRecord: insufficient → null ─────────────────────────────────────
console.log('\n[9] toRiskScoreRecord returns null for insufficient');
const insufficientOut = emptyResults[0];
const rec = toRiskScoreRecord(insufficientOut);
assert('insufficient result → null record', rec, null);

// ── Monsoon: high scores everywhere ───────────────────────────────────────────
console.log('\n[10] Monsoon scenario: blast + BLB + sheath_blight all ≥55 (high/critical)');
const monsoon = { tempMinC: 25, tempMaxC: 32, rhMorningPct: 95, rhEveningPct: 85, rainfallMm: 60, windSpeed: 12, solarRadiation: 200, sunshineHours: 2, leafWetnessHours: 10, cultivarResistance: 'susceptible', denseCanopy: true, standingWater: true };
const mResults = calculateAllRisks(monsoon);
for (const disease of ['rice_blast', 'bacterial_leaf_blight', 'sheath_blight']) {
  const r = mResults.find(x => x.disease === disease);
  assert(`${disease} band is high or critical in monsoon`, r?.score >= 55, true);
}

// ── normalizeInput clamps and accepts booleans ────────────────────────────────
console.log('\n[11] normalizeInput: clamps out-of-range values');
const ni = normalizeInput({ tempMinC: -999, tempMaxC: 9999, rhMorningPct: 150, standingWater: true, denseCanopy: false });
assert('tempMinC clamped to -10', ni.tempMinC, -10);
assert('tempMaxC clamped to 60',  ni.tempMaxC, 60);
assert('rhMorningPct clamped to 100', ni.rhMorningPct, 100);
assert('standingWater kept as boolean true', ni.standingWater, true);
assert('denseCanopy kept as boolean false', ni.denseCanopy, false);

// ── Summary ───────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(50)}`);
console.log(`Tests: ${pass + fail} | ✅ ${pass} passed | ❌ ${fail} failed`);
if (fail > 0) process.exit(1);
