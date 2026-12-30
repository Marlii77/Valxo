// =========================================================================
// FILE VIEWER (VLX2 Range-Streaming, Direkt-Speichern, VLX1 & CHUNK1)
// =========================================================================

import {
  VLX2_HEADER_SIZE,
  VLX2_BLOCK_OVERHEAD,
  LARGE_FILE_STREAM_THRESHOLD,
  MAX_TOTAL_INLINE_THUMB_BYTES
} from "../config.js";
import {
  parseVlx2Header,
  decryptVlx2Block,
  decryptVlx1Bytes
} from "../crypto.js";
import {
  state,
  formatBytes,
  formatEta,
  inferMimeType,
  getAttachmentIcon,
  getTotalInlineThumbBytes,
  generateThumbnailDataUrl,
  triggerBlobDownload
} from "../state.js";
import {
  downloadEncryptedFileFromFirestore,
  persistVault
} from "../firebase.js";
import {
  isDriveConnected,
  connectGoogleDrive,
  fetchDriveRangeBytes
} from "../drive.js";
import { showToast } from "./modals.js";

const hooks = {
  renderEntries: () => {}
};

export function revokeViewerObjectUrl() {
  if (state.viewerObjectUrl) {
    URL.revokeObjectURL(state.viewerObjectUrl);
    state.viewerObjectUrl = null;
  }
}

export function setViewerState(mode) {
  ["viewer-loading", "viewer-large-file", "viewer-error", "viewer-content", "viewer-footer"].forEach((id) => {
    document.getElementById(id)?.classList.add("hidden");
  });
  if (mode === "loading") document.getElementById("viewer-loading")?.classList.remove("hidden");
  if (mode === "large") document.getElementById("viewer-large-file")?.classList.remove("hidden");
  if (mode === "error") document.getElementById("viewer-error")?.classList.remove("hidden");
  if (mode === "content") {
    document.getElementById("viewer-content")?.classList.remove("hidden");
    document.getElementById("viewer-footer")?.classList.remove("hidden");
  }
}

export function closeFileViewer() {
  if (state.viewerAbortController) {
    try { state.viewerAbortController.abort(); } catch {}
    state.viewerAbortController = null;
  }
  revokeViewerObjectUrl();
  state.viewerAttachment = null;
  state.viewerPendingDirectDownload = false;
  const content = document.getElementById("viewer-content");
  if (content) content.innerHTML = "";
  document.getElementById("viewer-modal")?.classList.add("hidden");
}

async function backfillAttachmentThumbnail(att, blob) {
  if (!att?.id || att.thumb || !state.isUnlocked || state.thumbBackfillInFlight.has(att.id)) return;
  const mime = inferMimeType(att.name, att.type).toLowerCase();
  if (!mime.startsWith("image/") && !mime.startsWith("video/")) return;
  if (getTotalInlineThumbBytes() >= MAX_TOTAL_INLINE_THUMB_BYTES) return;

  state.thumbBackfillInFlight.add(att.id);
  try {
    const thumb = await generateThumbnailDataUrl(blob, mime);
    if (!thumb) return;

    let changed = false;
    for (const entry of state.entries) {
      const target = (entry.attachments || []).find((a) => a.id === att.id);
      if (target && !target.thumb) {
        target.thumb = thumb;
        changed = true;
        break;
      }
    }
    if (changed) {
      hooks.renderEntries(false);
      await persistVault();
    }
  } catch {
    // Stumm ignorieren, Thumbnail ist rein optional
  } finally {
    state.thumbBackfillInFlight.delete(att.id);
  }
}

async function loadVlx2DriveBlob(att, signal, writableStream = null, progressPrefix = "Lade & entschlüssle") {
  try {
    const headerBytes = await fetchDriveRangeBytes(att.driveFileId, 0, VLX2_HEADER_SIZE - 1, signal);
    const { chunkSize, chunkCount, plainSize, fileTag } = parseVlx2Header(headerBytes);
    const parts = writableStream ? null : [];
    let offset = VLX2_HEADER_SIZE;
    let loadedPlain = 0;
    const startedAt = Date.now();

    for (let i = 0; i < chunkCount; i++) {
      if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
      const isLast = i === chunkCount - 1;
      const expectedPlainLen = isLast ? Math.max(0, plainSize - i * chunkSize) : chunkSize;
      const encLen = expectedPlainLen + VLX2_BLOCK_OVERHEAD;
      const encBlock = await fetchDriveRangeBytes(att.driveFileId, offset, offset + encLen - 1, signal);
      offset += encLen;

      const plainBlock = await decryptVlx2Block(state.masterKey, encBlock, i, isLast, fileTag);
      if (writableStream) {
        await writableStream.write(plainBlock);
      } else {
        parts.push(plainBlock);
      }

      loadedPlain += plainBlock.length;
      const pct = plainSize > 0 ? Math.min(100, Math.round((loadedPlain / plainSize) * 100)) : 100;
      const elapsed = Math.max(0.2, (Date.now() - startedAt) / 1000);
      const speed = loadedPlain / elapsed;
      const eta = speed > 0 ? (plainSize - loadedPlain) / speed : Infinity;

      const loadTxt = document.getElementById("viewer-loading-text");
      const progBar = document.getElementById("viewer-progress-bar");
      const loadMeta = document.getElementById("viewer-loading-meta");
      if (loadTxt) loadTxt.textContent = `${progressPrefix} (${pct}%)...`;
      if (progBar) progBar.style.width = `${pct}%`;
      if (loadMeta) {
        loadMeta.textContent = `${formatBytes(loadedPlain)} / ${formatBytes(plainSize)} · ${formatBytes(speed)}/s${Number.isFinite(eta) && eta > 0 ? ` · ${formatEta(eta)}` : ""}`;
      }
    }

    if (writableStream) {
      await writableStream.close();
      return null;
    }
    return new Blob(parts, { type: inferMimeType(att.name, att.type) });
  } catch (err) {
    if (writableStream) {
      try { await writableStream.abort(); } catch {}
    }
    throw err;
  }
}

async function decryptAttachmentToBlob(att, signal, progressPrefix = "Lade & entschlüssle") {
  if (att.storage === "drive") {
    if (att.format === "VLX2") {
      return loadVlx2DriveBlob(att, signal, null, progressPrefix);
    }
    // Legacy-VLX1 Fallback
    const fullBytes = await fetchDriveRangeBytes(att.driveFileId, 0, Math.max(0, (att.encryptedSize || att.size + 100) - 1), signal);
    const plainBuf = await decryptVlx1Bytes(state.masterKey, fullBytes);
    return new Blob([plainBuf], { type: inferMimeType(att.name, att.type) });
  }

  return downloadEncryptedFileFromFirestore(att, state.masterKey, state.user.uid, signal, ({ pct, loadedBytes, totalBytes, speed }) => {
    document.getElementById("viewer-loading-text").textContent = `${progressPrefix} (${pct}%)...`;
    document.getElementById("viewer-progress-bar").style.width = `${pct}%`;
    document.getElementById("viewer-loading-meta").textContent = `${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)} · ${formatBytes(speed)}/s`;
  });
}

function renderViewerPreview(att, blob, url) {
  const container = document.getElementById("viewer-content");
  const mime = inferMimeType(att.name, att.type).toLowerCase();
  container.innerHTML = "";

  if (mime.startsWith("image/")) {
    const img = document.createElement("img");
    img.src = url;
    img.alt = att.name;
    img.className = "max-w-full max-h-[65dvh] rounded-2xl object-contain shadow-2xl";
    container.appendChild(img);
  } else if (mime.startsWith("video/")) {
    const video = document.createElement("video");
    video.src = url;
    video.controls = true;
    video.playsInline = true;
    video.className = "w-full max-w-full max-h-[62dvh] rounded-2xl bg-black shadow-2xl";
    container.appendChild(video);
  } else if (mime.startsWith("audio/")) {
    const audio = document.createElement("audio");
    audio.src = url;
    audio.controls = true;
    audio.className = "w-full max-w-md my-8";
    container.appendChild(audio);
  } else if (mime === "application/pdf") {
    const frame = document.createElement("iframe");
    frame.src = url;
    frame.title = att.name;
    frame.className = "w-full h-[65dvh] rounded-2xl bg-white";
    container.appendChild(frame);
  } else if (mime.startsWith("text/") && blob.size <= 2 * 1024 * 1024) {
    const pre = document.createElement("pre");
    pre.className = "w-full max-h-[60dvh] overflow-auto rounded-2xl bg-black/50 border border-white/10 p-4 text-xs font-mono text-zinc-200 whitespace-pre-wrap break-words";
    blob.text().then((txt) => { pre.textContent = txt; });
    container.appendChild(pre);
  } else {
    const box = document.createElement("div");
    box.className = "text-center py-10 space-y-2";
    box.innerHTML = `<div class="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center mx-auto text-emerald-300">${getAttachmentIcon(att.type, att.name)}</div>
      <div class="text-sm font-medium text-white">Keine direkte Vorschau verfügbar</div>
      <div class="text-xs text-zinc-400">Tippe unten auf „Herunterladen“, um die Datei entschlüsselt zu speichern.</div>`;
    container.appendChild(box);
  }
}

async function loadAndRenderAttachment(att, forceRam = false) {
  state.viewerPendingDirectDownload = false;
  setViewerState("loading");
  document.getElementById("viewer-connect-drive-btn").classList.add("hidden");
  document.getElementById("viewer-loading-text").textContent = "Lade & entschlüssle Datei...";
  document.getElementById("viewer-progress-bar").style.width = "0%";
  document.getElementById("viewer-loading-meta").textContent = "";

  if (att.storage === "drive" && !isDriveConnected()) {
    document.getElementById("viewer-error-text").textContent = "Deine Google-Drive-Sitzung ist abgelaufen oder noch nicht verbunden.";
    document.getElementById("viewer-connect-drive-btn").classList.remove("hidden");
    setViewerState("error");
    return;
  }

  if (!forceRam && att.storage === "drive" && att.size > LARGE_FILE_STREAM_THRESHOLD) {
    const hasPicker = typeof window.showSaveFilePicker === "function";
    document.getElementById("viewer-stream-save-btn").classList.toggle("hidden", !hasPicker);
    document.getElementById("viewer-large-desc").textContent = hasPicker
      ? `Diese Datei ist ${formatBytes(att.size)} groß. Um deinen Arbeitsspeicher zu schonen, wird sie Block für Block entschlüsselt und direkt auf deine Festplatte gespeichert.`
      : `Diese Datei ist ${formatBytes(att.size)} groß. Dein aktueller Browser unterstützt kein Direkt-Festplatten-Streaming – auf PC (Edge/Chrome) geht das am stabilsten.`;
    setViewerState("large");
    return;
  }

  state.viewerAbortController = new AbortController();
  const signal = state.viewerAbortController.signal;
  state.activeTransfers++;

  try {
    const blob = await decryptAttachmentToBlob(att, signal, "Lade & entschlüssle");
    revokeViewerObjectUrl();
    state.viewerObjectUrl = URL.createObjectURL(blob);
    renderViewerPreview(att, blob, state.viewerObjectUrl);
    setViewerState("content");
    // Falls ältere Bild-/Videodatei noch kein Mini-Vorschaubild hat, automatisch nachrüsten
    backfillAttachmentThumbnail(att, blob);
  } catch (err) {
    if (err?.name === "AbortError") {
      closeFileViewer();
      return;
    }
    const isDriveAuth = err?.code === "DRIVE_AUTH_EXPIRED";
    const isCryptoErr = err?.name === "OperationError";
    document.getElementById("viewer-error-text").textContent = isCryptoErr
      ? "Die Datei konnte nicht entschlüsselt werden (Master-Passwort oder älteres VLX2-Testformat stimmt nicht überein). Bei einer alten Testdatei bitte einfach einmal neu hochladen."
      : (err?.message || "Datei konnte nicht geladen werden.");
    document.getElementById("viewer-connect-drive-btn").classList.toggle("hidden", !isDriveAuth);
    setViewerState("error");
  } finally {
    state.activeTransfers = Math.max(0, state.activeTransfers - 1);
    state.viewerAbortController = null;
  }
}

export async function downloadAttachmentDirect(att, category = "Sonstiges") {
  state.viewerAttachment = att;
  state.viewerEntryCategory = category;
  state.viewerPendingDirectDownload = true;

  document.getElementById("viewer-title").textContent = att.name;
  const storeLabel = att.storage === "drive" ? "Google Drive" : "Firebase";
  const fmtLabel = att.format ? ` · ${att.format}` : "";
  document.getElementById("viewer-meta").textContent = `Direkt-Download · ${storeLabel} · ${formatBytes(att.size)}${fmtLabel}`;
  document.getElementById("viewer-connect-drive-btn").classList.add("hidden");
  document.getElementById("viewer-progress-bar").style.width = "0%";
  document.getElementById("viewer-loading-meta").textContent = "";
  document.getElementById("viewer-modal").classList.remove("hidden");

  if (att.storage === "drive" && !isDriveConnected()) {
    document.getElementById("viewer-error-text").textContent = "Verbinde Google Drive, um den Direkt-Download sofort zu starten.";
    document.getElementById("viewer-connect-drive-btn").classList.remove("hidden");
    setViewerState("error");
    return;
  }

  // Große VLX2-Dateien direkt auf die Festplatte streamen (RAM-schonend)
  if (att.storage === "drive" && att.format === "VLX2" && att.size > LARGE_FILE_STREAM_THRESHOLD) {
    if (typeof window.showSaveFilePicker === "function") {
      try {
        const fileHandle = await window.showSaveFilePicker({ suggestedName: att.name });
        const writable = await fileHandle.createWritable();
        setViewerState("loading");
        document.getElementById("viewer-loading-text").textContent = "Entschlüssle & speichere direkt...";
        state.viewerAbortController = new AbortController();
        state.activeTransfers++;
        await loadVlx2DriveBlob(att, state.viewerAbortController.signal, writable);
        showToast("Datei entschlüsselt gespeichert");
        closeFileViewer();
      } catch (err) {
        if (err?.name === "AbortError") {
          closeFileViewer();
        } else {
          document.getElementById("viewer-error-text").textContent = err?.message || "Direkt-Speichern fehlgeschlagen.";
          setViewerState("error");
        }
      } finally {
        state.activeTransfers = Math.max(0, state.activeTransfers - 1);
        state.viewerAbortController = null;
      }
      return;
    }
    // Fallback wenn Browser kein showSaveFilePicker kann
    document.getElementById("viewer-stream-save-btn").classList.add("hidden");
    document.getElementById("viewer-large-desc").textContent = `Diese Datei ist ${formatBytes(att.size)} groß. Dein Browser unterstützt kein Direkt-Festplatten-Streaming – auf PC (Edge/Chrome) geht das am stabilsten.`;
    setViewerState("large");
    return;
  }

  setViewerState("loading");
  document.getElementById("viewer-loading-text").textContent = "Direkt-Download wird entschlüsselt...";
  state.viewerAbortController = new AbortController();
  state.activeTransfers++;

  try {
    const blob = await decryptAttachmentToBlob(att, state.viewerAbortController.signal, "Direkt-Download");
    triggerBlobDownload(blob, att.name || "valxo-datei");
    showToast(`Download gestartet: ${att.name}`);
    backfillAttachmentThumbnail(att, blob);
    closeFileViewer();
  } catch (err) {
    if (err?.name === "AbortError") {
      closeFileViewer();
      return;
    }
    const isDriveAuth = err?.code === "DRIVE_AUTH_EXPIRED";
    document.getElementById("viewer-error-text").textContent = err?.name === "OperationError"
      ? "Die Datei konnte nicht entschlüsselt werden."
      : (err?.message || "Direkt-Download fehlgeschlagen.");
    document.getElementById("viewer-connect-drive-btn").classList.toggle("hidden", !isDriveAuth);
    setViewerState("error");
  } finally {
    state.activeTransfers = Math.max(0, state.activeTransfers - 1);
    state.viewerAbortController = null;
  }
}

export function openFileViewer(att, category = "Sonstiges") {
  state.viewerAttachment = att;
  state.viewerEntryCategory = category;
  document.getElementById("viewer-title").textContent = att.name;
  const storeLabel = att.storage === "drive" ? "Google Drive" : "Firebase";
  const fmtLabel = att.format ? ` · ${att.format}` : "";
  document.getElementById("viewer-meta").textContent = `${storeLabel} · ${formatBytes(att.size)}${fmtLabel} · ${inferMimeType(att.name, att.type)}`;
  document.getElementById("viewer-modal").classList.remove("hidden");
  loadAndRenderAttachment(att, false);
}

export function initViewer(callbacks = {}) {
  Object.assign(hooks, callbacks);

  document.getElementById("close-viewer-modal")?.addEventListener("click", closeFileViewer);
  document.getElementById("viewer-cancel-btn")?.addEventListener("click", () => {
    if (state.viewerAbortController) state.viewerAbortController.abort();
    else closeFileViewer();
  });
  document.getElementById("viewer-connect-drive-btn")?.addEventListener("click", async () => {
    try {
      await connectGoogleDrive();
      if (state.viewerAttachment) {
        if (state.viewerPendingDirectDownload) {
          downloadAttachmentDirect(state.viewerAttachment, state.viewerEntryCategory);
        } else {
          loadAndRenderAttachment(state.viewerAttachment, false);
        }
      }
    } catch {}
  });
  document.getElementById("viewer-force-load-btn")?.addEventListener("click", () => {
    if (state.viewerAttachment) loadAndRenderAttachment(state.viewerAttachment, true);
  });
  document.getElementById("viewer-stream-save-btn")?.addEventListener("click", async () => {
    const att = state.viewerAttachment;
    if (!att || typeof window.showSaveFilePicker !== "function") return;
    try {
      const fileHandle = await window.showSaveFilePicker({ suggestedName: att.name });
      const writable = await fileHandle.createWritable();
      setViewerState("loading");
      document.getElementById("viewer-loading-text").textContent = "Starte Direkt-Streaming...";
      state.viewerAbortController = new AbortController();
      state.activeTransfers++;
      await loadVlx2DriveBlob(att, state.viewerAbortController.signal, writable);
      showToast("Datei entschlüsselt gespeichert");
      closeFileViewer();
    } catch (err) {
      if (err?.name !== "AbortError") {
        document.getElementById("viewer-error-text").textContent = err?.message || "Direkt-Speichern fehlgeschlagen.";
        setViewerState("error");
      }
    } finally {
      state.activeTransfers = Math.max(0, state.activeTransfers - 1);
      state.viewerAbortController = null;
    }
  });
  document.getElementById("viewer-open-tab-btn")?.addEventListener("click", () => {
    if (state.viewerObjectUrl) window.open(state.viewerObjectUrl, "_blank", "noopener");
  });
  document.getElementById("viewer-download-btn")?.addEventListener("click", () => {
    if (!state.viewerObjectUrl || !state.viewerAttachment) return;
    const a = document.createElement("a");
    a.href = state.viewerObjectUrl;
    a.download = state.viewerAttachment.name || "valxo-datei";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    showToast("Download gestartet");
  });
}
