// =========================================================================
// LAZY CLIENT-SIDE DATEI-VORSCHAU-ENGINE (Bilder, Videos, PDFs, Audio, Text)
// Lädt fehlende visuelle Vorschauen automatisch per IntersectionObserver
// lokal im RAM nach (Zero-Knowledge, max. 2 parallel, bei Lock abgebrochen).
// =========================================================================

import { MAX_TOTAL_INLINE_THUMB_BYTES } from "../config.js";
import {
  state,
  isDriveAttachment,
  inferMimeType,
  getAttachmentMediaCategory,
  getTotalInlineThumbBytes,
  generateThumbnailDataUrl,
  escapeHtml
} from "../state.js";
import { generateRichAttachmentPreview } from "../media.js";
import { isDriveConnected } from "../drive.js";
import { persistVault } from "../firebase.js";
import { decryptAttachmentToBlob } from "./viewer.js";

const MAX_AUTO_PREVIEW_DRIVE_BYTES = 20 * 1024 * 1024; // Drive-Auto-Preview nur bis 20 MB (schont Bandbreite!)
const MAX_CONCURRENT_PREVIEWS = 2;

let previewObserver = null;
let previewQueue = [];
let activeWorkers = 0;
let previewSessionAbort = null;
let persistDebounceTimer = null;

function schedulePreviewPersist() {
  if (persistDebounceTimer) clearTimeout(persistDebounceTimer);
  persistDebounceTimer = setTimeout(() => {
    persistDebounceTimer = null;
    if (state.isUnlocked && !state.isSavingEntry && !state.isSendingChat) {
      persistVault().catch(() => {});
    }
  }, 1600);
}

export function stopPreviewHydration() {
  if (previewObserver) {
    try { previewObserver.disconnect(); } catch {}
    previewObserver = null;
  }
  if (previewSessionAbort) {
    try { previewSessionAbort.abort(); } catch {}
    previewSessionAbort = null;
  }
  if (persistDebounceTimer) {
    clearTimeout(persistDebounceTimer);
    persistDebounceTimer = null;
  }
  previewQueue = [];
  activeWorkers = 0;
}

function getPreviewData(att) {
  const cached = state.previewCache?.get(att.id);
  return {
    thumb: att.thumb || cached?.thumb || null,
    waveform: att.waveform || cached?.waveform || null,
    textPreview: att.textPreview || cached?.textPreview || null
  };
}

function applyHydratedPreviewToDom(attId, data, att) {
  const slots = document.querySelectorAll(`[data-preview-slot="${CSS.escape(attId)}"]`);
  if (slots.length === 0) return;

  const cat = getAttachmentMediaCategory(att);
  const isVideo = cat === "video";
  const isPdf = cat === "pdf";

  slots.forEach((slot) => {
    if (data.thumb) {
      slot.classList.remove("att-preview-loading");
      const fitCls = isPdf ? "object-cover object-top bg-white" : "object-cover";
      slot.innerHTML = `<img src="${data.thumb}" alt="" loading="lazy" decoding="async" class="att-preview-visual w-full h-full ${fitCls} animate-preview-in" />
        ${isVideo ? `<span class="absolute inset-0 bg-black/25 flex items-center justify-center"><span class="w-9 h-9 rounded-full bg-black/70 border border-white/25 flex items-center justify-center shadow-lg"><svg class="w-3.5 h-3.5 text-white translate-x-0.5" viewBox="0 0 24 24" fill="currentColor"><path d="M7.5 5.4a1.2 1.2 0 0 1 1.82-1.03l10.2 6.6a1.2 1.2 0 0 1 0 2.06l-10.2 6.6A1.2 1.2 0 0 1 7.5 18.6V5.4Z"/></svg></span></span>` : ""}
        ${isPdf ? `<span class="absolute bottom-1.5 right-1.5 text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-rose-500/85 text-white shadow">PDF</span>` : ""}`;
    } else if (Array.isArray(data.waveform) && data.waveform.length > 0) {
      slot.classList.remove("att-preview-loading");
      slot.innerHTML = `<div class="att-preview-visual att-waveform w-full h-full flex items-center justify-center gap-[3px] px-3 py-2 bg-gradient-to-br from-violet-500/12 via-black/30 to-cyan-500/10 animate-preview-in">
        ${data.waveform.map((h) => `<span class="w-[3px] rounded-full bg-gradient-to-t from-violet-400/75 to-emerald-300/90" style="height:${Math.max(16, Math.min(92, h))}%"></span>`).join("")}
      </div>`;
    } else if (data.textPreview) {
      slot.classList.remove("att-preview-loading");
      slot.innerHTML = `<div class="att-preview-visual att-text-snippet w-full h-full p-2.5 bg-[#0c1015] text-[9px] leading-relaxed font-mono text-zinc-300/90 overflow-hidden whitespace-pre-wrap break-words text-left animate-preview-in">${escapeHtml(data.textPreview)}</div>`;
    }
  });
}

async function processNextPreviewTask() {
  if (!state.isUnlocked || activeWorkers >= MAX_CONCURRENT_PREVIEWS || previewQueue.length === 0) return;

  const task = previewQueue.shift();
  if (!task || !state.isUnlocked) return;

  const { entry, att } = task;
  if (state.thumbBackfillInFlight.has(att.id)) {
    processNextPreviewTask();
    return;
  }

  activeWorkers++;
  state.thumbBackfillInFlight.add(att.id);

  try {
    const signal = previewSessionAbort?.signal || null;
    const blob = await decryptAttachmentToBlob(att, signal, "Vorschau", () => {});
    if (!state.isUnlocked || signal?.aborted) return;

    const mime = inferMimeType(att.name, att.type).toLowerCase();
    const cat = getAttachmentMediaCategory(att);
    let previewData = null;

    if (cat === "image" || cat === "video") {
      const thumb = await generateThumbnailDataUrl(blob, mime);
      if (thumb) previewData = { thumb };
    } else {
      previewData = await generateRichAttachmentPreview(blob, mime, att.name);
    }

    if (previewData && state.isUnlocked) {
      state.previewCache.set(att.id, previewData);
      applyHydratedPreviewToDom(att.id, previewData, att);

      // Kompakt im verschlüsselten Tresor mitcachen, solange im Thumbnail-Budget
      const scopeChId = state.vaultSchemaVersion === 2 ? entry.channelId : null;
      const targetAtt = (entry.attachments || []).find((a) => a.id === att.id);
      if (targetAtt) {
        let changed = false;
        if (previewData.thumb && !targetAtt.thumb && (getTotalInlineThumbBytes(scopeChId) + previewData.thumb.length) < MAX_TOTAL_INLINE_THUMB_BYTES) {
          targetAtt.thumb = previewData.thumb;
          changed = true;
        }
        if (previewData.waveform && !targetAtt.waveform) {
          targetAtt.waveform = previewData.waveform;
          changed = true;
        }
        if (previewData.textPreview && !targetAtt.textPreview) {
          targetAtt.textPreview = previewData.textPreview;
          changed = true;
        }
        if (changed) schedulePreviewPersist();
      }
    }
  } catch {
    // Stumm überspringen – Fallback-Vorschau bleibt sauber stehen
  } finally {
    state.thumbBackfillInFlight.delete(att.id);
    activeWorkers = Math.max(0, activeWorkers - 1);
    processNextPreviewTask();
  }
}

export function canAutoHydrateAttachment(att) {
  if (!att?.id || !state.isUnlocked) return false;
  const existing = getPreviewData(att);
  if (existing.thumb || existing.waveform || existing.textPreview) return false;

  const cat = getAttachmentMediaCategory(att);
  const mime = inferMimeType(att.name, att.type).toLowerCase();
  const isText = mime.startsWith("text/") || /\.(txt|md|log|csv|json|xml|html|css|js)$/.test(String(att.name || "").toLowerCase());
  if (!["image", "video", "pdf", "audio"].includes(cat) && !isText) return false;

  if (isDriveAttachment(att)) {
    if (!isDriveConnected()) return false;
    if ((Number(att.size) || 0) > MAX_AUTO_PREVIEW_DRIVE_BYTES) return false;
  }
  return true;
}

export function observeVisiblePreviewSlots(rootEl) {
  if (!rootEl || !state.isUnlocked) return;
  const slots = rootEl.querySelectorAll("[data-preview-slot][data-preview-hydrate='1']");
  if (slots.length === 0) return;

  if (!previewSessionAbort || previewSessionAbort.signal.aborted) {
    previewSessionAbort = new AbortController();
  }

  const enqueueSlot = (slot) => {
    const entryId = slot.dataset.previewEntry;
    const attId = slot.dataset.previewSlot;
    if (!entryId || !attId) return;
    const entry = state.entries.find((e) => e.id === entryId);
    const att = (entry?.attachments || []).find((a) => a.id === attId);
    if (!att || !canAutoHydrateAttachment(att)) return;
    if (previewQueue.some((q) => q.att.id === att.id)) return;
    slot.dataset.previewHydrate = "0";
    previewQueue.push({ entry, att });
    processNextPreviewTask();
  };

  if (typeof IntersectionObserver !== "function") {
    slots.forEach(enqueueSlot);
    return;
  }

  if (previewObserver) {
    try { previewObserver.disconnect(); } catch {}
  }

  previewObserver = new IntersectionObserver(
    (entries) => {
      for (const ioEntry of entries) {
        if (ioEntry.isIntersecting) {
          previewObserver?.unobserve(ioEntry.target);
          enqueueSlot(ioEntry.target);
        }
      }
    },
    { rootMargin: "140px 0px" }
  );

  slots.forEach((slot) => previewObserver.observe(slot));
}
