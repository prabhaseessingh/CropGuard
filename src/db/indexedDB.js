import { openDB } from 'idb';
 
const DB_NAME = 'cropguard-db';
const DB_VERSION = 4; // v4: farmProfiles, inputUsage, residueLogs, circularityMetrics + predictions.by-farm-id
 
export async function initDB() {
  return openDB(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion, newVersion, tx) {
      if (!db.objectStoreNames.contains('preferences')) {
        db.createObjectStore('preferences');
      }
      if (!db.objectStoreNames.contains('sensorData')) {
        db.createObjectStore('sensorData', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('outbreaks')) {
        db.createObjectStore('outbreaks', { keyPath: 'id', autoIncrement: true });
      }
      if (!db.objectStoreNames.contains('predictions')) {
        const predictions = db.createObjectStore('predictions', { keyPath: 'clientId' });
        predictions.createIndex('by-created-at', 'createdAt');
        predictions.createIndex('by-sync-status', 'syncStatus');
      }
      // Cached multi-disease risk scores, so the Risk page has something real
      // to show offline instead of a hardcoded number.
      if (!db.objectStoreNames.contains('riskScores')) {
        db.createObjectStore('riskScores', { keyPath: 'disease' });
      }
      if (!db.objectStoreNames.contains('presentationScenarios')) {
        db.createObjectStore('presentationScenarios', { keyPath: 'id' });
      }
 
      // ---- New in v4: circularity data layer ----
      if (!db.objectStoreNames.contains('farmProfiles')) {
        const s = db.createObjectStore('farmProfiles', { keyPath: 'clientId' });
        s.createIndex('by-sync-status', 'syncStatus');
      }
      if (!db.objectStoreNames.contains('inputUsage')) {
        const s = db.createObjectStore('inputUsage', { keyPath: 'clientId' });
        s.createIndex('by-farm-id', 'farmId');
        s.createIndex('by-date', 'date');
        s.createIndex('by-sync-status', 'syncStatus');
      }
      if (!db.objectStoreNames.contains('residueLogs')) {
        const s = db.createObjectStore('residueLogs', { keyPath: 'clientId' });
        s.createIndex('by-farm-id', 'farmId');
        s.createIndex('by-date', 'date');
        s.createIndex('by-sync-status', 'syncStatus');
      }
      if (!db.objectStoreNames.contains('circularityMetrics')) {
        const s = db.createObjectStore('circularityMetrics', { keyPath: 'clientId' });
        s.createIndex('by-farm-id', 'farmId');
        s.createIndex('by-date', 'date');
      }
      // Let scans be queried per farm
      const predStore = tx.objectStore('predictions');
      if (!predStore.indexNames.contains('by-farm-id')) {
        predStore.createIndex('by-farm-id', 'farmId');
      }
    },
  });
}
 
// --- Existing exports, unchanged signatures ---
 
export async function setPreference(key, value) {
  const db = await initDB();
  return db.put('preferences', value, key);
}
 
export async function getPreference(key) {
  const db = await initDB();
  return db.get('preferences', key);
}
 
export async function addSensorData(data) {
  const db = await initDB();
  return db.add('sensorData', { ...data, timestamp: new Date().toISOString() });
}
 
export async function savePrediction(prediction) {
  const db = await initDB();
  // clientId is required by the keyPath -- generate one if the caller didn't
  // supply it, so every save is guaranteed to work and dedupe correctly on sync.
  const record = {
    clientId: prediction.clientId || `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: prediction.createdAt || new Date().toISOString(),
    syncStatus: prediction.syncStatus || 'pending',
    ...prediction,
  };
  await db.put('predictions', record);
  return record;
}
 
export async function getRecentPredictions(limit = 5) {
  const db = await initDB();
  const all = await db.getAll('predictions');
  return all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')).slice(0, limit);
}
 
export async function getLatestSensorData() {
  const db = await initDB();
  const all = await db.getAll('sensorData');
  return all.length > 0 ? all[all.length - 1] : null;
}
 
// --- Sync / risk / presentation exports ---
 
export async function getPendingPredictions() {
  const db = await initDB();
  const all = await db.getAll('predictions');
  return all.filter((p) => p.syncStatus === 'pending');
}
 
export async function markPredictionSynced(clientId, serverResult = {}) {
  const db = await initDB();
  const existing = await db.get('predictions', clientId);
  if (!existing) return null;
  const updated = { ...existing, ...serverResult, syncStatus: 'synced' };
  await db.put('predictions', updated);
  return updated;
}
 
export async function saveRiskScores(riskResults) {
  // riskResults: array of { disease, score, band, explanation, updatedAt }
  const db = await initDB();
  const tx = db.transaction('riskScores', 'readwrite');
  await Promise.all(
    riskResults.map((r) => tx.store.put({ ...r, updatedAt: r.updatedAt || new Date().toISOString() }))
  );
  await tx.done;
  return riskResults;
}
 
export async function getCachedRiskScores() {
  const db = await initDB();
  return db.getAll('riskScores');
}
 
export async function savePresentationScenarios(scenarios) {
  const db = await initDB();
  const tx = db.transaction('presentationScenarios', 'readwrite');
  await tx.store.clear();
  await Promise.all(scenarios.map((scenario) => tx.store.put(scenario)));
  await tx.done;
  return scenarios;
}
 
export async function getPresentationScenarios() {
  const db = await initDB();
  return db.getAll('presentationScenarios');
}
 
export async function clearPresentationData() {
  const db = await initDB();
  const tx = db.transaction(['presentationScenarios', 'riskScores'], 'readwrite');
  await tx.objectStore('presentationScenarios').clear();
  await tx.objectStore('riskScores').clear();
  await tx.done;
}
 
// ---------- Circularity data layer (farm profiles, inputs, residue, metrics) ----------
 
function newId(prefix) {
  const uuid =
    typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${uuid}`;
}
 
async function saveRecord(store, prefix, data) {
  const db = await initDB();
  const record = {
    clientId: data.clientId || newId(prefix),
    date: data.date || new Date().toISOString(),
    syncStatus: data.syncStatus || 'pending',
    ...data,
  };
  await db.put(store, record);
  return record;
}
 
async function getByFarm(store, farmId) {
  const db = await initDB();
  const rows = await db.getAllFromIndex(store, 'by-farm-id', farmId);
  return rows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
 
// Farm profiles
export const saveFarmProfile = (d) => saveRecord('farmProfiles', 'farm', d);
export async function getFarmProfiles() {
  const db = await initDB();
  return db.getAll('farmProfiles');
}
 
// Input usage: { farmId, type, quantity, unit, date }
export const saveInputUsage = (d) => saveRecord('inputUsage', 'input', d);
export const getInputUsageByFarm = (farmId) => getByFarm('inputUsage', farmId);
 
// Residue logs: { farmId, residueType, quantity, unit, disposal, date, calculationData }
export const saveResidueLog = (d) => saveRecord('residueLogs', 'residue', d);
export const getResidueLogsByFarm = (farmId) => getByFarm('residueLogs', farmId);
export async function getAllResidueLogs() {
  const db = await initDB();
  const all = await db.getAll('residueLogs');
  return all.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
export async function deleteResidueLog(clientId) {
  const db = await initDB();
  return db.delete('residueLogs', clientId);
}
 
// Circularity metrics: { farmId, score, subScores, date }
export const saveCircularityMetric = (d) => saveRecord('circularityMetrics', 'metric', d);
export const getCircularityMetricsByFarm = (farmId) => getByFarm('circularityMetrics', farmId);
export async function getLatestCircularityMetric(farmId) {
  const rows = await getByFarm('circularityMetrics', farmId);
  return rows[0] || null;
}
 
// Scans per farm (uses the by-farm-id index on predictions)
export async function getPredictionsByFarm(farmId) {
  const db = await initDB();
  const rows = await db.getAllFromIndex('predictions', 'by-farm-id', farmId);
  return rows.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}
