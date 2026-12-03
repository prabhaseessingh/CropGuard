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

/**
 * Hardware-first fusion:
 * - Temperature & Leaf Wetness: STRICT SENSOR ONLY. Never fetched from API.
 * - Wind, Solar, Sunshine: Unconditional API (hardware node has no anemometer/pyranometer).
 * - Rainfall: Preferred from API when online; falls back to sensor approximation when offline.
 * - Relative Humidity: Sensor when < 80%; fallback to API when >= 80% (DHT11 ceiling limitation).
 */
export function fuse(api, sensor) {
  const out = {};
  const provenance = {};
  const ceil = CONFIG.sensor.rhTrustCeilingPct ?? 80;

  // (1) Strict sensor-only: temperature and leaf wetness
  out.tempMinC = sensor.tempMinC ?? null;
  out.tempMaxC = sensor.tempMaxC ?? null;
  provenance.tempMinC = out.tempMinC !== null ? 'sensor' : null;
  provenance.tempMaxC = out.tempMaxC !== null ? 'sensor' : null;

  out.leafWetnessHours = sensor.leafWetnessHours ?? null;
  provenance.leafWetnessHours = out.leafWetnessHours !== null ? 'sensor' : null;

  // (2) Unconditional API: wind, solar radiation, sunshine
  out.windSpeed = api.windSpeed ?? null;
  out.solarRadiation = api.solarRadiation ?? null;
  out.sunshineHours = api.sunshineHours ?? null;
  provenance.windSpeed = out.windSpeed !== null ? 'api' : null;
  provenance.solarRadiation = out.solarRadiation !== null ? 'api' : null;
  provenance.sunshineHours = out.sunshineHours !== null ? 'api' : null;

  // (3) Rainfall: prefer API when online; fallback to sensor approximation when offline
  const apiHasRain = api.rainfallMm !== null && api.rainfallMm !== undefined;
  if (apiHasRain) {
    out.rainfallMm = api.rainfallMm;
    provenance.rainfallMm = 'api';
    out.rainApproximated = false;
  } else if (sensor.rainfallMm !== null && sensor.rainfallMm !== undefined) {
    out.rainfallMm = sensor.rainfallMm;
    provenance.rainfallMm = 'sensor';
    out.rainApproximated = true;
  } else {
    out.rainfallMm = null;
    provenance.rainfallMm = null;
    out.rainApproximated = false;
  }

  // (4) Relative Humidity: sensor when < 80%; API when >= 80% (DHT11 ceiling)
  let rhUncertain = false;
  for (const k of ['rhMorningPct', 'rhEveningPct']) {
    const sRh = sensor[k];
    const aRh = api[k];
    const sExceedsCeiling = sRh !== null && sRh !== undefined && sRh >= ceil;

    if (sExceedsCeiling && aRh !== null && aRh !== undefined) {
      // Sensor is in saturated/unreliable region -> use API
      out[k] = aRh;
      provenance[k] = 'api';
    } else if (sRh !== null && sRh !== undefined) {
      // Sensor reading used
      out[k] = sRh;
      provenance[k] = 'sensor';
      if (sExceedsCeiling) rhUncertain = true; // Saturated but no API available
    } else if (aRh !== null && aRh !== undefined) {
      out[k] = aRh;
      provenance[k] = 'api';
    } else {
      out[k] = null;
      provenance[k] = null;
    }
  }
  out.rhUncertain = rhUncertain;

  // (5) Soil parameters: strictly from sensor
  out.soilTempC = sensor.soilTempC ?? null;
  provenance.soilTempC = out.soilTempC !== null ? 'sensor' : null;

  out.soilMoisturePct = sensor.soilMoisturePct ?? null;
  provenance.soilMoisturePct = out.soilMoisturePct !== null ? 'sensor' : null;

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

  // Hardware-First check: local sensor data is REQUIRED to calculate risk.
  // When sensor data is missing or stale (>6h), never calculate risk from API alone.
  if (!s.usable) {
    return {
      input: null,
      status: 'sensor_required',
      ageHours: payload ? Math.round(((now - fetchedAt) / 3.6e6) * 10) / 10 : null,
      provenance: {},
      extras: s.extras,
      sensorDiagnostics: s.diagnostics,
      notes: [...notes, 'Sensor data is missing or older than 6 hours. Connect to sensor node to fetch data.'],
    };
  }

  const api = payload
    ? featuresFromPayload(payload)
    : Object.fromEntries(Object.keys(s.features).map((k) => [k, null]));
  const { features, provenance } = fuse(api, s.features);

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
