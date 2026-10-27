import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { addSensorData, clearSensorHistoryAndRiskScores, getSensorDataHistory, getPreference, getPresentationScenarios, saveRiskScores, setPreference } from '../db/indexedDB';
import { calculateAllRisks } from '../services/risk/riskEngine.js';
import { RULES } from '../services/risk/riskRules.js';
import { CONFIG } from '../services/risk/riskConfig.js';
import { getConditions } from '../services/risk/weatherService.js';
import { toRiskScoreRecords } from '../services/risk/riskContract.js';
import { parseNodePayload } from '../services/risk/sensorAdapter.js';
import Icon from '../components/Icon';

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

  // [A/B] Save a field condition toggle to prefs and re-run risk.
  async function setFieldCondition(key, setter, value) {
    setter(value);
    await setPreference(key, value);
    recalculateFromSensorHistory();
  }

  async function recalculateFromSensorHistory() {
    try {
      // [A] Load denseCanopy alongside the existing standingWater preference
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
          denseCanopy:   typeof savedDenseCanopy   === 'boolean' ? savedDenseCanopy   : null,
          irrigationDepthMm: (irrigationSession && irrigationSession.flowLitreSeconds > 0)
            ? (irrigationSession.flowLitreSeconds / (irrigationSession.area * (irrigationSession.unit === 'acres' ? 4046.8564224 : irrigationSession.unit === 'hectares' ? 10000 : 1)))
            : null,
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
        setRiskStatus(
          conditions.status === 'sensor_required'
            ? 'Connect to sensor node to fetch data. Local sensor readings are required to calculate crop risk.'
            : 'Not enough recent sensor data to calculate risk yet. Connect to sensor node to fetch data.'
        );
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
      const [presentationMode, savedLocation, lastSampleAt] = await Promise.all([
        getPreference('presentationMode'),
        getPreference('riskWeatherLocation'),
        getPreference('riskLastSensorSampleAt'),
      ]);
      lastSensorSampleAtRef.current = Number(lastSampleAt) || 0;
      if (savedLocation && Number.isFinite(savedLocation.lat) && Number.isFinite(savedLocation.lon)) {
        setWeatherLocation(savedLocation);
      }
      if (presentationMode) setPresentationScenarios(await getPresentationScenarios());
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
      <h1>{t('risk_title')}</h1>
      <p className="page-subtitle">{t('risk_subtitle')}</p>

      <div className="card">
        <div className="card-label">Weather location</div>
        <p className="settings-note">
          Open-Meteo needs coordinates. Only set these when this device is at the field you want to check.
          {weatherLocation && ` Saved: ${weatherLocation.lat.toFixed(4)}, ${weatherLocation.lon.toFixed(4)}.`}
        </p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" type="button" onClick={useDeviceLocationForWeather}>
            Use this device's location
          </button>
          <button type="button" className="text-button" style={{ fontSize: '0.78rem' }} onClick={() => setShowSources(true)}>
            <Icon name="info" size={15} /> Scientific Sources
          </button>
        </div>
        {locationStatus && <p role="status" className="settings-note">{locationStatus}</p>}
      </div>

      {/* [A/B] Field conditions card — standingWater toggle now visible, denseCanopy added */}
      <div className="card">
        <div className="card-label">Field conditions</div>
        <p className="settings-note">
          These yes/no questions feed directly into the risk scores for Downy Mildew and Sheath Blight.
          Set them once and they are remembered until you change them.
        </p>
        <FieldConditionToggle
          label="Is there standing water or waterlogging in the field?"
          hint="Affects Downy Mildew risk. A waterlogged field can raise the score significantly."
          value={standingWater}
          onChange={(v) => setFieldCondition('riskStandingWater', setStandingWater, v)}
        />
        <FieldConditionToggle
          label="Is the canopy dense or the crop closely spaced?"
          hint="Affects Sheath Blight risk. Dense canopy traps moisture and encourages the fungus."
          value={denseCanopy}
          onChange={(v) => setFieldCondition('riskDenseCanopy', setDenseCanopy, v)}
        />
      </div>

      <div className="card">
        <div className="card-label">Irrigation measurement</div>
        <p className="settings-note">Measure pump flow separately from rainfall. The rain plate is raw ADC and is not millimetres. Irrigation depth estimate = measured litres ÷ irrigated area (1 L/m² = 1 mm).</p>
        <label className="settings-note" htmlFor="irrigation-area">Area irrigated</label>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <input id="irrigation-area" type="number" min="0.01" step="any" value={fieldArea} onChange={(event) => setFieldArea(event.target.value)} placeholder="Enter area" />
          <select value={fieldAreaUnit} onChange={(event) => setFieldAreaUnit(event.target.value)} aria-label="Area unit">
            <option value="acres">acres</option>
            <option value="hectares">hectares</option>
            <option value="m2">m²</option>
          </select>
        </div>
        <button className="btn btn-secondary" type="button" onClick={irrigationSession && !irrigationSession.stoppedAt ? stopIrrigationSession : startIrrigationSession} disabled={!sensorConnected} style={{ width: '100%', marginTop: '0.6rem' }}>
          {irrigationSession && !irrigationSession.stoppedAt ? 'Stop irrigation measurement' : 'Start irrigation measurement'}
        </button>
        {irrigationSession && (() => {
          const areaM2 = irrigationSession.area * (irrigationSession.unit === 'acres' ? 4046.8564224 : irrigationSession.unit === 'hectares' ? 10000 : 1);
          const litres = irrigationSession.flowLitreSeconds;
          const depthMm = areaM2 > 0 ? litres / areaM2 : 0;
          return <p className="settings-note" role="status">Estimated measured flow: {litres.toFixed(2)} L; applied depth: {depthMm.toFixed(3)} mm over the entered area. Combined with rainfall into total crop water input. Duration: {Math.round(((irrigationSession.stoppedAt || irrigationDisplayTime) - irrigationSession.startedAt) / 60000)} min.</p>;
        })()}
      </div>

      <div className="card">
        <div className="card-label">Compost Pathogen Hygiene (Crop Residue Recycling)</div>
        <p className="settings-note">
          Rice straw can harbor overwintering sheath blight sclerotia and blast spores. Pathogen eradication requires sustained thermophilic temperatures (≥ 55°C).
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginTop: '0.6rem', flexWrap: 'wrap' }}>
          <span style={{
            padding: '0.3rem 0.65rem', borderRadius: '0.3rem', fontSize: '0.82rem', fontWeight: 700,
            background: sensorExtras?.compostSanitized ? '#e6f4ea' : '#fde7e7',
            color: sensorExtras?.compostSanitized ? '#1b5e20' : '#b71c1c',
          }}>
            {sensorExtras?.compostSanitized ? '✓ Sanitized (≥ 55°C reached)' : '⚠ Incomplete Sanitization (< 55°C)'}
          </span>
          <span style={{ fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
            72h Peak: {sensorExtras?.compostTempMax72hC !== null && sensorExtras?.compostTempMax72hC !== undefined ? `${sensorExtras.compostTempMax72hC.toFixed(1)}°C` : 'Awaiting sensor'}
            {sensorExtras?.compostTempC !== null && sensorExtras?.compostTempC !== undefined && ` · Current: ${sensorExtras.compostTempC.toFixed(1)}°C`}
          </span>
        </div>
        <p className="settings-note" style={{ marginTop: '0.4rem', fontSize: '0.78rem' }}>
          {sensorExtras?.compostSanitized
            ? 'Safe for field recycling. Pathogenic sclerotia and fungal spores in composted straw have been thermally inactivated.'
            : 'Caution: If this compost contains diseased rice straw, apply to fields only after the core pile reaches ≥ 55°C to prevent re-inoculation.'}
        </p>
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
        <div className="empty-state" style={{ padding: '1.75rem 1rem', textAlign: 'center' }}>
          <Icon name="sensor" className="empty-icon" size={38} />
          <p style={{ fontWeight: 600, margin: '0.6rem 0 0.25rem', color: 'var(--ink)' }}>{riskStatus}</p>
          <p className="settings-note" style={{ maxWidth: '24rem', margin: '0 auto 1.1rem' }}>
            CropGuard calculates disease risk from on-field hardware sensors. Connect your ESP32 node to fetch fresh temperature, humidity, and leaf wetness readings.
          </p>
          <button className="btn btn-secondary" type="button" onClick={connectToNode} style={{ margin: '0 auto' }}>
            <Icon name="sensor" size={19} /> {sensorConnected ? 'Sensor stream active' : 'Connect to sensor node to fetch data'}
          </button>
        </div>
      )}

      {riskNotes.length > 0 && (
        <div className="quality-warning" role="status">
          {riskNotes.map((note) => <p key={note}>{note}</p>)}
        </div>
      )}

      <p className="settings-note">{riskStatus}</p>

      {/* [D] Inline provenance dump REMOVED — now lives in the dev panel below */}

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

      {/* [C] Dev Info panel — button + collapsible panel */}
      <div className="card" style={{ marginTop: '1rem' }}>
        <button
          type="button"
          className="text-button"
          style={{ fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          onClick={() => setShowDevPanel((v) => !v)}
          aria-expanded={showDevPanel}
        >
          <Icon name="info" size={15} />
          {showDevPanel ? '▲ Hide sensor & data diagnostics' : '▼ Show sensor & data diagnostics'}
        </button>

        {showDevPanel && (
          <div style={{ marginTop: '0.75rem', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>

            {/* Weather data source + age */}
            <p style={{ margin: '0.25rem 0', fontWeight: 600 }}>Weather data</p>
            <p style={{ margin: '0.1rem 0' }}>
              Status: <strong>{riskStatus}</strong>
              {weatherAgeHours !== null && ` · Weather data age: ${weatherAgeHours} h`}
            </p>
            {weatherLocation && (
              <p style={{ margin: '0.1rem 0' }}>
                Location: {weatherLocation.lat.toFixed(5)}, {weatherLocation.lon.toFixed(5)}
              </p>
            )}

            {/* Provenance table — where each input came from */}
            {Object.keys(riskProvenance).length > 0 && (
              <>
                <p style={{ margin: '0.75rem 0 0.25rem', fontWeight: 600 }}>Input provenance (per feature)</p>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <thead>
                    <tr>
                      <th style={{ textAlign: 'left', paddingBottom: '0.2rem', borderBottom: '1px solid var(--ink-muted)' }}>Feature</th>
                      <th style={{ textAlign: 'left', paddingBottom: '0.2rem', borderBottom: '1px solid var(--ink-muted)' }}>Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(riskProvenance).map(([feature, source]) => (
                      <tr key={feature}>
                        <td style={{ padding: '0.15rem 0.5rem 0.15rem 0', fontFamily: 'monospace' }}>{feature}</td>
                        <td style={{ padding: '0.15rem 0' }}>
                          <span style={{
                            display: 'inline-block', padding: '0.1rem 0.4rem', borderRadius: '0.25rem', fontSize: '0.75rem',
                            background: source === 'sensor' ? '#e6f4ea' : source === 'api' ? '#e8f0fe' : source === 'blend' ? '#fef9e7' : '#f5f5f5',
                            color: source === 'sensor' ? '#1b5e20' : source === 'api' ? '#1a3a8c' : source === 'blend' ? '#795a00' : 'var(--ink-muted)',
                          }}>
                            {source ?? 'missing'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            {/* ESP32 sensor diagnostics */}
            {sensorDiagnostics && (
              <>
                <p style={{ margin: '0.75rem 0 0.25rem', fontWeight: 600 }}>ESP32 sensor diagnostics</p>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <tbody>
                    {[
                      ['Total rows in history', sensorDiagnostics.totalRows],
                      ['Recent rows (within lookback)', sensorDiagnostics.recentRows],
                      ['Rows with valid temperature', sensorDiagnostics.temperatureRows],
                      ['Rows with valid humidity', sensorDiagnostics.humidityRows],
                      ['Rows with valid leaf wetness', sensorDiagnostics.leafWetnessRows],
                      ['Distinct leaf-wetness hours observed', sensorDiagnostics.leafWetnessObservedHours],
                      ['Rows where RTC time was trusted', sensorDiagnostics.rtcTrustedRows],
                      ['Rows where phone time was used instead', sensorDiagnostics.rtcFallbackRows],
                    ].map(([label, val]) => (
                      <tr key={label}>
                        <td style={{ padding: '0.15rem 0.5rem 0.15rem 0', color: 'var(--ink-muted)' }}>{label}</td>
                        <td style={{ padding: '0.15rem 0', fontFamily: 'monospace' }}>{val ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            {/* Sensor extras (non-scoring channels) */}
            {sensorExtras && (
              <>
                <p style={{ margin: '0.75rem 0 0.25rem', fontWeight: 600 }}>Sensor extras (not used in scoring)</p>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem' }}>
                  <tbody>
                    {[
                      ['Field soil temperature (24 h mean)', sensorExtras.soilTempC !== null ? `${sensorExtras.soilTempC?.toFixed(1)} °C` : null],
                      ['Compost temperature (latest)', sensorExtras.compostTempC !== null ? `${sensorExtras.compostTempC?.toFixed(1)} °C` : null],
                      ['Compost temperature (72 h max)', sensorExtras.compostTempMax72hC !== null ? `${sensorExtras.compostTempMax72hC?.toFixed(1)} °C` : null],
                      ['Water flow (latest)', sensorExtras.waterFlowLitresPerMinute !== null ? `${sensorExtras.waterFlowLitresPerMinute?.toFixed(2)} L/min` : null],
                    ].map(([label, val]) => (
                      <tr key={label}>
                        <td style={{ padding: '0.15rem 0.5rem 0.15rem 0', color: 'var(--ink-muted)' }}>{label}</td>
                        <td style={{ padding: '0.15rem 0', fontFamily: 'monospace' }}>{val ?? '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}

            {/* Field conditions summary */}
            <p style={{ margin: '0.75rem 0 0.25rem', fontWeight: 600 }}>Field conditions (current saved values)</p>
            <p style={{ margin: '0.1rem 0' }}>
              Standing water: <strong>{standingWater === null ? 'Not set' : standingWater ? 'Yes' : 'No'}</strong>
              {' · '}
              Dense canopy: <strong>{denseCanopy === null ? 'Not set' : denseCanopy ? 'Yes' : 'No'}</strong>
            </p>
            <p style={{ margin: '0.4rem 0 0', fontSize: '0.75rem' }}>
              DHT11 RH trust ceiling: {CONFIG.sensor.rhTrustCeilingPct}% — readings at or above this are replaced by API values (DHT11 is not specified above ~80% RH).
            </p>
          </div>
        )}
      </div>

      {/* [E] Scientific Sources modal — expanded with formula explanation + proper citations */}
      {showSources && (
        <div role="dialog" aria-modal="true" aria-labelledby="risk-sources-title" onClick={() => setShowSources(false)} style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'rgba(0,0,0,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <section className="card" style={{ width: 'min(100%, 40rem)', maxHeight: '86vh', overflowY: 'auto', padding: '1rem' }} onClick={(event) => event.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem' }}>
              <h2 id="risk-sources-title">Scientific sources and scoring notes</h2>
              <button className="btn btn-secondary" type="button" onClick={() => setShowSources(false)}>Close</button>
            </div>

            {/* How scoring works */}
            <details style={{ margin: '0.6rem 0', background: 'var(--surface-alt, #f8f9fa)', borderRadius: '0.4rem', padding: '0.6rem' }}>
              <summary style={{ fontWeight: 600, cursor: 'pointer' }}>How the risk score is calculated</summary>
              <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', lineHeight: 1.55 }}>
                <p>Each disease has a set of <strong>weather rules</strong>. Each rule scores points based on current conditions — for example, morning humidity ≥ 90 % earns 30 out of 30 points for Rice Blast, whereas 85–89 % earns 25. All rules for a disease add up to a maximum of 100 points.</p>
                <p style={{ marginTop: '0.4rem' }}><strong>Missing data:</strong> If a sensor or API value is unavailable, that rule contributes <em>0.4 × its max points</em> (a slight below-average default). If fewer than 50 % of the 100 points can be evaluated at all, no score is shown ("insufficient data").</p>
                <p style={{ marginTop: '0.4rem' }}><strong>Moisture gate:</strong> If morning humidity is known and is below the disease's minimum threshold (e.g. below 75 % for Rice Blast), the score is hard-capped at 29 ("low"), because these diseases cannot spread in dry air regardless of other conditions.</p>
                <p style={{ marginTop: '0.4rem' }}><strong>Condition gate:</strong> For Downy Mildew, if standing water is confirmed absent, the score is capped at 29. This reflects that <em>Sclerophthora macrospora</em> requires waterlogging to establish.</p>
                <p style={{ marginTop: '0.4rem' }}><strong>Evidence cap:</strong> Downy Mildew is rated "weak evidence" (no rice-specific weather threshold study found), so its score is further capped at 54 ("moderate" ceiling) even in the worst conditions.</p>
                <p style={{ marginTop: '0.4rem' }}><strong>Cultivar multiplier:</strong> Susceptible varieties multiply the raw score by 1.3; resistant varieties by 0.5. This is from the v1 scorecard (source: Meena et al. 2024, TNAU — verify).</p>
                <p style={{ marginTop: '0.4rem' }}><strong>Score bands:</strong> 0–29 = Low · 30–54 = Moderate · 55–74 = High · 75–100 = Critical</p>
              </div>
            </details>

            {/* Per-disease source notes */}
            <p style={{ fontSize: '0.82rem', color: 'var(--ink-muted)', margin: '0.4rem 0 0.6rem' }}>
              References that inform rule thresholds. They do not validate current scoring weights for your specific region — local agronomist review is needed before operational use.
            </p>
            {CONFIG.enabledDiseases.map((disease) => (
              <details key={disease} style={{ margin: '0.4rem 0' }}>
                <summary>{t(`disease_${disease}`, { defaultValue: disease })} — evidence: {RULES[disease]?.evidence ?? 'not rated'}</summary>
                <ul style={{ marginTop: '0.3rem', fontSize: '0.82rem' }}>
                  {(RULES[disease]?.sources ?? []).map((source) => <li key={source}>{source}</li>)}
                </ul>
              </details>
            ))}

            {/* General references with verifiable links */}
            <p style={{ fontWeight: 600, marginTop: '0.8rem', marginBottom: '0.3rem' }}>General references</p>
            <ul style={{ fontSize: '0.83rem', lineHeight: 1.6 }}>
              <li>
                <a href="https://open-meteo.com/en/docs" target="_blank" rel="noreferrer">Open-Meteo Forecast API documentation</a>: hourly weather variables, units, forecast/history window settings and timezone behaviour. All API weather values in this app come from Open-Meteo.
              </li>
              <li>
                <a href="https://pmc.ncbi.nlm.nih.gov/articles/PMC7542031/" target="_blank" rel="noreferrer">Kim et al. (2020) — EPIRICE daily rice blast risk model (PMC7542031)</a>: describes a mechanistic epidemic model for rice blast using temperature, leaf wetness and relative humidity as primary drivers. Confirms leaf-wetness duration and night temperature as key inputs.
              </li>
              <li>
                <a href="https://doi.org/10.1080/03650340.2022.2163744" target="_blank" rel="noreferrer">Mousumi et al. (2023) — rice weather-information needs (Archives of Agronomy and Soil Science)</a>: reviews humidity, rainfall and multi-hour leaf wetness thresholds relevant to rice disease forecasting in South Asia.
              </li>
              <li>
                <a href="https://www.specmeters.com/leaf-wetness-sensor/" target="_blank" rel="noreferrer">Spectrum leaf-wetness sensor description</a>: resistance-based wetness measurement. The sensor detects wetness on a surrogate leaf surface — it does not measure rainfall depth or volume.
              </li>
              <li>
                <a href="https://www.youngusa.com/blog/how-we-calibrate-our-tipping-bucket-rain-gauges/" target="_blank" rel="noreferrer">R. M. Young tipping-bucket calibration notes</a>: rainfall depth requires a calibrated catchment area and known water volume per tip. This calibration does not apply to the raw analog rain detection plate on this ESP32.
              </li>
              <li>
                <a href="https://www.epa.gov/sustainable-management-food/composting" target="_blank" rel="noreferrer">US EPA composting overview</a>: compost temperature is useful for monitoring compost hygienisation. It is recorded as a sensor extra but is not used as a disease-weather input in this engine.
              </li>
              <li>
                <a href="https://www.irri.org/rice-doctor" target="_blank" rel="noreferrer">IRRI Rice Doctor</a>: plant pathology reference for rice diseases including Bacterial Leaf Blight, Sheath Blight and Bacterial Leaf Streak — used to cross-check temperature and humidity thresholds in the rule tables.
              </li>
              <li>
                <a href="https://agritech.tnau.ac.in/crop_protection/crop_prot_crop diseases_cereals_paddy1.html" target="_blank" rel="noreferrer">TNAU Agritech — Paddy diseases</a>: Tamil Nadu Agricultural University extension resource. Cited for Sheath Blight (28–32 °C, RH 96–100 %) and Rice Blast thresholds. Verify current page content before citing formally.
              </li>
            </ul>

            <p style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginTop: '0.8rem' }}>
              ⚠️ Downy Mildew (<em>Sclerophthora macrospora</em>): no peer-reviewed rice-specific weather-threshold study was found. The rule thresholds are extrapolated from wheat and maize datasheets and are marked "weak evidence". Dropping this disease from the enabled list is a valid choice — discuss with your agronomist.
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

export default RiskScore;
