// =========================================================================
// FILE VIEWER (VLX2 Range-Streaming, Galerie-Navigation, Swipe & Image-Zoom)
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
  isDriveAttachment,
  getDriveFolderForChannel,
  formatBytes,
  formatEta,
  inferMimeType,
  getAttachmentMediaCategory,
  getAttachmentIcon,
  getTotalInlineThumbBytes,
  generateThumbnailDataUrl,
  triggerBlobDownload,
  escapeHtml
} from "../state.js";
import {
  downloadEncryptedFileFromFirestore,
  persistVault
} from "../firebase.js";
import {
  isDriveConnected,
  connectGoogleDrive,
  fetchDriveFullBytes,
  fetchDriveRangeBytes
} from "../drive.js";
import { generateRichAttachmentPreview } from "../media.js";
import { showToast } from "./modals.js";

const hooks = {
  renderEntries: () => {}
};

let activeViewerImg = null;
let viewerLoadSeq = 0;

export function revokeViewerObjectUrl() {
  if (state.viewerObjectUrl) {
    URL.revokeObjectURL(state.viewerObjectUrl);
    state.viewerObjectUrl = null;
  }
}

export function resetViewerZoom() {
  state.viewerZoom = 1;
  state.viewerPanX = 0;
  state.viewerPanY = 0;
  applyViewerZoomTransform();
}

function clampViewerPan() {
  if (state.viewerZoom <= 1) {
    state.viewerPanX = 0;
    state.viewerPanY = 0;
    return;
  }
  const maxPan = Math.min(480, 180 * state.viewerZoom);
  state.viewerPanX = Math.max(-maxPan, Math.min(maxPan, state.viewerPanX));
  state.viewerPanY = Math.max(-maxPan, Math.min(maxPan, state.viewerPanY));
}

function applyViewerZoomTransform() {
  clampViewerPan();
  if (activeViewerImg) {
    activeViewerImg.style.transform = `translate3d(${state.viewerPanX.toFixed(1)}px, ${state.viewerPanY.toFixed(1)}px, 0) scale(${state.viewerZoom.toFixed(3)})`;
    activeViewerImg.classList.toggle("cursor-grab", state.viewerZoom > 1);
    activeViewerImg.classList.toggle("cursor-zoom-in", state.viewerZoom <= 1);
  }
  const resetBtn = document.getElementById("viewer-zoom-reset-btn");
  if (resetBtn) {
    resetBtn.textContent = `${Math.round(state.viewerZoom * 100)}%`;
  }
}

export function setViewerZoom(nextZoom) {
  const clamped = Math.max(1, Math.min(4, Number(nextZoom) || 1));
  state.viewerZoom = clamped;
  if (clamped <= 1.02) {
    state.viewerZoom = 1;
    state.viewerPanX = 0;
    state.viewerPanY = 0;
  }
  applyViewerZoomTransform();
}

function setViewerZoomControlsVisible(show) {
  document.getElementById("viewer-zoom-controls")?.classList.toggle("hidden", !show);
}

function updateViewerNavUI() {
  const hasGallery = Array.isArray(state.viewerList) && state.viewerList.length > 1;
  document.getElementById("viewer-prev-btn")?.classList.toggle("hidden", !hasGallery);
  document.getElementById("viewer-next-btn")?.classList.toggle("hidden", !hasGallery);
  const counterEl = document.getElementById("viewer-counter");
  if (counterEl) {
    counterEl.classList.toggle("hidden", !hasGallery);
    if (hasGallery) {
      counterEl.textContent = `${state.viewerIndex + 1} / ${state.viewerList.length}`;
    }
  }
}

export function setViewerState(mode) {
  ["viewer-loading", "viewer-large-file", "viewer-error", "viewer-content", "viewer-footer"].forEach((id) => {
    document.getElementById(id)?.classList.add("hidden");
  });
  if (mode !== "content") setViewerZoomControlsVisible(false);
  if (mode === "loading") document.getElementById("viewer-loading")?.classList.remove("hidden");
  if (mode === "large") document.getElementById("viewer-large-file")?.classList.remove("hidden");
  if (mode === "error") document.getElementById("viewer-error")?.classList.remove("hidden");
  if (mode === "content") {
    document.getElementById("viewer-content")?.classList.remove("hidden");
    document.getElementById("viewer-footer")?.classList.remove("hidden");
  }
}

export function closeFileViewer() {
  viewerLoadSeq++;
  if (state.viewerAbortController) {
    try { state.viewerAbortController.abort(); } catch {}
    state.viewerAbortController = null;
  }
  revokeViewerObjectUrl();
  activeViewerImg = null;
  state.viewerAttachment = null;
  state.viewerList = [];
  state.viewerIndex = -1;
  state.viewerPendingDirectDownload = false;
  resetViewerZoom();
  setViewerZoomControlsVisible(false);
  updateViewerNavUI();
  const content = document.getElementById("viewer-content");
  if (content) content.innerHTML = "";
  document.getElementById("viewer-modal")?.classList.add("hidden");
}

async function backfillAttachmentThumbnail(att, blob) {
  if (!att?.id || !state.isUnlocked || state.thumbBackfillInFlight.has(att.id)) return;
  const mime = inferMimeType(att.name, att.type).toLowerCase();
  const isImgOrVid = mime.startsWith("image/") || mime.startsWith("video/");
  if (att.thumb && isImgOrVid) return;
  if (att.thumb || att.waveform || att.textPreview) return;

  const ownerEntry = state.entries.find((e) => (e.attachments || []).some((a) => a.id === att.id));
  const thumbScopeChId = state.vaultSchemaVersion === 2 ? (ownerEntry?.channelId || null) : null;

  state.thumbBackfillInFlight.add(att.id);
  try {
    let previewData = null;
    if (isImgOrVid) {
      if (getTotalInlineThumbBytes(thumbScopeChId) >= MAX_TOTAL_INLINE_THUMB_BYTES) return;
      const thumb = await generateThumbnailDataUrl(blob, mime);
      if (thumb) previewData = { thumb };
    } else {
      previewData = await generateRichAttachmentPreview(blob, mime, att.name);
    }
    if (!previewData) return;

    state.previewCache.set(att.id, previewData);

    let changed = false;
    for (const entry of state.entries) {
      const target = (entry.attachments || []).find((a) => a.id === att.id);
      if (target) {
        if (previewData.thumb && !target.thumb && (getTotalInlineThumbBytes(thumbScopeChId) + previewData.thumb.length) < MAX_TOTAL_INLINE_THUMB_BYTES) {
          target.thumb = previewData.thumb;
          changed = true;
        }
        if (previewData.waveform && !target.waveform) {
          target.waveform = previewData.waveform;
          changed = true;
        }
        if (previewData.textPreview && !target.textPreview) {
          target.textPreview = previewData.textPreview;
          changed = true;
        }
        break;
      }
    }
    if (changed) {
      hooks.renderEntries(false);
      await persistVault();
    }
  } catch {
    // Stumm ignorieren, Vorschau ist rein optional
  } finally {
    state.thumbBackfillInFlight.delete(att.id);
  }
}

async function loadVlx2DriveBlob(att, signal, writableStream = null, progressPrefix = "Lade & entschlüssle", onProgress = null, prefetchedHeader = null) {
  try {
    // 40 Bytes abfragen, damit sowohl 36B-Standard-VLX2 als auch 40B-Legacy-VLX2 erkannt werden
    const headerBytes = prefetchedHeader || await fetchDriveRangeBytes(att.driveFileId, 0, Math.max(VLX2_HEADER_SIZE, 40) - 1, signal);
    const { chunkSize, chunkCount, plainSize, fileTag, headerSize, legacyLayout } = parseVlx2Header(headerBytes);
    const parts = writableStream ? null : [];
    let offset = headerSize || VLX2_HEADER_SIZE;
    let loadedPlain = 0;
    const startedAt = Date.now();

    for (let i = 0; i < chunkCount; i++) {
      if (signal?.aborted) throw new DOMException("Abgebrochen", "AbortError");
      const isLast = i === chunkCount - 1;
      const expectedPlainLen = isLast ? Math.max(0, plainSize - i * chunkSize) : chunkSize;
      const encLen = expectedPlainLen + VLX2_BLOCK_OVERHEAD;
      const encBlock = await fetchDriveRangeBytes(att.driveFileId, offset, offset + encLen - 1, signal);
      offset += encLen;

      const plainBlock = await decryptVlx2Block(state.masterKey, encBlock, i, isLast, fileTag, Boolean(legacyLayout));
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

      if (onProgress) {
        onProgress({ pct, loadedBytes: loadedPlain, totalBytes: plainSize, speed, eta });
      } else {
        const loadTxt = document.getElementById("viewer-loading-text");
        const progBar = document.getElementById("viewer-progress-bar");
        const loadMeta = document.getElementById("viewer-loading-meta");
        if (loadTxt) loadTxt.textContent = `${progressPrefix} (${pct}%)...`;
        if (progBar) progBar.style.width = `${pct}%`;
        if (loadMeta) {
          loadMeta.textContent = `${formatBytes(loadedPlain)} / ${formatBytes(plainSize)} · ${formatBytes(speed)}/s${Number.isFinite(eta) && eta > 0 ? ` · ${formatEta(eta)}` : ""}`;
        }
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

export async function decryptAttachmentToBlob(att, signal, progressPrefix = "Lade & entschlüssle", onProgress = null) {
  if (isDriveAttachment(att)) {
    // Magic-Header prüfen: unterstützt VLX2 (36B + 40B Legacy) & VLX1 nahtlos
    const headBytes = await fetchDriveRangeBytes(att.driveFileId, 0, 39, signal);
    const isVlx2Magic = headBytes.length >= 36
      && headBytes[0] === 0x56 && headBytes[1] === 0x4c
      && headBytes[2] === 0x58 && headBytes[3] === 0x32;
    if (isVlx2Magic) {
      return loadVlx2DriveBlob(att, signal, null, progressPrefix, onProgress, headBytes);
    }
    // Legacy-VLX1 Fallback (ohne Abhängigkeit von att.encryptedSize)
    const fullBytes = await fetchDriveFullBytes(att.driveFileId, signal);
    const plainBuf = await decryptVlx1Bytes(state.masterKey, fullBytes);
    return new Blob([plainBuf], { type: inferMimeType(att.name, att.type) });
  }

  return downloadEncryptedFileFromFirestore(att, state.masterKey, state.user.uid, signal, ({ pct, loadedBytes, totalBytes, speed }) => {
    if (onProgress) {
      onProgress({ pct, loadedBytes, totalBytes, speed });
    } else {
      const loadTxt = document.getElementById("viewer-loading-text");
      const progBar = document.getElementById("viewer-progress-bar");
      const loadMeta = document.getElementById("viewer-loading-meta");
      if (loadTxt) loadTxt.textContent = `${progressPrefix} (${pct}%)...`;
      if (progBar) progBar.style.width = `${pct}%`;
      if (loadMeta) loadMeta.textContent = `${formatBytes(loadedBytes)} / ${formatBytes(totalBytes)} · ${formatBytes(speed)}/s`;
    }
  });
}

function renderViewerPreview(att, blob, url) {
  const container = document.getElementById("viewer-content");
  const mime = inferMimeType(att.name, att.type).toLowerCase();
  const cat = getAttachmentMediaCategory(att);
  container.innerHTML = "";
  activeViewerImg = null;
  resetViewerZoom();

  if (cat === "image") {
    const imgWrap = document.createElement("div");
    imgWrap.className = "viewer-zoom-frame w-full flex items-center justify-center overflow-hidden select-none";
    const img = document.createElement("img");
    img.src = url;
    img.alt = att.name;
    img.draggable = false;
    img.className = "viewer-zoom-img max-w-full max-h-[64dvh] rounded-2xl object-contain shadow-2xl cursor-zoom-in";
    imgWrap.appendChild(img);
    container.appendChild(imgWrap);
    activeViewerImg = img;
    setViewerZoomControlsVisible(true);

    // Doppelklick (Desktop) -> 1x <-> 2.2x
    img.addEventListener("dblclick", (e) => {
      e.preventDefault();
      setViewerZoom(state.viewerZoom > 1.1 ? 1 : 2.2);
    });
  } else if (cat === "audio") {
    setViewerZoomControlsVisible(false);
    const box = document.createElement("div");
    box.className = "w-full max-w-md rounded-2xl bg-white/[0.04] border border-violet-400/20 p-6 text-center space-y-4 my-4";
    box.innerHTML = `
      <div class="w-14 h-14 rounded-2xl bg-violet-500/15 border border-violet-400/25 flex items-center justify-center mx-auto text-violet-300">
        ${getAttachmentIcon(att.type, att.name)}
      </div>
      <div class="min-w-0">
        <div class="text-sm font-semibold text-white truncate">${escapeHtml(att.name)}</div>
        <div class="text-[11px] font-mono text-zinc-400 mt-0.5">${formatBytes(att.size)} · Lokal entschlüsselte Sprachnotiz / Audio</div>
      </div>
    `;
    const audio = document.createElement("audio");
    audio.src = url;
    audio.controls = true;
    audio.playsInline = true;
    audio.className = "w-full";
    box.appendChild(audio);
    container.appendChild(box);
  } else if (cat === "video") {
    setViewerZoomControlsVisible(false);
    const video = document.createElement("video");
    video.src = url;
    video.controls = true;
    video.playsInline = true;
    video.className = "w-full max-w-full max-h-[62dvh] rounded-2xl bg-black shadow-2xl";
    container.appendChild(video);
  } else if (cat === "pdf") {
    setViewerZoomControlsVisible(false);
    const frame = document.createElement("iframe");
    frame.src = url;
    frame.title = att.name;
    frame.className = "w-full h-[65dvh] rounded-2xl bg-white";
    container.appendChild(frame);
  } else if (mime.startsWith("text/") && blob.size <= 2 * 1024 * 1024) {
    setViewerZoomControlsVisible(false);
    const pre = document.createElement("pre");
    pre.className = "w-full max-h-[60dvh] overflow-auto rounded-2xl bg-black/50 border border-white/10 p-4 text-xs font-mono text-zinc-200 whitespace-pre-wrap break-words";
    blob.text().then((txt) => { pre.textContent = txt; });
    container.appendChild(pre);
  } else {
    setViewerZoomControlsVisible(false);
    const box = document.createElement("div");
    box.className = "text-center py-10 space-y-2";
    box.innerHTML = `<div class="w-12 h-12 rounded-2xl bg-white/[0.06] border border-white/10 flex items-center justify-center mx-auto text-emerald-300">${getAttachmentIcon(att.type, att.name)}</div>
      <div class="text-sm font-medium text-white">Keine direkte Vorschau verfügbar</div>
      <div class="text-xs text-zinc-400">Tippe unten auf „Herunterladen“, um die Datei entschlüsselt zu speichern.</div>`;
    container.appendChild(box);
  }
}

async function loadAndRenderAttachment(att, forceRam = false) {
  const mySeq = ++viewerLoadSeq;
  if (state.viewerAbortController) {
    try { state.viewerAbortController.abort(); } catch {}
    state.viewerAbortController = null;
  }

  state.viewerPendingDirectDownload = false;
  setViewerState("loading");
  document.getElementById("viewer-connect-drive-btn").classList.add("hidden");
  document.getElementById("viewer-loading-text").textContent = "Lade & entschlüssle Datei...";
  document.getElementById("viewer-progress-bar").style.width = "0%";
  document.getElementById("viewer-loading-meta").textContent = "";

  if (isDriveAttachment(att) && !isDriveConnected()) {
    document.getElementById("viewer-error-text").textContent = "Deine Google-Drive-Sitzung ist abgelaufen oder noch nicht verbunden.";
    document.getElementById("viewer-connect-drive-btn").classList.remove("hidden");
    setViewerState("error");
    return;
  }

  if (!forceRam && isDriveAttachment(att) && att.size > LARGE_FILE_STREAM_THRESHOLD) {
    const hasPicker = typeof window.showSaveFilePicker === "function";
    document.getElementById("viewer-stream-save-btn").classList.toggle("hidden", !hasPicker);
    document.getElementById("viewer-large-desc").textContent = hasPicker
      ? `Diese Datei ist ${formatBytes(att.size)} groß. Um deinen Arbeitsspeicher zu schonen, wird sie Block für Block entschlüsselt und direkt auf deine Festplatte gespeichert.`
      : `Diese Datei ist ${formatBytes(att.size)} groß. Dein aktueller Browser unterstützt kein Direkt-Festplatten-Streaming – auf PC (Edge/Chrome) geht das am stabilsten.`;
    setViewerState("large");
    return;
  }

  const controller = new AbortController();
  state.viewerAbortController = controller;
  const signal = controller.signal;
  state.activeTransfers++;

  try {
    const blob = await decryptAttachmentToBlob(att, signal, "Lade & entschlüssle");
    if (mySeq !== viewerLoadSeq) return;
    revokeViewerObjectUrl();
    state.viewerObjectUrl = URL.createObjectURL(blob);
    renderViewerPreview(att, blob, state.viewerObjectUrl);
    setViewerState("content");
    // Falls ältere Bild-/Videodatei noch kein Mini-Vorschaubild hat, automatisch nachrüsten
    backfillAttachmentThumbnail(att, blob);
  } catch (err) {
    if (mySeq !== viewerLoadSeq) return;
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
    if (state.viewerAbortController === controller) {
      state.viewerAbortController = null;
    }
  }
}

function updateViewerHeader(att) {
  document.getElementById("viewer-title").textContent = att.name;
  const storeLabel = isDriveAttachment(att) ? "Google Drive" : "Firebase";
  const fmtLabel = att.format ? ` · ${att.format}` : "";
  document.getElementById("viewer-meta").textContent = `${storeLabel} · ${formatBytes(att.size)}${fmtLabel} · ${inferMimeType(att.name, att.type)}`;
  updateViewerNavUI();
}

export function navigateViewer(delta) {
  if (!Array.isArray(state.viewerList) || state.viewerList.length <= 1) return;
  const len = state.viewerList.length;
  const nextIdx = (state.viewerIndex + delta + len) % len;
  state.viewerIndex = nextIdx;
  const item = state.viewerList[nextIdx];
  if (!item?.att) return;
  state.viewerAttachment = item.att;
  state.viewerEntryCategory = item.category || "Sonstiges";
  updateViewerHeader(item.att);
  loadAndRenderAttachment(item.att, false);
}

export async function downloadAttachmentDirect(att, category = "Sonstiges") {
  state.viewerAttachment = att;
  state.viewerEntryCategory = category;
  state.viewerList = [];
  state.viewerIndex = -1;
  state.viewerPendingDirectDownload = true;
  updateViewerNavUI();

  document.getElementById("viewer-title").textContent = att.name;
  const storeLabel = isDriveAttachment(att) ? "Google Drive" : "Firebase";
  const fmtLabel = att.format ? ` · ${att.format}` : "";
  document.getElementById("viewer-meta").textContent = `Direkt-Download · ${storeLabel} · ${formatBytes(att.size)}${fmtLabel}`;
  document.getElementById("viewer-connect-drive-btn").classList.add("hidden");
  document.getElementById("viewer-progress-bar").style.width = "0%";
  document.getElementById("viewer-loading-meta").textContent = "";
  document.getElementById("viewer-modal").classList.remove("hidden");

  if (isDriveAttachment(att) && !isDriveConnected()) {
    document.getElementById("viewer-error-text").textContent = "Verbinde Google Drive, um den Direkt-Download sofort zu starten.";
    document.getElementById("viewer-connect-drive-btn").classList.remove("hidden");
    setViewerState("error");
    return;
  }

  // Große VLX2-Dateien direkt auf die Festplatte streamen (RAM-schonend)
  if (isDriveAttachment(att) && att.format === "VLX2" && att.size > LARGE_FILE_STREAM_THRESHOLD) {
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

export function openFileViewer(att, category = "Sonstiges", contextList = null) {
  let list = Array.isArray(contextList) && contextList.length > 0 ? contextList : null;
  if (!list) {
    // Automatisch alle Anhänge des zugehörigen Eintrags als Galerie-Kontext nutzen
    const ownerEntry = state.entries.find((e) => (e.attachments || []).some((a) => a.id === att.id));
    if (ownerEntry && (ownerEntry.attachments || []).length > 1) {
      const folder = getDriveFolderForChannel(ownerEntry.channelId);
      list = ownerEntry.attachments.map((a) => ({ att: a, category: folder }));
    } else {
      list = [{ att, category }];
    }
  }
  const idx = list.findIndex((item) => item.att?.id === att.id);
  state.viewerList = list;
  state.viewerIndex = idx >= 0 ? idx : 0;
  state.viewerAttachment = att;
  state.viewerEntryCategory = category;

  updateViewerHeader(att);
  document.getElementById("viewer-modal").classList.remove("hidden");
  loadAndRenderAttachment(att, false);
}

function bindViewerGestures() {
  const stage = document.getElementById("viewer-stage");
  if (!stage) return;

  // Touch: Swipe (Zoom=1), 1-Finger Pan (Zoom>1), 2-Finger Pinch-Zoom & Doppel-Tap
  let touchStartX = 0;
  let touchStartY = 0;
  let panStartX = 0;
  let panStartY = 0;
  let pinchStartDist = 0;
  let pinchStartZoom = 1;
  let lastTapAt = 0;
  let isSwiping = false;

  const getTouchDist = (t1, t2) => Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

  stage.addEventListener("touchstart", (e) => {
    if (e.target.closest("button, video, audio, iframe")) return;
    if (e.touches.length === 2 && activeViewerImg) {
      pinchStartDist = getTouchDist(e.touches[0], e.touches[1]);
      pinchStartZoom = state.viewerZoom;
      isSwiping = false;
      return;
    }
    if (e.touches.length === 1) {
      touchStartX = e.touches[0].clientX;
      touchStartY = e.touches[0].clientY;
      panStartX = state.viewerPanX;
      panStartY = state.viewerPanY;
      isSwiping = state.viewerZoom <= 1.02;

      // Doppel-Tap-Zoom auf Bildern
      if (activeViewerImg) {
        const now = Date.now();
        if (now - lastTapAt < 280) {
          lastTapAt = 0;
          setViewerZoom(state.viewerZoom > 1.1 ? 1 : 2.2);
          return;
        }
        lastTapAt = now;
      }
    }
  }, { passive: true });

  stage.addEventListener("touchmove", (e) => {
    if (e.touches.length === 2 && activeViewerImg && pinchStartDist > 0) {
      e.preventDefault();
      const dist = getTouchDist(e.touches[0], e.touches[1]);
      setViewerZoom(pinchStartZoom * (dist / pinchStartDist));
      return;
    }
    if (e.touches.length === 1 && activeViewerImg && state.viewerZoom > 1.02) {
      e.preventDefault();
      const dx = e.touches[0].clientX - touchStartX;
      const dy = e.touches[0].clientY - touchStartY;
      state.viewerPanX = panStartX + dx;
      state.viewerPanY = panStartY + dy;
      applyViewerZoomTransform();
    }
  }, { passive: false });

  stage.addEventListener("touchend", (e) => {
    if (e.touches.length < 2) pinchStartDist = 0;
    if (isSwiping && e.changedTouches.length === 1 && state.viewerZoom <= 1.02 && state.viewerList.length > 1) {
      const dx = e.changedTouches[0].clientX - touchStartX;
      const dy = e.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.35) {
        navigateViewer(dx < 0 ? 1 : -1);
      }
    }
    isSwiping = false;
  }, { passive: true });

  // Maus-Drag-Pan bei Zoom > 1 + Mausrad-Zoom (Strg+Scroll oder direkt auf Bild)
  let mouseDragging = false;
  let mStartX = 0;
  let mStartY = 0;
  let mPanX = 0;
  let mPanY = 0;

  stage.addEventListener("mousedown", (e) => {
    if (!activeViewerImg || state.viewerZoom <= 1.02 || e.button !== 0) return;
    if (e.target.closest("button")) return;
    mouseDragging = true;
    mStartX = e.clientX;
    mStartY = e.clientY;
    mPanX = state.viewerPanX;
    mPanY = state.viewerPanY;
    activeViewerImg.classList.add("cursor-grabbing");
  });

  window.addEventListener("mousemove", (e) => {
    if (!mouseDragging || !activeViewerImg) return;
    state.viewerPanX = mPanX + (e.clientX - mStartX);
    state.viewerPanY = mPanY + (e.clientY - mStartY);
    applyViewerZoomTransform();
  });

  window.addEventListener("mouseup", () => {
    if (mouseDragging && activeViewerImg) {
      activeViewerImg.classList.remove("cursor-grabbing");
    }
    mouseDragging = false;
  });

  stage.addEventListener("wheel", (e) => {
    if (!activeViewerImg) return;
    if (!e.ctrlKey && state.viewerZoom <= 1.02) return;
    e.preventDefault();
    const step = e.deltaY < 0 ? 0.25 : -0.25;
    setViewerZoom(state.viewerZoom + step);
  }, { passive: false });
}

export function initViewer(callbacks = {}) {
  Object.assign(hooks, callbacks);
  bindViewerGestures();

  document.getElementById("close-viewer-modal")?.addEventListener("click", closeFileViewer);
  document.getElementById("viewer-prev-btn")?.addEventListener("click", () => navigateViewer(-1));
  document.getElementById("viewer-next-btn")?.addEventListener("click", () => navigateViewer(1));
  document.getElementById("viewer-zoom-in-btn")?.addEventListener("click", () => setViewerZoom(state.viewerZoom + 0.5));
  document.getElementById("viewer-zoom-out-btn")?.addEventListener("click", () => setViewerZoom(state.viewerZoom - 0.5));
  document.getElementById("viewer-zoom-reset-btn")?.addEventListener("click", resetViewerZoom);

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

  // Tastatur-Navigation & Zoom im Viewer
  document.addEventListener("keydown", (e) => {
    const modal = document.getElementById("viewer-modal");
    if (!modal || modal.classList.contains("hidden")) return;
    if (e.target && ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName)) return;

    if (e.key === "ArrowLeft" && state.viewerList.length > 1) {
      e.preventDefault();
      navigateViewer(-1);
    } else if (e.key === "ArrowRight" && state.viewerList.length > 1) {
      e.preventDefault();
      navigateViewer(1);
    } else if ((e.key === "+" || e.key === "=") && activeViewerImg) {
      e.preventDefault();
      setViewerZoom(state.viewerZoom + 0.5);
    } else if (e.key === "-" && activeViewerImg) {
      e.preventDefault();
      setViewerZoom(state.viewerZoom - 0.5);
    } else if (e.key === "0" && activeViewerImg) {
      e.preventDefault();
      resetViewerZoom();
    }
  });
}
