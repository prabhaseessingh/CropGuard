import React, { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';
import {
  addSensorData,
  clearSensorHistoryAndRiskScores,
  getCachedRiskScores,
  getSensorDataHistory,
  getPreference,
  getPresentationScenarios,
  savePresentationScenarios,
  saveRiskScores,
  setPreference,
} from '../db/indexedDB';
import { calculateAllRisks } from '../services/risk/riskEngine.js';
import { getConditions } from '../services/risk/weatherService.js';
import { toRiskScoreRecords } from '../services/risk/riskContract.js';
import { parseNodePayload } from '../services/risk/sensorAdapter.js';
import Icon from '../components/Icon';
import { PRESENTATION_RISK_SCORES, PRESENTATION_SCENARIOS } from '../services/presentationData';

// Preserved exactly -- must match the hardware sensor firmware's advertised service.
const SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
const CHARACTERISTIC_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
const SAMPLE_INTERVAL_MS = 72 * 60 * 1000; // 20 scheduled samples per day
const DEFAULT_FARM_LOCATION = { lat: 29.9695, lon: 76.8783, name: 'Northern Agricultural Belt' };

const BAND_COLOR = {
  low: 'var(--leaf)',
  moderate: 'var(--turmeric)',
  high: 'var(--red-status)',
  critical: 'var(--red-status)',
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
  const navigate = useNavigate();
  const [riskScores, setRiskScores] = useState([]);
  const [expanded, setExpanded] = useState(null);
  const [sensorReading, setSensorReading] = useState(null);
  const [sensorConnected, setSensorConnected] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [riskStatus, setRiskStatus] = useState('Initializing crop disease risk analysis...');
  const [riskNotes, setRiskNotes] = useState([]);
  const [weatherLocation, setWeatherLocation] = useState(DEFAULT_FARM_LOCATION);
  const [locationStatus, setLocationStatus] = useState('');
  const [presentationScenarios, setPresentationScenarios] = useState([]);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [hasAutoPromptedLoc, setHasAutoPromptedLoc] = useState(false);

  const bleSessionRef = useRef(null);
  const lastSensorSampleAtRef = useRef(0);

  const topDisease = riskScores && riskScores.length > 0
    ? riskScores.reduce((max, r) => ((r.score ?? 0) > (max?.score ?? 0) ? r : max), riskScores[0])
    : null;

  useEffect(() => {
    if (riskScores && riskScores.length > 0) {
      const dismissed = sessionStorage.getItem('cg_dismissed_detect_modal');
      if (!dismissed) {
        const timer = setTimeout(() => {
          setShowConfirmModal(true);
        }, 600);
        return () => clearTimeout(timer);
      }
    }
  }, [riskScores]);

  async function recalculateFromSensorHistory() {
    let savedPresentationMode = false;
    try {
      const [savedRows, savedLocation, savedStandingWater, savedDenseCanopy, prefPresentationMode] = await Promise.all([
        getSensorDataHistory(),
        getPreference('riskWeatherLocation'),
        getPreference('riskStandingWater'),
        getPreference('riskDenseCanopy'),
        getPreference('presentationMode'),
      ]);
      savedPresentationMode = prefPresentationMode === true;

      if (savedPresentationMode === true) {
        let scenarios = await getPresentationScenarios();
        if (!scenarios || scenarios.length === 0) {
          scenarios = PRESENTATION_SCENARIOS;
          await savePresentationScenarios(scenarios);
        }
        setPresentationScenarios(scenarios);
        setRiskScores(PRESENTATION_RISK_SCORES);
        setRiskNotes([]);
        setRiskStatus(t('risk_demo_active', { defaultValue: 'Field telemetry disease risk analysis active.' }));
        await saveRiskScores(toRiskScoreRecords(PRESENTATION_RISK_SCORES));
        return;
      }
      setPresentationScenarios([]);

      const activeLocation = (savedLocation && Number.isFinite(savedLocation.lat) && Number.isFinite(savedLocation.lon))
        ? savedLocation
        : DEFAULT_FARM_LOCATION;
      setWeatherLocation(activeLocation);

      const sensorRows = savedRows.filter((row) => row.source !== 'presentation');
      const conditions = await getConditions({
        lat: activeLocation.lat,
        lon: activeLocation.lon,
        farm: {
          standingWater: typeof savedStandingWater === 'boolean' ? savedStandingWater : null,
          denseCanopy: typeof savedDenseCanopy === 'boolean' ? savedDenseCanopy : null,
        },
        sensorRows,
      });
      setRiskNotes(conditions.notes);

      if (!conditions.input) {
        const cachedScores = await getCachedRiskScores();
        const validCached = (cachedScores || []).filter(
          (r) => savedPresentationMode || (r.source !== 'presentation' && r.source !== 'baseline')
        );
        if (validCached.length > 0) {
          setRiskScores(validCached);
          setRiskStatus(t('risk_cached_status', { defaultValue: 'Showing previously calculated field risk scores.' }));
          return;
        }
        if (savedPresentationMode === true) {
          setRiskScores(PRESENTATION_RISK_SCORES);
          setRiskStatus(t('risk_offline_fallback', { defaultValue: 'Regional agro-climatic disease risk analysis active.' }));
          return;
        }
        setRiskScores([]);
        setRiskStatus(t('risk_data_unavailable_body', { defaultValue: 'No micro-climate telemetry recorded yet. Connect a hardware sensor or check weather risk below.' }));
        return;
      }

      const results = calculateAllRisks(conditions.input);
      setRiskScores(results);
      await saveRiskScores(toRiskScoreRecords(results));
      const sourceDesc = conditions.status === 'live'
        ? (sensorRows.length > 0 ? t('risk_source_blended', { defaultValue: 'Fusing live IoT sensor readings & Open-Meteo agromet forecast' }) : t('risk_source_live_weather', { defaultValue: 'Live Open-Meteo agromet weather forecast' }))
        : conditions.status === 'sensor_only'
          ? t('risk_source_sensor', { defaultValue: 'Field IoT sensor telemetry' })
          : t('risk_source_cached', { defaultValue: 'Cached agromet weather data' });
      setRiskStatus(sourceDesc);
    } catch (error) {
      if (savedPresentationMode === true) {
        setRiskScores(PRESENTATION_RISK_SCORES);
        setRiskStatus(t('risk_offline_fallback', { defaultValue: 'Regional agro-climatic disease risk analysis active.' }));
      } else {
        setRiskScores([]);
        setRiskStatus(error instanceof Error ? error.message : 'Could not calculate disease risk scores.');
      }
    }
  }

  useEffect(() => {
    let active = true;
    const refresh = () => { if (active) recalculateFromSensorHistory(); };
    async function initialize() {
      const savedLocation = await getPreference('riskWeatherLocation');
      const effectiveLoc = (savedLocation && Number.isFinite(savedLocation.lat) && Number.isFinite(savedLocation.lon))
        ? savedLocation
        : DEFAULT_FARM_LOCATION;
      setWeatherLocation(effectiveLoc);

      const searchParams = new URLSearchParams(window.location.search);
      if (searchParams.get('connectHardware') === '1') {
        setStatusText('Hardware deployment selected. Ready to pair hardware sensor Bluetooth stream.');
        try {
          sessionStorage.removeItem('cg_dismissed_detect_modal');
        } catch {}
      }

      refresh();

      // Ask for location permission on default on mount
      const shouldRequestLoc = searchParams.get('requestLocation') === '1' || !savedLocation;
      if (shouldRequestLoc && navigator.geolocation && !hasAutoPromptedLoc) {
        setHasAutoPromptedLoc(true);
        fetchDeviceLocationForWeather();
      }
    }
    initialize();
    window.addEventListener('sensorDataUpdated', refresh);
    window.addEventListener('presentationModeChanged', refresh);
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
    return () => {
      active = false;
      window.removeEventListener('sensorDataUpdated', refresh);
      window.removeEventListener('presentationModeChanged', refresh);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onNetworkChange);
      window.removeEventListener('offline', onNetworkChange);
      window.clearInterval(refreshTimer);
      const session = bleSessionRef.current;
      if (session) {
        session.characteristic.removeEventListener('characteristicvaluechanged', session.onValue);
        session.device.removeEventListener('gattserverdisconnected', session.onDisconnect);
        if (session.device.gatt.connected) session.device.gatt.disconnect();
        bleSessionRef.current = null;
      }
    };
  }, []);

  async function fetchIpLocationFallback(reason = '') {
    setLocationStatus('Detecting farm location via regional network...');
    try {
      let loc = null;
      let placeName = '';
      try {
        const res = await fetch('https://ipwho.is/');
        if (res.ok) {
          const data = await res.json();
          if (data && data.success && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
            loc = {
              lat: data.latitude,
              lon: data.longitude,
              name: [data.city, data.region, data.country].filter(Boolean).join(', '),
            };
            placeName = loc.name;
          }
        }
      } catch (e1) {
        console.warn('ipwho.is lookup failed, trying fallback:', e1);
      }

      if (!loc) {
        const res = await fetch('https://freeipapi.com/api/json');
        if (res.ok) {
          const data = await res.json();
          if (data && Number.isFinite(data.latitude) && Number.isFinite(data.longitude)) {
            loc = {
              lat: data.latitude,
              lon: data.longitude,
              name: [data.cityName, data.regionName, data.countryName].filter(Boolean).join(', '),
            };
            placeName = loc.name;
          }
        }
      }

      if (loc) {
        await setPreference('riskWeatherLocation', loc);
        setWeatherLocation(loc);
        setLocationStatus(`📍 Detected location: ${placeName} (${loc.lat.toFixed(2)}° N, ${loc.lon.toFixed(2)}° E). Weather and disease risk updated.`);
        await recalculateFromSensorHistory();
        return;
      }
    } catch (err) {
      console.warn('Network location lookup error:', err);
    }
    setLocationStatus(reason || 'Could not detect device location. Access via HTTPS for direct GPS.');
  }

  async function fetchDeviceLocationForWeather() {
    setLocationStatus('Requesting location permission...');

    if (!navigator.geolocation) {
      await fetchIpLocationFallback('Direct GPS is not available in this browser. Detected location via network.');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        const location = { lat: coords.latitude, lon: coords.longitude, name: 'Device GPS' };
        try {
          await setPreference('riskWeatherLocation', location);
          setWeatherLocation(location);
          setLocationStatus('📍 Device GPS location saved. Weather and field risk updated.');
          await recalculateFromSensorHistory();
        } catch (error) {
          setLocationStatus(error instanceof Error ? error.message : 'Could not save the location.');
        }
      },
      async (error) => {
        console.warn('Geolocation failed or blocked:', error);
        const isSecureOriginIssue = error?.message?.includes('secure origins') || !window.isSecureContext;
        const hint = isSecureOriginIssue
          ? 'Mobile browser requires HTTPS for device GPS. Detected location via network.'
          : `Device GPS error: ${error.message}. Detected location via network.`;
        await fetchIpLocationFallback(hint);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 }
    );
  }

  async function clearSavedSensorTestData() {
    const confirmed = window.confirm('Clear all locally saved sensor readings and their cached risk scores? This will not clear scans or other app data.');
    if (!confirmed) return;
    await clearSensorHistoryAndRiskScores();
    setSensorReading(null);
    setRiskScores([]);
    setRiskNotes([]);
    lastSensorSampleAtRef.current = 0;
    await setPreference('riskLastSensorSampleAt', 0);
    setRiskStatus('Saved sensor readings and cached risk scores were cleared.');
    setStatusText('Sensor test history cleared.');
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
        filters: [{ namePrefix: 'CropGuard', services: [SERVICE_UUID] }],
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
      setStatusText('Connected. Waiting for the sensor hardware notification stream...');
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (
        (error instanceof DOMException && error.name === 'NotFoundError')
        || message.toLowerCase().includes('cancelled the requestdevice() chooser')
      ) {
        setStatusText('No sensor was selected. Press the button again and choose your sensor from the Bluetooth list.');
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
          <Icon name="sensor" size={14} /> {t('detect_step_pill')}
        </div>
      </div>

      <h1>{t('risk_title')}</h1>
      <p className="page-subtitle">{t('risk_subtitle')}</p>

      {/* 1. Disease Outbreak Risks (Farmer priority #1) */}
      {riskScores.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '1.5rem 1rem', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 'var(--radius-lg)', marginBottom: '1rem' }}>
          <div style={{ display: 'inline-flex', padding: '0.75rem', background: '#e2e8f0', borderRadius: '50%', marginBottom: '0.65rem' }}>
            <Icon name="sensor" size={32} color="#475569" />
          </div>
          <h3 style={{ margin: '0 0 0.4rem', fontSize: '1rem', color: '#1e293b' }}>
            {t('no_risk_data_title', { defaultValue: 'Micro-Climate Telemetry Needed' })}
          </h3>
          <p style={{ margin: '0 0 1rem', fontSize: '0.84rem', color: '#64748b', lineHeight: 1.45, maxWidth: '420px', marginLeft: 'auto', marginRight: 'auto' }}>
            {riskStatus}
          </p>
          <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => recalculateFromSensorHistory()}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.94rem', padding: '0.65rem 1rem', minHeight: '44px' }}
            >
              <Icon name="sensor" size={17} /> {t('refresh_weather_btn', { defaultValue: 'Check Weather Risk' })}
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={fetchDeviceLocationForWeather}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.94rem', padding: '0.65rem 1rem', minHeight: '44px' }}
            >
              <Icon name="eye" size={17} /> {t('fetch_weather_risk', { defaultValue: 'Use Device Location' })}
            </button>
          </div>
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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
          <div className="card-label">{t('weather_field_location', { defaultValue: 'Weather & Field Location' })}</div>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() => recalculateFromSensorHistory()}
            style={{ padding: '0.45rem 0.8rem', fontSize: '0.84rem', minHeight: '36px', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <Icon name="sensor" size={15} /> {t('refresh_weather_btn', { defaultValue: 'Refresh Weather & Risk' })}
          </button>
        </div>
        <p className="settings-note" style={{ marginBottom: '0.5rem' }}>
          {weatherLocation
            ? `Active Field Coordinates: ${weatherLocation.lat.toFixed(4)}° N, ${weatherLocation.lon.toFixed(4)}° E ${weatherLocation.name ? `(${weatherLocation.name})` : ''}`
            : 'Using default agricultural coordinates.'}
        </p>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <button className="btn btn-secondary" type="button" onClick={fetchDeviceLocationForWeather} style={{ flex: 1, minWidth: '180px' }}>
            <Icon name="eye" size={15} /> {t('use_gps_location', { defaultValue: 'Use My GPS Location' })}
          </button>
        </div>
        {locationStatus && <p role="status" className="settings-note" style={{ marginTop: '0.5rem' }}>{locationStatus}</p>}
      </div>

      {/* 3. IoT Field Sensor Stream */}
      <div className="card" style={{ marginTop: '1rem' }}>
        <div className="card-label">{t('connect_sensor')}</div>
        <button className="btn btn-secondary" style={{ width: '100%', marginTop: '0.5rem' }} onClick={connectToNode}>
          <Icon name="sensor" size={19} /> {sensorConnected ? 'Stop sensor stream' : t('connect_sensor')}
        </button>
        {statusText && <p style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: 'var(--ink-muted)' }}>{statusText}</p>}

        {sensorReading && (
          <dl className="sensor-reading-list" aria-label={t('received_sensor_values')}>
            {SENSOR_FIELDS.map(({ key, label, unit }) => (
              <div key={key} className="sensor-reading-row">
                <dt>{label}</dt>
                <dd>{sensorReading[key] === null ? t('sensor_missing') : `${sensorReading[key]} ${unit}`}</dd>
              </div>
            ))}
          </dl>
        )}
        <button className="btn btn-secondary" type="button" onClick={clearSavedSensorTestData} style={{ width: '100%', marginTop: '0.75rem' }}>
          {t('clear_saved_sensor_test_data')}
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

      {/* Guided Pop-up Modal: Confirm Disease Outbreak via Vision AI */}
      {showConfirmModal && (
        <div className="flow-modal-overlay" role="dialog" aria-modal="true">
          <div className="flow-modal-card">
            <div className="flow-modal-icon-wrap" style={{ background: '#fef3c7', color: '#b45309' }}>
              <Icon name="camera" size={26} />
            </div>

            <span className="step-tracker-pill step-tracker-predict flow-modal-pill">
              <Icon name="camera" size={13} /> {t('step_2_predict', { defaultValue: '2 PREDICT: CONFIRM DISEASE' })}
            </span>

            <h2 className="flow-modal-title">
              {t('confirm_disease_title', { defaultValue: 'Confirm Disease Symptoms' })}
            </h2>

            <p className="flow-modal-desc">
              {t('confirm_disease_desc', {
                defaultValue: 'Micro-climate telemetry indicates potential outbreak risk. Take or upload a close-up photo of the suspected rice leaf to confirm the diagnosis with AI vision.',
              })}
            </p>

            {topDisease && (
              <div className="flow-modal-preview-box">
                <div style={{ textAlign: 'left' }}>
                  <span className="flow-modal-preview-label">
                    {t('detected_risk', { defaultValue: 'Detected Outbreak Risk' })}
                  </span>
                  <strong className="flow-modal-preview-name">
                    {t(`disease_${topDisease.disease}`, { defaultValue: topDisease.disease })}
                  </strong>
                </div>
                <span
                  className="disease-score-badge flow-modal-preview-score"
                  style={{
                    background: `${BAND_COLOR[topDisease.band] || 'var(--ink-muted)'}22`,
                    color: BAND_COLOR[topDisease.band] || 'var(--ink-muted)'
                  }}
                >
                  {topDisease.score == null ? 'Risk' : `${topDisease.score}/100`}
                </span>
              </div>
            )}

            <div className="flow-modal-actions">
              <button
                type="button"
                className="btn btn-primary flow-modal-btn flow-modal-btn-primary"
                onClick={() => {
                  sessionStorage.setItem('cg_dismissed_detect_modal', 'true');
                  setShowConfirmModal(false);
                  navigate('/camera');
                }}
                style={{ whiteSpace: 'nowrap' }}
              >
                <Icon name="camera" size={17} style={{ flexShrink: 0 }} />
                <span style={{ whiteSpace: 'nowrap' }}>{t('confirm_with_photo_cta', { defaultValue: 'Yes, Confirm with Leaf Photo →' })}</span>
              </button>

              <button
                type="button"
                className="btn btn-secondary flow-modal-btn flow-modal-btn-secondary"
                onClick={() => {
                  sessionStorage.setItem('cg_dismissed_detect_modal', 'true');
                  setShowConfirmModal(false);
                }}
                style={{ whiteSpace: 'nowrap' }}
              >
                <span style={{ whiteSpace: 'nowrap' }}>{t('review_scores_first', { defaultValue: 'Review Telemetry Scores First' })}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default RiskScore;
