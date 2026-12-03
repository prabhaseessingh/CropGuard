// src/services/bleService.js
// Singleton service managing Web Bluetooth connection to the CropGuard ESP32 sensor node.
// Persists across React route navigation so sensor streaming remains active.

import { addSensorData, getPreference, setPreference } from '../db/indexedDB';
import { parseNodePayload } from './risk/sensorAdapter.js';

export const SERVICE_UUID = '4fafc201-1fb5-459e-8fcc-c5c9c331914b';
export const CHARACTERISTIC_UUID = 'beb5483e-36e1-4688-b7f5-ea07361b26a8';
export const SAMPLE_INTERVAL_MS = 72 * 60 * 1000; // ~20 scheduled samples per day

let bleSession = null;
let latestReading = null;
let lastSampleAt = 0;
let irrigationTracker = null;
const stateListeners = new Set();

function notifyListeners() {
  const isConnected = isBleConnected();
  for (const listener of stateListeners) {
    try {
      listener({ isConnected, reading: latestReading });
    } catch (e) {
      console.warn('BLE listener error:', e);
    }
  }
}

export function isBleConnected() {
  return Boolean(bleSession?.device?.gatt?.connected);
}

export function getLatestReading() {
  return latestReading;
}

export function registerIrrigationTracker(fn) {
  irrigationTracker = fn;
}

export function subscribeBleState(listener) {
  stateListeners.add(listener);
  // Send current state immediately
  listener({ isConnected: isBleConnected(), reading: latestReading });
  return () => {
    stateListeners.delete(listener);
  };
}

export async function disconnectBleNode() {
  if (!bleSession) return;
  const { device, characteristic, onValue, onDisconnect } = bleSession;
  bleSession = null;

  try {
    if (characteristic) {
      characteristic.removeEventListener('characteristicvaluechanged', onValue);
      await characteristic.stopNotifications().catch(() => {});
    }
    if (device) {
      device.removeEventListener('gattserverdisconnected', onDisconnect);
      if (device.gatt?.connected) {
        device.gatt.disconnect();
      }
    }
  } catch (err) {
    console.warn('Error during BLE disconnect:', err);
  } finally {
    notifyListeners();
  }
}

export async function connectBleNode({ onStatus, onFirstReading } = {}) {
  if (isBleConnected()) {
    onStatus?.('Sensor node is already connected.');
    return bleSession;
  }

  if (typeof navigator === 'undefined' || !navigator.bluetooth) {
    throw new Error('Bluetooth is unavailable in this browser. Please use Chrome, Edge, or a browser with Web Bluetooth enabled over HTTPS.');
  }

  onStatus?.('Opening Bluetooth selector. Please choose your CropGuard node...');

  const device = await navigator.bluetooth.requestDevice({
    filters: [{ namePrefix: 'CropGuard-ESP32', services: [SERVICE_UUID] }],
  });

  onStatus?.('Connecting to sensor GATT server...');
  const server = await device.gatt.connect();

  onStatus?.('Discovering telemetry services...');
  const service = await server.getPrimaryService(SERVICE_UUID);
  const characteristic = await service.getCharacteristic(CHARACTERISTIC_UUID);

  lastSampleAt = Number(await getPreference('riskLastSensorSampleAt')) || 0;

  const onDisconnect = () => {
    console.warn('Sensor GATT server disconnected.');
    bleSession = null;
    notifyListeners();
    onStatus?.('Sensor disconnected. Saved readings remain on this device.');
  };

  const onValue = async (event) => {
    try {
      const value = new TextDecoder().decode(event.target.value);
      const parsed = parseNodePayload(value);
      latestReading = parsed;

      // Track irrigation if an active callback is registered
      if (parsed.flow_lpm != null && parsed.flow_lpm > 0 && typeof irrigationTracker === 'function') {
        irrigationTracker(parsed.flow_lpm);
      }

      const now = Date.now();
      const isFirst = lastSampleAt === 0;
      if (isFirst || now - lastSampleAt >= SAMPLE_INTERVAL_MS) {
        lastSampleAt = now;
        await addSensorData(parsed);
        await setPreference('riskLastSensorSampleAt', now);
        onStatus?.(`Reading recorded (${new Date().toLocaleTimeString()}). Live stream active.`);
      } else {
        const nextMin = Math.max(1, Math.round((SAMPLE_INTERVAL_MS - (now - lastSampleAt)) / 60000));
        onStatus?.(`Live stream active. Next saved history sample in ~${nextMin} min.`);
      }

      // Notify UI listeners
      notifyListeners();
      if (onFirstReading && isFirst) {
        onFirstReading(parsed);
      }

      // Dispatch global window event for instant page updates
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('sensorDataUpdated', { detail: parsed }));
      }
    } catch (err) {
      console.error('Failed to parse sensor telemetry packet:', err);
      onStatus?.('Received a telemetry packet that could not be parsed.');
    }
  };

  characteristic.addEventListener('characteristicvaluechanged', onValue);
  device.addEventListener('gattserverdisconnected', onDisconnect);

  bleSession = { device, server, characteristic, onValue, onDisconnect };

  onStatus?.('Subscribing to live sensor telemetry...');
  await characteristic.startNotifications();

  notifyListeners();
  onStatus?.('Connected. Live telemetry streaming active.');
  return bleSession;
}

