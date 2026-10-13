// src/services/risk/weatherFeatures.js
// Pure: Open-Meteo payload (hourly + daily) -> partial RiskInput. No network, no storage. Worker-safe.
import { CONFIG } from './riskConfig.js';

const ok = (x) => x !== null && x !== undefined && !Number.isNaN(x);
const mean = (a) => { const v = a.filter(ok); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
const sum = (a) => { const v = a.filter(ok); return v.length ? v.reduce((s, x) => s + x, 0) : null; };
const hourOf = (t) => Number(t.slice(11, 13)); // "2026-10-12T06:00" (local, because timezone=auto)
const inWindow = (h, [a, b]) => h >= a && h < b;

/** One object per local day, in order. */
export function buildDays(payload) {
  const H = payload.hourly;
  const byDate = new Map();
  H.time.forEach((t, i) => { const d = t.slice(0, 10); (byDate.get(d) ?? byDate.set(d, []).get(d)).push(i); });
  const sunIdx = new Map((payload.daily?.time ?? []).map((d, i) => [d, i]));
  const { rhWindows, leafWetness, solar } = CONFIG;

  return [...byDate.entries()].map(([date, idx]) => {
    const g = (key) => idx.map((i) => H[key]?.[i]);
    const temp = g('temperature_2m').filter(ok);
    const rh = g('relative_humidity_2m');
    const rain = g('precipitation');
    const sw = g('shortwave_radiation');
    const hrs = idx.map((i) => hourOf(H.time[i]));
    const sunS = payload.daily?.sunshine_duration?.[sunIdx.get(date)];
    // A3: an hour is "wet" if RH >= threshold or it rained; only hours with a known RH are counted
    const wet = idx.reduce((n, _, k) => n + (ok(rh[k]) && (rh[k] >= leafWetness.rhThresholdPct || (ok(rain[k]) && rain[k] >= leafWetness.rainMmPerHour)) ? 1 : 0), 0);
    return {
      date,
      tempMinC: temp.length ? Math.min(...temp) : null,
      tempMaxC: temp.length ? Math.max(...temp) : null,
      rhMorningPct: mean(rh.filter((_, k) => inWindow(hrs[k], rhWindows.morning))),     // A2
      rhEveningPct: mean(rh.filter((_, k) => inWindow(hrs[k], rhWindows.evening))),     // A2
      rainfallMm: sum(rain),
      windSpeed: mean(g('wind_speed_10m')),                                              // A5 km/h
      solarRadiation: mean(sw.filter((v) => ok(v) && v > solar.daylightMinWm2)),         // A4 daylight mean W/m2
      sunshineHours: ok(sunS) ? sunS / 3600 : null,
      leafWetnessHours: rh.some(ok) ? wet : null,
    };
  });
}

const blend = (past, fcst, w) => {
  const p = mean(past), f = mean(fcst);
  if (p === null) return f; if (f === null) return p;
  return (1 - w) * p + w * f;                                                            // A1
};

/** Collapse days into one partial RiskInput: past days vs forecast days blended; rain is a plain total (A6). */
export function featuresFromDays(days, { pastDays = CONFIG.window.pastDays, forecastWeight = CONFIG.window.forecastWeight } = {}) {
  const past = days.slice(0, pastDays), fcst = days.slice(pastDays);
  const f = (k) => blend(past.map((d) => d[k]), fcst.map((d) => d[k]), fcst.length ? forecastWeight : 0);
  return {
    tempMinC: f('tempMinC'), tempMaxC: f('tempMaxC'),
    rhMorningPct: f('rhMorningPct'), rhEveningPct: f('rhEveningPct'),
    windSpeed: f('windSpeed'), solarRadiation: f('solarRadiation'), sunshineHours: f('sunshineHours'),
    leafWetnessHours: f('leafWetnessHours'),
    rainfallMm: sum(days.map((d) => d.rainfallMm)),
  };
}

export const featuresFromPayload = (payload) => featuresFromDays(buildDays(payload));
