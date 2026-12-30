// =========================================================================
// FIREBASE AUTH, FIRESTORE VAULT SYNC & CHUNK1 DATEISPEICHER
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
  PBKDF2_ITERATIONS,
  MAX_FIRESTORE_DOC_BYTES,
  FIRESTORE_CHUNK_SIZE,
  DEFAULT_CHANNELS
} from "./config.js";
import {
  enc,
  encryptPayload,
  decryptWithKey,
  encryptChunk1Slice,
  decryptChunk1Slice
} from "./crypto.js";
import {
  state,
  safeStorageGet,
  safeStorageSet,
  safeStorageRemove,
  getCacheKey,
  getPendingKey,
  getChannelById,
  resolveChannelForEntry,
  generateId,
  formatBytes,
  formatTime,
  inferMimeType,
  withTimeout
} from "./state.js";

export { onAuthStateChanged, signInWithEmailAndPassword, signOut };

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
// VAULT SYNC (Firestore + Offline-Cache + Write-Queue)
// =========================================================================
export function updateSyncIndicator(mode, detailText = "") {
  state.lastSyncState = mode;
  const dot = document.getElementById("sync-dot");
  const label = document.getElementById("sync-status-label");
  const sDot = document.getElementById("settings-sync-dot");
  const sState = document.getElementById("settings-sync-state");
  const sTime = document.getElementById("settings-sync-time");

  const map = {
    online: { dot: "bg-emerald-300", label: "Synchronisiert", state: "Online · Synchronisiert" },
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

export async function pushVaultBlob(blob) {
  const uid = state.user?.uid;
  if (!uid) throw new Error("Nicht angemeldet.");
  const sizeBytes = enc.encode(JSON.stringify(blob)).length;
  if (sizeBytes > MAX_FIRESTORE_DOC_BYTES) {
    throw new Error(`Tresor-Größe (${formatBytes(sizeBytes)}) überschreitet das Firestore-Limit von 1 MB. Große Daten bitte als Drive-Anhang speichern.`);
  }

  saveLocalCache(uid, blob);
  state.remoteBlob = blob;

  return enqueueWrite(async () => {
    updateSyncIndicator("syncing");
    try {
      await withTimeout(setDoc(getVaultDocRef(uid), blob), 10000, "Speichern in Firebase dauert zu lange.");
      state.pendingSync = false;
      safeStorageRemove(getPendingKey(uid));
      state.lastSyncAt = Date.now();
      updateSyncIndicator("online");
      return true;
    } catch (err) {
      state.pendingSync = true;
      safeStorageSet(getPendingKey(uid), "1");
      updateSyncIndicator("pending", "Offline gespeichert");
      console.warn("Cloud-Write verschoben:", err);
      return false;
    }
  });
}

export async function persistVault() {
  if (!state.masterKey || !state.remoteBlob?.salt) throw new Error("Tresor ist gesperrt.");
  const iterations = Number(state.remoteBlob.iterations) || PBKDF2_ITERATIONS;
  const blob = await encryptPayload(
    { entries: state.entries, channels: state.channels, settings: state.settings },
    state.masterKey,
    state.remoteBlob.salt,
    iterations
  );
  return pushVaultBlob(blob);
}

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
      if (state.pendingSync) return;

      // Wurde auf anderem Gerät ein Backup mit neuem Salt importiert -> sofort sicher sperren
      if (incoming.salt !== state.remoteBlob?.salt) {
        state.remoteBlob = incoming;
        saveLocalCache(uid, incoming);
        callbacks.onLockRequired("Tresor wurde extern ersetzt – bitte erneut entsperren.", "warn");
        return;
      }

      try {
        const payload = await decryptWithKey(incoming, state.masterKey);
        state.remoteBlob = incoming;
        saveLocalCache(uid, incoming);
        applyDecryptedPayload(payload);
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
  } else {
    state.entries = Array.isArray(payload?.entries) ? payload.entries : [];
    state.channels = Array.isArray(payload?.channels) && payload.channels.length > 0
      ? payload.channels
      : DEFAULT_CHANNELS.map((c) => ({ ...c }));
    if (payload?.settings && typeof payload.settings === "object") {
      state.settings = {
        autoLockMinutes: Number.isFinite(Number(payload.settings.autoLockMinutes))
          ? Number(payload.settings.autoLockMinutes)
          : 5
      };
    }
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

  if (state.activeChannelId !== "all" && !getChannelById(state.activeChannelId)) {
    state.activeChannelId = "all";
    state.viewMode = "cards";
  }

  const sel = document.getElementById("autolock-select");
  if (sel) sel.value = String(state.settings.autoLockMinutes ?? 5);
}
