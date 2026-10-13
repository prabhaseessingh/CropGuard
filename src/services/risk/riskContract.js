// src/services/risk/riskContract.js   (v4: bands + disease ids aligned with the repo's dev branch / backend; calculateRisk lives in riskEngine.js)
// Pure JS, no React, no network. Safe in a web worker or a test.

/** Must match the class labels the model outputs. 'healthy' / 'not_rice' have no weather risk. */
export const DISEASES = Object.freeze({
  RICE_BLAST: 'rice_blast',
  BACTERIAL_LEAF_BLIGHT: 'bacterial_leaf_blight',
  BROWN_SPOT: 'brown_spot',
  TUNGRO: 'rice_tungro',
  SHEATH_BLIGHT: 'sheath_blight',
  DOWNY_MILDEW: 'downy_mildew',
  HISPA: 'rice_hispa', // matches riceRemedies.js (it also aliases 'hispa')
  BACTERIAL_LEAF_STREAK: 'bacterial_leaf_streak',
});

// Bands + cut-offs = the repo's live backend (agritech_backend/risk_engine/tomato_risk_engine.py: _band_from_score
// 30 / 55 / 75) and the strings the frontend already reads (riceRemedies.js RISK_LEVELS, RiskScore.jsx BAND_COLOR). LOWERCASE.
export const BANDS = Object.freeze({ LOW: 'low', MODERATE: 'moderate', HIGH: 'high', CRITICAL: 'critical' });
export const BAND_CUTOFFS = Object.freeze([
  { min: 75, band: BANDS.CRITICAL },
  { min: 55, band: BANDS.HIGH },
  { min: 30, band: BANDS.MODERATE },
  { min: 0, band: BANDS.LOW },
]);
export const scoreToBand = (score) =>
  BAND_CUTOFFS.find((c) => Math.max(0, Math.min(100, score)) >= c.min).band;

export const DATA_SOURCES = Object.freeze({ LIVE: 'live', CACHED: 'cached', MANUAL: 'manual' });
export const CULTIVAR = Object.freeze({ SUSCEPTIBLE: 'susceptible', MEDIUM: 'medium', RESISTANT: 'resistant' });
export const CULTIVAR_MULTIPLIER = Object.freeze({ susceptible: 1.3, medium: 1.0, resistant: 0.5 }); // from v1

/**
 * Missing-data policy (PROPOSED, needs team sign-off). v1 silently used defaults that
 * score HIGH with zero input. Here a null input skips its rule; the score is rescaled
 * over the points still available. If less than this fraction of the 100 points can be
 * evaluated, the result is 'insufficient' and NO band is shown.
 */
export const MIN_EVALUABLE_FRACTION = 0.5;
export const CONFIDENCE = Object.freeze({ FULL: 'full', PARTIAL: 'partial', INSUFFICIENT: 'insufficient' });

/**
 * @typedef {Object} RiskInput   every numeric field is number | null  (null = unknown, NOT "use a default")
 * @property {number|null} tempMinC
 * @property {number|null} tempMaxC
 * @property {number|null} rhMorningPct       mean RH over the morning window (window to be fixed, e.g. 06-09 local)
 * @property {number|null} rhEveningPct
 * @property {number|null} rainfallMm         total over the scoring window (window TBD: daily vs 3-day)
 * @property {number|null} windSpeed          UNIT TBD: v1 thresholds (5, 10) must be checked against its source
 * @property {number|null} solarRadiation     UNIT TBD: v1 thresholds (250/300/350) must be checked against its source
 * @property {number|null} sunshineHours
 * @property {number|null} leafWetnessHours   estimated (hours with RH>=90% or rain), not measured
 * @property {number|null} nitrogenKgHa       ideally derived from the inputUsage store, else farmer entry
 * @property {boolean|null} denseCanopy       close spacing / high seeding rate (from farmProfiles, else farmer toggle)
 * @property {boolean|null} standingWater     field currently flooded / waterlogged (farmer toggle)
 * @property {'susceptible'|'medium'|'resistant'} cultivarResistance   default 'medium'
 * @property {'live'|'cached'|'manual'} source
 * @property {number} fetchedAt               epoch ms
 * @property {string} [presetId]
 * @property {{vectorSeen?: 'none'|'few'|'many', neighbourInfected?: boolean}} [observations]  Tungro/Hispa gate
 */

/**
 * @typedef {Object} RiskDriver
 * @property {string} factor     e.g. 'rhMorning'
 * @property {number} points
 * @property {number} maxPoints
 * @property {string} note
 *
 * @typedef {Object} RiskOutput
 * @property {string} disease
 * @property {number|null} score                0-100, null when confidence is 'insufficient'
 * @property {'low'|'moderate'|'high'|'critical'|null} band
 * @property {RiskDriver[]} drivers             sorted by points, descending (replaces v1 scorecard_breakdown)
 * @property {string[]} missingInputs
 * @property {'full'|'partial'|'insufficient'} confidence
 * @property {number} multiplier                cultivar x observation multiplier applied
 * @property {'strong'|'moderate'|'weak'} evidence   how well weather alone is known to drive this disease/pest
 * @property {boolean} capped                   true if the score was held down by an evidence cap
 * @property {'live'|'cached'|'manual'} source
 * @property {number} computedAt
 * @property {number} [dataAgeHours]
 */

const clampOrNull = (v, lo, hi) =>
  v === null || v === undefined || Number.isNaN(Number(v)) ? null : Math.min(hi, Math.max(lo, Number(v)));

/** Sanitise API / cache / slider data. Unknown stays null. @returns {RiskInput} */
export function normalizeInput(raw) {
  return {
    tempMinC: clampOrNull(raw.tempMinC, -10, 50),
    tempMaxC: clampOrNull(raw.tempMaxC, -10, 60),
    rhMorningPct: clampOrNull(raw.rhMorningPct, 0, 100),
    rhEveningPct: clampOrNull(raw.rhEveningPct, 0, 100),
    rainfallMm: clampOrNull(raw.rainfallMm, 0, 1000),
    windSpeed: clampOrNull(raw.windSpeed, 0, 200),
    solarRadiation: clampOrNull(raw.solarRadiation, 0, 1500),
    sunshineHours: clampOrNull(raw.sunshineHours, 0, 24),
    leafWetnessHours: clampOrNull(raw.leafWetnessHours, 0, 24),
    nitrogenKgHa: clampOrNull(raw.nitrogenKgHa, 0, 1000),
    denseCanopy: typeof raw.denseCanopy === 'boolean' ? raw.denseCanopy : null,
    standingWater: typeof raw.standingWater === 'boolean' ? raw.standingWater : null,
    cultivarResistance: CULTIVAR_MULTIPLIER[raw.cultivarResistance] ? raw.cultivarResistance : CULTIVAR.MEDIUM,
    source: raw.source ?? DATA_SOURCES.MANUAL,
    fetchedAt: raw.fetchedAt ?? Date.now(),
    presetId: raw.presetId,
    observations: raw.observations,
  };
}

/**
 * Map a RiskOutput onto the existing idb `riskScores` store ({disease, score, band, explanation, updatedAt}) - the shape
 * RiskScore.jsx and Result.jsx already read. Returns null when there was not enough data: RiskScore.jsx would render
 * "null/100" and an undefined colour, so such results must NOT be saved.
 */
export function toRiskScoreRecord(out) {
  if (out.confidence === CONFIDENCE.INSUFFICIENT || out.score === null) return null;
  const top = out.drivers.filter((d) => d.points > 0).slice(0, 3).map((d) => d.note).join('; ');
  return {
    disease: out.disease,
    score: out.score,
    band: out.band,
    explanation: top || 'No strong risk factors at the moment',
    updatedAt: new Date(out.computedAt).toISOString(),
    source: out.source,
    confidence: out.confidence,
    drivers: out.drivers,
  };
}

/** Convenience for saveRiskScores(): drops insufficient-data results. */
export const toRiskScoreRecords = (outs) => outs.map(toRiskScoreRecord).filter(Boolean);
