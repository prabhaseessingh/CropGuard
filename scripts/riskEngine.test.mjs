// scripts/riskEngine.test.mjs
// Run with: node scripts/riskEngine.test.mjs
// Tests that scoring behaviour is unchanged after UI-only changes.
import { calculateAllRisks, RULES } from '../src/services/risk/riskEngine.js';
import { normalizeInput, toRiskScoreRecord, CONFIDENCE } from '../src/services/risk/riskContract.js';
import { CONFIG } from '../src/services/risk/riskConfig.js';
import { getConditions, fuse } from '../src/services/risk/weatherService.js';
import { sensorFeatures } from '../src/services/risk/sensorAdapter.js';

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
console.log('\n[7] Sheath blight: denseCanopy adds 10 pts');
const sheathBase = { tempMinC: 26, tempMaxC: 32, rhMorningPct: 96, rainfallMm: 25 };
const sbNoCanopy = calculateAllRisks({ ...sheathBase, denseCanopy: false }).find(r => r.disease === 'sheath_blight');
const sbCanopy   = calculateAllRisks({ ...sheathBase, denseCanopy: true  }).find(r => r.disease === 'sheath_blight');
const diff = (sbCanopy?.score ?? 0) - (sbNoCanopy?.score ?? 0);
approx('denseCanopy adds ~10 pts to sheath_blight', diff, 10, 1.5);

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

// ── Hardware-First enforcement: Case 4 blocks API-only scoring ────────────
console.log('\n[12] Hardware-First check: Case 4 (online but sensor missing/stale)');
const case4Res = await getConditions({
  lat: 12.97, lon: 77.59,
  sensorRows: [], // no sensor rows
  online: true,
  fetchImpl: async () => ({
    ok: true,
    json: async () => ({
      hourly: { time: ['2026-10-26T00:00'], temperature_2m: [25], relative_humidity_2m: [80], precipitation: [0], wind_speed_10m: [5], shortwave_radiation: [300] }
    })
  })
});
assert('Case 4 status is sensor_required', case4Res.status, 'sensor_required');
assert('Case 4 input is null', case4Res.input, null);

// ── Offline Sensor Rain Approximation ─────────────────────────────────────────
console.log('\n[13] Sensor rain approximation from analog rain_raw readings');
const now = Date.now();
const rainSensorRows = [
  // 1 hour ago: light rain (ADC 2500) -> 1.5 mm
  { rtc: null, timestamp: now - 3600000, temperature: 26, humidity: 75, leaf_wet_raw: 1500, rain_raw: 2500 },
  // 2 hours ago: moderate rain (ADC 1800) -> 4.0 mm
  { rtc: null, timestamp: now - 7200000, temperature: 25, humidity: 78, leaf_wet_raw: 1500, rain_raw: 1800 },
];
const sf = sensorFeatures(rainSensorRows, now);
assert('sensor features usable', sf.usable, true);
approx('approx rainfallMm is ~5.5 mm', sf.features.rainfallMm, 5.5, 0.2);

// ── Confidence score adjustments ──────────────────────────────────────────────
console.log('\n[14] Confidence score adjustments');
const offlineInput = {
  tempMinC: 22, tempMaxC: 30, rhMorningPct: 75, leafWetnessHours: 8,
  rainfallMm: 5.5, rainApproximated: true,
  source: 'sensor'
};
const offlineBlast = calculateAllRisks(offlineInput).find(r => r.disease === 'rice_blast');
assert('offline approximated rain yields partial confidence', offlineBlast?.confidence, CONFIDENCE.PARTIAL);

const onlineInput = {
  tempMinC: 22, tempMaxC: 30, rhMorningPct: 75, leafWetnessHours: 8,
  rainfallMm: 15, rainApproximated: false, windSpeed: 8, solarRadiation: 300,
  source: 'live'
};
const onlineBlast = calculateAllRisks(onlineInput).find(r => r.disease === 'rice_blast');
assert('full live data yields full confidence', onlineBlast?.confidence, CONFIDENCE.FULL);

// ── Soil Drought Stress (Brown Spot) ─────────────────────────────────────────
console.log('\n[15] Brown spot: soil drought stress (low moisture %)');
const bsBase = { tempMinC: 26, tempMaxC: 30, rhMorningPct: 90, leafWetnessHours: 8, sunshineHours: 3 };
const bsMoist = calculateAllRisks({ ...bsBase, soilMoisturePct: 70 }).find(r => r.disease === 'brown_spot');
const bsDry   = calculateAllRisks({ ...bsBase, soilMoisturePct: 25 }).find(r => r.disease === 'brown_spot');
const bsDiff = (bsDry?.score ?? 0) - (bsMoist?.score ?? 0);
approx('soil drought adds 15 pts to brown_spot', bsDiff, 15, 1.5);

// ── Soil Temperature (Sheath Blight) ──────────────────────────────────────────
console.log('\n[16] Sheath blight: soil temperature sclerotial activation (28-32C)');
const sbSoilCold = calculateAllRisks({ ...sheathBase, soilTempC: 18 }).find(r => r.disease === 'sheath_blight');
const sbSoilWarm = calculateAllRisks({ ...sheathBase, soilTempC: 29 }).find(r => r.disease === 'sheath_blight');
const sbTempDiff = (sbSoilWarm?.score ?? 0) - (sbSoilCold?.score ?? 0);
approx('optimal soil temp (28-32C) adds 15 pts to sheath_blight', sbTempDiff, 15, 1.5);

// ── Water Flow + Rainfall Combination ─────────────────────────────────────────
console.log('\n[17] Water input: combining rainfall + irrigation depth');
// Sheath blight has waterInput steps: >=20mm (15pts), >=5mm (7.5pts)
// 5mm rain alone hits only the 7.5pts step
const sbRainOnly = calculateAllRisks({ tempMinC: 28, tempMaxC: 32, rhMorningPct: 95, rainfallMm: 5, irrigationDepthMm: 0 }).find(r => r.disease === 'sheath_blight');
// 5mm rain + 15mm irrigation = 20mm total water depth hits the 15pts step
const sbRainPlusIrrig = calculateAllRisks({ tempMinC: 28, tempMaxC: 32, rhMorningPct: 95, rainfallMm: 5, irrigationDepthMm: 15 }).find(r => r.disease === 'sheath_blight');
assert('irrigation depth combines with rain to increase water score', sbRainPlusIrrig?.score > sbRainOnly?.score, true);

// ── Saturated Soil Auto-Confirms Standing Water (Downy Mildew) ───────────────
console.log('\n[18] Saturated soil moisture auto-satisfies Downy Mildew gate');
const dmSaturatedSoil = calculateAllRisks({ tempMinC: 20, tempMaxC: 28, rhMorningPct: 92, rainfallMm: 30, leafWetnessHours: 10, standingWater: null, soilMoisturePct: 90 }).find(r => r.disease === 'downy_mildew');
assert('soil moisture >= 85% auto-confirms standing water (>29 score)', dmSaturatedSoil?.score > 29, true);

// ── Summary ───────────────────────────────────────────────────────────────────
console.log(`\n${'─'.repeat(50)}`);
console.log(`Tests: ${pass + fail} | ✅ ${pass} passed | ❌ ${fail} failed`);
if (fail > 0) process.exit(1);
