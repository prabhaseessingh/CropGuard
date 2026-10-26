import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { addSensorData, clearSensorHistoryAndRiskScores, getSensorDataHistory, getPreference, getPresentationScenarios, saveRiskScores, setPreference } from '../db/indexedDB';
import { calculateAllRisks } from '../services/risk/riskEngine.js';
import { RULES } from '../services/risk/riskRules.js';
import { CONFIG } from '../services/risk/riskConfig.js';
import { getConditions } from '../services/risk/weatherService.js';
import { toRiskScoreRecords } from '../services/risk/riskContract.js';
import { parseNodePayload } from '../services/risk/sensorAdapter.js';
import Icon from '../components/Icon';
import { PRESENTATION_RISK_SCORES } from '../services/presentationData';

// Preserved exactly -- must match the ESP32 firmware's advertised service.
const SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const CHARACTERISTIC_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const SAMPLE_INTERVAL_MS = 72 * 60 * 1000; // 20 scheduled samples per day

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

// ── [A/B] Field condition toggle component ────────────────────────────────────
// Renders three buttons: Yes / No / Not sure, for a boolean-or-null field.
function FieldConditionToggle({ label, hint, value, onChange }) {
  const opts = [
    { v: true,  label: 'Yes' },
    { v: false, label: 'No' },
    { v: null,  label: 'Not sure' },
  ];
  return (
    <div style={{ marginTop: '0.75rem' }}>
      <span style={{ fontSize: '0.85rem', color: 'var(--ink-muted)', display: 'block', marginBottom: '0.3rem' }}>
        {label}
      </span>
      {hint && <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', display: 'block', marginBottom: '0.4rem' }}>{hint}</span>}
      <div style={{ display: 'flex', gap: '0.4rem' }}>
        {opts.map(({ v, label: optLabel }) => (
          <button
            key={String(v)}
            type="button"
            className={`btn btn-secondary${value === v ? ' btn-active' : ''}`}
            style={{
              flex: 1,
              padding: '0.35rem 0.5rem',
              fontSize: '0.82rem',
              fontWeight: value === v ? 700 : 400,
              borderColor: value === v ? 'var(--leaf)' : undefined,
              background: value === v ? 'var(--leaf-light, #e6f4ea)' : undefined,
            }}
            onClick={() => onChange(v)}
          >
            {optLabel}
          </button>
        ))}
      </div>
    </div>
  );
}

function RiskScore() {
  const { t } = useTranslation();
  const [riskScores, setRiskScores] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [sensorReading, setSensorReading] = useState(null);
  const [sensorConnected, setSensorConnected] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [riskStatus, setRiskStatus] = useState('Waiting for saved sensor readings.');
  const [riskNotes, setRiskNotes] = useState([]);
  const [riskProvenance, setRiskProvenance] = useState({});
  const [sensorDiagnostics, setSensorDiagnostics] = useState(null);
  const [sensorExtras, setSensorExtras] = useState(null);
  const [weatherAgeHours, setWeatherAgeHours] = useState(null);
  const [showDevPanel, setShowDevPanel] = useState(false);   // [C] now wired to a real button
  const [showSources, setShowSources] = useState(false);
  const [weatherLocation, setWeatherLocation] = useState(null);
  const [locationStatus, setLocationStatus] = useState('');
  // [A/B] Both boolean field conditions — standingWater existed, denseCanopy is new
  const [standingWater, setStandingWater] = useState(null);
  const [denseCanopy, setDenseCanopy] = useState(null);      // [A] NEW
  const [fieldArea, setFieldArea] = useState('');
  const [fieldAreaUnit, setFieldAreaUnit] = useState('acres');
  const [irrigationSession, setIrrigationSession] = useState(null);
  const [irrigationDisplayTime, setIrrigationDisplayTime] = useState(() => Date.now());
  const [presentationScenarios, setPresentationScenarios] = useState([]);

  const bleSessionRef = useRef(null);
  const lastSensorSampleAtRef = useRef(0);

  const recalculateFromSensorHistory = useCallback(async () => {
    try {
      const [savedRows, savedLocation, savedStandingWater, savedDenseCanopy] = await Promise.all([
        getSensorDataHistory(),
        getPreference('riskWeatherLocation'),
        getPreference('riskStandingWater'),
        getPreference('riskDenseCanopy'),   // [A] NEW
      ]);
      setStandingWater(typeof savedStandingWater === 'boolean' ? savedStandingWater : null);
      setDenseCanopy(typeof savedDenseCanopy === 'boolean' ? savedDenseCanopy : null);   // [A] NEW
      const sensorRows = savedRows.filter((row) => row.source !== 'presentation');
      const conditions = await getConditions({
        lat: savedLocation?.lat,
        lon: savedLocation?.lon,
        farm: {
          standingWater: typeof savedStandingWater === 'boolean' ? savedStandingWater : null,
          denseCanopy:   typeof savedDenseCanopy   === 'boolean' ? savedDenseCanopy   : null,  // [A] NEW
        },
        sensorRows,
      });
      setRiskNotes(conditions.notes);
      setRiskProvenance(conditions.provenance ?? {});
      setSensorDiagnostics(conditions.sensorDiagnostics || null);
      setSensorExtras(conditions.extras || null);
      setWeatherAgeHours(conditions.ageHours);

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
  }, []);

  useEffect(() => {
    let active = true;
    const refresh = () => { if (active) recalculateFromSensorHistory(); };
    async function initialize() {
      const [, savedLocation] = await Promise.all([
        getPreference('presentationMode'),
        getPreference('riskWeatherLocation'),
      ]);
      if (savedLocation && Number.isFinite(savedLocation.lat) && Number.isFinite(savedLocation.lon)) {
        setWeatherLocation(savedLocation);
      }
      refresh();
    }
    initialize();
    window.addEventListener('sensorDataUpdated', refresh);
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh();
    };
    const onNetworkChange = () => refresh();
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('online', onNetworkChange);
    window.addEventListener('offline', onNetworkChange);
    const refreshTimer = window.setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, SAMPLE_INTERVAL_MS);
    const irrigationClock = window.setInterval(() => {
      if (document.visibilityState === 'visible') setIrrigationDisplayTime(Date.now());
    }, 1000);
    return () => {
      active = false;
      window.removeEventListener('sensorDataUpdated', refresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onNetworkChange);
      window.removeEventListener('offline', onNetworkChange);
      window.clearInterval(refreshTimer);
      window.clearInterval(irrigationClock);
      const session = bleSessionRef.current;
      if (session) {
        session.characteristic.removeEventListener('characteristicvaluechanged', session.onValue);
        session.device.removeEventListener('gattserverdisconnected', session.onDisconnect);
        if (session.device.gatt.connected) session.device.gatt.disconnect();
        bleSessionRef.current = null;
      }
    };
  }, [recalculateFromSensorHistory]);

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
    setRiskScores([]);
    setRiskNotes([]);
    setRiskProvenance({});
    setSensorDiagnostics(null);
    setSensorExtras(null);
    setWeatherAgeHours(null);
    lastSensorSampleAtRef.current = 0;
    await setPreference('riskLastSensorSampleAt', 0);
    setRiskStatus('Saved sensor readings and cached risk scores were cleared.');
    setStatusText('Sensor test history cleared.');
  }

  function startIrrigationSession() {
    if (!sensorConnected) {
      setStatusText('Connect the ESP32 notification stream before starting an irrigation measurement.');
      return;
    }
    const area = Number(fieldArea);
    if (!Number.isFinite(area) || area <= 0) {
      setStatusText('Enter the area being irrigated before starting measurement.');
      return;
    }
    setIrrigationSession({ startedAt: Date.now(), flowLitreSeconds: 0, lastPacketAt: null, area, unit: fieldAreaUnit });
    setStatusText('Irrigation measurement started. Leave the BLE stream connected while the pump is running.');
  }

  function stopIrrigationSession() {
    setIrrigationSession((session) => session ? { ...session, stoppedAt: Date.now() } : session);
    setStatusText('Irrigation measurement stopped. The total is an estimate from received flow samples.');
  }

  async function disconnectFromNode() {
    const session = bleSessionRef.current;
    if (!session) return;
    bleSessionRef.current = null;
    session.characteristic.removeEventListener('characteristicvaluechanged', session.onValue);
    session.device.removeEventListener('gattserverdisconnected', session.onDisconnect);
    try { await session.characteristic.stopNotifications(); } catch { /* disconnect may already have stopped notifications */ }
    if (session.device.gatt.connected) session.device.gatt.disconnect();
    setSensorConnected(false);
    setStatusText('Sensor disconnected. Saved readings remain on this device.');
  }

  const connectToNode = async () => {
    if (bleSessionRef.current) {
      await disconnectFromNode();
      return;
    }

    let device;
    try {
      setStatusText('Connecting to sensor and starting live readings...');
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
      const savedSampleAt = Number(await getPreference('riskLastSensorSampleAt')) || 0;
      lastSensorSampleAtRef.current = savedSampleAt;
      const onDisconnect = () => {
        const session = bleSessionRef.current;
        if (!session || session.device !== device) return;
        session.characteristic.removeEventListener('characteristicvaluechanged', session.onValue);
        device.removeEventListener('gattserverdisconnected', onDisconnect);
        bleSessionRef.current = null;
        setSensorConnected(false);
        setStatusText('Sensor disconnected. Reconnect to resume live readings.');
      };
      const onValue = async (event) => {
        try {
          const payload = new TextDecoder('utf-8').decode(event.target.value).trim();
          const reading = parseNodePayload(payload);
          setSensorReading(reading);
          const now = Date.now();
          setIrrigationSession((session) => {
            if (!session || session.stoppedAt || !Number.isFinite(reading.flow_lpm) || reading.flow_lpm < 0) return session;
            const previousPacketAt = session.lastPacketAt ?? now;
            const elapsedSeconds = Math.min((now - previousPacketAt) / 1000, 10);
            return {
              ...session,
              flowLitreSeconds: session.flowLitreSeconds + reading.flow_lpm * elapsedSeconds / 60,
              lastPacketAt: now,
            };
          });
          if (now - lastSensorSampleAtRef.current >= SAMPLE_INTERVAL_MS) {
            await addSensorData(reading);
            await setPreference('riskLastSensorSampleAt', now);
            lastSensorSampleAtRef.current = now;
            setStatusText('Live sensor stream active. Scheduled reading saved; risk/weather refresh is about every 72 minutes.');
            window.dispatchEvent(new CustomEvent('sensorDataUpdated', { detail: reading }));
          } else {
            const minutes = Math.ceil((SAMPLE_INTERVAL_MS - (now - lastSensorSampleAtRef.current)) / 60000);
            setStatusText(`Live sensor stream active. Showing current values; next history sample is due in about ${minutes} min.`);
          }
        } catch (error) {
          setStatusText(error instanceof Error ? `Sensor packet error: ${error.message}` : 'Could not parse the sensor packet.');
        }
      };

      characteristic.addEventListener('characteristicvaluechanged', onValue);
      device.addEventListener('gattserverdisconnected', onDisconnect);
      bleSessionRef.current = { device, characteristic, onValue, onDisconnect };
      await characteristic.startNotifications();
      setSensorConnected(true);
      setStatusText('Connected. Waiting for the ESP32 notification stream...');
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
      if (device?.gatt?.connected) device.gatt.disconnect();
      bleSessionRef.current = null;
      setSensorConnected(false);
    }
  };

  return (
    <div className="page page-enter">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
        <div className="step-tracker-pill">
          <Icon name="sensor" size={14} /> DETECT: IoT & Weather Telemetry
        </div>
      </div>

      <h1>{t('risk_title')}</h1>
      <p className="page-subtitle">{t('risk_subtitle')}</p>

      {/* Detection Workflow Rule Card */}
      <div className="card" style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '0.85rem 1rem', marginBottom: '1rem' }}>
        <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#166534', textTransform: 'uppercase' }}>
          {t('detection_flow_rule', { defaultValue: 'Detection Workflow Rule' })}
        </div>
        <div style={{ fontSize: '0.86rem', color: '#14532d', fontWeight: 600, marginTop: '0.2rem', lineHeight: 1.35 }}>
          {t('detection_rule_desc', { defaultValue: 'Hardware sensors & weather detect early outbreak possibilities → Then confirm exact symptoms with leaf photo (PREDICT).' })}
        </div>
      </div>

      {/* 1. Disease Outbreak Risks (Farmer priority #1) */}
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

      {riskScores.length > 0 && (
        <p className="settings-note" style={{ marginBottom: '0.75rem' }}>{riskStatus}</p>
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
            {t('risk_band_label', { band: t(`risk_band_${r.band}`, { defaultValue: r.band || 'not available' }) })}
            {r.missingInputs?.length > 0 && ` ${t('risk_missing_inputs', { defaultValue: 'Missing' })}: ${r.missingInputs.join(', ')}.`}
          </p>
          {expanded === r.disease && (
            <div className="disease-why">
              <div>{t(`risk_explanation_${r.disease}`, { defaultValue: r.explanation })}</div>
            </div>
          )}
        </div>
      ))}

      {/* 2. Weather & Field Location */}
      <div className="card" style={{ marginTop: '1.25rem' }}>
        <div className="card-label">Weather location</div>
        <p className="settings-note">
          Open-Meteo needs coordinates. Only set these when this device is at the field you want to check.
          {weatherLocation && ` Saved: ${weatherLocation.lat.toFixed(4)}, ${weatherLocation.lon.toFixed(4)}.`}
        </p>
        <button className="btn btn-secondary" type="button" onClick={useDeviceLocationForWeather} style={{ marginTop: '0.4rem' }}>
          Use this device's location
        </button>
        {locationStatus && <p role="status" className="settings-note">{locationStatus}</p>}
      </div>

      {/* 3. IoT Field Sensor Stream */}
      <div className="card" style={{ marginTop: '1rem' }}>
        <div className="card-label">{t('connect_sensor')}</div>
        <button className="btn btn-secondary" style={{ width: '100%', marginTop: '0.5rem' }} onClick={connectToNode}>
          <Icon name="sensor" size={19} /> {sensorConnected ? 'Stop sensor stream' : t('connect_sensor')}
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
        <button className="btn btn-secondary" type="button" onClick={clearSavedSensorTestData} style={{ width: '100%', marginTop: '0.75rem' }}>
          Clear saved sensor test data
        </button>
      </div>

      {/* 4. Presentation Readings (if enabled) */}
      {presentationScenarios.length > 0 && (
        <div className="card presentation-table-card" style={{ marginTop: '1rem' }}>
          <div className="card-label">{t('presentation_readings')}</div>
          <div className="presentation-table-wrap">
            <table className="presentation-table">
              <thead>
                <tr>
                  <th>{t('condition')}</th>
                  <th>{t('sensor_temp')}</th>
                  <th>{t('sensor_humidity')}</th>
                  <th>{t('sensor_moisture')}</th>
                  <th>{t('risk')}</th>
                </tr>
              </thead>
              <tbody>
                {presentationScenarios.map((scenario) => (
                  <tr key={scenario.id}>
                    <td>{t(`condition_${scenario.id}`, { defaultValue: scenario.id })}</td>
                    <td>{scenario.temperature}°C</td>
                    <td>{scenario.humidity}%</td>
                    <td>{scenario.soilMoisture}%</td>
                    <td>
                      <strong>{scenario.topScore}/100</strong>
                      <br />
                      <small>{t(`disease_${scenario.topDisease}`, { defaultValue: scenario.topDisease })}</small>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sequential Next Step Banner: DETECT -> PREDICT */}
      <div className="next-step-card">
        <span className="next-step-badge">
          {t('next_step_badge', { defaultValue: 'Next in Farm Cycle' })}
        </span>
        <div className="next-step-title">
          {t('next_to_predict_title', { defaultValue: 'Confirm with Leaf Photo (PREDICT)' })}
        </div>
        <div className="next-step-desc">
          {t('next_to_predict_desc', { defaultValue: 'Take or upload a close-up photo of the suspected rice leaf. The offline vision AI model will confirm disease presence.' })}
        </div>
        <Link to="/camera" className="next-step-btn">
          <Icon name="camera" size={19} /> {t('proceed_to_step_2', { defaultValue: 'Confirm with Leaf Photo →' })}
        </Link>
      </div>
    </div>
  );
}

export default RiskScore;
