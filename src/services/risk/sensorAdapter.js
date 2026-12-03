// src/services/risk/sensorAdapter.js
// idb `sensorData` rows -> (a) observed features that feed the risk score, (b) `extras` for other modules. Pure.
// Rows are grouped by DEVICE-local date/hour, matching how the farmer experiences morning/evening.
import { CONFIG } from './riskConfig.js';

const ok = (x) => typeof x === 'number' && !Number.isNaN(x);
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);
const dayKey = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

const RTC_STRING = /^(\d{4})\/(\d{1,2})\/(\d{1,2})[ T](\d{1,2}):(\d{1,2}):(\d{1,2})$/; // "2000/1/1 0:6:23"
const RTC_ISO_LOCAL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/;
function parseTs(v) {
  if (typeof v === 'number') return new Date(v < 1e12 ? v * 1000 : v);
  if (typeof v === 'string') {
    const text = v.trim();
    const iso = RTC_ISO_LOCAL.exec(text);
    const legacy = RTC_STRING.exec(text);
    const parts = iso || legacy;
    if (parts) {
      const [, year, month, day, hour, minute, second] = parts;
      const parsed = new Date(+year, +month - 1, +day, +hour, +minute, +second);
      if (
        parsed.getFullYear() !== +year || parsed.getMonth() !== +month - 1 || parsed.getDate() !== +day
        || parsed.getHours() !== +hour || parsed.getMinutes() !== +minute || parsed.getSeconds() !== +second
      ) return new Date(NaN);
      return parsed;
    }
    return new Date(text);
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
const validAnalog = (v) => ok(v) && v >= 0 && v <= 4095;
const validFlow = (v) => ok(v) && v >= 0;

const isWet = (v) => {
  const { wetWhen, threshold } = CONFIG.sensor.wetProbe;
  return ok(v) && (wetWhen === 'below' ? v < threshold : v > threshold);
};

/** Wet hours/day from a wet-plate series for ONE day of rows; null if too few hours were covered (A12). */
/** Approximates rainfall mm for ONE day of rows from the analog rain plate */
function rainMmForDay(rs) {
  const { dryThreshold = 3200, lightThreshold = 2200, moderateThreshold = 1200, ratesMmPerHour } = CONFIG.sensor.rainProbe ?? {};
  const rates = ratesMmPerHour ?? { light: 1.5, moderate: 4.0, heavy: 8.0 };
  const hrs = new Map();
  for (const r of rs) {
    if (!ok(r.rain)) continue;
    const h = hrs.get(r.t.getHours()) ?? [];
    h.push(r.rain);
    hrs.set(r.t.getHours(), h);
  }
  if (hrs.size === 0) return null;
  let totalMm = 0;
  for (const readings of hrs.values()) {
    const avgAdc = mean(readings);
    if (avgAdc == null || avgAdc > dryThreshold) continue;
    if (avgAdc > lightThreshold) totalMm += rates.light;
    else if (avgAdc > moderateThreshold) totalMm += rates.moderate;
    else totalMm += rates.heavy;
  }
  return totalMm;
}

function wetHoursForDay(rs, key) {
  const hrs = new Map();
  for (const r of rs) {
    if (!ok(r[key])) continue;
    const h = hrs.get(r.t.getHours()) ?? { n: 0, wet: 0 };
    h.n += 1; h.wet += isWet(r[key]) ? 1 : 0;
    hrs.set(r.t.getHours(), h);
  }
  if (hrs.size === 0) return null;
  return [...hrs.values()].filter((h) => h.wet / h.n >= 0.5).length; // hour is wet if >= half its readings are wet
}

/** @returns {{usable:boolean, features:Object, extras:Object, notes:string[]}} */
export function sensorFeatures(rows, now = Date.now()) {
  const { fields: f, rhTrustCeilingPct: ceil, lookbackHours, freshWithinHours, airTempRange, soilTempRange } = CONFIG.sensor;
  const { rhWindows } = CONFIG;
  const notes = [];

  const recent = (rows ?? [])
    .map((r) => {
      const { t, rtcOk } = resolveTime(r, f);
      const soilT = validTemp(r[f.soilTemp], soilTempRange) ? r[f.soilTemp] : null;
      const compT = validTemp(r[f.compostTemp], soilTempRange) ? r[f.compostTemp] : null;
      const airT = validTemp(r[f.temperature], airTempRange) ? r[f.temperature] : null;
      const airRh = validRh(r[f.humidity]) ? r[f.humidity] : null;
      const soilMoisture = validAnalog(r[f.soilMoisture]) ? r[f.soilMoisture] : null;
      const rain = validAnalog(r[f.rainDetect]) ? r[f.rainDetect] : null;
      const leaf = validAnalog(r[f.leafWet]) ? r[f.leafWet] : null;
      const flowLpm = validFlow(r.flow_lpm) ? r.flow_lpm : null;
      return {
        t, rtcOk, temp: airT, rh: airRh,
        airTempMissing: r[f.temperature] === null || r[f.temperature] === undefined,
        airRhMissing: r[f.humidity] === null || r[f.humidity] === undefined,
        soilTempMissing: r[f.soilTemp] === null || r[f.soilTemp] === undefined,
        compostTempMissing: r[f.compostTemp] === null || r[f.compostTemp] === undefined,
        airTempInvalid: r[f.temperature] !== null && r[f.temperature] !== undefined && airT === null,
        airRhInvalid: r[f.humidity] !== null && r[f.humidity] !== undefined && airRh === null,
        soilTempInvalid: r[f.soilTemp] !== null && r[f.soilTemp] !== undefined && soilT === null,
        compostTempInvalid: r[f.compostTemp] !== null && r[f.compostTemp] !== undefined && compT === null,
        soilMoistureInvalid: r[f.soilMoisture] !== null && r[f.soilMoisture] !== undefined && soilMoisture === null,
        rainInvalid: r[f.rainDetect] !== null && r[f.rainDetect] !== undefined && rain === null,
        leafInvalid: r[f.leafWet] !== null && r[f.leafWet] !== undefined && leaf === null,
        flowInvalid: r.flow_lpm !== null && r.flow_lpm !== undefined && flowLpm === null,
        leaf, rain, soilMoisture, soilT, compT, flowLpm,
      };
    })
    .filter((r) => !Number.isNaN(r.t.getTime()) && now - r.t.getTime() <= lookbackHours * 3.6e6 && r.t.getTime() <= now + 3.6e6);

  const count = (key) => recent.filter((r) => !r[key]).length;
  const rtcBad = count('rtcOk');
  const airTempBad = recent.filter((r) => r.airTempInvalid).length;
  const airRhBad = recent.filter((r) => r.airRhInvalid).length;
  const soilMoistureBad = recent.filter((r) => r.soilMoistureInvalid).length;
  const rainBad = recent.filter((r) => r.rainInvalid).length;
  const leafBad = recent.filter((r) => r.leafInvalid).length;
  const flowBad = recent.filter((r) => r.flowInvalid).length;
  const soilBad = recent.filter((r) => r.soilTempInvalid).length;
  const compBad = recent.filter((r) => r.compostTempInvalid).length;
  const airTempMissing = recent.filter((r) => r.airTempMissing).length;
  const airRhMissing = recent.filter((r) => r.airRhMissing).length;
  const soilTempMissing = recent.filter((r) => r.soilTempMissing).length;
  const compostTempMissing = recent.filter((r) => r.compostTempMissing).length;

  if (rtcBad) notes.push(`RTC invalid on ${rtcBad} rows (e.g. year 2000): phone receive time used - set the RTC`);
  if (airTempMissing) notes.push(`Air temperature missing (sensor hardware sent nan or no value) on ${airTempMissing} recent rows`);
  if (airRhMissing) notes.push(`Air humidity missing (sensor hardware sent nan or no value) on ${airRhMissing} recent rows`);
  if (soilTempMissing) notes.push(`Field soil temperature missing (sensor hardware sent nan or no value) on ${soilTempMissing} recent rows`);
  if (compostTempMissing) notes.push(`Compost/soil temperature missing (sensor hardware sent nan or no value) on ${compostTempMissing} recent rows`);
  if (airTempBad) notes.push(`Air temperature invalid on ${airTempBad} recent rows (outside ${airTempRange[0]} to ${airTempRange[1]} C or sensor returned an error)`);
  if (airRhBad) notes.push(`Air humidity invalid on ${airRhBad} recent rows (outside 0 to 100%)`);
  if (soilBad) notes.push(`soil temp 1 invalid on ${soilBad} rows (-127/85 = probe not connected?)`);
  if (compBad) notes.push(`soil temp 2 (compost) invalid on ${compBad} rows (-127/85 = probe not connected?)`);
  if (soilMoistureBad) notes.push(`Field soil moisture outside raw ADC range 0 to 4095 on ${soilMoistureBad} recent rows`);
  if (rainBad) notes.push(`Rain detector outside raw ADC range 0 to 4095 on ${rainBad} recent rows`);
  if (leafBad) notes.push(`Leaf wetness outside raw ADC range 0 to 4095 on ${leafBad} recent rows`);
  if (flowBad) notes.push(`Water flow was negative or invalid on ${flowBad} recent rows`);

  const newest = recent.reduce((m, r) => Math.max(m, r.t.getTime()), 0);
  if (!recent.length || now - newest > freshWithinHours * 3.6e6) {
    notes.push('sensor data missing or older than freshWithinHours');
    return {
      usable: false,
      features: {},
      extras: {},
      notes,
      diagnostics: {
        totalRows: (rows ?? []).length,
        recentRows: recent.length,
        temperatureRows: 0,
        humidityRows: 0,
        leafWetnessRows: 0,
        leafWetnessObservedHours: 0,
        rtcTrustedRows: 0,
        rtcFallbackRows: 0,
      },
    };
  }

  const days = new Map();
  for (const r of recent) (days.get(dayKey(r.t)) ?? days.set(dayKey(r.t), []).get(dayKey(r.t))).push(r);

  const mins = [], maxs = [], rhM = [], rhE = [], dailyRh = [], leafW = [], dailyRain = [];
  let daysWithSingleTemperatureSample = 0;
  let daysWithWetnessSamples = 0;
  let wetnessHoursObserved = 0;
  for (const rs of days.values()) {
    const temps = rs.map((r) => r.temp).filter(ok);
    if (temps.length > 0) { mins.push(Math.min(...temps)); maxs.push(Math.max(...temps)); }
    if (temps.length === 1) daysWithSingleTemperatureSample += 1;
    const win = (w) => mean(rs.filter((r) => ok(r.rh) && r.t.getHours() >= w[0] && r.t.getHours() < w[1]).map((r) => r.rh));
    const m = win(rhWindows.morning), e = win(rhWindows.evening);
    if (m !== null) rhM.push(m);
    if (e !== null) rhE.push(e);
    const dayRh = mean(rs.map((r) => r.rh).filter(ok));
    if (dayRh !== null) dailyRh.push(dayRh);
    const wetnessSampleHours = new Set(rs.filter((r) => ok(r.leaf)).map((r) => r.t.getHours())).size;
    if (wetnessSampleHours > 0) {
      daysWithWetnessSamples += 1;
      wetnessHoursObserved += wetnessSampleHours;
    }
    const lw = wetHoursForDay(rs, 'leaf');
    if (lw !== null) leafW.push(lw);
    const rMm = rainMmForDay(rs);
    if (rMm !== null) dailyRain.push(rMm);
  }

  const latestRh = recent.filter((r) => ok(r.rh)).sort((a, b) => b.t - a.t)[0]?.rh ?? null;
  const rhFallback = latestRh === null ? dailyRh : [latestRh];
  if (rhM.length === 0 && rhFallback.length) rhM.push(mean(rhFallback));
  if (rhE.length === 0 && rhFallback.length) rhE.push(mean(rhFallback));
  if ((rhM.length === 1 || rhE.length === 1) && (dailyRh.length || latestRh !== null)) {
    notes.push('Sensor RH fallback used outside its configured morning/evening window; treat those RH features as a current-reading proxy.');
  }
  if (daysWithSingleTemperatureSample > 0) {
    notes.push(`Daily sensor min/max temperature includes ${daysWithSingleTemperatureSample} day(s) with one reading; those day's min and max are only that sample, not measured daily extrema.`);
  }
  if (daysWithWetnessSamples > 0 && wetnessHoursObserved < daysWithWetnessSamples * CONFIG.sensor.minHoursCoveredPerDay) {
    notes.push(`Leaf-wetness samples cover ${wetnessHoursObserved} distinct hour(s) across ${daysWithWetnessSamples} day(s); measured wet hours may undercount the true daily duration.`);
  }

  const totalRainMm = dailyRain.length ? Math.round(dailyRain.reduce((acc, x) => acc + x, 0) * 10) / 10 : null;
  if (totalRainMm !== null && totalRainMm > 0) {
    notes.push(`Rainfall approximated from sensor: ~${totalRainMm} mm over observed window.`);
  }

  let rhCeilingExceeded = false;
  if (ceil !== null) {
    const rhVal = mean(rhM);
    if (rhVal !== null && rhVal >= ceil) {
      rhCeilingExceeded = true;
      notes.push(`rhMorningPct at/above DHT11 ceiling ${ceil}% (sensor accuracy reduced)`);
    }
  }

  // Calculate soil temperature and calibrated soil moisture percentage
  const validSoilTemps = recent.map((r) => r.soilT).filter(ok);
  const meanSoilTempC = validSoilTemps.length ? Math.round(mean(validSoilTemps) * 10) / 10 : null;

  const validMoistures = recent.map((r) => r.soilMoisture).filter(ok);
  const { airRaw = 3500, waterRaw = 1400 } = CONFIG.sensor.soilMoistureProbe ?? {};
  const calcMoistPct = (raw) => Math.max(0, Math.min(100, Math.round(((airRaw - raw) / (airRaw - waterRaw)) * 100)));
  const meanMoistureRaw = validMoistures.length ? mean(validMoistures) : null;
  const soilMoisturePct = meanMoistureRaw !== null ? calcMoistPct(meanMoistureRaw) : null;

  const features = {
    tempMinC: mean(mins), tempMaxC: mean(maxs), rhMorningPct: mean(rhM), rhEveningPct: mean(rhE),
    leafWetnessHours: mean(leafW),                 // MEASURED, replaces the RH-based estimate (weighted in fuse())
    rainfallMm: totalRainMm,                       // APPROXIMATED from analog raindrop plate when offline
    rainApproximated: totalRainMm !== null,
    rhCeilingExceeded,
    soilTempC: meanSoilTempC,                      // Field soil temp (DS18B20)
    soilMoisturePct,                               // Calibrated moisture %
    soilMoistureRaw: meanMoistureRaw !== null ? Math.round(meanMoistureRaw) : null,
  };

  // ---- non-scoring summaries for other modules (last 24 h unless stated) ----
  const last24 = recent.filter((r) => now - r.t.getTime() <= 24 * 3.6e6);
  const latest = (key) => recent.filter((r) => ok(r[key])).sort((a, b) => b.t - a.t)[0]?.[key] ?? null;
  const compMax = Math.max(...recent.map((r) => r.compT).filter(ok), -Infinity);
  const flowLpm = latest('flowLpm');
  const sanitizingCeiling = CONFIG.sensor.compostSanitizingTempC ?? 55;
  const compMaxFinite = Number.isFinite(compMax) ? compMax : null;
  const extras = {
    soilTempC: mean(last24.map((r) => r.soilT).filter(ok)),
    soilMoisturePct,
    compostTempC: latest('compT'),
    compostTempMax72hC: compMaxFinite,
    compostSanitized: compMaxFinite !== null ? compMaxFinite >= sanitizingCeiling : null,
    waterFlowLitresPerMinute: flowLpm,
  };

  return {
    usable: Object.values(features).some((v) => v !== null),
    features,
    extras,
    notes,
    diagnostics: {
      totalRows: (rows ?? []).length,
      recentRows: recent.length,
      temperatureRows: recent.filter((r) => r.temp !== null).length,
      humidityRows: recent.filter((r) => r.rh !== null).length,
      leafWetnessRows: recent.filter((r) => r.leaf !== null).length,
      leafWetnessObservedHours: wetnessHoursObserved,
      rtcTrustedRows: recent.filter((r) => r.rtcOk).length,
      rtcFallbackRows: rtcBad,
    },
  };
}

/**
 * PAYLOAD CONTRACT between firmware and app. Comma-separated text, exactly nine fields in this order:
 *
 *   rtcLocalIsoTime,airTemperatureC,airHumidityPct,fieldSoilMoistureRaw,rainDetectionRaw,
 *   leafWetnessRaw,waterFlowLitresPerMinute,fieldSoilTemperatureC,compostSoilTemperatureC
 *   2026-10-15T07:05:46,25.2,75.8,2400,4095,1000,1.5,28.81,31.4
 *
 * Missing values must be sent as `nan`. RTC is local time without a timezone suffix; analog readings remain raw 0-4095 values.
 * Returns the object to hand to addSensorData(); that function adds the phone receive time as `timestamp`.
 */
export function parseNodePayload(text) {
  const parts = String(text).split(',').map((s) => s.trim());
  if (parts.length !== 9) {
    throw new TypeError(`Expected 9 comma-separated sensor values; received ${parts.length}.`);
  }

  const parseNumber = (value) => {
    if (!value || value.toLowerCase() === 'nan') return null;
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };

  const parseRtc = (value) => {
    if (!value || value.toLowerCase() === 'nan') return null;
    const epochSeconds = Number(value);
    if (Number.isFinite(epochSeconds)) return epochSeconds;
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(value);
    if (!match) return null;
    const [, year, month, day, hour, minute, second] = match;
    const parsed = new Date(Number(year), Number(month) - 1, Number(day), Number(hour), Number(minute), Number(second));
    if (
      parsed.getFullYear() !== Number(year)
      || parsed.getMonth() !== Number(month) - 1
      || parsed.getDate() !== Number(day)
      || parsed.getHours() !== Number(hour)
      || parsed.getMinutes() !== Number(minute)
      || parsed.getSeconds() !== Number(second)
    ) return null;
    return value;
  };

  const [
    rtcTimestampSeconds,
    airTemperatureC,
    airHumidityPct,
    fieldSoilMoistureRaw,
    rainDetectionRaw,
    leafWetnessRaw,
    waterFlowLitresPerMinute,
    fieldSoilTemperatureC,
    compostSoilTemperatureC,
  ] = parts;

  return {
    rtc: parseRtc(rtcTimestampSeconds),
    temperature: parseNumber(airTemperatureC),
    humidity: parseNumber(airHumidityPct),
    soil_moisture: parseNumber(fieldSoilMoistureRaw),
    rain_raw: parseNumber(rainDetectionRaw),
    leaf_wet_raw: parseNumber(leafWetnessRaw),
    flow_lpm: parseNumber(waterFlowLitresPerMinute),
    soil_temp_1: parseNumber(fieldSoilTemperatureC),
    soil_temp_2: parseNumber(compostSoilTemperatureC),
  };
}
