// =========================================================================
// FIREBASE AUTH, FIRESTORE VAULT SYNC (SCHEMA v1 + v2 PRO-CHANNEL) & CHUNK1
// =========================================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  initializeAuth,
  browserLocalPersistence,
  browserSessionPersistence,
  inMemoryPersistence,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  firebaseConfig,
  MAX_FIRESTORE_DOC_BYTES,
  FIRESTORE_CHUNK_SIZE,
  DEFAULT_CHANNELS
} from "./config.js";
import {
  enc,
  encryptVaultEnvelope,
  decryptWithKey,
  encryptChannelDoc,
  decryptChannelDoc,
  encryptChunk1Slice,
  decryptChunk1Slice
} from "./crypto.js";
import {
  state,
  applyTheme,
  safeStorageGet,
  safeStorageSet,
  safeStorageRemove,
  getCacheKey,
  getPendingKey,
  getChannelCacheKey,
  getChannelPendingKey,
  getChannelById,
  resolveChannelForEntry,
  generateId,
  formatBytes,
  formatTime,
  inferMimeType,
  withTimeout
} from "./state.js";

export { onAuthStateChanged, signInWithEmailAndPassword, signOut };

export const FIRESTORE_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /vaults/{uid}/data/{docId} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
    match /vaults/{uid}/channels/{channelId} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
    match /vaults/{uid}/chunks/{chunkId} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}`;

// Firebase sicher initialisieren (browserLocalPersistence vermeidet IndexedDB-Hänger in iOS PWAs)
export const app = initializeApp(firebaseConfig);
let authInstance;
try {
  authInstance = initializeAuth(app, {
    persistence: [browserLocalPersistence, browserSessionPersistence, inMemoryPersistence]
  });
} catch {
  authInstance = getAuth(app);
}
export const auth = authInstance;
export const db = getFirestore(app);

// Optionale UI-Callbacks (werden von main.js registriert, damit keine Zyklen entstehen)
const callbacks = {
  onRemoteUpdate: () => {},
  onLockRequired: () => {},
  onToast: () => {}
};

export function configureFirebaseCallbacks(hooks = {}) {
  Object.assign(callbacks, hooks);
}

// =========================================================================
// FIRESTORE REFS & WRITE-QUEUE
// =========================================================================
export function getVaultDocRef(uid) {
  return doc(db, "vaults", uid, "data", "main");
}

export function getChannelDocRef(uid, channelId) {
  return doc(db, "vaults", uid, "channels", channelId);
}

export function getChunkDocRef(uid, chunkKey) {
  return doc(db, "vaults", uid, "chunks", chunkKey);
}

let writeQueue = Promise.resolve();
export function enqueueWrite(task) {
  const next = writeQueue.then(task, task);
  writeQueue = next.catch(() => {});
  return next;
}

// =========================================================================
// VERSCHLÜSSELTER INDEXEDDB + LOCALSTORAGE OFFLINE-CACHE PRO CHANNEL
// (Speichert ausschließlich AES-256-GCM Ciphertext-Blobs – niemals Klartext!)
// =========================================================================
const IDB_NAME = "valxo_offline_v2";
const IDB_STORE = "channels";

function openOfflineIdb() {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") return resolve(null);
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const dbObj = req.result;
        if (!dbObj.objectStoreNames.contains(IDB_STORE)) {
          dbObj.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbPutChannelBlob(uid, channelId, blob) {
  const dbObj = await openOfflineIdb();
  if (!dbObj) return false;
  return new Promise((resolve) => {
    try {
      const tx = dbObj.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).put(blob, `${uid}:${channelId}`);
      tx.oncomplete = () => { dbObj.close(); resolve(true); };
      tx.onerror = () => { dbObj.close(); resolve(false); };
    } catch {
      try { dbObj.close(); } catch {}
      resolve(false);
    }
  });
}

async function idbGetChannelBlob(uid, channelId) {
  const dbObj = await openOfflineIdb();
  if (!dbObj) return null;
  return new Promise((resolve) => {
    try {
      const tx = dbObj.transaction(IDB_STORE, "readonly");
      const req = tx.objectStore(IDB_STORE).get(`${uid}:${channelId}`);
      req.onsuccess = () => { dbObj.close(); resolve(req.result || null); };
      req.onerror = () => { dbObj.close(); resolve(null); };
    } catch {
      try { dbObj.close(); } catch {}
      resolve(null);
    }
  });
}

async function idbDeleteChannelBlob(uid, channelId) {
  const dbObj = await openOfflineIdb();
  if (!dbObj) return;
  return new Promise((resolve) => {
    try {
      const tx = dbObj.transaction(IDB_STORE, "readwrite");
      tx.objectStore(IDB_STORE).delete(`${uid}:${channelId}`);
      tx.oncomplete = () => { dbObj.close(); resolve(); };
      tx.onerror = () => { dbObj.close(); resolve(); };
    } catch {
      try { dbObj.close(); } catch {}
      resolve();
    }
  });
}

export async function saveChannelCache(uid, channelId, encDoc) {
  const savedLs = safeStorageSet(getChannelCacheKey(uid, channelId), JSON.stringify(encDoc));
  await idbPutChannelBlob(uid, channelId, encDoc);
  return savedLs;
}

export async function loadChannelCache(uid, channelId) {
  try {
    const raw = safeStorageGet(getChannelCacheKey(uid, channelId));
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.iv && parsed?.ciphertext) return parsed;
    }
  } catch {}
  const fromIdb = await idbGetChannelBlob(uid, channelId);
  if (fromIdb?.iv && fromIdb?.ciphertext) return fromIdb;
  return null;
}

export async function removeChannelCache(uid, channelId) {
  safeStorageRemove(getChannelCacheKey(uid, channelId));
  await idbDeleteChannelBlob(uid, channelId);
}

function savePendingChannelIds(uid) {
  if (!uid) return;
  const arr = Array.from(state.pendingChannelIds || []);
  if (arr.length === 0) {
    safeStorageRemove(getChannelPendingKey(uid));
  } else {
    safeStorageSet(getChannelPendingKey(uid), JSON.stringify(arr));
  }
}

function loadPendingChannelIds(uid) {
  try {
    const raw = safeStorageGet(getChannelPendingKey(uid));
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

// =========================================================================
// FIRESTORE CHUNK1 STORAGE (≤ 10 MB pro Datei)
// =========================================================================
export async function uploadEncryptedFileToFirestore(file, cryptoKey, uid, signal, onProgress) {
  const attachmentId = generateId();
  const plainBytes = new Uint8Array(await file.arrayBuffer());
  const chunkCount = plainBytes.length === 0 ? 0 : Math.ceil(plainBytes.length / FIRESTORE_CHUNK_SIZE);
  const startedAt = Date.now();

  for (let i = 0; i < chunkCount; i++) {
    if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
    const start = i * FIRESTORE_CHUNK_SIZE;
    const end = Math.min(plainBytes.length, start + FIRESTORE_CHUNK_SIZE);
    const slice = plainBytes.subarray(start, end);
    const encrypted = await encryptChunk1Slice(cryptoKey, slice);

    await withTimeout(
      setDoc(getChunkDocRef(uid, `${attachmentId}_${i}`), {
        iv: encrypted.iv,
        data: encrypted.data,
        index: i,
        updatedAt: Date.now()
      }),
      15000,
      "Firebase-Chunk-Upload hat zu lange gedauert."
    );

    if (onProgress) {
      const pct = Math.round(((i + 1) / Math.max(1, chunkCount)) * 100);
      const elapsed = Math.max(0.2, (Date.now() - startedAt) / 1000);
      const speed = end / elapsed;
      onProgress({ pct, sentBytes: end, totalBytes: plainBytes.length, speed, eta: speed > 0 ? (plainBytes.length - end) / speed : 0 });
    }
  }

  return {
    id: attachmentId,
    storage: "firebase",
    format: "CHUNK1",
    name: file.name,
    type: inferMimeType(file.name, file.type),
    size: file.size,
    chunkCount,
    uploadedAt: Date.now()
  };
}

export async function downloadEncryptedFileFromFirestore(att, cryptoKey, uid, signal, onProgress) {
  const count = Number(att.chunkCount) || 0;
  const parts = [];
  let loadedBytes = 0;
  const startedAt = Date.now();

  for (let i = 0; i < count; i++) {
    if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
    const snap = await withTimeout(getDoc(getChunkDocRef(uid, `${att.id}_${i}`)), 15000, "Firebase-Download Zeitüberschreitung");
    if (!snap.exists()) throw new Error(`Dateiblock ${i + 1} fehlt in Firestore.`);
    const bytes = await decryptChunk1Slice(cryptoKey, snap.data());
    parts.push(bytes);
    loadedBytes += bytes.length;
    if (onProgress) {
      const elapsed = Math.max(0.2, (Date.now() - startedAt) / 1000);
      const speed = loadedBytes / elapsed;
      onProgress({ pct: Math.round(((i + 1) / Math.max(1, count)) * 100), loadedBytes, totalBytes: att.size || loadedBytes, speed });
    }
  }
  return new Blob(parts, { type: inferMimeType(att.name, att.type) });
}

export async function deleteEncryptedFileChunks(att, uid) {
  if (!att || !uid) return;
  const count = Number(att.chunkCount) || 0;
  for (let i = 0; i < count; i++) {
    try {
      await deleteDoc(getChunkDocRef(uid, `${att.id}_${i}`));
    } catch {
      // Best-effort
    }
  }
}

// =========================================================================
// VAULT SYNC (Schema v1 Einzeldokument + Schema v2 Pro-Channel-Dokumente)
// =========================================================================
export function updateSyncIndicator(mode, detailText = "") {
  state.lastSyncState = mode;
  const dot = document.getElementById("sync-dot");
  const label = document.getElementById("sync-status-label");
  const sDot = document.getElementById("settings-sync-dot");
  const sState = document.getElementById("settings-sync-state");
  const sTime = document.getElementById("settings-sync-time");

  const map = {
    online: { dot: "bg-emerald-300 text-emerald-300 anim-radar-dot", label: "Synchronisiert", state: "Online · Synchronisiert" },
    syncing: { dot: "bg-sky-400 animate-pulse", label: "Synchronisiere...", state: "Synchronisiere..." },
    pending: { dot: "bg-amber-400", label: "Offline gespeichert", state: "Wartet auf Verbindung" },
    offline: { dot: "bg-amber-400", label: "Offline-Modus", state: "Offline (Cache)" },
    error: { dot: "bg-rose-400", label: "Sync-Fehler", state: "Synchronisationsfehler" }
  };
  const cfg = map[mode] || map.online;

  if (dot) dot.className = `w-1.5 h-1.5 rounded-full shrink-0 ${cfg.dot}`;
  if (label) label.textContent = detailText || (mode === "online" && state.lastSyncAt ? `Synchronisiert · ${formatTime(state.lastSyncAt)}` : cfg.label);
  if (sDot) sDot.className = `w-2 h-2 rounded-full shrink-0 ${cfg.dot}`;
  if (sState) sState.textContent = detailText || cfg.state;
  if (sTime) sTime.textContent = state.lastSyncAt ? `Zuletzt um ${formatTime(state.lastSyncAt)}` : "Noch nicht synchronisiert";
}

export function saveLocalCache(uid, blob) {
  safeStorageSet(getCacheKey(uid), JSON.stringify(blob));
}

export function loadLocalCache(uid) {
  try {
    const raw = safeStorageGet(getCacheKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed?.ciphertext && parsed?.salt && parsed?.iv ? parsed : null;
  } catch {
    return null;
  }
}

export async function fetchVaultSnapshot(uid, timeoutMs = 8000) {
  return withTimeout(getDoc(getVaultDocRef(uid)), timeoutMs, "Zeitüberschreitung beim Laden von Firestore.");
}

export async function fetchVaultBlob(uid) {
  try {
    const snap = await fetchVaultSnapshot(uid, 8000);
    if (!snap.exists()) {
      const cached = loadLocalCache(uid);
      if (cached && safeStorageGet(getPendingKey(uid)) === "1") {
        state.pendingSync = true;
        return { blob: cached, source: "cache" };
      }
      return { blob: null, source: "cloud" };
    }
    const remote = snap.data();
    const cached = loadLocalCache(uid);
    if (cached && safeStorageGet(getPendingKey(uid)) === "1") {
      state.pendingSync = true;
      return { blob: cached, source: "cache" };
    }
    saveLocalCache(uid, remote);
    state.lastSyncAt = Date.now();
    state.pendingSync = false;
    return { blob: remote, source: "cloud" };
  } catch (err) {
    const cached = loadLocalCache(uid);
    if (cached) {
      return { blob: cached, source: "cache", error: err.message };
    }
    return { blob: null, source: "error", error: err.message || "Verbindung zu Firestore fehlgeschlagen." };
  }
}

function groupEntriesByChannel(entries, channels) {
  const validIds = new Set(channels.map((c) => c.id));
  const fallbackId = channels[0]?.id || DEFAULT_CHANNELS[0].id;
  const map = new Map();
  for (const ch of channels) map.set(ch.id, []);

  for (const entry of entries) {
    let cid = entry.channelId;
    if (!cid || !validIds.has(cid)) {
      const resolved = resolveChannelForEntry(entry);
      cid = validIds.has(resolved.id) ? resolved.id : fallbackId;
      entry.channelId = cid;
    }
    if (!entry.createdAt) entry.createdAt = entry.updatedAt || Date.now();
    if (!map.has(cid)) map.set(cid, []);
    map.get(cid).push(entry);
  }
  return map;
}

function computeChannelSignature(entries) {
  return JSON.stringify(entries || []);
}

export function buildCurrentMainPayload() {
  if (state.vaultSchemaVersion === 2) {
    return {
      schemaVersion: 2,
      channels: state.channels,
      settings: state.settings,
      channelRevs: state.channelRevs
    };
  }
  return {
    entries: state.entries,
    channels: state.channels,
    settings: state.settings
  };
}

export function pushVaultBlob(blob, { backgroundCloud = false } = {}) {
  const uid = state.user?.uid;
  if (!uid) throw new Error("Nicht angemeldet.");
  const serialized = JSON.stringify(blob);
  const sizeBytes = enc.encode(serialized).length;
  if (sizeBytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new Error(`Tresor-Größe (${formatBytes(sizeBytes)}) überschreitet das Firestore-Limit von 1 MB. Aktiviere in den Einstellungen „Multi-Channel v2“ oder speichere große Dateien auf Drive.`);
  }

  safeStorageSet(getCacheKey(uid), serialized);
  state.remoteBlob = blob;

  const cloudPromise = enqueueWrite(async () => {
    updateSyncIndicator("syncing");
    try {
      await withTimeout(setDoc(getVaultDocRef(uid), blob), 10000, "Speichern in Firebase dauert zu lange.");
      state.pendingSync = state.pendingChannelIds.size > 0;
      if (!state.pendingSync) safeStorageRemove(getPendingKey(uid));
      state.lastSyncAt = Date.now();
      updateSyncIndicator(state.pendingSync ? "pending" : "online");
      return true;
    } catch (err) {
      state.pendingSync = true;
      safeStorageSet(getPendingKey(uid), "1");
      updateSyncIndicator("pending", "Offline gespeichert");
      console.warn("Cloud-Write verschoben:", err);
      return false;
    }
  });

  return backgroundCloud ? Promise.resolve(true) : cloudPromise;
}

async function persistVaultV2({ backgroundCloud = false } = {}) {
  const uid = state.user?.uid;
  if (!uid) throw new Error("Nicht angemeldet.");

  const grouped = groupEntriesByChannel(state.entries, state.channels);
  const activeChannelIds = new Set(state.channels.map((c) => c.id));
  const removedChannelIds = Object.keys(state.channelRevs || {}).filter((id) => !activeChannelIds.has(id));

  // 1. Nur geänderte Channels neu verschlüsseln & auf 1-MB-Limit pro Channel prüfen
  const dirtyDocs = [];
  for (const ch of state.channels) {
    const chEntries = grouped.get(ch.id) || [];
    const sig = computeChannelSignature(chEntries);
    const isDirty = sig !== state.channelSignatures[ch.id] || !state.channelBlobs[ch.id];
    if (!isDirty) continue;

    const nextRev = (Number(state.channelRevs[ch.id]?.rev) || 0) + 1;
    const encDoc = await encryptChannelDoc(ch.id, chEntries, state.masterKey, nextRev);
    const docBytes = enc.encode(JSON.stringify(encDoc)).length;
    if (docBytes > MAX_FIRESTORE_DOC_BYTES) {
      throw new Error(`Channel #${ch.name} (${formatBytes(docBytes)}) überschreitet das Firestore-Limit von 1 MB pro Channel. Bitte Dateien nach Google Drive auslagern oder auf mehrere Channels aufteilen.`);
    }
    dirtyDocs.push({ chId: ch.id, encDoc, sig, count: chEntries.length, rev: nextRev });
  }

  // 2. Lokal im RAM + Offline-Cache sichern
  for (const item of dirtyDocs) {
    state.channelBlobs[item.chId] = item.encDoc;
    state.channelSignatures[item.chId] = item.sig;
    state.channelRevs[item.chId] = {
      rev: item.rev,
      count: item.count,
      updatedAt: item.encDoc.updatedAt
    };
    saveChannelCache(uid, item.chId, item.encDoc).catch(() => {});
  }
  for (const rmId of removedChannelIds) {
    delete state.channelRevs[rmId];
    delete state.channelBlobs[rmId];
    delete state.channelSignatures[rmId];
    state.pendingChannelIds.delete(rmId);
    removeChannelCache(uid, rmId).catch(() => {});
  }

  // 3. Root-Manifest (klein, < 50 KB) verschlüsseln
  const manifestBlob = await encryptVaultEnvelope(
    buildCurrentMainPayload(),
    state.masterKey,
    state.remoteBlob
  );
  const manifestSerialized = JSON.stringify(manifestBlob);
  const manifestBytes = enc.encode(manifestSerialized).length;
  if (manifestBytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new Error(`Root-Manifest (${formatBytes(manifestBytes)}) ist unerwartet groß.`);
  }
  safeStorageSet(getCacheKey(uid), manifestSerialized);
  state.remoteBlob = manifestBlob;

  // 4. Write-Ahead in Firestore: Erst geänderte Channel-Docs, dann Root-Manifest
  const cloudPromise = enqueueWrite(async () => {
    updateSyncIndicator("syncing");
    let anyFailed = false;

    for (const item of dirtyDocs) {
      try {
        await withTimeout(setDoc(getChannelDocRef(uid, item.chId), item.encDoc), 12000, "Channel-Sync Zeitüberschreitung");
        state.pendingChannelIds.delete(item.chId);
      } catch (err) {
        anyFailed = true;
        state.pendingChannelIds.add(item.chId);
        console.warn(`Channel-Write verschoben (${item.chId}):`, err);
      }
    }
    savePendingChannelIds(uid);

    for (const rmId of removedChannelIds) {
      try {
        await deleteDoc(getChannelDocRef(uid, rmId));
      } catch {}
    }

    if (anyFailed) {
      state.pendingSync = true;
      safeStorageSet(getPendingKey(uid), "1");
      updateSyncIndicator("pending", "Offline gespeichert");
      return false;
    }

    try {
      await withTimeout(setDoc(getVaultDocRef(uid), manifestBlob), 10000, "Manifest-Sync Zeitüberschreitung");
      state.pendingSync = state.pendingChannelIds.size > 0;
      if (!state.pendingSync) safeStorageRemove(getPendingKey(uid));
      state.lastSyncAt = Date.now();
      updateSyncIndicator(state.pendingSync ? "pending" : "online");
      return !state.pendingSync;
    } catch (err) {
      state.pendingSync = true;
      safeStorageSet(getPendingKey(uid), "1");
      updateSyncIndicator("pending", "Offline gespeichert");
      console.warn("Manifest-Write verschoben:", err);
      return false;
    }
  });

  return backgroundCloud ? true : cloudPromise;
}

export async function persistVault(options = {}) {
  if (!state.masterKey || !state.remoteBlob?.salt) throw new Error("Tresor ist gesperrt.");
  if (state.vaultSchemaVersion === 2) {
    return persistVaultV2(options);
  }
  const blob = await encryptVaultEnvelope(
    buildCurrentMainPayload(),
    state.masterKey,
    state.remoteBlob
  );
  return pushVaultBlob(blob, options);
}

let settingsPersistTimer = null;
export function cancelScheduledPersist() {
  if (settingsPersistTimer) {
    clearTimeout(settingsPersistTimer);
    settingsPersistTimer = null;
  }
}

export function scheduleSettingsPersist(delayMs = 420) {
  cancelScheduledPersist();
  settingsPersistTimer = setTimeout(() => {
    settingsPersistTimer = null;
    if (!state.isUnlocked || !state.masterKey) return;
    persistVault({ backgroundCloud: true }).catch((err) => {
      callbacks.onToast(err?.message || "Einstellung konnte nicht gespeichert werden", "error");
    });
  }, delayMs);
}

export async function flushPendingSync() {
  const uid = state.user?.uid;
  if (!uid || !state.isUnlocked || !navigator.onLine) return false;

  if (state.vaultSchemaVersion === 2 && state.pendingChannelIds.size > 0) {
    updateSyncIndicator("syncing");
    const ids = Array.from(state.pendingChannelIds);
    for (const chId of ids) {
      const encDoc = state.channelBlobs[chId] || await loadChannelCache(uid, chId);
      if (!encDoc) {
        state.pendingChannelIds.delete(chId);
        continue;
      }
      try {
        await withTimeout(setDoc(getChannelDocRef(uid, chId), encDoc), 12000, "Channel-Nachsync fehlgeschlagen");
        state.pendingChannelIds.delete(chId);
      } catch {
        savePendingChannelIds(uid);
        updateSyncIndicator("pending", "Offline gespeichert");
        return false;
      }
    }
    savePendingChannelIds(uid);
  }

  if (state.remoteBlob && (state.pendingSync || safeStorageGet(getPendingKey(uid)) === "1")) {
    return pushVaultBlob(state.remoteBlob);
  }
  return true;
}

// =========================================================================
// DUAL-READ HYDRATION (Erkennt automatisch Schema v1 & Schema v2!)
// =========================================================================
function applySettingsAndChannelsOnly(payload) {
  state.channels = Array.isArray(payload?.channels) && payload.channels.length > 0
    ? payload.channels
    : DEFAULT_CHANNELS.map((c) => ({ ...c }));

  if (payload?.settings && typeof payload.settings === "object") {
    state.settings = {
      ...payload.settings,
      autoLockMinutes: Number.isFinite(Number(payload.settings.autoLockMinutes))
        ? Number(payload.settings.autoLockMinutes)
        : 5,
      theme: typeof payload.settings.theme === "string" ? payload.settings.theme : "mint",
      expiryWarnDays: [30, 60, 90].includes(Number(payload.settings.expiryWarnDays))
        ? Number(payload.settings.expiryWarnDays)
        : 60,
      stealthAutoBlur: Boolean(payload.settings.stealthAutoBlur),
      photoCompression: ["original", "optimized", "document"].includes(payload.settings.photoCompression)
        ? payload.settings.photoCompression
        : "original"
    };
  } else {
    state.settings = {
      autoLockMinutes: 5,
      theme: "mint",
      expiryWarnDays: 60,
      stealthAutoBlur: false,
      photoCompression: "original"
    };
  }

  if (state.activeChannelId !== "all" && state.activeChannelId !== "trash" && !getChannelById(state.activeChannelId)) {
    state.activeChannelId = "all";
    state.viewMode = "cards";
  }

  applyTheme(state.settings.theme || "mint");

  const sel = document.getElementById("autolock-select");
  if (sel) sel.value = String(state.settings.autoLockMinutes ?? 5);
  const expSel = document.getElementById("expiry-warn-select");
  if (expSel) expSel.value = String(state.settings.expiryWarnDays ?? 60);
  const stealthChk = document.getElementById("stealth-autoblur-toggle");
  if (stealthChk) stealthChk.checked = Boolean(state.settings.stealthAutoBlur);
  const compSel = document.getElementById("settings-photo-compression");
  if (compSel) compSel.value = state.settings.photoCompression || "original";
}

async function fetchAndDecryptSingleChannel(uid, channelId, cryptoKey, preferLocal = false) {
  let encDoc = null;

  if (preferLocal) {
    encDoc = await loadChannelCache(uid, channelId);
  }
  if (!encDoc) {
    try {
      const snap = await withTimeout(getDoc(getChannelDocRef(uid, channelId)), 10000, `Channel ${channelId} Timeout`);
      if (snap.exists()) {
        encDoc = snap.data();
        await saveChannelCache(uid, channelId, encDoc);
      }
    } catch (err) {
      encDoc = await loadChannelCache(uid, channelId);
      if (!encDoc) throw err;
    }
  }

  if (!encDoc) {
    return { entries: [], encDoc: null };
  }

  const decrypted = await decryptChannelDoc(channelId, encDoc, cryptoKey);
  const entries = Array.isArray(decrypted?.entries) ? decrypted.entries : [];
  entries.forEach((e) => {
    e.channelId = channelId;
    if (!e.createdAt) e.createdAt = e.updatedAt || Date.now();
  });
  return { entries, encDoc };
}

export async function hydrateUnlockedVault(payload, cryptoKey) {
  const uid = state.user?.uid;
  if (Number(payload?.schemaVersion) !== 2) {
    state.vaultSchemaVersion = 1;
    state.channelRevs = {};
    state.channelBlobs = {};
    state.channelSignatures = {};
    state.pendingChannelIds = new Set();
    applyDecryptedPayload(payload);
    return { schemaVersion: 1 };
  }

  // Schema v2: Root-Manifest + Pro-Channel-Dokumente
  state.vaultSchemaVersion = 2;
  applySettingsAndChannelsOnly(payload);
  state.channelRevs = payload.channelRevs && typeof payload.channelRevs === "object"
    ? { ...payload.channelRevs }
    : {};
  state.channelBlobs = {};
  state.channelSignatures = {};
  state.pendingChannelIds = loadPendingChannelIds(uid);
  if (state.pendingChannelIds.size > 0) state.pendingSync = true;

  const loadedResults = await Promise.all(
    state.channels.map(async (ch) => {
      const preferLocal = state.pendingChannelIds.has(ch.id);
      const res = await fetchAndDecryptSingleChannel(uid, ch.id, cryptoKey, preferLocal);
      return { chId: ch.id, ...res };
    })
  );

  const merged = [];
  const seenIds = new Set();
  for (const item of loadedResults) {
    if (item.encDoc) state.channelBlobs[item.chId] = item.encDoc;
    state.channelSignatures[item.chId] = computeChannelSignature(item.entries);
    for (const entry of item.entries) {
      if (entry?.id && !seenIds.has(entry.id)) {
        seenIds.add(entry.id);
        merged.push(entry);
      }
    }
  }
  merged.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
  state.entries = merged;
  return { schemaVersion: 2, channelsLoaded: state.channels.length };
}

// =========================================================================
// SICHERE, IDEMPOTENTE AUTO-MIGRATION (Schema v1 -> Schema v2, Paket 4.2)
// Write -> Read-Back Verify -> Atomic Manifest Switch (0 Datenverlust!)
// =========================================================================
export async function migrateVaultToSchemaV2(onStep = null) {
  const uid = state.user?.uid;
  if (!uid || !state.isUnlocked || !state.masterKey || !state.remoteBlob) {
    throw new Error("Tresor muss entsperrt sein.");
  }
  if (state.vaultSchemaVersion === 2) {
    return { alreadyMigrated: true, channelCount: state.channels.length, entryCount: state.entries.length };
  }
  if (!navigator.onLine) {
    throw new Error("Für die Migration ist eine aktive Internetverbindung erforderlich.");
  }

  const report = (stepText, pct) => {
    if (typeof onStep === "function") onStep(stepText, pct);
  };

  // Schritt 1: Alle Channel-Dokumente lokal verschlüsseln & Größenlimits vorab prüfen
  report("Verschlüssele Channel-Dokumente lokal (AES-256-GCM + AAD)...", 15);
  const grouped = groupEntriesByChannel(state.entries, state.channels);
  const prepared = [];
  const nextRevs = {};
  let totalChannelBytes = 0;

  for (const ch of state.channels) {
    const chEntries = grouped.get(ch.id) || [];
    const encDoc = await encryptChannelDoc(ch.id, chEntries, state.masterKey, 1);
    const bytes = enc.encode(JSON.stringify(encDoc)).length;
    if (bytes > MAX_FIRESTORE_DOC_BYTES) {
      throw new Error(`Channel #${ch.name} (${formatBytes(bytes)}) überschreitet bereits 1 MB. Bitte erst große Inhalte auf zwei Channels aufteilen.`);
    }
    totalChannelBytes += bytes;
    nextRevs[ch.id] = { rev: 1, count: chEntries.length, updatedAt: encDoc.updatedAt };
    prepared.push({ ch, chEntries, encDoc, sig: computeChannelSignature(chEntries), bytes });
  }

  // Schritt 2: Alle Channel-Dokumente nach Firestore schreiben (data/main bleibt unberührt!)
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    const pct = 20 + Math.round(((i + 1) / Math.max(1, prepared.length)) * 35);
    report(`Schreibe #${item.ch.name} (${i + 1}/${prepared.length})...`, pct);
    try {
      await withTimeout(setDoc(getChannelDocRef(uid, item.ch.id), item.encDoc), 15000, `Zeitüberschreitung beim Schreiben von #${item.ch.name}.`);
    } catch (err) {
      const code = String(err?.code || "").toLowerCase();
      const msg = String(err?.message || "").toLowerCase();
      if (code.includes("permission-denied") || msg.includes("permission") || msg.includes("insufficient")) {
        const permErr = new Error("Firestore Security Rules erlauben noch keinen Zugriff auf vaults/{uid}/channels/{channelId}. Dein bestehender Tresor (v1) blieb komplett unverändert.");
        permErr.code = "FIRESTORE_RULES_REQUIRED";
        throw permErr;
      }
      throw new Error(`Migration bei #${item.ch.name} abgebrochen (${err?.message || "Netzwerkfehler"}). Dein v1-Tresor bleibt vollständig intakt.`);
    }
  }

  // Schritt 3: Rücklese-Check (100 % Verifikation jedes geschriebenen Channels)
  let verifiedTotalEntries = 0;
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    const pct = 58 + Math.round(((i + 1) / Math.max(1, prepared.length)) * 28);
    report(`Verifiziere #${item.ch.name} (${i + 1}/${prepared.length})...`, pct);
    const snap = await withTimeout(getDoc(getChannelDocRef(uid, item.ch.id)), 15000, `Rücklese-Check für #${item.ch.name} fehlgeschlagen.`);
    if (!snap.exists()) {
      throw new Error(`Verifikation fehlgeschlagen: #${item.ch.name} wurde nicht gefunden. v1-Tresor bleibt unverändert.`);
    }
    const decrypted = await decryptChannelDoc(item.ch.id, snap.data(), state.masterKey);
    const backEntries = Array.isArray(decrypted?.entries) ? decrypted.entries : [];
    if (backEntries.length !== item.chEntries.length) {
      throw new Error(`Verifikation fehlgeschlagen: Eintragszahl in #${item.ch.name} stimmt nicht überein. v1-Tresor bleibt unverändert.`);
    }
    const expectedIds = new Set(item.chEntries.map((e) => e.id));
    for (const be of backEntries) {
      if (!expectedIds.has(be.id)) {
        throw new Error(`Verifikation fehlgeschlagen: Unbekannte Eintrags-ID in #${item.ch.name}. v1-Tresor bleibt unverändert.`);
      }
    }
    verifiedTotalEntries += backEntries.length;
  }

  if (verifiedTotalEntries !== state.entries.length) {
    throw new Error(`Verifikation fehlgeschlagen (${verifiedTotalEntries} vs ${state.entries.length} Einträge). v1-Tresor bleibt unverändert.`);
  }

  // Schritt 4: Atomares Umschalten des Root-Manifests data/main auf schemaVersion: 2
  report("Schalte Root-Manifest auf Schema v2 um...", 92);
  const manifestPayload = {
    schemaVersion: 2,
    channels: state.channels,
    settings: state.settings,
    channelRevs: nextRevs
  };
  const manifestBlob = await encryptVaultEnvelope(manifestPayload, state.masterKey, state.remoteBlob);
  const manifestBytes = enc.encode(JSON.stringify(manifestBlob)).length;

  await enqueueWrite(async () => {
    await withTimeout(setDoc(getVaultDocRef(uid), manifestBlob), 15000, "Manifest-Umschaltung Zeitüberschreitung.");
  });

  // Lokalen State & Offline-Caches auf v2 synchronisieren
  state.vaultSchemaVersion = 2;
  state.remoteBlob = manifestBlob;
  state.channelRevs = nextRevs;
  state.channelBlobs = {};
  state.channelSignatures = {};
  state.pendingChannelIds = new Set();
  state.pendingSync = false;
  saveLocalCache(uid, manifestBlob);
  safeStorageRemove(getPendingKey(uid));
  savePendingChannelIds(uid);

  for (const item of prepared) {
    state.channelBlobs[item.ch.id] = item.encDoc;
    state.channelSignatures[item.ch.id] = item.sig;
    await saveChannelCache(uid, item.ch.id, item.encDoc);
  }

  state.lastSyncAt = Date.now();
  updateSyncIndicator("online");
  report("Migration erfolgreich abgeschlossen!", 100);

  return {
    alreadyMigrated: false,
    channelCount: prepared.length,
    entryCount: verifiedTotalEntries,
    manifestBytes,
    totalChannelBytes
  };
}

// =========================================================================
// BACKUP v2 EXPORT / IMPORT HELFER (Paket 4.4, 100 % abwärtskompatibel)
// =========================================================================
export async function buildEncryptedBackupObject() {
  if (!state.remoteBlob) throw new Error("Kein Tresor zum Exportieren vorhanden.");
  if (state.vaultSchemaVersion !== 2) {
    return state.remoteBlob;
  }

  const grouped = groupEntriesByChannel(state.entries, state.channels);
  const channelsMap = {};
  for (const ch of state.channels) {
    if (state.channelBlobs[ch.id]) {
      channelsMap[ch.id] = state.channelBlobs[ch.id];
    } else {
      const chEntries = grouped.get(ch.id) || [];
      const rev = Number(state.channelRevs[ch.id]?.rev) || 1;
      channelsMap[ch.id] = await encryptChannelDoc(ch.id, chEntries, state.masterKey, rev);
    }
  }

  return {
    valxoBackupFormat: 2,
    exportedAt: Date.now(),
    manifest: state.remoteBlob,
    channels: channelsMap
  };
}

export async function restoreV2MultiChannelBackup(parsedBackup) {
  const uid = state.user?.uid;
  if (!uid) throw new Error("Nicht angemeldet.");
  const manifest = { ...parsedBackup.manifest, updatedAt: Date.now() };
  const channelsObj = parsedBackup.channels || {};
  const entries = Object.entries(channelsObj);

  // Erst alle verschlüsselten Channel-Dokumente schreiben, dann das Manifest
  for (const [chId, encDoc] of entries) {
    try {
      await withTimeout(setDoc(getChannelDocRef(uid, chId), encDoc), 15000, `Backup-Restore für Channel ${chId} fehlgeschlagen.`);
      await saveChannelCache(uid, chId, encDoc);
    } catch (err) {
      const code = String(err?.code || "").toLowerCase();
      if (code.includes("permission-denied")) {
        throw new Error("Firestore Rules erlauben noch keinen Schreibzugriff auf vaults/{uid}/channels/{channelId}.");
      }
      throw err;
    }
  }

  await pushVaultBlob(manifest);
}

// =========================================================================
// REALTIME-SYNC (Schema v1 & Selektiver Pro-Channel Sync für Schema v2)
// =========================================================================
export function detachRealtimeSync() {
  if (typeof state.unsubscribeSnapshot === "function") {
    state.unsubscribeSnapshot();
    state.unsubscribeSnapshot = null;
  }
}

export function attachRealtimeSync() {
  detachRealtimeSync();
  const uid = state.user?.uid;
  if (!uid) return;

  state.unsubscribeSnapshot = onSnapshot(
    getVaultDocRef(uid),
    async (snap) => {
      if (!state.isUnlocked || !state.masterKey || state.user?.uid !== uid) return;
      if (!snap.exists()) return;
      const incoming = snap.data();
      if (!incoming?.ciphertext || !incoming?.iv || !incoming?.salt) return;

      // Echo eigener Schreibvorgänge ignorieren
      if (incoming.ciphertext === state.remoteBlob?.ciphertext && incoming.iv === state.remoteBlob?.iv) {
        return;
      }
      // Lokal ausstehende Änderungen nicht still überschreiben
      if (state.pendingSync || state.pendingChannelIds.size > 0) return;

      // Wurde auf anderem Gerät ein Backup importiert oder das Master-Passwort geändert -> sofort sicher sperren
      if (
        incoming.salt !== state.remoteBlob?.salt ||
        Number(incoming.v || 1) !== Number(state.remoteBlob?.v || 1) ||
        (incoming.wrappedDek || "") !== (state.remoteBlob?.wrappedDek || "")
      ) {
        state.remoteBlob = incoming;
        saveLocalCache(uid, incoming);
        callbacks.onLockRequired("Tresor oder Master-Passwort wurde extern geändert – bitte erneut entsperren.", "warn");
        return;
      }

      try {
        const payload = await decryptWithKey(incoming, state.masterKey);
        state.remoteBlob = incoming;
        saveLocalCache(uid, incoming);

        if (Number(payload?.schemaVersion) === 2) {
          const prevRevs = state.channelRevs || {};
          const nextRevs = payload.channelRevs && typeof payload.channelRevs === "object" ? payload.channelRevs : {};
          const wasV1 = state.vaultSchemaVersion !== 2;

          state.vaultSchemaVersion = 2;
          applySettingsAndChannelsOnly(payload);

          // Nur geänderte oder neue Channels aus Firestore nachladen!
          const existingByCh = groupEntriesByChannel(state.entries, state.channels);
          const merged = [];
          const seenIds = new Set();

          await Promise.all(state.channels.map(async (ch) => {
            const pRev = prevRevs[ch.id];
            const nRev = nextRevs[ch.id];
            const changed = wasV1
              || !state.channelBlobs[ch.id]
              || (Number(pRev?.rev) || 0) !== (Number(nRev?.rev) || 0)
              || (Number(pRev?.updatedAt) || 0) !== (Number(nRev?.updatedAt) || 0);

            if (changed) {
              const res = await fetchAndDecryptSingleChannel(uid, ch.id, state.masterKey, false);
              if (res.encDoc) state.channelBlobs[ch.id] = res.encDoc;
              state.channelSignatures[ch.id] = computeChannelSignature(res.entries);
              existingByCh.set(ch.id, res.entries);
            }
          }));

          for (const ch of state.channels) {
            for (const entry of existingByCh.get(ch.id) || []) {
              if (entry?.id && !seenIds.has(entry.id)) {
                seenIds.add(entry.id);
                merged.push(entry);
              }
            }
          }
          merged.sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));
          state.entries = merged;
          state.channelRevs = { ...nextRevs };
        } else {
          state.vaultSchemaVersion = 1;
          applyDecryptedPayload(payload);
        }

        state.lastSyncAt = Date.now();
        updateSyncIndicator("online");
        callbacks.onRemoteUpdate();
        callbacks.onToast("Von anderem Gerät synchronisiert");
      } catch {
        callbacks.onLockRequired("Tresor-Schlüssel hat sich geändert – bitte neu entsperren.", "warn");
      }
    },
    () => {
      if (state.isUnlocked) updateSyncIndicator(navigator.onLine ? "error" : "offline");
    }
  );
}

export function applyDecryptedPayload(payload) {
  if (Array.isArray(payload)) {
    state.entries = payload;
    state.channels = DEFAULT_CHANNELS.map((c) => ({ ...c }));
    state.settings = { autoLockMinutes: 5, theme: "mint", expiryWarnDays: 60, stealthAutoBlur: false, photoCompression: "original" };
  } else {
    state.entries = Array.isArray(payload?.entries) ? payload.entries : [];
    applySettingsAndChannelsOnly(payload);
  }

  // Bestehende Einträge nahtlos ihrem passenden Channel zuordnen
  state.entries.forEach((entry) => {
    const ch = resolveChannelForEntry(entry);
    if (!entry.channelId || !getChannelById(entry.channelId)) {
      entry.channelId = ch.id;
    }
    if (!entry.createdAt) {
      entry.createdAt = entry.updatedAt || Date.now();
    }
  });
}
