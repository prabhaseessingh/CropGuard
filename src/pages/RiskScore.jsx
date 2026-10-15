import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addSensorData, clearSensorHistoryAndRiskScores, getSensorDataHistory, getPreference, getPresentationScenarios, saveRiskScores, setPreference } from '../db/indexedDB';
import { calculateAllRisks } from '../services/risk/riskEngine.js';
import { getConditions } from '../services/risk/weatherService.js';
import { normalizeInput, toRiskScoreRecords } from '../services/risk/riskContract.js';
import { CONFIG } from '../services/risk/riskConfig.js';
import { parseNodePayload } from '../services/risk/sensorAdapter.js';
import Icon from '../components/Icon';

// Preserved exactly -- must match the ESP32 firmware's advertised service.
const SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const CHARACTERISTIC_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';

const BAND_COLOR = {
  low: 'var(--leaf)',
  moderate: 'var(--turmeric)',
  high: 'var(--tomato)',
  critical: 'var(--tomato)',
};

const SENSOR_FIELDS = [
  { key: 'rtc', label: 'RTC local time', unit: '' },
  { key: 'temperature', label: 'Air temperature', unit: '°C' },
  { key: 'humidity', label: 'Air humidity', unit: '%' },
  { key: 'soil_moisture', label: 'Field soil moisture', unit: 'raw 0-4095' },
  { key: 'rain_raw', label: 'Rain detection', unit: 'raw 0-4095' },
  { key: 'leaf_wet_raw', label: 'Leaf wetness', unit: 'raw 0-4095' },
  { key: 'flow_lpm', label: 'Water flow', unit: 'L/min' },
  { key: 'soil_temp_1', label: 'Field soil temperature', unit: '°C' },
  { key: 'soil_temp_2', label: 'Compost/soil temperature', unit: '°C' },
];

function RiskScore() {
  const { t } = useTranslation();
  const [riskScores, setRiskScores] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [sensorReading, setSensorReading] = useState(null);
  const [singleReadingEstimates, setSingleReadingEstimates] = useState([]);
  const [statusText, setStatusText] = useState('');
  const [riskStatus, setRiskStatus] = useState('Waiting for saved sensor readings.');
  const [riskNotes, setRiskNotes] = useState([]);
  const [riskProvenance, setRiskProvenance] = useState({});
  const [weatherLocation, setWeatherLocation] = useState(null);
  const [locationStatus, setLocationStatus] = useState('');
  const [presentationScenarios, setPresentationScenarios] = useState([]);

  async function recalculateFromSensorHistory() {
    try {
      const [savedRows, savedLocation] = await Promise.all([
        getSensorDataHistory(),
        getPreference('riskWeatherLocation'),
      ]);
      const sensorRows = savedRows.filter((row) => row.source !== 'presentation');
      const conditions = await getConditions({
        lat: savedLocation?.lat,
        lon: savedLocation?.lon,
        sensorRows,
      });
      setRiskNotes(conditions.notes);
      setRiskProvenance(conditions.provenance);

      if (!conditions.input) {
        setRiskScores([]);
        setRiskStatus('Not enough recent sensor data to calculate risk yet.');
        return;
      }

      const results = calculateAllRisks(conditions.input);
      setRiskScores(results);
      await saveRiskScores(toRiskScoreRecords(results));
      setRiskStatus(`Risk calculated from saved readings. Weather status: ${conditions.status}.`);
    } catch (error) {
      setRiskScores([]);
      setRiskStatus(error instanceof Error ? error.message : 'Risk calculation failed.');
    }
  }

  useEffect(() => {
    let active = true;
    const refresh = () => { if (active) recalculateFromSensorHistory(); };
    async function initialize() {
      const [presentationMode, savedLocation] = await Promise.all([
        getPreference('presentationMode'),
        getPreference('riskWeatherLocation'),
      ]);
      if (savedLocation && Number.isFinite(savedLocation.lat) && Number.isFinite(savedLocation.lon)) {
        setWeatherLocation(savedLocation);
      }
      if (presentationMode) setPresentationScenarios(await getPresentationScenarios());
      refresh();
    }
    initialize();
    window.addEventListener('sensorDataUpdated', refresh);
    return () => {
      active = false;
      window.removeEventListener('sensorDataUpdated', refresh);
    };
  }, []);

  async function useDeviceLocationForWeather() {
    if (!navigator.geolocation) {
      setLocationStatus('This browser does not provide device location.');
      return;
    }

    setLocationStatus('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(async ({ coords }) => {
      const location = { lat: coords.latitude, lon: coords.longitude };
      try {
        await setPreference('riskWeatherLocation', location);
        setWeatherLocation(location);
        setLocationStatus('Location saved. Use this only if the device is at the field you want weather for.');
        await recalculateFromSensorHistory();
      } catch (error) {
        setLocationStatus(error instanceof Error ? error.message : 'Could not save the location.');
      }
    }, (error) => {
      setLocationStatus(`Could not get device location: ${error.message}`);
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 });
  }

  async function clearSavedSensorTestData() {
    const confirmed = window.confirm('Clear all locally saved sensor readings and their cached risk scores? This will not clear scans or other app data.');
    if (!confirmed) return;
    await clearSensorHistoryAndRiskScores();
    setSensorReading(null);
    setSingleReadingEstimates([]);
    setRiskScores([]);
    setRiskNotes([]);
    setRiskProvenance({});
    setRiskStatus('Saved sensor readings and cached risk scores were cleared.');
    setStatusText('Sensor test history cleared.');
  }

  function estimateFromSingleReading(reading) {
    const airTemperature = Number.isFinite(reading.temperature)
      && reading.temperature >= CONFIG.sensor.airTempRange[0]
      && reading.temperature <= CONFIG.sensor.airTempRange[1]
      ? reading.temperature
      : null;
    const airHumidity = Number.isFinite(reading.humidity)
      && reading.humidity >= 0
      && reading.humidity < CONFIG.sensor.rhTrustCeilingPct
      ? reading.humidity
      : null;

    const input = normalizeInput({
      tempMinC: airTemperature,
      tempMaxC: airTemperature,
      rhMorningPct: airHumidity,
      rhEveningPct: airHumidity,
      rainfallMm: null,
      windSpeed: null,
      solarRadiation: null,
      sunshineHours: null,
      leafWetnessHours: null,
      nitrogenKgHa: null,
      denseCanopy: null,
      standingWater: null,
      source: 'sensor',
      fetchedAt: Date.now(),
    });
    setSingleReadingEstimates(calculateAllRisks(input));
  }

  const connectToNode = async () => {
    let device;
    try {
      setStatusText(t('connecting'));
      setSensorReading(null);
      if (!navigator.bluetooth) {
        throw new Error('Bluetooth is unavailable. Open this page in a browser/device that supports Web Bluetooth over HTTPS or localhost.');
      }

      device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'CropGuard-ESP32', services: [SERVICE_UUID] }],
      });
      const server = await device.gatt.connect();
      const service = await server.getPrimaryService(SERVICE_UUID);
      const characteristic = await service.getCharacteristic(CHARACTERISTIC_UUID);
      const value = await characteristic.readValue();
      const decoder = new TextDecoder('utf-8');
      const payload = decoder.decode(value).trim();
      const reading = parseNodePayload(payload);

      await addSensorData(reading);
      setSensorReading(reading);
      estimateFromSingleReading(reading);
      setStatusText('Received and saved all 9 sensor fields.');
      window.dispatchEvent(new CustomEvent('sensorDataUpdated', { detail: reading }));
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (
        (error instanceof DOMException && error.name === 'NotFoundError')
        || message.toLowerCase().includes('cancelled the requestdevice() chooser')
      ) {
        setStatusText('No sensor was selected. Press the button again and choose your ESP32 from the Bluetooth list.');
      } else {
        setStatusText(message || 'Could not read the sensor message.');
      }
    } finally {
      if (device?.gatt?.connected) device.gatt.disconnect();
    }
  };

  return (
    <div className="page page-enter">
      <h1>{t('risk_title')}</h1>
      <p className="page-subtitle">{t('risk_subtitle')}</p>

      <div className="card">
        <div className="card-label">Weather location</div>
        <p className="settings-note">
          Open-Meteo needs coordinates. Only set these when this device is at the field you want to check.
          {weatherLocation && ` Saved: ${weatherLocation.lat.toFixed(4)}, ${weatherLocation.lon.toFixed(4)}.`}
        </p>
        <button className="btn btn-secondary" type="button" onClick={useDeviceLocationForWeather}>
          Use this device's location
        </button>
        {locationStatus && <p role="status" className="settings-note">{locationStatus}</p>}
      </div>

      {presentationScenarios.length > 0 && (
        <div className="card presentation-table-card">
          <div className="card-label">{t('presentation_readings')}</div>
          <div className="presentation-table-wrap">
            <table className="presentation-table">
              <thead><tr><th>{t('condition')}</th><th>{t('sensor_temp')}</th><th>{t('sensor_humidity')}</th><th>{t('sensor_moisture')}</th><th>{t('risk')}</th></tr></thead>
              <tbody>{presentationScenarios.map((scenario) => <tr key={scenario.id}>
                <td>{t(`condition_${scenario.id}`, { defaultValue: scenario.id })}</td><td>{scenario.temperature}°C</td><td>{scenario.humidity}%</td><td>{scenario.soilMoisture}%</td><td><strong>{scenario.topScore}/100</strong><br /><small>{t(`disease_${scenario.topDisease}`, { defaultValue: scenario.topDisease })}</small></td>
              </tr>)}</tbody>
            </table>
          </div>
        </div>
      )}

      {riskScores.length === 0 && (
        <div className="empty-state">
          <Icon name="sensor" className="empty-icon" size={34} />
          <p>{riskStatus}</p>
        </div>
      )}

      {riskNotes.length > 0 && (
        <div className="quality-warning" role="status">
          {riskNotes.map((note) => <p key={note}>{note}</p>)}
        </div>
      )}

      <p className="settings-note">{riskStatus}</p>
      {Object.keys(riskProvenance).length > 0 && (
        <div className="settings-note">
          {Object.entries(riskProvenance).map(([feature, source]) => (
            <span key={feature}>{feature}: {source || 'missing'}{' · '}</span>
          ))}
        </div>
      )}

      {riskScores.map((r) => (
        <div key={r.disease} className="disease-row">
          <button
            className="disease-row-toggle"
            type="button"
            aria-expanded={expanded === r.disease}
            onClick={() => setExpanded(expanded === r.disease ? null : r.disease)}
          >
          <div className="disease-row-head">
            <span className="disease-name">{t(`disease_${r.disease}`, { defaultValue: r.disease })}</span>
            <span
              className="disease-score-badge"
              style={{ background: `${BAND_COLOR[r.band] || 'var(--ink-muted)'}22`, color: BAND_COLOR[r.band] || 'var(--ink-muted)' }}
            >
              {r.score == null ? 'No score' : `${r.score}/100`}
            </span>
          </div>
          </button>
          <p className="settings-note">
            Confidence: {r.confidence}. Band: {r.band || 'not available'}.
            {r.missingInputs?.length > 0 && ` Missing: ${r.missingInputs.join(', ')}.`}
          </p>
          {expanded === r.disease && (
            <div className="disease-why">{t(`risk_explanation_${r.disease}`, { defaultValue: r.explanation })}</div>
          )}
        </div>
      ))}

      <div className="card" style={{ marginTop: '1rem' }}>
        <div className="card-label">{t('connect_sensor')}</div>
        <button className="btn btn-secondary" style={{ width: '100%', marginTop: '0.5rem' }} onClick={connectToNode}>
          <Icon name="sensor" size={19} /> {t('connect_sensor')}
        </button>
        {statusText && <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--ink-muted)' }}>{statusText}</p>}

        {sensorReading && (
          <dl className="sensor-reading-list" aria-label="Received sensor values">
            {SENSOR_FIELDS.map(({ key, label, unit }) => (
              <div key={key} className="sensor-reading-row">
                <dt>{label}</dt>
                <dd>{sensorReading[key] === null ? 'Missing (nan)' : `${sensorReading[key]} ${unit}`}</dd>
              </div>
            ))}
          </dl>
        )}
        {singleReadingEstimates.length > 0 && (
          <section className="local-estimate-list" aria-label="Single-reading test estimates">
            <p><strong>Single-reading test estimates, not the normal risk score.</strong></p>
            <p>This quick check treats current air temperature as both daily min/max and current humidity as both morning/evening RH. It does not use weather history, rainfall, wetness duration, wind, nitrogen, canopy, or standing-water readings.</p>
            {singleReadingEstimates.map((estimate) => (
              <span key={estimate.disease}>
                {t(`disease_${estimate.disease}`, { defaultValue: estimate.disease })}: {estimate.score == null ? 'No estimate' : `${estimate.score}/100 (${estimate.band}; ${estimate.confidence})`}
                {estimate.missingInputs.length > 0 && `; missing: ${estimate.missingInputs.join(', ')}`}
              </span>
            ))}
          </section>
        )}
        <button className="btn btn-secondary" type="button" onClick={clearSavedSensorTestData} style={{ width: '100%', marginTop: '0.75rem' }}>
          Clear saved sensor test data
        </button>
      </div>
    </div>
  );
}

export default RiskScore;
