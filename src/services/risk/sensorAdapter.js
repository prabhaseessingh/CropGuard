// src/services/risk/sensorAdapter.js
// idb `sensorData` rows -> (a) observed features that feed the risk score, (b) `extras` for other modules. Pure.
// Rows are grouped by DEVICE-local date/hour, matching how the farmer experiences morning/evening.
import { CONFIG } from './riskConfig.js';

const ok = (x) => typeof x === 'number' && !Number.isNaN(x);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const RTC_STRING = /^(\d{4})\/(\d{1,2})\/(\d{1,2})[ T](\d{1,2}):(\d{1,2}):(\d{1,2})$/; // "2000/1/1 0:6:23"
function parseTs(v) {
  if (typeof v === 'number') return new Date(v < 1e12 ? v * 1000 : v);
  if (typeof v === 'string') {
    const m = RTC_STRING.exec(v.trim());
    return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]) : new Date(v); // RTC string = device-local time
  }
  return new Date(NaN);
}

/** A12: use the RTC time if it is plausible, else the phone receive time (`timestamp`, set by addSensorData). */
function resolveTime(r, f) {
  const recv = parseTs(r.timestamp);
  const rtc = parseTs(r[f.rtc]);
  const { minYear, maxFutureHours } = CONFIG.sensor.rtc;
  const rtcOk = !Number.isNaN(rtc.getTime()) && rtc.getFullYear() >= minYear
    && (Number.isNaN(recv.getTime()) || rtc.getTime() <= recv.getTime() + maxFutureHours * 3.6e6);
  return rtcOk ? { t: rtc, rtcOk: true } : { t: recv, rtcOk: false };
}

const validTemp = (v, [lo, hi]) => ok(v) && v >= lo && v <= hi && !CONFIG.sensor.invalidTempSentinels.includes(v);
const validRh = (v) => ok(v) && v >= 0 && v <= 100;

const isWet = (v) => {
  const { wetWhen, threshold } = CONFIG.sensor.wetProbe;
  return ok(v) && (wetWhen === 'below' ? v < threshold : v > threshold);
};

/** Wet hours/day from a wet-plate series for ONE day of rows; null if too few hours were covered (A12). */
function wetHoursForDay(rs, key) {
  const hrs = new Map();
  for (const r of rs) {
    if (!ok(r[key])) continue;
    const h = hrs.get(r.t.getHours()) ?? { n: 0, wet: 0 };
    h.n += 1; h.wet += isWet(r[key]) ? 1 : 0;
    hrs.set(r.t.getHours(), h);
  }
  if (hrs.size < CONFIG.sensor.minHoursCoveredPerDay) return null;
  return [...hrs.values()].filter((h) => h.wet / h.n >= 0.5).length; // hour is wet if >= half its readings are wet
}

/** @returns {{usable:boolean, features:Object, extras:Object, notes:string[]}} */
export function sensorFeatures(rows, now = Date.now()) {
  const { fields: f, rhTrustCeilingPct: ceil, lookbackHours, freshWithinHours, flow, airTempRange, soilTempRange } = CONFIG.sensor;
  const { rhWindows } = CONFIG;
  const notes = [];
  let rtcBad = 0, soilBad = 0, compBad = 0;

  const recent = (rows ?? [])
    .map((r) => {
      const { t, rtcOk } = resolveTime(r, f);
      if (!rtcOk) rtcBad += 1;
      const soilT = validTemp(r[f.soilTemp], soilTempRange) ? r[f.soilTemp] : null;
      const compT = validTemp(r[f.compostTemp], soilTempRange) ? r[f.compostTemp] : null;
      if (soilT === null && r[f.soilTemp] !== undefined) soilBad += 1;
      if (compT === null && r[f.compostTemp] !== undefined) compBad += 1;
      return {
        t, temp: validTemp(r[f.temperature], airTempRange) ? r[f.temperature] : null, rh: validRh(r[f.humidity]) ? r[f.humidity] : null,
        leaf: r[f.leafWet], rain: r[f.rainDetect], soilT, compT, pulses: r[f.flowPulses],
      };
    })
    .filter((r) => !Number.isNaN(r.t.getTime()) && now - r.t.getTime() <= lookbackHours * 3.6e6 && r.t.getTime() <= now + 3.6e6);

  if (rtcBad) notes.push(`RTC invalid on ${rtcBad} rows (e.g. year 2000): phone receive time used - set the RTC`);
  if (soilBad) notes.push(`soil temp 1 invalid on ${soilBad} rows (-127/85 = probe not connected?)`);
  if (compBad) notes.push(`soil temp 2 (compost) invalid on ${compBad} rows (-127/85 = probe not connected?)`);

  const newest = recent.reduce((m, r) => Math.max(m, r.t.getTime()), 0);
  if (!recent.length || now - newest > freshWithinHours * 3.6e6) {
    notes.push('sensor data missing or older than freshWithinHours');
    return { usable: false, features: {}, extras: {}, notes };
  }

  const days = new Map();
  for (const r of recent) (days.get(dayKey(r.t)) ?? days.set(dayKey(r.t), []).get(dayKey(r.t))).push(r);

  const mins = [], maxs = [], rhM = [], rhE = [], leafW = [], rainH = [];
  for (const rs of days.values()) {
    const temps = rs.map((r) => r.temp).filter(ok);
    if (temps.length >= 2) { mins.push(Math.min(...temps)); maxs.push(Math.max(...temps)); }
    const win = (w) => mean(rs.filter((r) => ok(r.rh) && r.t.getHours() >= w[0] && r.t.getHours() < w[1]).map((r) => r.rh));
    const m = win(rhWindows.morning), e = win(rhWindows.evening);
    if (m !== null) rhM.push(m);
    if (e !== null) rhE.push(e);
    const lw = wetHoursForDay(rs, 'leaf'); if (lw !== null) leafW.push(lw);
    const rw = wetHoursForDay(rs, 'rain'); if (rw !== null) rainH.push(rw);
  }

  const features = {
    tempMinC: mean(mins), tempMaxC: mean(maxs), rhMorningPct: mean(rhM), rhEveningPct: mean(rhE),
    leafWetnessHours: mean(leafW),                 // MEASURED, replaces the RH-based estimate (weighted in fuse())
  };
  // DHT11: RH at/above the trusted ceiling cannot separate 85% from 95% => drop it and let the API value stand.
  if (ceil !== null) for (const k of ['rhMorningPct', 'rhEveningPct']) {
    if (features[k] !== null && features[k] >= ceil) { features[k] = null; notes.push(`${k} at/above sensor ceiling ${ceil}% - ignored`); }
  }

  // ---- non-scoring summaries for other modules (last 24 h unless stated) ----
  const last24 = recent.filter((r) => now - r.t.getTime() <= 24 * 3.6e6);
  const latest = (key) => recent.filter((r) => ok(r[key])).sort((a, b) => b.t - a.t)[0]?.[key] ?? null;
  const compMax = Math.max(...recent.map((r) => r.compT).filter(ok), -Infinity);
  const pulses = last24.map((r) => r.pulses).filter(ok);
  const extras = {
    soilTempC: mean(last24.map((r) => r.soilT).filter(ok)),
    compostTempC: latest('compT'),
    compostTempMax72hC: Number.isFinite(compMax) ? compMax : null,
    irrigationLitres24h: pulses.length ? pulses.reduce((s, x) => s + x, 0) / flow.pulsesPerLitre : null,
    rainHoursObserved: mean(rainH),
  };

  return { usable: Object.values(features).some((v) => v !== null), features, extras, notes };
}

/**
 * PAYLOAD CONTRACT between firmware and app (proposed - firmware must be changed to send it).
 * Today connectToNode() receives plain text "temp,humidity,moisture". Extended, still comma-separated plain text, fixed order:
 *
 *   temp,humidity,soilMoistureRaw,soilTemp1,soilTemp2,rainRaw,leafWetRaw,rtc,flowPulses
 *   25.2,75.8,4095,28.81,-127,4095,4095,2026/10/13 12:59:03,0
 *
 * - rtc is "YYYY/M/D H:M:S" (device-local) as printed by your serial monitor, or epoch seconds.
 * - flowPulses = YF-S201 pulses counted since the previous message (not a running total).
 * - A field may be empty or "nan" if a sensor is missing. The legacy 3-field form is still accepted.
 * Returns the object to hand to addSensorData(); keys match CONFIG.sensor.fields. addSensorData() adds `timestamp` itself.
 * (When firmware moves to CBOR, replace only this function.)
 */
export function parseNodePayload(text) {
  const parts = String(text).split(',').map((s) => s.trim());
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : null; };
  const row = { temperature: num(parts[0]), humidity: num(parts[1]), soil_moisture: num(parts[2]) };
  if (parts.length >= 9) {
    Object.assign(row, {
      soil_temp_1: num(parts[3]), soil_temp_2: num(parts[4]), rain_raw: num(parts[5]), leaf_wet_raw: num(parts[6]),
      rtc: parts[7] || null, flow_pulses: num(parts[8]),
    });
  }
  return row;
}
