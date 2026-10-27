import { openDB } from 'idb';
 
const DB_NAME = 'cropguard-db';
const DB_VERSION = 5; // v5: nutrient credit and planting-cycle ledger
 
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
      if (!db.objectStoreNames.contains('nutrientLedger')) {
        const s = db.createObjectStore('nutrientLedger', { keyPath: 'clientId' });
        s.createIndex('by-farm-id', 'farmId');
        s.createIndex('by-date', 'date');
      }
      if (oldVersion > 0 && oldVersion < 5) {
        const logs = tx.objectStore('residueLogs');
        const ledger = tx.objectStore('nutrientLedger');
        const cursorRequest = logs.openCursor();
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result;
          if (!cursor) return;
          const record = cursor.value;
          const composting = record.calculationData?.composting;
          const nutrientsKg = {
            n: Number(composting?.nPlantAvailableKg),
            p2o5: Number(composting?.p2o5PlantAvailableKg),
            k2o: Number(composting?.k2oPlantAvailableKg),
          };
          if (
            record.disposal === 'compost' &&
            Object.values(nutrientsKg).some((amount) => Number.isFinite(amount) && amount > 0)
          ) {
            ledger.put({
              clientId: newId('credit'),
              farmId: record.farmId || 'default',
              date: record.date || new Date().toISOString(),
              type: 'credit',
              sourceLogId: record.clientId,
              sourceCrop: record.crop,
              nutrientsKg: Object.fromEntries(
                Object.entries(nutrientsKg).map(([key, amount]) => [
                  key,
                  Number.isFinite(amount) && amount > 0 ? amount : 0,
                ]),
              ),
            });
          }
          cursor.continue();
        };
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

export async function getPrediction(clientId) {
  if (!clientId) return null;
  const db = await initDB();
  return db.get('predictions', clientId);
}

export async function deletePrediction(clientId) {
  const db = await initDB();
  await db.delete('predictions', clientId);
}

export async function clearAllPredictions() {
  const db = await initDB();
  await db.clear('predictions');
}
 
export async function getLatestSensorData() {
  const db = await initDB();
  const all = await db.getAll('sensorData');
  return all.length > 0 ? all[all.length - 1] : null;
}

export async function getSensorDataHistory() {
  const db = await initDB();
  return db.getAll('sensorData');
}

export async function clearSensorHistoryAndRiskScores() {
  const db = await initDB();
  const tx = db.transaction(['sensorData', 'riskScores'], 'readwrite');
  await Promise.all([
    tx.objectStore('sensorData').clear(),
    tx.objectStore('riskScores').clear(),
  ]);
  await tx.done;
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
  const tx = db.transaction(
    ['presentationScenarios', 'sensorData', 'predictions', 'residueLogs', 'nutrientLedger', 'riskScores'],
    'readwrite',
  );
  const sensorStore = tx.objectStore('sensorData');
  const predictionStore = tx.objectStore('predictions');
  const residueStore = tx.objectStore('residueLogs');
  const ledgerStore = tx.objectStore('nutrientLedger');
  const riskStore = tx.objectStore('riskScores');
  const [sensorRows, predictionRows, residueRows, ledgerRows, riskRows] = await Promise.all([
    sensorStore.getAll(),
    predictionStore.getAll(),
    residueStore.getAll(),
    ledgerStore.getAll(),
    riskStore.getAll(),
  ]);
  await tx.objectStore('presentationScenarios').clear();
  await Promise.all([
    ...sensorRows.filter((row) => row.source === 'presentation').map((row) => sensorStore.delete(row.id)),
    ...predictionRows.filter((row) => row.source === 'presentation' || row.clientId === 'presentation-result-sample' || row.clientId?.startsWith('presentation')).map((row) => predictionStore.delete(row.clientId)),
    ...residueRows.filter((row) => row.source === 'presentation').map((row) => residueStore.delete(row.clientId)),
    ...ledgerRows.filter((row) => row.source === 'presentation').map((row) => ledgerStore.delete(row.clientId)),
    ...riskRows.filter((row) => row.source === 'presentation' || row.source === 'baseline').map((row) => riskStore.delete(row.disease)),
  ]);
  await tx.done;
}

export async function savePresentationRecoveryData({ residueLogs, ledgerEntries }) {
  const db = await initDB();
  const tx = db.transaction(['residueLogs', 'nutrientLedger'], 'readwrite');
  await Promise.all([
    ...residueLogs.map((row) => tx.objectStore('residueLogs').put({ ...row, source: 'presentation' })),
    ...ledgerEntries.map((row) => tx.objectStore('nutrientLedger').put({ ...row, source: 'presentation' })),
  ]);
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
  if ((!rows || rows.length === 0) && farmId && farmId !== 'default') {
    const defaultRows = await db.getAllFromIndex(store, 'by-farm-id', 'default');
    if (defaultRows && defaultRows.length > 0) {
      return defaultRows.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }
  }
  return (rows || []).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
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
export async function saveResidueLogWithNutrientCredits(data, nutrientsKg) {
  const db = await initDB();
  const record = {
    ...data,
    clientId: data.clientId || newId('residue'),
    date: data.date || new Date().toISOString(),
    syncStatus: data.syncStatus || 'pending',
  };
  const nutrients = Object.fromEntries(
    ['n', 'p2o5', 'k2o'].map((key) => {
      const amount = Number(nutrientsKg?.[key]);
      return [key, Number.isFinite(amount) && amount > 0 ? amount : 0];
    }),
  );
  const hasCredits = Object.values(nutrients).some((value) => value > 0);
  const credit = hasCredits
    ? {
        clientId: newId('credit'),
        farmId: record.farmId || 'default',
        date: record.date,
        type: 'credit',
        sourceLogId: record.clientId,
        sourceCrop: record.crop,
        nutrientsKg: nutrients,
      }
    : null;
  const tx = db.transaction(['residueLogs', 'nutrientLedger'], 'readwrite');
  await tx.objectStore('residueLogs').put(record);
  if (credit) await tx.objectStore('nutrientLedger').put(credit);
  await tx.done;
  return { record, credit };
}
export async function getAllResidueLogs() {
  const db = await initDB();
  const all = await db.getAll('residueLogs');
  return all.sort((a, b) => (b.date || '').localeCompare(a.date || ''));
}
export async function deleteResidueLog(clientId) {
  const db = await initDB();
  const tx = db.transaction(['residueLogs', 'nutrientLedger'], 'readwrite');
  await tx.objectStore('residueLogs').delete(clientId);
  const ledgerStore = tx.objectStore('nutrientLedger');
  const allCredits = await ledgerStore.getAll();
  for (const entry of allCredits) {
    if (entry.sourceLogId === clientId || entry.clientId === clientId) {
      await ledgerStore.delete(entry.clientId);
    }
  }
  await tx.done;
}

export async function deleteNutrientLedgerEntry(clientId) {
  const db = await initDB();
  return db.delete('nutrientLedger', clientId);
}

export async function clearNutrientLedgerByFarm(farmId) {
  const db = await initDB();
  const tx = db.transaction(['residueLogs', 'nutrientLedger'], 'readwrite');
  const logStore = tx.objectStore('residueLogs');
  const ledgerStore = tx.objectStore('nutrientLedger');
  const [logs, ledger] = await Promise.all([logStore.getAll(), ledgerStore.getAll()]);
  for (const log of logs) {
    if (!farmId || farmId === 'default' || log.farmId === farmId || log.farmId === 'default') {
      await logStore.delete(log.clientId);
    }
  }
  for (const entry of ledger) {
    if (!farmId || farmId === 'default' || entry.farmId === farmId || entry.farmId === 'default') {
      await ledgerStore.delete(entry.clientId);
    }
  }
  await tx.done;
}

export async function getNutrientLedgerByFarm(farmId) {
  return getByFarm('nutrientLedger', farmId);
}

export async function applyNutrientCredits(farmId, crop, requiredNutrientsKg) {
  const keys = ['n', 'p2o5', 'k2o'];
  const required = {};
  keys.forEach((key) => {
    const value = Number(requiredNutrientsKg?.[key]);
    if (!Number.isFinite(value) || value < 0) {
      throw new RangeError(`Required ${key} nutrient amount must be a non-negative number.`);
    }
    required[key] = value;
  });
  if (!keys.some((key) => required[key] > 0)) {
    throw new RangeError('Enter at least one required nutrient amount before applying credits.');
  }

  const db = await initDB();
  const tx = db.transaction('nutrientLedger', 'readwrite');
  const store = tx.objectStore('nutrientLedger');
  const entries = await store.index('by-farm-id').getAll(farmId);
  const credits = entries
    .filter((entry) => entry.type === 'credit')
    .sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const remainingByCredit = new Map(credits.map((credit) => [
    credit.clientId,
    Object.fromEntries(keys.map((key) => [key, Math.max(0, Number(credit.nutrientsKg?.[key]) || 0)])),
  ]));

  entries
    .filter((entry) => entry.type === 'application')
    .forEach((entry) => {
      (entry.allocations || []).forEach((allocation) => {
        const balance = remainingByCredit.get(allocation.creditId);
        if (!balance) return;
        keys.forEach((key) => {
          balance[key] = Math.max(0, balance[key] - (Number(allocation.nutrientsKg?.[key]) || 0));
        });
      });
    });

  const remainingInputsKg = { ...required };
  const allocations = [];
  credits.forEach((credit) => {
    const balance = remainingByCredit.get(credit.clientId);
    const nutrientsKg = {};
    keys.forEach((key) => {
      nutrientsKg[key] = Math.min(remainingInputsKg[key], balance[key]);
      remainingInputsKg[key] -= nutrientsKg[key];
      balance[key] -= nutrientsKg[key];
    });
    if (keys.some((key) => nutrientsKg[key] > 0)) {
      allocations.push({
        creditId: credit.clientId,
        sourceLogId: credit.sourceLogId,
        sourceCrop: credit.sourceCrop,
        nutrientsKg,
      });
    }
  });

  const appliedNutrientsKg = Object.fromEntries(
    keys.map((key) => [key, required[key] - remainingInputsKg[key]])
  );
  const record = {
    clientId: newId('input-plan'),
    farmId,
    date: new Date().toISOString(),
    type: 'application',
    crop,
    requiredNutrientsKg: required,
    appliedNutrientsKg,
    remainingInputsKg,
    allocations,
  };
  await store.put(record);
  await tx.done;
  return record;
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

// Returns the active farm's id, creating a default farm the first time.
export async function getOrCreateActiveFarm() {
  const existing = await getPreference('activeFarmId');
  if (existing) return existing;

  const farm = await saveFarmProfile({ name: 'My Farm' });
  await setPreference('activeFarmId', farm.clientId);
  return farm.clientId;
}