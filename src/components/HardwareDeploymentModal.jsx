import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import Icon from './Icon';
import { connectBleNode } from '../services/bleService';
import { getPreference, setPreference } from '../db/indexedDB';

const DEFAULT_FARM_LOCATION = { lat: 29.9695, lon: 76.8783, name: 'Northern Agricultural Belt' };

async function ensureLocationConfigured() {
  try {
    const existing = await getPreference('riskWeatherLocation');
    if (existing && Number.isFinite(existing.lat) && Number.isFinite(existing.lon)) {
      return existing;
    }

    if (typeof navigator !== 'undefined' && navigator.geolocation) {
      const pos = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, {
          enableHighAccuracy: true,
          timeout: 6000,
          maximumAge: 300000,
        });
      }).catch(() => null);

      if (pos && pos.coords) {
        const nextLoc = {
          lat: Number(pos.coords.latitude.toFixed(4)),
          lon: Number(pos.coords.longitude.toFixed(4)),
          name: `GPS ${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
        };
        await setPreference('riskWeatherLocation', nextLoc);
        return nextLoc;
      }
    }

    // IP fallback if online
    if (typeof navigator !== 'undefined' && navigator.onLine) {
      try {
        const res = await fetch('https://ipapi.co/json/', { signal: AbortSignal.timeout(4000) });
        if (res.ok) {
          const data = await res.json();
          if (data && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
            const nextLoc = {
              lat: Number(data.latitude.toFixed(4)),
              lon: Number(data.longitude.toFixed(4)),
              name: [data.city, data.region, data.country_name].filter(Boolean).join(', ') || 'Regional Field Location',
            };
            await setPreference('riskWeatherLocation', nextLoc);
            return nextLoc;
          }
        }
      } catch { /* offline or blocked */ }
    }
  } catch (err) {
    console.warn('Location detection note:', err);
  }

  // Safe fallback if offline or denied
  await setPreference('riskWeatherLocation', DEFAULT_FARM_LOCATION);
  return DEFAULT_FARM_LOCATION;
}

export default function HardwareDeploymentModal({ onSelect }) {
  const { t } = useTranslation();
  const [step, setStep] = useState('question'); // 'question' | 'pairing'
  const [statusMessage, setStatusMessage] = useState('');
  const [isConnecting, setIsConnecting] = useState(false);
  const [locationName, setLocationName] = useState('');

  const handleInitialChoice = async (isReady) => {
    // Non-blocking location configuration in background
    ensureLocationConfigured().then((loc) => {
      if (loc?.name) setLocationName(loc.name);
    });

    if (!isReady) {
      onSelect(false);
      return;
    }

    setStep('pairing');
    setStatusMessage('Location acquired. Ready to pair with sensor hardware.');
  };

  const handleConnectBluetooth = async () => {
    setIsConnecting(true);
    setStatusMessage('Searching for CropGuard-ESP32...');

    try {
      await connectBleNode({
        onStatus: (msg) => setStatusMessage(msg),
      });

      setStatusMessage('✅ Connected & streaming live telemetry! Opening Risk Analysis...');
      setTimeout(() => {
        onSelect(true);
      }, 700);
    } catch (err) {
      console.warn('Bluetooth connection error:', err);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('User cancelled')) {
        setStatusMessage('Pairing was cancelled. Select your CropGuard node to retry, or proceed without hardware.');
      } else if (msg.includes('unavailable') || msg.includes('not supported')) {
        setStatusMessage('Web Bluetooth is unavailable on this browser/connection. You can still use satellite agromet weather.');
      } else {
        setStatusMessage(msg || 'Could not connect to sensor node.');
      }
      setIsConnecting(false);
    }
  };

  return (
    <div className="flow-modal-overlay" role="dialog" aria-modal="true">
      <div className="flow-modal-card">
        <div
          className="flow-modal-icon-wrap"
          style={{
            background: step === 'pairing' ? '#e0f2fe' : '#dcfce7',
            color: step === 'pairing' ? '#0369a1' : '#166534',
          }}
        >
          <Icon name="sensor" size={26} />
        </div>

        <span
          className="step-tracker-pill flow-modal-pill"
          style={{
            background: step === 'pairing' ? '#f0f9ff' : '#f0fdf4',
            color: step === 'pairing' ? '#0369a1' : '#166534',
            border: step === 'pairing' ? '1px solid #bae6fd' : '1px solid #bbf7d0',
          }}
        >
          <Icon name="sensor" size={13} /> {t('step_1_detect', { defaultValue: '1 DETECT: HARDWARE SETUP' })}
        </span>

        {step === 'question' ? (
          <>
            <h2 className="flow-modal-title">
              {t('hw_prompt_title', { defaultValue: 'Is your hardware deployed and ready to connect?' })}
            </h2>

            <p className="flow-modal-desc">
              {t('hw_prompt_desc', {
                defaultValue:
                  'If your CropGuard IoT sensor is installed in the field, connect it via Bluetooth now to stream micro-climate telemetry. Otherwise, you can proceed with satellite agromet weather.',
              })}
            </p>

            <div className="flow-modal-actions">
              <button
                type="button"
                className="btn btn-primary flow-modal-btn flow-modal-btn-primary"
                onClick={() => handleInitialChoice(true)}
              >
                <Icon name="sensor" size={18} /> {t('hw_ready_yes', { defaultValue: 'Yes, Hardware is Ready →' })}
              </button>

              <button
                type="button"
                className="btn btn-secondary flow-modal-btn flow-modal-btn-secondary"
                onClick={() => handleInitialChoice(false)}
              >
                {t('hw_ready_no', { defaultValue: 'No, Use Agromet Weather Only' })}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 className="flow-modal-title">
              Pair with CropGuard Sensor
            </h2>

            <p className="flow-modal-desc">
              {locationName ? `Field location: ${locationName}. ` : ''}
              Pair with your ESP32 node to stream real-time temperature, humidity, rain, soil moisture, and compost readings.
            </p>

            {statusMessage && (
              <div
                style={{
                  background: 'var(--surface-sunken, #f8fafc)',
                  border: '1px solid var(--border, #e2e8f0)',
                  borderRadius: '10px',
                  padding: '0.6rem 0.8rem',
                  fontSize: '0.8rem',
                  color: 'var(--ink, #0f172a)',
                  marginBottom: '1rem',
                  lineHeight: 1.4,
                }}
              >
                {statusMessage}
              </div>
            )}

            <div className="flow-modal-actions">
              <button
                type="button"
                className="btn btn-primary flow-modal-btn flow-modal-btn-primary"
                onClick={handleConnectBluetooth}
                disabled={isConnecting}
              >
                <Icon name="sensor" size={18} /> {isConnecting ? 'Connecting...' : 'Pair via Bluetooth (ESP32)'}
              </button>

              <button
                type="button"
                className="btn btn-secondary flow-modal-btn flow-modal-btn-secondary"
                onClick={() => onSelect(false)}
                disabled={isConnecting}
              >
                Skip & Proceed to Analysis
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
