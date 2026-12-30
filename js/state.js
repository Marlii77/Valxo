// =========================================================================
// ZENTRALER APP-STATE, STORAGE-HELFER, CHANNEL- & FORMATIERUNGS-UTILS
// =========================================================================

import { DEFAULT_CHANNELS, ICONS } from "./config.js";

export const state = {
  user: null,
  remoteBlob: null,
  masterKey: null,
  isSetupMode: false,
  isUnlocked: false,
  entries: [],
  channels: DEFAULT_CHANNELS.map((c) => ({ ...c })),
  settings: { autoLockMinutes: 5 },
  activeChannelId: "all",   // "all" (Übersicht) oder konkrete Channel-ID
  viewMode: "cards",        // "chat" | "cards" | "gallery"
  onlyPinnedInChat: false,
  searchQuery: "",
  lastActivityAt: Date.now(),
  lastSyncAt: null,
  lastSyncState: "online",  // online | syncing | pending | error | offline
  pendingSync: false,
  unsubscribeSnapshot: null,
  autoLockInterval: null,
  activeTransfers: 0,
  isSavingEntry: false,

  // Editor-Entwürfe (werden beim Sperren/Schließen geleert)
  draftFields: [],
  draftAttachments: [], // Bestehende { ...meta, isNew:false } und neue { id, file, name, type, size, target, isNew:true }
  removedAttachments: [],
  uploadAbortController: null,

  // Chat-Composer-Entwürfe
  chatDraftAttachments: [],
  chatSecretOpen: false,
  isSendingChat: false,
  chatAbortController: null,

  // Viewer-Status
  viewerAttachment: null,
  viewerObjectUrl: null,
  viewerAbortController: null,
  viewerEntryCategory: "Sonstiges",
  viewerPendingDirectDownload: false,
  thumbBackfillInFlight: new Set(),

  // Google Drive OAuth & Ordner-Cache (nur im Arbeitsspeicher)
  driveAccessToken: null,
  driveExpiresAt: 0,
  driveAccountEmail: "",
  driveQuota: null,
  driveRootFolderId: null,
  driveFolderCache: {}, // { folderName: folderId }
  driveFolderPromise: null,
  tokenClient: null,

  // Confirm-Promise-Guard
  confirmResolve: null
};

// =========================================================================
// SICHERE LOCALSTORAGE-HELFER (falls Speicher blockiert / Private Mode)
// =========================================================================
export function safeStorageGet(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}

export function safeStorageSet(key, value) {
  try { localStorage.setItem(key, value); return true; } catch { return false; }
}

export function safeStorageRemove(key) {
  try { localStorage.removeItem(key); } catch {}
}

export function getCacheKey(uid) { return `valxo_cache_${uid}`; }
export function getPendingKey(uid) { return `valxo_pending_${uid}`; }

// =========================================================================
// CHANNEL-HELFER & SPOILER-FORMATIERER
// =========================================================================
export function getChannelById(id) {
  return state.channels.find((c) => c.id === id) || null;
}

export function getActiveChannel() {
  return state.activeChannelId === "all" ? null : getChannelById(state.activeChannelId);
}

export function resolveChannelForEntry(entry) {
  if (entry?.channelId) {
    const direct = getChannelById(entry.channelId);
    if (direct) return direct;
  }
  if (entry?.category) {
    const byLegacy = state.channels.find((c) => c.legacyCategory === entry.category);
    if (byLegacy) return byLegacy;
    const byName = state.channels.find((c) => c.name.toLowerCase() === String(entry.category).toLowerCase());
    if (byName) return byName;
  }
  return state.channels[0] || DEFAULT_CHANNELS[0];
}

export function getDriveFolderForChannel(channelOrId) {
  const ch = typeof channelOrId === "string" ? getChannelById(channelOrId) : channelOrId;
  if (ch) return normalizeDriveFolderName(ch.legacyCategory || ch.name);
  return "Allgemein";
}

export function getChannelIcon(channel) {
  if (!channel) return ICONS["Alle"];
  if (channel.legacyCategory && ICONS[channel.legacyCategory]) return ICONS[channel.legacyCategory];
  if (channel.defaultView === "gallery") return ICONS.galleryIcon;
  return ICONS.hash;
}

export function formatChatTextWithSpoilers(rawText) {
  const safe = escapeHtml(String(rawText || "").trim());
  return safe.replace(/\|\|(.+?)\|\|/g, '<span class="chat-spoiler" role="button" tabindex="0" title="Klicken zum Aufdecken">$1</span>');
}

export function formatChatTimestamp(ts) {
  if (!ts) return "";
  try {
    const d = new Date(ts);
    const now = new Date();
    const sameDay = d.toDateString() === now.toDateString();
    const timeStr = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    if (sameDay) return `Heute, ${timeStr}`;
    return `${d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" })} · ${timeStr}`;
  } catch {
    return "";
  }
}

// =========================================================================
// ALLGEMEINE HELFER
// =========================================================================
export function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function generateId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") {
    return window.crypto.randomUUID();
  }
  return `id_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

export function formatBytes(bytes) {
  const b = Number(bytes) || 0;
  if (b <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const exp = Math.min(Math.floor(Math.log(b) / Math.log(1024)), units.length - 1);
  const val = b / Math.pow(1024, exp);
  return `${val >= 100 || exp === 0 ? val.toFixed(0) : val.toFixed(val >= 10 ? 1 : 2)} ${units[exp]}`;
}

export function formatEta(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return "";
  const s = Math.round(seconds);
  if (s < 60) return `~${s} Sek.`;
  const m = Math.floor(s / 60);
  const remS = s % 60;
  if (m < 60) return `~${m} Min.${remS ? ` ${remS} s` : ""}`;
  const h = Math.floor(m / 60);
  return `~${h} Std. ${m % 60} Min.`;
}

export function formatTime(ts) {
  if (!ts) return "Gerade eben";
  try {
    return new Date(ts).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function toTimestamp(val) {
  if (typeof val === "number" && Number.isFinite(val)) return val;
  if (typeof val === "string") {
    const parsed = Date.parse(val);
    if (Number.isFinite(parsed)) return parsed;
  }
  return 0;
}

export function normalizeDriveFolderName(category) {
  return String(category || "Sonstiges")
    .replace(/[\/\\]+/g, "-")
    .replace(/\s+/g, " ")
    .trim() || "Sonstiges";
}

export function inferMimeType(name = "", fallback = "") {
  if (fallback && fallback !== "application/octet-stream") return fallback;
  const n = name.toLowerCase();
  if (n.endsWith(".pdf")) return "application/pdf";
  if (n.endsWith(".png")) return "image/png";
  if (/\.(jpe?g)$/.test(n)) return "image/jpeg";
  if (n.endsWith(".webp")) return "image/webp";
  if (n.endsWith(".gif")) return "image/gif";
  if (n.endsWith(".svg")) return "image/svg+xml";
  if (n.endsWith(".mp4") || n.endsWith(".m4v")) return "video/mp4";
  if (n.endsWith(".webm")) return "video/webm";
  if (n.endsWith(".mov")) return "video/quicktime";
  if (n.endsWith(".mp3")) return "audio/mpeg";
  if (n.endsWith(".wav")) return "audio/wav";
  if (n.endsWith(".m4a")) return "audio/mp4";
  if (/\.(txt|md|log|csv|json|xml|html|css|js)$/.test(n)) return "text/plain";
  return fallback || "application/octet-stream";
}

export function getAttachmentIcon(mime = "", name = "") {
  const m = (mime || "").toLowerCase();
  const n = (name || "").toLowerCase();
  if (m.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|heic|svg)$/.test(n)) return ICONS.fileImage;
  if (m.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/.test(n)) return ICONS.fileVideo;
  if (m === "application/pdf" || n.endsWith(".pdf")) return ICONS.filePdf;
  return ICONS.fileGeneric;
}

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function withTimeout(promise, ms, errorMessage = "Zeitüberschreitung") {
  let timerId = null;
  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => reject(new Error(errorMessage)), ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timerId) clearTimeout(timerId);
  });
}

// =========================================================================
// MINI-VORSCHAUBILDER & DOWNLOAD-HELFER
// =========================================================================
export function getTotalInlineThumbBytes() {
  let total = 0;
  for (const entry of state.entries) {
    for (const att of entry.attachments || []) {
      if (typeof att.thumb === "string") total += att.thumb.length;
    }
  }
  return total;
}

export function renderAttachmentThumbHtml(att) {
  const mime = inferMimeType(att.name, att.type).toLowerCase();
  const isVideo = mime.startsWith("video/");
  const isPdf = mime === "application/pdf";

  if (att.thumb && typeof att.thumb === "string" && att.thumb.startsWith("data:image/")) {
    return `<div class="thumb-frame">
      <img src="${att.thumb}" alt="" loading="lazy" decoding="async" />
      ${isVideo ? `<span class="absolute inset-0 bg-black/35 flex items-center justify-center">${ICONS.playTiny}</span>` : ""}
    </div>`;
  }

  const tintClass = isPdf
    ? "text-rose-300 bg-rose-500/10 border-rose-400/20"
    : isVideo
      ? "text-cyan-300 bg-cyan-500/10 border-cyan-400/20"
      : "text-emerald-300 bg-emerald-500/10 border-emerald-400/20";

  return `<div class="thumb-frame ${tintClass}">${getAttachmentIcon(att.type, att.name)}</div>`;
}

export function drawCroppedThumb(source, srcW, srcH, size = 96) {
  if (!srcW || !srcH) return null;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#0e1216";
  ctx.fillRect(0, 0, size, size);

  const minSide = Math.min(srcW, srcH);
  const sx = (srcW - minSide) / 2;
  const sy = (srcH - minSide) / 2;
  ctx.drawImage(source, sx, sy, minSide, minSide, 0, 0, size, size);

  // WebP bevorzugen (kleiner), sonst JPEG-Fallback (z. B. älteres Safari)
  let out = "";
  try {
    out = canvas.toDataURL("image/webp", 0.66);
  } catch {
    out = "";
  }
  if (!out.startsWith("data:image/webp")) {
    try {
      out = canvas.toDataURL("image/jpeg", 0.68);
    } catch {
      return null;
    }
  }
  return out && out.length <= 14000 ? out : null;
}

export async function generateThumbnailDataUrl(fileOrBlob, mimeInput = "") {
  const mime = (mimeInput || fileOrBlob?.type || "").toLowerCase();
  if (!fileOrBlob || (!mime.startsWith("image/") && !mime.startsWith("video/"))) return null;

  const objUrl = URL.createObjectURL(fileOrBlob);
  try {
    if (mime.startsWith("image/")) {
      const img = await withTimeout(
        new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = () => reject(new Error("Bild-Vorschau fehlgeschlagen"));
          el.src = objUrl;
        }),
        4000,
        "Bild-Timeout"
      );
      return drawCroppedThumb(img, img.naturalWidth || img.width, img.naturalHeight || img.height, 96);
    }

    if (mime.startsWith("video/")) {
      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.preload = "metadata";
      video.src = objUrl;

      await withTimeout(
        new Promise((resolve, reject) => {
          video.onloadeddata = () => resolve();
          video.onerror = () => reject(new Error("Video-Vorschau fehlgeschlagen"));
        }),
        4000,
        "Video-Timeout"
      );

      const seekTarget = Number.isFinite(video.duration) && video.duration > 0.4
        ? Math.min(1.0, video.duration * 0.15)
        : 0;

      if (seekTarget > 0) {
        await withTimeout(
          new Promise((resolve) => {
            const done = () => resolve();
            video.onseeked = done;
            video.onerror = done;
            try { video.currentTime = seekTarget; } catch { resolve(); }
          }),
          2500,
          "Seek-Timeout"
        ).catch(() => {});
      }

      return drawCroppedThumb(video, video.videoWidth, video.videoHeight, 96);
    }
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objUrl);
  }
  return null;
}

export function triggerBlobDownload(blob, filename = "valxo-datei") {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
