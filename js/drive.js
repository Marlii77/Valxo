// =========================================================================
// GOOGLE DRIVE OAUTH 2.0 (drive.file), ORDNERSTRUKTUR & VLX2 UPLOAD/DOWNLOAD
// =========================================================================

import {
  GOOGLE_DRIVE_CLIENT_ID,
  GOOGLE_DRIVE_SCOPE,
  GOOGLE_DRIVE_ROOT_FOLDER,
  DRIVE_CHUNK_SIZE,
  DRIVE_ALIGN_UNIT,
  VLX2_HEADER_SIZE,
  VLX2_BLOCK_OVERHEAD
} from "./config.js";
import {
  buildVlx2Header,
  encryptVlx2Block,
  concatBytes
} from "./crypto.js";
import {
  state,
  getActiveChannel,
  getDriveFolderForChannel,
  normalizeDriveFolderName,
  generateId,
  formatBytes,
  inferMimeType,
  sleep
} from "./state.js";

const callbacks = {
  onToast: () => {},
  onDriveConnected: () => {}
};

export function configureDriveCallbacks(hooks = {}) {
  Object.assign(callbacks, hooks);
}

export function isDriveConnected() {
  return Boolean(state.driveAccessToken && Date.now() < state.driveExpiresAt - 15000);
}

export function getDriveRemainingMinutes() {
  if (!isDriveConnected()) return 0;
  return Math.max(0, Math.ceil((state.driveExpiresAt - Date.now()) / 60000));
}

export function updateDriveStatusUI() {
  const connected = isDriveConnected();
  const mins = getDriveRemainingMinutes();
  const selectedChannelId = document.getElementById("entry-category")?.value;
  const folderName = getDriveFolderForChannel(selectedChannelId || getActiveChannel());

  // Settings Modal
  const sDot = document.getElementById("settings-drive-dot");
  const sState = document.getElementById("settings-drive-state");
  const sMeta = document.getElementById("settings-drive-meta");
  const sTtl = document.getElementById("settings-drive-ttl");
  const sQuotaWrap = document.getElementById("settings-drive-quota-wrap");
  const sAcc = document.getElementById("settings-drive-account");
  const sQText = document.getElementById("settings-drive-quota-text");
  const sQBar = document.getElementById("settings-drive-quota-bar");
  const sConnBtn = document.getElementById("settings-drive-connect-text");
  const sDiscBtn = document.getElementById("settings-drive-disconnect-btn");

  const setCls = (el, cls) => { if (el && el.className !== cls) el.className = cls; };

  if (sDot && sState && sMeta) {
    if (connected) {
      setCls(sDot, "w-2 h-2 rounded-full bg-emerald-300 shrink-0 mt-0.5");
      sState.textContent = "Verbunden";
      sMeta.textContent = `Ordner: ${GOOGLE_DRIVE_ROOT_FOLDER} / <Channel>`;
      sTtl?.classList.remove("hidden");
      if (sTtl) sTtl.textContent = `noch ${mins} Min.`;
      if (sConnBtn) sConnBtn.textContent = "Verbindung erneuern";
      sDiscBtn?.classList.remove("hidden");
      if (state.driveQuota) {
        sQuotaWrap?.classList.remove("hidden");
        const used = Number(state.driveQuota.usage) || 0;
        const limit = Number(state.driveQuota.limit) || 0;
        if (sAcc) sAcc.textContent = state.driveAccountEmail || "Google-Konto";
        if (sQText) sQText.textContent = limit > 0 ? `${formatBytes(used)} / ${formatBytes(limit)}` : formatBytes(used);
        if (sQBar) sQBar.style.width = limit > 0 ? `${Math.min(100, Math.max(1, (used / limit) * 100))}%` : "0%";
      }
    } else {
      setCls(sDot, "w-2 h-2 rounded-full bg-zinc-500 shrink-0 mt-0.5");
      sState.textContent = "Nicht verbunden";
      sMeta.textContent = `Ordner: ${GOOGLE_DRIVE_ROOT_FOLDER} / <Channel>`;
      sTtl?.classList.add("hidden");
      sQuotaWrap?.classList.add("hidden");
      if (sConnBtn) sConnBtn.textContent = "Mit Google Drive verbinden";
      sDiscBtn?.classList.add("hidden");
    }
  }

  // Entry Modal Statusleiste
  const eDot = document.getElementById("entry-drive-dot");
  const eLabel = document.getElementById("entry-drive-label");
  const eBtn = document.getElementById("entry-drive-connect-btn");
  const eLimit = document.getElementById("attachment-limit-label");
  const eSub = document.getElementById("attachment-dropzone-sub");
  if (eDot && eLabel && eBtn) {
    if (connected) {
      setCls(eDot, "w-1.5 h-1.5 rounded-full bg-emerald-300 shrink-0");
      eLabel.textContent = `Drive aktiv · ${GOOGLE_DRIVE_ROOT_FOLDER} / ${folderName}`;
      eBtn.classList.add("hidden");
      if (eLimit) eLimit.textContent = "Drive: 100 GB · Firebase: 10 MB";
      if (eSub) eSub.textContent = `Klicken oder ziehen · VLX2-verschlüsselt in ${GOOGLE_DRIVE_ROOT_FOLDER}/${folderName}`;
    } else {
      setCls(eDot, "w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0");
      eLabel.textContent = "Google Drive nicht verbunden";
      eBtn.classList.remove("hidden");
      if (eLimit) eLimit.textContent = "Drive: 100 GB · Firebase: 10 MB";
      if (eSub) eSub.textContent = "Für große Dateien (bis 100 GB) oben auf „Verbinden“ tippen";
    }
  }

  // Dashboard Overview Karte
  const ovTitle = document.getElementById("stat-drive-title");
  const ovSub = document.getElementById("stat-drive-sub");
  const ovBtn = document.getElementById("overview-drive-btn");
  if (ovTitle && ovSub && ovBtn) {
    if (connected) {
      const used = Number(state.driveQuota?.usage) || 0;
      const limit = Number(state.driveQuota?.limit) || 0;
      ovTitle.textContent = limit > 0 ? `${formatBytes(used)} / ${formatBytes(limit)}` : `Verbunden · noch ${mins} Min.`;
      ovSub.textContent = state.driveAccountEmail || `Ordner ${GOOGLE_DRIVE_ROOT_FOLDER} aktiv`;
      ovBtn.textContent = "Status";
    } else {
      ovTitle.textContent = "Nicht verbunden";
      ovSub.textContent = "Für große Dateien bis 100 GB";
      ovBtn.textContent = "Verbinden";
    }
  }
}

export function clearDriveSession(revoke = false) {
  if (revoke && state.driveAccessToken && window.google?.accounts?.oauth2) {
    try { window.google.accounts.oauth2.revoke(state.driveAccessToken, () => {}); } catch {}
  }
  state.driveAccessToken = null;
  state.driveExpiresAt = 0;
  state.driveAccountEmail = "";
  state.driveQuota = null;
  state.driveRootFolderId = null;
  state.driveFolderCache = {};
  state.driveFolderPromise = null;
  updateDriveStatusUI();
}

export async function fetchDriveQuota() {
  if (!isDriveConnected()) return;
  try {
    const res = await fetch("https://www.googleapis.com/drive/v3/about?fields=user,storageQuota", {
      headers: { Authorization: `Bearer ${state.driveAccessToken}` }
    });
    if (res.status === 401) {
      clearDriveSession(false);
      return;
    }
    if (!res.ok) return;
    const data = await res.json();
    state.driveAccountEmail = data?.user?.emailAddress || "";
    state.driveQuota = data?.storageQuota || null;
    updateDriveStatusUI();
  } catch {
    // Stumm ignorieren (z. B. kurzes Funkloch)
  }
}

export function waitForGoogleGsi(timeoutMs = 6000) {
  return new Promise((resolve, reject) => {
    if (window.google?.accounts?.oauth2) return resolve();
    const start = Date.now();
    const id = setInterval(() => {
      if (window.google?.accounts?.oauth2) {
        clearInterval(id);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        clearInterval(id);
        reject(new Error("Google-Anmeldebibliothek konnte nicht geladen werden."));
      }
    }, 120);
  });
}

export async function connectGoogleDrive() {
  try {
    await waitForGoogleGsi();
    return await new Promise((resolve, reject) => {
      state.tokenClient = window.google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_DRIVE_CLIENT_ID,
        scope: GOOGLE_DRIVE_SCOPE,
        callback: async (resp) => {
          if (resp?.error) {
            const msg = resp.error === "access_denied"
              ? "Zugriff abgelehnt (prüfe Testnutzer in Google Cloud)."
              : `Google Drive Fehler: ${resp.error}`;
            callbacks.onToast(msg, "error");
            reject(new Error(msg));
            return;
          }
          state.driveAccessToken = resp.access_token;
          state.driveExpiresAt = Date.now() + ((Number(resp.expires_in) || 3500) * 1000);
          state.driveRootFolderId = null;
          state.driveFolderCache = {};
          updateDriveStatusUI();
          callbacks.onToast("Google Drive verbunden");
          await fetchDriveQuota();
          callbacks.onDriveConnected();
          resolve(resp.access_token);
        },
        error_callback: (err) => {
          const isLocal = location.hostname === "127.0.0.1" || location.hostname === "localhost";
          const msg = err?.type === "popup_closed"
            ? (isLocal ? `Drive-Login abgebrochen (Hinweis: ${location.origin} ggf. in Google Cloud als Ursprung freigeben oder über GitHub Pages testen)` : "Verbindung abgebrochen")
            : "Google-Popup konnte nicht geöffnet werden.";
          callbacks.onToast(msg, "warn");
          reject(new Error(msg));
        }
      });
      state.tokenClient.requestAccessToken({ prompt: state.driveAccessToken ? "" : "select_account" });
    });
  } catch (err) {
    callbacks.onToast(err.message || "Drive-Verbindung fehlgeschlagen", "error");
    throw err;
  }
}

export async function driveApiFetch(url, options = {}) {
  if (!isDriveConnected()) {
    const err = new Error("Google Drive ist nicht verbunden oder die Sitzung ist abgelaufen.");
    err.code = "DRIVE_AUTH_EXPIRED";
    throw err;
  }
  const headers = { ...(options.headers || {}), Authorization: `Bearer ${state.driveAccessToken}` };
  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    clearDriveSession(false);
    const err = new Error("Google-Drive-Sitzung abgelaufen. Bitte erneut verbinden.");
    err.code = "DRIVE_AUTH_EXPIRED";
    throw err;
  }
  return res;
}

export async function findOrCreateDriveFolder(name, parentId = null) {
  const escaped = name.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  let q = `mimeType = 'application/vnd.google-apps.folder' and name = '${escaped}' and trashed = false`;
  if (parentId) q += ` and '${parentId}' in parents`;

  const listRes = await driveApiFetch(
    `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=5`
  );
  if (!listRes.ok) throw new Error("Google-Drive-Ordner konnte nicht abgefragt werden.");
  const listData = await listRes.json();
  if (listData.files && listData.files.length > 0) return listData.files[0].id;

  const meta = {
    name,
    mimeType: "application/vnd.google-apps.folder",
    ...(parentId ? { parents: [parentId] } : {})
  };
  const createRes = await driveApiFetch("https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(meta)
  });
  if (!createRes.ok) throw new Error(`Ordner „${name}“ konnte nicht in Google Drive angelegt werden.`);
  const created = await createRes.json();
  return created.id;
}

export async function ensureDriveCategoryFolder(category) {
  const folderName = normalizeDriveFolderName(category);
  if (state.driveFolderCache[folderName]) return { folderId: state.driveFolderCache[folderName], folderName };

  if (!state.driveFolderPromise) {
    state.driveFolderPromise = (async () => {
      if (!state.driveRootFolderId) {
        state.driveRootFolderId = await findOrCreateDriveFolder(GOOGLE_DRIVE_ROOT_FOLDER, null);
      }
    })().finally(() => {
      state.driveFolderPromise = null;
    });
  }
  await state.driveFolderPromise;
  if (!state.driveFolderCache[folderName]) {
    state.driveFolderCache[folderName] = await findOrCreateDriveFolder(folderName, state.driveRootFolderId);
  }
  return { folderId: state.driveFolderCache[folderName], folderName };
}

export async function moveDriveFileToCategory(driveFileId, newCategory) {
  if (!driveFileId || !isDriveConnected()) return null;
  const { folderId, folderName } = await ensureDriveCategoryFolder(newCategory);
  const getRes = await driveApiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?fields=parents`);
  if (!getRes.ok) return null;
  const meta = await getRes.json();
  const prevParents = (meta.parents || []).filter((p) => p !== folderId).join(",");
  if (meta.parents?.includes(folderId)) return folderName;

  const patchUrl = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?addParents=${encodeURIComponent(folderId)}${prevParents ? `&removeParents=${encodeURIComponent(prevParents)}` : ""}`;
  const patchRes = await driveApiFetch(patchUrl, { method: "PATCH" });
  return patchRes.ok ? folderName : null;
}

export async function deleteDriveFile(driveFileId) {
  if (!driveFileId || !isDriveConnected()) return false;
  try {
    const res = await driveApiFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`, {
      method: "DELETE"
    });
    return res.ok || res.status === 404;
  } catch {
    return false;
  }
}

export async function uploadEncryptedFileToDrive(file, category, cryptoKey, signal, onProgress) {
  const { folderId, folderName } = await ensureDriveCategoryFolder(category);
  const plainSize = file.size;
  const chunkCount = plainSize === 0 ? 0 : Math.ceil(plainSize / DRIVE_CHUNK_SIZE);
  const totalEncryptedSize = VLX2_HEADER_SIZE + plainSize + chunkCount * VLX2_BLOCK_OVERHEAD;
  const fileTag = crypto.getRandomValues(new Uint8Array(16));
  const encFileName = `${generateId()}.valxo.enc`;

  // 1. Resumable Upload Session starten
  const initRes = await driveApiFetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,size", {
    method: "POST",
    headers: {
      "Content-Type": "application/json; charset=UTF-8",
      "X-Upload-Content-Type": "application/octet-stream",
      "X-Upload-Content-Length": String(totalEncryptedSize)
    },
    body: JSON.stringify({
      name: encFileName,
      parents: [folderId],
      mimeType: "application/octet-stream"
    }),
    signal
  });
  if (!initRes.ok) {
    const detail = await initRes.text().catch(() => "");
    throw new Error(`Drive-Upload konnte nicht gestartet werden (${initRes.status}). ${detail.slice(0, 80)}`);
  }
  const uploadUrl = initRes.headers.get("Location");
  if (!uploadUrl) throw new Error("Google Drive hat keine Upload-URL zurückgegeben.");

  const startedAt = Date.now();
  let sentBytes = 0;

  // Helper: PUT mit Retry & 308-Resume
  async function putRangeWithRetry(startOffset, bytes, isFinal) {
    let localOffset = 0;
    let attempt = 0;
    while (localOffset < bytes.length) {
      if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
      const slice = bytes.subarray(localOffset);
      const rangeStart = startOffset + localOffset;
      const rangeEnd = startOffset + bytes.length - 1;
      try {
        const putRes = await fetch(uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Range": `bytes ${rangeStart}-${rangeEnd}/${totalEncryptedSize}`,
            "Content-Type": "application/octet-stream"
          },
          body: slice,
          signal
        });

        if (putRes.status === 200 || putRes.status === 201) {
          const json = await putRes.json();
          return { done: true, meta: json };
        }
        if (putRes.status === 308) {
          const rangeHdr = putRes.headers.get("Range");
          if (rangeHdr) {
            const m = rangeHdr.match(/bytes=0-(\d+)/);
            if (m) {
              const confirmedEnd = Number(m[1]);
              const confirmedNext = confirmedEnd + 1;
              if (confirmedNext >= startOffset + bytes.length) {
                return { done: false };
              }
              if (confirmedNext > rangeStart) {
                localOffset = confirmedNext - startOffset;
                attempt = 0;
                continue;
              }
            }
          }
          return { done: false };
        }
        if (putRes.status === 401 || putRes.status === 403) {
          throw new Error(`Drive-Upload verweigert (${putRes.status}).`);
        }
        if (putRes.status === 404 || putRes.status === 410) {
          throw new Error("Drive-Upload-Sitzung abgelaufen. Bitte erneut versuchen.");
        }
        throw new Error(`HTTP ${putRes.status}`);
      } catch (err) {
        if (err.name === "AbortError") throw err;
        attempt++;
        if (attempt > 4) throw new Error(`Upload abgebrochen nach mehreren Versuchen: ${err.message}`);
        await sleep(Math.min(4000, 600 * Math.pow(2, attempt)));
        if (isFinal && err.message.startsWith("Drive-Upload")) throw err;
      }
    }
    return { done: false };
  }

  // 2. Header + VLX2-Blöcke verschlüsseln & 256-KiB-ausgerichtet hochladen
  let acc = buildVlx2Header(DRIVE_CHUNK_SIZE, chunkCount, plainSize, fileTag);
  let finalMeta = null;

  for (let i = 0; i < chunkCount; i++) {
    if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
    const plainStart = i * DRIVE_CHUNK_SIZE;
    const plainEnd = Math.min(plainSize, plainStart + DRIVE_CHUNK_SIZE);
    const plainSlice = new Uint8Array(await file.slice(plainStart, plainEnd).arrayBuffer());
    const encBlock = await encryptVlx2Block(cryptoKey, plainSlice, i, i === chunkCount - 1, fileTag);
    acc = concatBytes(acc, encBlock);

    // Nur komplette 256-KiB-Vielfache hochladen, die garantiert vor dem letzten Byte enden
    const remainingToTotal = totalEncryptedSize - sentBytes;
    const maxAlignAllowed = Math.floor(Math.min(acc.length, remainingToTotal - 1) / DRIVE_ALIGN_UNIT) * DRIVE_ALIGN_UNIT;
    if (maxAlignAllowed >= DRIVE_CHUNK_SIZE || (i === chunkCount - 1 && maxAlignAllowed > 0 && acc.length > DRIVE_CHUNK_SIZE)) {
      const sendChunk = acc.subarray(0, maxAlignAllowed);
      await putRangeWithRetry(sentBytes, sendChunk, false);
      sentBytes += maxAlignAllowed;
      acc = new Uint8Array(acc.subarray(maxAlignAllowed));
    }

    if (onProgress) {
      const pct = Math.min(99, Math.round((sentBytes / totalEncryptedSize) * 100));
      const elapsed = Math.max(0.2, (Date.now() - startedAt) / 1000);
      const speed = sentBytes / elapsed;
      const eta = speed > 0 ? (totalEncryptedSize - sentBytes) / speed : Infinity;
      onProgress({ pct, sentBytes, totalBytes: totalEncryptedSize, speed, eta });
    }
  }

  // 3. Finalen Rest hochladen (liefert HTTP 200/201 mit Drive-File-ID)
  while (acc.length > DRIVE_CHUNK_SIZE) {
    const remainingToTotal = totalEncryptedSize - sentBytes;
    const sendLen = Math.floor(Math.min(DRIVE_CHUNK_SIZE, remainingToTotal - 1) / DRIVE_ALIGN_UNIT) * DRIVE_ALIGN_UNIT;
    if (sendLen <= 0) break;
    const part = acc.subarray(0, sendLen);
    await putRangeWithRetry(sentBytes, part, false);
    sentBytes += sendLen;
    acc = new Uint8Array(acc.subarray(sendLen));
  }

  const finalRes = await putRangeWithRetry(sentBytes, acc, true);
  finalMeta = finalRes.meta;
  sentBytes += acc.length;

  if (!finalMeta?.id) {
    throw new Error("Drive-Upload abgeschlossen, aber keine Datei-ID erhalten.");
  }

  if (onProgress) {
    const elapsed = Math.max(0.2, (Date.now() - startedAt) / 1000);
    onProgress({ pct: 100, sentBytes: totalEncryptedSize, totalBytes: totalEncryptedSize, speed: totalEncryptedSize / elapsed, eta: 0 });
  }

  return {
    id: generateId(),
    storage: "drive",
    format: "VLX2",
    driveFileId: finalMeta.id,
    driveFolder: folderName,
    name: file.name,
    type: inferMimeType(file.name, file.type),
    size: plainSize,
    encryptedSize: totalEncryptedSize,
    chunkSize: DRIVE_CHUNK_SIZE,
    chunkCount,
    uploadedAt: Date.now()
  };
}

export async function fetchDriveFullBytes(driveFileId, signal) {
  let attempt = 0;
  while (true) {
    if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
    try {
      const res = await driveApiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
        { signal }
      );
      if (res.status === 404) throw new Error("Datei wurde in Google Drive nicht mehr gefunden.");
      if (res.ok) {
        return new Uint8Array(await res.arrayBuffer());
      }
      throw new Error(`Download fehlgeschlagen (HTTP ${res.status})`);
    } catch (err) {
      if (err.name === "AbortError" || err.code === "DRIVE_AUTH_EXPIRED" || err.message.includes("nicht mehr gefunden")) {
        throw err;
      }
      attempt++;
      if (attempt > 3) throw err;
      await sleep(600 * Math.pow(2, attempt));
    }
  }
}

export async function fetchDriveRangeBytes(driveFileId, start, end, signal) {
  let attempt = 0;
  while (true) {
    if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
    try {
      const res = await driveApiFetch(
        `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`,
        { headers: { Range: `bytes=${start}-${end}` }, signal }
      );
      if (res.status === 404) throw new Error("Datei wurde in Google Drive nicht mehr gefunden.");
      if (res.status === 206 || res.status === 200) {
        return new Uint8Array(await res.arrayBuffer());
      }
      throw new Error(`Download fehlgeschlagen (HTTP ${res.status})`);
    } catch (err) {
      if (err.name === "AbortError" || err.code === "DRIVE_AUTH_EXPIRED" || err.message.includes("nicht mehr gefunden")) {
        throw err;
      }
      attempt++;
      if (attempt > 3) throw err;
      await sleep(600 * Math.pow(2, attempt));
    }
  }
}

// =========================================================================
// DRIVE-MANAGER: INVENTAR ALLER DATEIEN UNTER Valxo/* (Paket 3.7)
// =========================================================================
async function listDriveFilesByQuery(q, fields = "nextPageToken,files(id,name,size,modifiedTime,mimeType)") {
  const out = [];
  let pageToken = "";
  let safetyPages = 0;
  do {
    const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=${encodeURIComponent(fields)}&pageSize=100${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ""}`;
    const res = await driveApiFetch(url);
    if (!res.ok) throw new Error(`Drive-Abfrage fehlgeschlagen (${res.status}).`);
    const data = await res.json();
    if (Array.isArray(data.files)) out.push(...data.files);
    pageToken = data.nextPageToken || "";
    safetyPages++;
  } while (pageToken && safetyPages < 40);
  return out;
}

export async function listAllValxoDriveFiles() {
  const escapedRoot = GOOGLE_DRIVE_ROOT_FOLDER.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const roots = await listDriveFilesByQuery(
    `mimeType = 'application/vnd.google-apps.folder' and name = '${escapedRoot}' and trashed = false`,
    "nextPageToken,files(id,name)"
  );
  if (roots.length === 0) {
    return { rootFound: false, foldersCount: 0, files: [] };
  }

  const rootId = roots[0].id;
  state.driveRootFolderId = rootId;

  // Unterordner unterhalb von Valxo/ auflisten
  const subfolders = await listDriveFilesByQuery(
    `'${rootId}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    "nextPageToken,files(id,name)"
  );

  const foldersToScan = [
    { id: rootId, name: GOOGLE_DRIVE_ROOT_FOLDER },
    ...subfolders.map((f) => ({ id: f.id, name: `${GOOGLE_DRIVE_ROOT_FOLDER}/${f.name}` }))
  ];

  const allFiles = [];
  const seenIds = new Set();

  for (const folder of foldersToScan) {
    const filesInFolder = await listDriveFilesByQuery(
      `'${folder.id}' in parents and mimeType != 'application/vnd.google-apps.folder' and trashed = false`,
      "nextPageToken,files(id,name,size,modifiedTime,mimeType)"
    );
    for (const f of filesInFolder) {
      if (!f?.id || seenIds.has(f.id)) continue;
      seenIds.add(f.id);
      allFiles.push({
        id: f.id,
        name: f.name || "Unbenannt",
        size: Number(f.size) || 0,
        modifiedTime: f.modifiedTime || "",
        folderName: folder.name
      });
    }
  }

  return {
    rootFound: true,
    foldersCount: subfolders.length,
    files: allFiles
  };
}
