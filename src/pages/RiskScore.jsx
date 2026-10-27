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
import { RULES } from '../services/risk/riskRules.js';
import { CONFIG } from '../services/risk/riskConfig.js';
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
  high: 'var(--red-status, var(--tomato, #dc2626))',
  critical: 'var(--red-status, var(--tomato, #dc2626))',
};

const SENSOR_FIELDS = [
  { key: 'temperature', label: 'Air temperature', unit: '°C' },
  { key: 'humidity', label: 'Air humidity', unit: '%' },
  { key: 'soil_moisture', label: 'Soil moisture (raw)', unit: '' },
  { key: 'rain_raw', label: 'Rain sensor (raw)', unit: '' },
  { key: 'leaf_wet_raw', label: 'Leaf wetness (raw)', unit: '' },
  { key: 'flow_lpm', label: 'Water flow', unit: 'L/min' },
  { key: 'soil_temp_1', label: 'Field soil temperature', unit: '°C' },
  { key: 'soil_temp_2', label: 'Compost/soil temperature', unit: '°C' },
];

// Field condition toggle component (Yes / No / Not sure)
function FieldConditionToggle({ label, hint, value, onChange }) {
  const opts = [
    { v: true, label: 'Yes' },
    { v: false, label: 'No' },
    { v: null, label: 'Not sure' },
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

  // Hardware & Field condition state
  const bleSessionRef = useRef(null);
  const lastSensorSampleAtRef = useRef(0);
  const [standingWater, setStandingWater] = useState(null);
  const [denseCanopy, setDenseCanopy] = useState(null);
  const [fieldArea, setFieldArea] = useState('');
  const [fieldAreaUnit, setFieldAreaUnit] = useState('acres');
  const [irrigationSession, setIrrigationSession] = useState(null);
  const [irrigationDisplayTime, setIrrigationDisplayTime] = useState(() => Date.now());
  const [sensorDiagnostics, setSensorDiagnostics] = useState(null);
  const [sensorExtras, setSensorExtras] = useState(null);
  const [weatherAgeHours, setWeatherAgeHours] = useState(null);
  const [showDevPanel, setShowDevPanel] = useState(false);
  const [showSources, setShowSources] = useState(false);

  // Highest risk disease for modal recommendation
  const topDisease = riskScores && riskScores.length > 0
    ? riskScores.reduce((max, r) => ((r.score ?? 0) > (max?.score ?? 0) ? r : max), riskScores[0])
    : null;

  // Save a field condition toggle to preferences and re-run risk
  async function setFieldCondition(key, setter, value) {
    setter(value);
    await setPreference(key, value);
    recalculateFromSensorHistory();
  }

  // Auto prompt camera confirm modal on high risk detection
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
      const [
        savedRows,
        savedLocation,
        savedStandingWater,
        savedDenseCanopy,
        prefPresentationMode,
      ] = await Promise.all([
        getSensorDataHistory(),
        getPreference('riskWeatherLocation'),
        getPreference('riskStandingWater'),
        getPreference('riskDenseCanopy'),
        getPreference('presentationMode'),
      ]);
      setStandingWater(typeof savedStandingWater === 'boolean' ? savedStandingWater : null);
      setDenseCanopy(typeof savedDenseCanopy === 'boolean' ? savedDenseCanopy : null);
      savedPresentationMode = prefPresentationMode === true;

      if (savedPresentationMode === true) {
        let scenarios = await getPresentationScenarios();
        if (!scenarios || scenarios.length === 0) {
          scenarios = PRESENTATION_SCENARIOS;
          await savePresentationScenarios(scenarios);
        }
        setPresentationScenarios(scenarios);
        setRiskScores(PRESENTATION_RISK_SCORES);
        setRiskStatus('Presentation Mode: simulated weather scenarios are active.');
        setRiskNotes(['Using bundled demo weather conditions.', 'Disable Presentation Mode in Settings for live sensor and Open-Meteo data.']);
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
          irrigationDepthMm: (irrigationSession && irrigationSession.flowLitreSeconds > 0)
            ? (irrigationSession.flowLitreSeconds / (irrigationSession.area * (irrigationSession.unit === 'acres' ? 4046.8564224 : irrigationSession.unit === 'hectares' ? 10000 : 1)))
            : null,
        },
        sensorRows,
        fetchImpl: fetch,
      });

      setSensorDiagnostics(conditions.diagnostics?.sensor ?? null);
      setSensorExtras(conditions.diagnostics?.sensor?.extras ?? null);
      setWeatherAgeHours(conditions.diagnostics?.weather?.ageHours ?? null);
      setRiskNotes(conditions.notes);

      if (!conditions.input) {
        const cached = await getCachedRiskScores();
        if (cached && cached.length > 0) {
          setRiskScores(cached);
          setRiskStatus(
            conditions.status === 'sensor_required'
              ? 'Showing previously computed risk scores. Connect to sensor node to fetch fresh telemetry.'
              : 'Showing previously computed risk scores while offline.'
          );
          return;
        }
        setRiskScores([]);
        setRiskStatus(
          conditions.status === 'sensor_required'
            ? 'Micro-climate telemetry required. Connect to sensor node to fetch data.'
            : t('risk_data_unavailable_body', { defaultValue: 'No micro-climate telemetry recorded yet. Connect a hardware sensor or check weather risk below.' })
        );
        return;
      }

      const results = calculateAllRisks(conditions.input);
      setRiskScores(results);
      await saveRiskScores(toRiskScoreRecords(results));
      const sourceDesc = conditions.status === 'live'
        ? 'Live Open-Meteo weather combined with on-farm sensor readings'
        : conditions.status === 'sensor_only'
          ? 'Sensor observations only (offline mode)'
          : conditions.status === 'weather_only'
            ? 'Forecast weather data only'
            : conditions.status === 'cached'
              ? 'Saved forecast weather data'
              : 'Computed conditions';
      setRiskStatus(`Calculated from: ${sourceDesc}.`);
    } catch (error) {
      console.error('Failed to recalculate risk scores from history:', error);
      if (!savedPresentationMode) {
        const cached = await getCachedRiskScores();
        if (cached && cached.length > 0) {
          setRiskScores(cached);
          setRiskStatus('Showing previously cached disease risk evaluation.');
          return;
        }
      }
      setRiskStatus('Could not calculate disease risk. Check weather connection and sensor telemetry.');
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

      if (!hasAutoPromptedLoc && (!savedLocation || !savedLocation.lat)) {
        setHasAutoPromptedLoc(true);
        fetchIpLocationFallback('auto-init');
      }

      const savedSampleAt = Number(await getPreference('riskLastSensorSampleAt')) || 0;
      lastSensorSampleAtRef.current = savedSampleAt;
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

  async function fetchIpLocationFallback(reason = '') {
    try {
      setLocationStatus('Finding approximate regional location...');
      const res = await fetch('https://ipapi.co/json/');
      if (!res.ok) throw new Error('IP service unreachable');
      const data = await res.json();
      if (data && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        const nextLoc = {
          lat: Number(data.latitude.toFixed(4)),
          lon: Number(data.longitude.toFixed(4)),
          name: [data.city, data.region, data.country_name].filter(Boolean).join(', ') || 'Regional Field Location',
        };
        await setPreference('riskWeatherLocation', nextLoc);
        setWeatherLocation(nextLoc);
        setLocationStatus(`Regional location applied: ${nextLoc.name}`);
        recalculateFromSensorHistory();
        return;
      }
      throw new Error('Incomplete location payload');
    } catch (err) {
      console.warn('IP fallback failed:', err);
      if (reason !== 'auto-init') {
        const nextLoc = DEFAULT_FARM_LOCATION;
        await setPreference('riskWeatherLocation', nextLoc);
        setWeatherLocation(nextLoc);
        setLocationStatus('Using Northern Agricultural Belt coordinates.');
        recalculateFromSensorHistory();
      } else {
        setLocationStatus('');
      }
    }
  }

  async function fetchDeviceLocationForWeather() {
    setLocationStatus('Requesting location permission...');

    if (!navigator.geolocation) {
      await fetchIpLocationFallback('no-geolocation-api');
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const lat = Number(position.coords.latitude.toFixed(4));
        const lon = Number(position.coords.longitude.toFixed(4));
        let name = `GPS ${lat}, ${lon}`;
        try {
          const revRes = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json`);
          if (revRes.ok) {
            const revData = await revRes.json();
            name = revData.address?.village || revData.address?.town || revData.address?.city || revData.address?.county || revData.display_name?.split(',')[0] || name;
          }
        } catch { /* keep coordinate label */ }

        const nextLoc = { lat, lon, name };
        await setPreference('riskWeatherLocation', nextLoc);
        setWeatherLocation(nextLoc);
        setLocationStatus(`Location active: ${name}`);
        recalculateFromSensorHistory();
      },
      async (error) => {
        console.warn('GPS location declined or failed:', error);
        await fetchIpLocationFallback(error.message);
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 300000 }
    );
  }

  async function clearSavedSensorTestData() {
    const confirmed = window.confirm('Clear all locally saved sensor readings and their cached risk scores? This will not clear scans or other app data.');
    if (!confirmed) return;
    await clearSensorHistoryAndRiskScores();
    lastSensorSampleAtRef.current = 0;
    await setPreference('riskLastSensorSampleAt', 0);
    setSensorReading(null);
    setStatusText('Saved sensor readings cleared.');
    recalculateFromSensorHistory();
  }

  function startIrrigationSession() {
    const area = Number(fieldArea);
    if (!Number.isFinite(area) || area <= 0) {
      setStatusText('Enter a valid field area (> 0) to track irrigation.');
      return;
    }
    setIrrigationSession({ startedAt: Date.now(), flowLitreSeconds: 0, lastPacketAt: null, area, unit: fieldAreaUnit });
    setStatusText('Irrigation measurement started. Leave the BLE stream connected while the pump is running.');
  }

  function stopIrrigationSession() {
    setIrrigationSession((session) => (session ? { ...session, stoppedAt: Date.now() } : session));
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
          const value = new TextDecoder().decode(event.target.value);
          const parsed = parseNodePayload(value);
          setSensorReading(parsed);

          // Track irrigation flow volume if an irrigation session is currently running
          if (parsed.flow_lpm != null && parsed.flow_lpm > 0) {
            setIrrigationSession((session) => {
              if (!session || session.stoppedAt) return session;
              const now = Date.now();
              const dt = session.lastPacketAt ? Math.min((now - session.lastPacketAt) / 1000, 30) : 5;
              const addedLitres = (parsed.flow_lpm / 60) * dt;
              return {
                ...session,
                flowLitreSeconds: session.flowLitreSeconds + addedLitres,
                lastPacketAt: now,
              };
            });
          }

          const now = Date.now();
          if (now - lastSensorSampleAtRef.current >= SAMPLE_INTERVAL_MS) {
            lastSensorSampleAtRef.current = now;
            await addSensorData(parsed);
            await setPreference('riskLastSensorSampleAt', now);
            setStatusText(`Reading saved. Live stream active (${new Date().toLocaleTimeString()}).`);
          } else {
            const nextSampleInMinutes = Math.max(1, Math.round((SAMPLE_INTERVAL_MS - (now - lastSensorSampleAtRef.current)) / 60000));
            setStatusText(`Live stream active. Next saved history point in ~ ${nextSampleInMinutes} min.`);
          }
        } catch (error) {
          console.error('Failed to parse sensor characteristics value:', error);
          setStatusText('Received a sensor packet that could not be read.');
        }
      };

      characteristic.addEventListener('characteristicvaluechanged', onValue);
      device.addEventListener('gattserverdisconnected', onDisconnect);
      bleSessionRef.current = { device, characteristic, onValue, onDisconnect };
      await characteristic.startNotifications();
      setSensorConnected(true);
      setStatusText('Connected. Waiting for the sensor hardware notification stream...');
    } catch (error) {
      console.error('Failed to connect to sensor node:', error);
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes('User cancelled')) {
        setStatusText('Connection cancelled. Select your CropGuard sensor when prompted.');
      } else {
        setStatusText(message || 'Could not read the sensor message.');
      }
      if (device?.gatt?.connected) device.gatt.disconnect();
      bleSessionRef.current = null;
      setSensorConnected(false);
    }
  };

  return (
    <div className="page-container">
      <div className="page-header">
        <h1 className="page-title">{t('risk_title', { defaultValue: t('risk_analysis', { defaultValue: 'Disease Risk Analysis' }) })}</h1>
        <p className="page-subtitle">{t('risk_subtitle')}</p>
      </div>

      {/* 1. Disease Outbreak Risks (Farmer priority #1) */}
      {riskScores.length === 0 && (
        <div className="card" style={{ textAlign: 'center', padding: '1.5rem 1rem', marginTop: '1rem' }}>
          <div style={{ color: 'var(--ink-muted)', marginBottom: '0.8rem' }}>
            <Icon name="sensor" size={42} />
          </div>
          <div style={{ fontWeight: 600, fontSize: '1.05rem', marginBottom: '0.4rem', color: 'var(--ink)' }}>
            {t('risk_data_unavailable_title', { defaultValue: 'Micro-climate Telemetry Required' })}
          </div>
          <p style={{ fontSize: '0.88rem', color: 'var(--ink-muted)', maxWidth: '420px', margin: '0 auto 1rem', lineHeight: 1.5 }}>
            {riskStatus}
          </p>
          <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={connectToNode}
              disabled={sensorConnected}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Icon name="sensor" size={18} />
              {sensorConnected ? t('sensor_stream_active', { defaultValue: 'Sensor Stream Active' }) : t('connect_sensor_node_cta', { defaultValue: 'Connect to Sensor Node' })}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={fetchDeviceLocationForWeather}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <Icon name="location" size={18} />
              {t('use_device_location', { defaultValue: 'Update Weather GPS' })}
            </button>
          </div>
        </div>
      )}

      {riskScores.length > 0 && (
        <div style={{ marginTop: '0.5rem' }}>
          <p style={{ fontSize: '0.84rem', color: 'var(--ink-muted)', marginBottom: '0.6rem' }}>
            {riskStatus}
          </p>
          {riskNotes && riskNotes.length > 0 && (
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginBottom: '0.6rem' }}>
              {riskNotes.join(' • ')}
            </div>
          )}

          <div className="risk-score-list" style={{ display: 'grid', gap: '0.75rem' }}>
            {riskScores.map((r) => {
              const diseaseKey = `disease_${r.disease}`;
              const isExpanded = expanded === r.disease;
              const bandColor = BAND_COLOR[r.band] || 'var(--ink-muted)';

              return (
                <div
                  key={r.disease}
                  className="card"
                  style={{
                    borderLeft: `4px solid ${bandColor}`,
                    padding: '1rem',
                    transition: 'box-shadow 0.15s ease',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                    onClick={() => setExpanded(isExpanded ? null : r.disease)}
                  >
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.98rem' }}>
                        {t(diseaseKey, { defaultValue: r.disease })}
                      </div>
                      <span
                        className="badge"
                        style={{
                          backgroundColor: bandColor,
                          color: '#fff',
                          marginTop: '0.25rem',
                          display: 'inline-block',
                          fontSize: '0.75rem',
                        }}
                      >
                        {r.score == null ? 'INSUFFICIENT DATA' : `${r.band.toUpperCase()} (${r.score}/100)`}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Link
                        to="/prevention"
                        className="btn btn-secondary btn-sm"
                        onClick={(e) => e.stopPropagation()}
                        style={{ padding: '0.25rem 0.5rem', fontSize: '0.8rem' }}
                      >
                        {t('view_remedies', { defaultValue: 'Remedies' })}
                      </Link>
                      <button
                        type="button"
                        className="btn-icon"
                        aria-label="Toggle details"
                        style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
                      >
                        <Icon name={isExpanded ? 'chevron-up' : 'chevron-down'} size={18} />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div style={{ marginTop: '0.85rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-color, #e5e7eb)' }}>
                      <p style={{ fontSize: '0.83rem', color: 'var(--ink-muted)', margin: '0 0 0.5rem 0' }}>
                        {r.explanation || 'Calculated from on-farm sensor readings and forecast weather indicators.'}
                      </p>

                      {r.factors && r.factors.length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem', marginTop: '0.5rem' }}>
                          {r.factors.map((f, i) => (
                            <div
                              key={i}
                              style={{
                                background: 'var(--surface-sunken, #f9fafb)',
                                padding: '0.5rem',
                                borderRadius: '6px',
                                fontSize: '0.78rem',
                              }}
                            >
                              <div style={{ color: 'var(--ink-muted)' }}>{f.name}</div>
                              <div style={{ fontWeight: 600, marginTop: '2px' }}>{f.value}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 2. Weather & Field Location */}
      <div className="card" style={{ marginTop: '1.25rem' }}>
        <div className="card-label">{t('weather_field_location', { defaultValue: 'Weather & Field Location' })}</div>
        <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', margin: '0.2rem 0 0.6rem 0' }}>
          Open-Meteo fetches 6-day weather forecasts using your farm coordinates to predict micro-climate changes.
        </p>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div>
            <strong>{weatherLocation?.name || 'Northern Agricultural Belt'}</strong>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
              Lat: {weatherLocation?.lat ?? DEFAULT_FARM_LOCATION.lat}, Lon: {weatherLocation?.lon ?? DEFAULT_FARM_LOCATION.lon}
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={fetchDeviceLocationForWeather}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
          >
            <Icon name="location" size={15} />
            {t('use_device_location', { defaultValue: 'Detect Location' })}
          </button>
        </div>
        {locationStatus && (
          <div style={{ fontSize: '0.8rem', color: 'var(--leaf)', marginTop: '0.4rem' }}>
            {locationStatus}
          </div>
        )}
      </div>

      {/* 3. Sensor Hardware Node */}
      <div className="card" style={{ marginTop: '1rem' }}>
        <div className="card-label">{t('connect_sensor')}</div>
        <p style={{ fontSize: '0.86rem', color: 'var(--ink-muted)', margin: '0.2rem 0 0.6rem 0' }}>
          Connect via Web Bluetooth to pair with your on-farm ESP32 sensor node and stream live telemetry.
        </p>

        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.8rem' }}>
          <button
            className={`btn ${sensorConnected ? 'btn-secondary' : 'btn-primary'}`}
            type="button"
            onClick={connectToNode}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Icon name="sensor" size={17} />
            {sensorConnected ? t('sensor_stream_active', { defaultValue: 'Disconnect Sensor Node' }) : t('connect_sensor_node_cta', { defaultValue: 'Connect Sensor Node' })}
          </button>

          <button
            className="btn btn-secondary"
            type="button"
            onClick={clearSavedSensorTestData}
            style={{ fontSize: '0.82rem' }}
          >
            Clear Local Readings
          </button>
        </div>

        {statusText && (
          <div style={{ fontSize: '0.83rem', color: 'var(--ink-muted)', margin: '0.4rem 0' }}>
            {statusText}
          </div>
        )}

        {sensorReading && (
          <div style={{ marginTop: '0.8rem' }}>
            <div style={{ fontWeight: 600, fontSize: '0.85rem', marginBottom: '0.4rem' }}>
              Live Telemetry Packet ({sensorReading.rtc || new Date().toLocaleTimeString()}):
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.4rem' }}>
              {SENSOR_FIELDS.map(({ key, label, unit }) => (
                <div
                  key={key}
                  style={{
                    background: 'var(--surface-sunken, #f9fafb)',
                    padding: '0.45rem',
                    borderRadius: '6px',
                    fontSize: '0.78rem',
                  }}
                >
                  <div style={{ color: 'var(--ink-muted)' }}>{label}</div>
                  <div style={{ fontWeight: 600, marginTop: '2px' }}>
                    {sensorReading[key] != null ? `${sensorReading[key]} ${unit}` : 'N/A'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Compost Pathogen Hygiene status card */}
        {sensorExtras?.compostSanitized != null && (
          <div
            className="card"
            style={{
              marginTop: '0.8rem',
              borderLeft: sensorExtras.compostSanitized ? '4px solid var(--leaf)' : '4px solid var(--turmeric)',
              background: 'var(--surface-sunken, #f9fafb)',
              padding: '0.75rem',
            }}
          >
            <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Compost Pathogen Hygiene</div>
            <p style={{ margin: '0.3rem 0', fontSize: '0.83rem', lineHeight: 1.4 }}>
              {sensorExtras.compostSanitized
                ? '✅ Thermophilic sanitation threshold reached (≥ 55 °C). Crop residue compost is pathogen-safe for field application.'
                : '⚠️ Compost pile is below 55 °C. Pathogens (e.g. Rhizoctonia sclerotia) may survive. Avoid applying to active fields.'}
            </p>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-muted)' }}>
              Current Compost Probe: {sensorReading?.soil_temp_2 != null ? `${sensorReading.soil_temp_2} °C` : 'N/A'} (Sanitizing threshold: 55 °C)
            </div>
          </div>
        )}
      </div>

      {/* 4. Field Conditions & Irrigation Tracking */}
      <div className="card" style={{ marginTop: '1rem' }}>
        <div className="card-label">Field Observation Conditions</div>
        <p style={{ fontSize: '0.83rem', color: 'var(--ink-muted)', margin: '0.2rem 0 0.6rem 0' }}>
          Crop canopy density and water stagnation adjust Sheath Blight and Downy Mildew transmission models.
        </p>

        <FieldConditionToggle
          label="Dense Crop Canopy"
          hint="Leaves touching across rows, shading soil and trapping humidity."
          value={denseCanopy}
          onChange={(v) => setFieldCondition('riskDenseCanopy', setDenseCanopy, v)}
        />

        <FieldConditionToggle
          label="Standing Water in Field"
          hint="Continuous standing water layer present in the paddy block."
          value={standingWater}
          onChange={(v) => setFieldCondition('riskStandingWater', setStandingWater, v)}
        />

        {/* Irrigation volume measurement session */}
        <div style={{ marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color, #e5e7eb)' }}>
          <span style={{ fontSize: '0.85rem', fontWeight: 600, display: 'block', marginBottom: '0.2rem' }}>
            Measure Irrigation Run (Flow Meter)
          </span>
          <p style={{ fontSize: '0.78rem', color: 'var(--ink-muted)', marginBottom: '0.5rem' }}>
            Flow samples from the sensor will calculate equivalent irrigation water depth (mm) added to rainfall.
          </p>
          <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center', flexWrap: 'wrap' }}>
            <input
              type="number"
              placeholder="Field area"
              value={fieldArea}
              onChange={(e) => setFieldArea(e.target.value)}
              disabled={Boolean(irrigationSession && !irrigationSession.stoppedAt)}
              style={{ width: '110px', padding: '0.35rem 0.5rem', fontSize: '0.82rem', borderRadius: '4px', border: '1px solid var(--border-color, #d1d5db)' }}
            />
            <select
              value={fieldAreaUnit}
              onChange={(e) => setFieldAreaUnit(e.target.value)}
              disabled={Boolean(irrigationSession && !irrigationSession.stoppedAt)}
              style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem', borderRadius: '4px', border: '1px solid var(--border-color, #d1d5db)' }}
            >
              <option value="acres">Acres</option>
              <option value="hectares">Hectares</option>
              <option value="m2">m²</option>
            </select>
            <button
              className="btn btn-secondary"
              type="button"
              onClick={irrigationSession && !irrigationSession.stoppedAt ? stopIrrigationSession : startIrrigationSession}
              style={{ fontSize: '0.82rem', padding: '0.35rem 0.6rem' }}
            >
              {irrigationSession && !irrigationSession.stoppedAt ? 'Stop Irrigation' : 'Start Irrigation'}
            </button>
          </div>
          {irrigationSession && (() => {
            const areaM2 = irrigationSession.area * (irrigationSession.unit === 'acres' ? 4046.8564224 : irrigationSession.unit === 'hectares' ? 10000 : 1);
            const litres = irrigationSession.flowLitreSeconds;
            const mm = areaM2 > 0 ? (litres / areaM2).toFixed(2) : '0.00';
            const elapsedSec = Math.max(0, Math.round(((irrigationSession.stoppedAt || irrigationDisplayTime) - irrigationSession.startedAt) / 1000));
            return (
              <div style={{ fontSize: '0.8rem', color: 'var(--leaf)', marginTop: '0.4rem' }}>
                Estimated measured flow: {litres.toFixed(1)} L (~{mm} mm depth applied, elapsed {elapsedSec}s)
              </div>
            );
          })()}
        </div>
      </div>

      {/* 5. Presentation Readings (if demo mode enabled) */}
      {presentationScenarios.length > 0 && (
        <div className="card presentation-table-card" style={{ marginTop: '1rem' }}>
          <div className="card-label">{t('presentation_readings')}</div>
          <p className="card-caption">{t('presentation_readings_sub')}</p>
          <div className="presentation-table-wrap">
            <table className="presentation-table">
              <thead>
                <tr>
                  <th>{t('table_scenario')}</th>
                  <th>{t('table_temp')}</th>
                  <th>{t('table_humidity')}</th>
                  <th>{t('table_soil_moisture')}</th>
                  <th>{t('table_top_risk')}</th>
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

      {/* 6. Sequential Next Step Banner: DETECT -> PREDICT */}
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

      {/* 7. Collapsible Dev & Agronomic References Panel */}
      <div className="card" style={{ marginTop: '1rem' }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => setShowDevPanel((s) => !s)}
          style={{ width: '100%', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        >
          <span>Diagnostic Telemetry & Science Reference</span>
          <Icon name={showDevPanel ? 'chevron-up' : 'chevron-down'} size={16} />
        </button>

        {showDevPanel && (
          <div style={{ marginTop: '0.85rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-color, #e5e7eb)', fontSize: '0.82rem' }}>
            <div style={{ fontWeight: 600, marginBottom: '0.3rem' }}>Sensor Health & Diagnostic State:</div>
            <p style={{ color: 'var(--ink-muted)', margin: '0 0 0.5rem 0' }}>
              Freshness window: &le; 6h. Stale cache limit: 24h. Weather age: {weatherAgeHours != null ? `${weatherAgeHours}h` : 'N/A'}.
            </p>
            {sensorDiagnostics && (
              <div style={{ background: 'var(--surface-sunken, #f9fafb)', padding: '0.5rem', borderRadius: '4px', marginBottom: '0.6rem' }}>
                <div>Total rows: {sensorDiagnostics.totalRows} | Usable rows: {sensorDiagnostics.usableRows}</div>
                <div>Status: {sensorDiagnostics.usable ? '✅ Telemetry Qualified' : '❌ Telemetry Incomplete'}</div>
              </div>
            )}

            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setShowSources((s) => !s)}
              style={{ marginTop: '0.4rem', fontSize: '0.78rem' }}
            >
              {showSources ? 'Hide Scientific Citations' : 'View Scientific Citations & Model Gates'}
            </button>

            {showSources && (
              <div style={{ marginTop: '0.6rem', padding: '0.6rem', background: 'var(--surface-sunken, #f9fafb)', borderRadius: '6px' }}>
                <div style={{ fontWeight: 600 }}>Scientific Basis:</div>
                <ul style={{ paddingLeft: '1.2rem', margin: '0.3rem 0', lineHeight: 1.5 }}>
                  <li><strong>Kim et al. (2020) EPIRICE:</strong> Leaf wetness duration & dew hours are primary drivers for Rice Blast.</li>
                  <li><strong>TNAU Agritech:</strong> Sheath Blight threshold requires 28-32 °C with sustained canopy humidity.</li>
                  <li><strong>US EPA & ICAR:</strong> Thermophilic composting (&ge; 55 °C) thermally eradicates fungal resting structures.</li>
                  <li><strong>Moisture Gating:</strong> Fungal spore germination is inhibited when morning RH is below pathogen gate, capping scores &le; 29.</li>
                </ul>
                <div style={{ fontWeight: 600, marginTop: '0.5rem', marginBottom: '0.3rem' }}>Disease Evidence Ratings:</div>
                {CONFIG.enabledDiseases.map((disease) => (
                  <details key={disease} style={{ margin: '0.3rem 0' }}>
                    <summary>{t(`disease_${disease}`, { defaultValue: disease })} — evidence: {RULES[disease]?.evidence ?? 'not rated'}</summary>
                    <ul style={{ marginTop: '0.2rem', paddingLeft: '1.2rem' }}>
                      {(RULES[disease]?.sources ?? []).map((source) => <li key={source}>{source}</li>)}
                    </ul>
                  </details>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* 8. Guided Pop-up Modal: Confirm Disease Outbreak via Vision AI */}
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
                    color: BAND_COLOR[topDisease.band] || 'var(--ink-muted)',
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
