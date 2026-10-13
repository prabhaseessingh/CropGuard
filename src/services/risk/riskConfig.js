// src/services/risk/riskConfig.js
// EVERY assumption I had to make lives here, numbered A1..A9. Change a value here, nothing else.
// Rule thresholds/weights themselves are in riskRules.js (each rule has its own comment).

export const CONFIG = Object.freeze({
  // A0 Which diseases calculateAllRisks() returns. Akshar's remedy matrix (src/services/riceRemedies.js) and the team's research report
  //    cover exactly these 6. downy_mildew and bacterial_leaf_streak have rule tables in riskRules.js but NO remedy card and
  //    (downy) very weak evidence, so they are OFF. Add their ids here to switch them on.
  enabledDiseases: ['rice_blast', 'bacterial_leaf_blight', 'brown_spot', 'rice_tungro', 'sheath_blight', 'rice_hispa'],

  // Score ceilings used by the evidence caps in riskRules.js. They sit just below the band cut-offs in riskContract.js (30/55/75).
  caps: { low: 29, moderate: 54 },

  // A1 Scoring window. Predict = blend of what already happened and what is forecast.
  //    Open-Meteo accepts past_days and forecast_days in one call.  Weight 0.6 = forecast counts a bit more.
  window: { pastDays: 3, forecastDays: 3, forecastWeight: 0.6 },

  // A2 "Morning" and "evening" RH are means over these LOCAL hour ranges [start, end).
  //    Indian/Bangladeshi agromet stations read RH at ~07:00-08:30 and ~14:30-15:30, hence these.
  rhWindows: { morning: [6, 9], evening: [14, 17] },

  // A3 Leaf wetness is NOT measured. An hour counts as "wet" if RH >= threshold OR rain >= rainMmPerHour.
  //    leafWetnessHours = average wet hours per day over the window.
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
  cache: { key: 'cropguard:weather:v1', maxAgeHours: 24, staleWarnHours: 72 },

  // A11 Open-Meteo request. timezone=auto makes hourly times LOCAL, which the morning/evening windows (A2) need.
  openMeteo: { baseUrl: 'https://api.open-meteo.com/v1/forecast', timeoutMs: 8000 },

  // A12 ESP32 field node = rows in the idb `sensorData` store.
  //     Sensors: DHT-type temp/RH, RTC, leaf-wetness plate, rain-detect plate, 2x soil temp (soil + compost), soil moisture, YF-S201 flow.
  //     SCORING uses: air temp/RH and the leaf-wetness plate. NOT scored (passed through as `extras` for other modules):
  //     soil temp, compost temp (Recover/Reuse), flow litres (Optimize / inputUsage), soil moisture (needs calibration), rain-detect hours.
  //
  //     FIELD NAMES = the keys of the rows saved by addSensorData() in RiskScore.jsx connectToNode(). TODAY the firmware sends only
  //       "temp,humidity,moisture" as plain text, saved as { temperature, humidity, soil_moisture, timestamp }. The other sensors are
  //       NOT sent over BLE yet: extend the payload as described in parseNodePayload() (sensorAdapter.js) and the keys below
  //       (soil_temp_1, soil_temp_2, rain_raw, leaf_wet_raw, rtc, flow_pulses) will be filled.
  //       IMPORTANT: addSensorData() spreads the payload and THEN sets `timestamp` = phone receive time, so the RTC value must NOT
  //       use the key `timestamp`. `rtc` below is the payload key of the RTC time.
  //     Assumed mapping: Soil Temp 1 = soil, Soil Temp 2 = compost probe.
  //
  //     rtc: the node's RTC string "YYYY/M/D H:M:S" (device-local) or epoch s/ms. A reset/unset RTC reports year 2000. Rows whose RTC year
  //       is < minYear or that are > maxFutureHours ahead of the phone clock are treated as INVALID and the phone receive time is used
  //       instead (data buffered while the phone was away will then land in the wrong morning/evening window - set the RTC!).
  //     invalidTempSentinels: -127 is the DS18B20 "sensor not found" value (if you use DS18B20) and 85 is its power-on-reset value.
  //     rhTrustCeilingPct: a DHT11 is only specified for ~20-80% RH (+-5%) as far as I know (check datasheet). Our rules fire at 85-95%,
  //       so sensor RH at/above the ceiling is ignored and the API value is used. null = trust the sensor fully (SHT31/DHT22-class).
  //       NOTE your sample shows decimals (25.20, 75.80): a plain DHT11 normally reports whole numbers, so this may really be a DHT22.
  //       Check `DHT dht(PIN, DHT11 or DHT22)` in the firmware before changing the ceiling.
  //     weight = share of the SENSOR in a sensor/API blend (a measured leaf-wetness plate beats the RH-based estimate, so 0.7).
  //     wetProbe: raw ADC polarity + cut-off for BOTH plates. 'below' = lower reading means wet. Your sample reads 4095 (ADC max) on all
  //       three analog inputs, i.e. dry, which fits 'below'. CALIBRATE: put a few drops on a plate and read the raw value.
  //       (Digital 0/1 output: wetWhen:'above', threshold:0.5.)
  //     minHoursCoveredPerDay: a day with fewer distinct hours of readings is SKIPPED (gaps under-count wet hours, and
  //       scaling partial days is biased because wetness is concentrated at night/morning). The 72 h lookback normally has 2 full days.
  //     flow: YF-S201 nominal 7.5 Hz per L/min = ~450 pulses per litre (calibrate with a measured bucket).
  //       ASSUMES each row holds the pulses counted SINCE THE PREVIOUS ROW (not a running total). Not present in your sample row.
  sensor: {
    fields: {
      rtc: 'rtc', temperature: 'temperature', humidity: 'humidity', leafWet: 'leaf_wet_raw', rainDetect: 'rain_raw',
      soilTemp: 'soil_temp_1', compostTemp: 'soil_temp_2', soilMoisture: 'soil_moisture', flowPulses: 'flow_pulses',
    },
    rtc: { minYear: 2024, maxFutureHours: 1 },
    invalidTempSentinels: [-127, 85],
    airTempRange: [-10, 60],
    soilTempRange: [-20, 80],
    rhTrustCeilingPct: 80, lookbackHours: 72, freshWithinHours: 6,
    weight: { default: 0.5, leafWetnessHours: 0.7 },
    wetProbe: { wetWhen: 'below', threshold: 2000 },
    minHoursCoveredPerDay: 20,
    flow: { pulsesPerLitre: 450 },
  },

  // A8 Nitrogen (kg N/ha applied this season): v1 cut-offs 80 / 120 kept.
  //    IRRI-based guidance suggests 80-100 kg N/ha as a reasonable amount for BLB, so >120 = "excess".
  nitrogenKgHa: { moderate: 80, excess: 120 },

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
