// src/services/risk/riskConfig.js
// EVERY assumption I had to make lives here, numbered A1..A9. Change a value here, nothing else.
// Rule thresholds/weights themselves are in riskRules.js (each rule has its own comment).

export const CONFIG = Object.freeze({
  // Active risk set: blast, bacterial leaf blight, brown spot, sheath blight,
  // bacterial leaf streak, and downy mildew. Tungro and Hispa are excluded.
  // Downy mildew remains indicative only; its rules are capped because rice-specific thresholds are uncertain.
  enabledDiseases: ['rice_blast', 'bacterial_leaf_blight', 'brown_spot', 'sheath_blight', 'bacterial_leaf_streak', 'downy_mildew'],

  // Score ceilings used by the evidence caps in riskRules.js. They sit just below the band cut-offs in riskContract.js (30/55/75).
  caps: { low: 29, moderate: 54 },

  // A1 Scoring window. Predict = blend of what already happened and what is forecast.
  //    Open-Meteo accepts past_days and forecast_days in one call.  Weight 0.6 = forecast counts a bit more.
  window: { pastDays: 3, forecastDays: 3, forecastWeight: 0.6 },

  // A2 "Morning" and "evening" RH are means over these LOCAL hour ranges [start, end).
  //    Indian/Bangladeshi agromet stations read RH at ~07:00-08:30 and ~14:30-15:30, hence these.
  rhWindows: { morning: [6, 9], evening: [14, 17] },

  // A3 Open-Meteo leaf wetness is estimated: an hour is wet if RH >= threshold OR rain >= rainMmPerHour.
  //    When calibrated plate samples exist, sensor-derived observed wet hours take priority over this proxy.
  leafWetness: { rhThresholdPct: 90, rainMmPerHour: 0.1 },

  // A4 Solar radiation = mean of hourly Open-Meteo shortwave_radiation (W/m2) over DAYLIGHT hours only
  //    (hours above daylightMinWm2). v1's 250/300/350 cut-offs have no unit in the source I could verify;
  //    both plausible readings (W/m2 daylight-mean, or cal/cm2/day) differ by only ~10% in MJ terms,
  //    so I treat them as W/m2. If your sources say otherwise, convert here, not in the rules.
  solar: { daylightMinWm2: 10 },

  // A5 Wind speed unit = km/h (Open-Meteo default). v1 cut-offs (5, 10) are kept as km/h.
  //    Note 5-10 km/h is a light breeze; these thresholds are weak evidence of "wounding".
  windUnit: 'km/h',

  // A6 rainfallMm = TOTAL rain over the scoring window (A1, i.e. ~6 days), not per day.
  //    v1 BLB cut-offs (10, 50 mm) were kept; Bangladesh BAMIS uses >30 mm for BLB.
  rainfallWindow: 'whole scoring window',

  // A7 Weather cache: use if younger than maxAgeHours; show a "stale" warning up to staleWarnHours; after that => manual.
  cache: { key: 'cropguard:weather:v1', maxAgeHours: 24, staleWarnHours: 72, refreshIntervalMinutes: 72 },

  // A11 Open-Meteo request. timezone=auto makes hourly times LOCAL, which the morning/evening windows (A2) need.
  openMeteo: { baseUrl: 'https://api.open-meteo.com/v1/forecast', timeoutMs: 8000 },

  // A12 Hardware sensor rows saved by RiskScore.jsx. BLE order: local ISO RTC time, air temp C, air RH %,
  //     soil moisture raw, rain raw, leaf-wetness raw, flow L/min, field soil temp C, compost temp C.
  //     The scorer currently uses air temperature, RH, and calibrated leaf wetness. The other values are
  //     retained as sensor data/extras; raw rain ADC is NOT rainfall in mm, and flow L/min is NOT volume.
  //     `rtc` is device time; `timestamp` added by IndexedDB is phone receive time and must stay separate.
  //     Soil temp 1 maps to field soil; soil temp 2 maps to compost/soil.
  //     RTC years below minYear or more than maxFutureHours ahead are rejected in favor of receive time.
  //     invalidTempSentinels: -127 is the DS18B20 "sensor not found" value (if you use DS18B20) and 85 is its power-on-reset value.
  //     rhTrustCeilingPct: a DHT11 is only specified for ~20-80% RH (+-5%) as far as I know (check datasheet). Our rules fire at 85-95%,
  //       so sensor RH at/above the ceiling is ignored and the API value is used. null = trust the sensor fully (SHT31/DHT22-class).
  //       NOTE your sample shows decimals (25.20, 75.80): a plain DHT11 normally reports whole numbers, so this may really be a DHT22.
  //       Check `DHT dht(PIN, DHT11 or DHT22)` in the firmware before changing the ceiling.
  //     weight = share of the sensor in a sensor/API blend; measured leaf wetness is weighted at 0.7.
  //     wetProbe is the leaf-wetness plate calibration only. Verify its polarity and threshold with dry/wet readings.
  //     minHoursCoveredPerDay is a reference for diagnostics; sparse observations are retained but warned as likely undercounts.
  sensor: {
    fields: {
      rtc: 'rtc', temperature: 'temperature', humidity: 'humidity', leafWet: 'leaf_wet_raw', rainDetect: 'rain_raw',
      soilTemp: 'soil_temp_1', compostTemp: 'soil_temp_2', soilMoisture: 'soil_moisture',
    },
    rtc: { minYear: 2024, maxFutureHours: 1 },
    invalidTempSentinels: [-127, 85],
    airTempRange: [-10, 60],
    soilTempRange: [-20, 80],
    rhTrustCeilingPct: 80, lookbackHours: 72, freshWithinHours: 6,
    weight: { default: 0.5, leafWetnessHours: 0.7 },
    preferSensorFields: ['tempMinC', 'tempMaxC', 'rhMorningPct', 'rhEveningPct', 'leafWetnessHours'],
    wetProbe: { wetWhen: 'below', threshold: 2000 },
    rainProbe: {
      dryThreshold: 3200,
      lightThreshold: 2200,
      moderateThreshold: 1200,
      ratesMmPerHour: { light: 1.5, moderate: 4.0, heavy: 8.0 },
    },
    soilMoistureProbe: {
      airRaw: 3500,
      waterRaw: 1400,
      droughtThresholdPct: 35,
      saturationThresholdPct: 85,
    },
    compostSanitizingTempC: 55,
    minHoursCoveredPerDay: 20,
  },

  // A9 Missing data. A rule whose input is null is NOT given a default value. Instead it contributes missingFill x its max
  //    points (0.4 = "unknown, slightly below the middle"). Testing showed that rescaling over known factors alone let two
  //    perfect factors score 100, so that approach was dropped. If fewer than MIN_EVALUABLE_FRACTION (riskContract.js, 0.5)
  //    of the 100 points can be evaluated at all, no score/band is shown.
  missingFill: 0.4,

  // A10 Moisture gate (NEW, not in v1). These diseases cannot develop in dry air, yet v1's additive points let
  //    temperature + nitrogen alone reach MEDIUM at 45% RH. If morning RH is known and below the disease's moistureGate.min
  //    (= the lowest RH step in its rule table), the score is capped at moistureCap (29 = top of the 'low' band, cut-off 30).
  moistureCap: 29,
});
