// src/services/risk/weatherService.js
// Orchestrator: sensor + Open-Meteo (live) -> cached -> "manual needed".  Never throws for network problems.
// Everything impure is injectable so it can be tested without a browser.
import { CONFIG } from './riskConfig.js';
import { DATA_SOURCES, normalizeInput } from './riskContract.js';
import { featuresFromPayload } from './weatherFeatures.js';
import { sensorFeatures } from './sensorAdapter.js';

export const buildUrl = (lat, lon) => {
  const { pastDays, forecastDays } = CONFIG.window;
  const q = new URLSearchParams({
    latitude: String(lat), longitude: String(lon),
    hourly: 'temperature_2m,relative_humidity_2m,precipitation,wind_speed_10m,shortwave_radiation',
    daily: 'sunshine_duration', past_days: String(pastDays), forecast_days: String(forecastDays), timezone: 'auto',
  });
  return `${CONFIG.openMeteo.baseUrl}?${q}`;
};

const locKey = (lat, lon) => `${lat.toFixed(2)},${lon.toFixed(2)}`; // ~1 km: same field => same cache entry

function readCache(storage, lat, lon) {
  try {
    const c = JSON.parse(storage?.getItem(CONFIG.cache.key) ?? 'null');
    return c && c.v === 1 && c.loc === locKey(lat, lon) ? c : null;
  } catch { return null; }
}
function writeCache(storage, lat, lon, payload, now) {
  try { storage?.setItem(CONFIG.cache.key, JSON.stringify({ v: 1, loc: locKey(lat, lon), fetchedAt: now, payload })); } catch { /* quota/private mode: cache is best-effort */ }
}

async function fetchPayload(lat, lon, fetchImpl) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CONFIG.openMeteo.timeoutMs);
  try {
    const res = await fetchImpl(buildUrl(lat, lon), { signal: ctrl.signal });
    if (!res.ok) throw new Error(`Open-Meteo HTTP ${res.status}`);
    const json = await res.json();
    if (!json?.hourly?.time?.length) throw new Error('Open-Meteo: empty hourly data');
    return json;
  } finally { clearTimeout(timer); }
}

/** A12: blend sensor and API per field; the sensor alone if the API has nothing. Returns provenance per field. */
export function fuse(api, sensor) {
  const wm = CONFIG.sensor.weight, out = { ...api }, provenance = {};
  const preferSensor = new Set(CONFIG.sensor.preferSensorFields);
  for (const k of Object.keys(api)) provenance[k] = api[k] === null || api[k] === undefined ? null : 'api';
  for (const [k, sv] of Object.entries(sensor)) {
    if (sv === null || sv === undefined) continue;
    const w = wm[k] ?? wm.default;
    if (api[k] === null || api[k] === undefined) { out[k] = sv; provenance[k] = 'sensor'; }
    else if (preferSensor.has(k)) { out[k] = sv; provenance[k] = 'sensor'; }
    else { out[k] = (1 - w) * api[k] + w * sv; provenance[k] = 'blend'; }
  }
  return { features: out, provenance };
}

/**
 * @param {{lat:number, lon:number, farm?:Object, sensorRows?:Object[], now?:number, online?:boolean,
 *          fetchImpl?:Function, storage?:Storage}} o   farm = { cultivarResistance, denseCanopy, standingWater }
 * @returns {Promise<{input:Object|null, status:'live'|'cached'|'stale'|'sensor_only'|'manual_needed', ageHours:number|null, provenance:Object, extras:Object, notes:string[]}>}
 *          extras = non-scoring sensor summaries {soilTempC, compostTempC, compostTempMax72hC, waterFlowLitresPerMinute}
 */
export async function getConditions({
  lat, lon, farm = {}, sensorRows = [], now = Date.now(),
  online = typeof navigator === 'undefined' || typeof navigator.onLine !== 'boolean' ? true : navigator.onLine,
  fetchImpl = globalThis.fetch?.bind(globalThis), storage = globalThis.localStorage,
}) {
  const notes = [];
  const hasLocation = Number.isFinite(lat) && Number.isFinite(lon)
    && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
  let payload = null, status = 'manual_needed', fetchedAt = now;

  if (!hasLocation) notes.push('Farm coordinates are not configured; using sensor data without live or cached weather.');

  const cached = hasLocation ? readCache(storage, lat, lon) : null;
  const cacheAgeMs = cached ? now - cached.fetchedAt : Infinity;
  const refreshMs = CONFIG.cache.refreshIntervalMinutes * 60 * 1000;
  const cacheIsFresh = Boolean(cached && cacheAgeMs <= CONFIG.cache.maxAgeHours * 3.6e6);

  if (hasLocation && online && fetchImpl && (!cacheIsFresh || cacheAgeMs >= refreshMs)) {
    try { payload = await fetchPayload(lat, lon, fetchImpl); status = 'live'; writeCache(storage, lat, lon, payload, now); }
    catch (e) { notes.push(`live fetch failed: ${e.message}`); }
  } else if (hasLocation && online && cacheIsFresh) {
    notes.push(`Using cached weather; next live refresh is due in about ${Math.ceil((refreshMs - cacheAgeMs) / 60000)} minute(s).`);
  }
  if (hasLocation && online && !payload) {          // A7: use cache only while online; offline scoring is sensor-only.
    const c = cached;
    if (c) {
      const ageH = (now - c.fetchedAt) / 3.6e6;
      if (ageH <= CONFIG.cache.maxAgeHours) { payload = c.payload; status = 'cached'; fetchedAt = c.fetchedAt; }
      else if (ageH <= CONFIG.cache.staleWarnHours) { payload = c.payload; status = 'stale'; fetchedAt = c.fetchedAt; notes.push(`cached data is ${Math.round(ageH)} h old`); }
      else notes.push(`cache too old (${Math.round(ageH)} h): manual entry needed`);
    }
  }

  const s = sensorFeatures(sensorRows, now);
  notes.push(...s.notes);
  if (!payload && !s.usable) return { input: null, status: 'manual_needed', ageHours: null, provenance: {}, extras: s.extras, notes };

  const api = payload
    ? featuresFromPayload(payload)
    : Object.fromEntries(Object.keys(s.features).map((k) => [k, null]));
  const { features, provenance } = s.usable
    ? fuse(api, s.features)
    : {
        features: api,
        provenance: Object.fromEntries(Object.keys(api).map((k) => [k, api[k] === null || api[k] === undefined ? null : 'api'])),
      };

  const input = normalizeInput({
    ...features, ...farm,
    source: status === 'live' ? DATA_SOURCES.LIVE : payload ? DATA_SOURCES.CACHED : DATA_SOURCES.SENSOR,
    fetchedAt,
  });
  const resultStatus = payload ? status : 'sensor_only';
  const resultSource = payload
    ? (status === 'live' ? DATA_SOURCES.LIVE : DATA_SOURCES.CACHED)
    : DATA_SOURCES.SENSOR;
  input.source = resultSource;
  return {
    input,
    status: resultStatus,
    ageHours: payload ? Math.round(((now - fetchedAt) / 3.6e6) * 10) / 10 : null,
    provenance,
    extras: s.extras,
    sensorDiagnostics: s.diagnostics,
    notes,
  };
}
