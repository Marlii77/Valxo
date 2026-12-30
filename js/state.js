// =========================================================================
// ZENTRALER APP-STATE, STORAGE-HELFER, CHANNEL-, TAG-, ABLAUF- & TEXT-UTILS
// =========================================================================

import { DEFAULT_CHANNELS, ICONS, TAG_COLORS, THEMES } from "./config.js";

export const state = {
  user: null,
  remoteBlob: null,
  vaultSchemaVersion: 1,    // 1 = Einzeldokument (data/main), 2 = Pro-Channel-Dokumente (channels/{id})
  channelRevs: {},          // { [channelId]: { rev, count, updatedAt } }
  channelBlobs: {},         // { [channelId]: encryptedChannelDocBlob } (im RAM für v2-Backup & Größenanalyse)
  channelSignatures: {},    // { [channelId]: JSON-Signatur für selektive Channel-Writes }
  pendingChannelIds: new Set(),
  masterKey: null,
  isSetupMode: false,
  isUnlocked: false,
  entries: [],
  channels: DEFAULT_CHANNELS.map((c) => ({ ...c })),
  settings: {
    autoLockMinutes: 5,
    theme: "mint",
    expiryWarnDays: 60,
    stealthAutoBlur: false,
    photoCompression: "original"
  },
  stealthBlur: false,
  activeChannelId: "all",   // "all" (Übersicht), "trash" (Papierkorb) oder konkrete Channel-ID
  viewMode: "cards",        // "chat" | "cards" | "gallery"
  galleryTypeFilter: "all", // "all" | "image" | "video" | "pdf" | "audio"
  sortBy: "newest",         // "newest" | "title-asc" | "size-desc" | "expiry-asc"
  activeTagFilter: "",      // z. B. "steuer" (normalisiert ohne #)
  onlyExpiringFilter: false,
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
  draftTags: [],            // [{ name, color }]
  draftTagColor: "emerald",
  draftAttachments: [],     // Bestehende { ...meta, isNew:false } und neue { id, file, name, type, size, target, isNew:true }
  removedAttachments: [],
  uploadAbortController: null,
  totpInterval: null,
  clipboardInterval: null,
  clipboardClearAt: 0,
  clipboardNeedsFocusWipe: false,

  // Chat-Composer-Entwürfe
  chatDraftAttachments: [],
  chatSecretOpen: false,
  isSendingChat: false,
  chatAbortController: null,

  // Viewer-Status (inkl. Galerie-Navigation & Zoom)
  viewerAttachment: null,
  viewerObjectUrl: null,
  viewerAbortController: null,
  viewerEntryCategory: "Sonstiges",
  viewerPendingDirectDownload: false,
  viewerList: [],
  viewerIndex: -1,
  viewerZoom: 1,
  viewerPanX: 0,
  viewerPanY: 0,
  thumbBackfillInFlight: new Set(),
  inlineAudioUrls: new Map(),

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
// THEME-HELFER (Paket 1.8)
// =========================================================================
export function applyTheme(themeId = "mint") {
  const valid = THEMES.some((t) => t.id === themeId) ? themeId : "mint";
  if (valid === "mint") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", valid);
  }
}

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
export function getChannelCacheKey(uid, chId) { return `valxo_ch_cache_${uid}_${chId}`; }
export function getChannelPendingKey(uid) { return `valxo_ch_pending_${uid}`; }

// =========================================================================
// CHANNEL- & PAPIERKORB-HELFER
// =========================================================================
export function isEntryTrashed(entry) {
  return Boolean(entry && entry.deletedAt);
}

export function getActiveEntries() {
  return state.entries.filter((e) => !isEntryTrashed(e));
}

export function getTrashedEntries() {
  return state.entries.filter((e) => isEntryTrashed(e));
}

export function getEntryAttachmentBytes(entry) {
  return (entry?.attachments || []).reduce((sum, att) => sum + (Number(att.size) || 0), 0);
}

export function getChannelById(id) {
  return state.channels.find((c) => c.id === id) || null;
}

export function getActiveChannel() {
  if (state.activeChannelId === "all" || state.activeChannelId === "trash") return null;
  return getChannelById(state.activeChannelId);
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

// =========================================================================
// TAG-HELFER (Paket 1.2)
// =========================================================================
export function normalizeTagName(raw) {
  return String(raw || "")
    .trim()
    .replace(/^#+/, "")
    .replace(/\s+/g, "-")
    .toLowerCase()
    .slice(0, 24);
}

export function normalizeEntryTags(entry) {
  if (!Array.isArray(entry?.tags)) return [];
  const seen = new Set();
  const out = [];
  for (const item of entry.tags) {
    const rawName = typeof item === "string" ? item : item?.name;
    const name = normalizeTagName(rawName);
    if (!name || seen.has(name)) continue;
    seen.add(name);
    const color = typeof item === "object" && TAG_COLORS[item?.color] ? item.color : "emerald";
    out.push({ name, color });
  }
  return out;
}

export function getAllTagsWithCounts() {
  const map = new Map();
  for (const entry of getActiveEntries()) {
    for (const tag of normalizeEntryTags(entry)) {
      const existing = map.get(tag.name);
      if (existing) {
        existing.count++;
      } else {
        map.set(tag.name, { name: tag.name, color: tag.color, count: 1 });
      }
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "de"));
}

export function renderTagPillHtml(tag, { clickable = true, active = false } = {}) {
  const meta = TAG_COLORS[tag.color] || TAG_COLORS.emerald;
  const cls = active ? meta.active : meta.pill;
  if (clickable) {
    return `<button type="button" data-action="filter-tag" data-tag="${escapeHtml(tag.name)}" class="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full border transition-colors ${cls}"><span>#${escapeHtml(tag.name)}</span></button>`;
  }
  return `<span class="inline-flex items-center gap-1 text-[10px] font-mono px-2 py-0.5 rounded-full border ${cls}"><span>#${escapeHtml(tag.name)}</span></span>`;
}

// =========================================================================
// ABLAUFDATEN-TRACKER (Paket 1.3)
// =========================================================================
export function getExpiryInfo(expiresAt, warnDaysInput = null) {
  if (!expiresAt || typeof expiresAt !== "string") return null;
  const m = expiresAt.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;

  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const target = new Date(year, month, day);
  if (Number.isNaN(target.getTime())) return null;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const daysLeft = Math.round((target.getTime() - today.getTime()) / 86400000);
  const warnDays = Number(warnDaysInput ?? state.settings.expiryWarnDays) || 60;
  const dateLabel = target.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });

  if (daysLeft < 0) {
    const ago = Math.abs(daysLeft);
    return {
      status: "expired",
      isWarning: true,
      daysLeft,
      dateLabel,
      label: ago === 1 ? "Gestern abgelaufen" : `Abgelaufen (${dateLabel})`,
      badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30"
    };
  }
  if (daysLeft === 0) {
    return {
      status: "expired",
      isWarning: true,
      daysLeft: 0,
      dateLabel,
      label: "Läuft heute ab",
      badgeClass: "bg-rose-500/15 text-rose-300 border-rose-500/30"
    };
  }
  if (daysLeft <= 30) {
    return {
      status: "urgent",
      isWarning: true,
      daysLeft,
      dateLabel,
      label: daysLeft === 1 ? "Läuft morgen ab" : `Läuft in ${daysLeft} T. ab`,
      badgeClass: "bg-amber-500/18 text-amber-200 border-amber-400/35"
    };
  }
  if (daysLeft <= warnDays) {
    return {
      status: "soon",
      isWarning: true,
      daysLeft,
      dateLabel,
      label: `Bis ${dateLabel} (${daysLeft} T.)`,
      badgeClass: "bg-amber-400/12 text-amber-300 border-amber-400/25"
    };
  }
  return {
    status: "ok",
    isWarning: false,
    daysLeft,
    dateLabel,
    label: `Bis ${dateLabel}`,
    badgeClass: "bg-white/[0.05] text-zinc-400 border-white/[0.09]"
  };
}

export function getExpiringEntriesCount() {
  let count = 0;
  for (const entry of getActiveEntries()) {
    const info = getExpiryInfo(entry.expiresAt);
    if (info?.isWarning) count++;
  }
  return count;
}

export function renderExpiryBadgeHtml(expiresAt) {
  const info = getExpiryInfo(expiresAt);
  if (!info) return "";
  return `<span class="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded-full border ${info.badgeClass}" title="Ablaufdatum: ${escapeHtml(info.dateLabel)}">${ICONS.calendar}<span>${escapeHtml(info.label)}</span></span>`;
}

// =========================================================================
// RICH TEXT: CHECKLISTEN, SPOILER, LINKS & TELEFONNUMMERN (Paket 1.6)
// =========================================================================
const CHECKLIST_LINE_RE = /^(\s*(?:-\s*)?)\[( |x|X)\](\s+)(.*)$/;

function formatInlineTokens(rawSegment) {
  const safe = escapeHtml(rawSegment);
  const placeholders = [];
  const hold = (html) => {
    const token = `\u0000PH${placeholders.length}\u0000`;
    placeholders.push(html);
    return token;
  };

  // 1. Spoiler schützen (||text||)
  let work = safe.replace(/\|\|(.+?)\|\|/g, (_, inner) =>
    hold(`<span class="chat-spoiler" role="button" tabindex="0" title="Klicken zum Aufdecken">${inner}</span>`)
  );

  // 2. HTTP/HTTPS Links
  work = work.replace(/\bhttps?:\/\/[^\s<>"']+/gi, (match) => {
    const clean = match.replace(/[.,;:!?)]+$/, "");
    const trailing = match.slice(clean.length);
    return hold(`<a href="${clean}" target="_blank" rel="noopener noreferrer" class="rich-link">${clean}</a>`) + trailing;
  });

  // 3. E-Mail-Adressen
  work = work.replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, (email) =>
    hold(`<a href="mailto:${email}" class="rich-link">${email}</a>`)
  );

  // 4. Telefonnummern (z. B. +49 170 1234567, 0170-1234567, 030 / 12345678) – ohne Lookbehind für älteres iOS Safari
  work = work.replace(/(^|[^\w/.+-])(\+?\d[\d\s()/.-]{6,19}\d)(?![\w/])/g, (full, prefix, candidate) => {
    // Datumsformate (DD.MM.YYYY / YYYY-MM-DD) nicht als Telefonnummer verlinken
    if (/^\d{2}\.\d{2}\.\d{4}$/.test(candidate) || /^\d{4}-\d{2}-\d{2}$/.test(candidate)) {
      return full;
    }
    const digits = candidate.replace(/[^\d+]/g, "");
    const digitCount = digits.replace(/\+/g, "").length;
    if (digitCount < 7 || digitCount > 15) return full;
    return `${prefix}${hold(`<a href="tel:${digits}" class="rich-link" title="Anrufen">${candidate}</a>`)}`;
  });

  return work.replace(/\u0000PH(\d+)\u0000/g, (_, idx) => placeholders[Number(idx)] || "");
}

export function formatChatTextWithSpoilers(rawText, entryId = "") {
  const text = String(rawText || "").trim();
  if (!text) return "";

  const lines = text.split(/\r?\n/);
  let checkIdx = 0;
  let hasChecklist = false;
  const out = [];

  for (const line of lines) {
    const m = line.match(CHECKLIST_LINE_RE);
    if (m) {
      hasChecklist = true;
      const checked = m[2].toLowerCase() === "x";
      const labelHtml = formatInlineTokens(m[4]);
      const idx = checkIdx++;
      if (entryId) {
        out.push(`<div class="checklist-row"><button type="button" data-action="toggle-checklist" data-entry="${escapeHtml(entryId)}" data-check-idx="${idx}" aria-pressed="${checked ? "true" : "false"}" title="${checked ? "Als offen markieren" : "Abhaken"}" class="checklist-box ${checked ? "checked" : ""}">${checked ? ICONS.checkTiny : ""}</button><span class="checklist-label flex-1 min-w-0 break-words ${checked ? "checked" : ""}">${labelHtml}</span></div>`);
      } else {
        out.push(`<div class="checklist-row"><span class="checklist-box ${checked ? "checked" : ""}">${checked ? ICONS.checkTiny : ""}</span><span class="checklist-label flex-1 min-w-0 break-words ${checked ? "checked" : ""}">${labelHtml}</span></div>`);
      }
    } else {
      out.push(`<div>${line === "" ? "&nbsp;" : formatInlineTokens(line)}</div>`);
    }
  }

  return hasChecklist ? `<div class="space-y-0.5">${out.join("")}</div>` : formatInlineTokens(text);
}

export function toggleChecklistItemInNote(rawNote, targetCheckIdx) {
  const lines = String(rawNote || "").split(/\r?\n/);
  let checkIdx = 0;
  let changed = false;
  const updated = lines.map((line) => {
    const m = line.match(CHECKLIST_LINE_RE);
    if (!m) return line;
    if (checkIdx === targetCheckIdx) {
      const nextMark = m[2].toLowerCase() === "x" ? " " : "x";
      changed = true;
      checkIdx++;
      return `${m[1]}[${nextMark}]${m[3]}${m[4]}`;
    }
    checkIdx++;
    return line;
  });
  return { note: updated.join("\n"), changed };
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
  if (n.endsWith(".heic") || n.endsWith(".heif")) return "image/heic";
  if (n.endsWith(".mp4") || n.endsWith(".m4v")) return "video/mp4";
  if (n.endsWith(".webm")) return "video/webm";
  if (n.endsWith(".mov")) return "video/quicktime";
  if (n.endsWith(".mp3")) return "audio/mpeg";
  if (n.endsWith(".wav")) return "audio/wav";
  if (n.endsWith(".m4a") || n.endsWith(".aac")) return "audio/mp4";
  if (n.endsWith(".ogg") || n.endsWith(".opus")) return "audio/ogg";
  if (n.endsWith(".weba")) return "audio/webm";
  if (n.endsWith(".flac")) return "audio/flac";
  if (/\.(txt|md|log|csv|json|xml|html|css|js)$/.test(n)) return "text/plain";
  return fallback || "application/octet-stream";
}

export function getAttachmentMediaCategory(att) {
  const mime = inferMimeType(att?.name || "", att?.type || "").toLowerCase();
  const n = String(att?.name || "").toLowerCase();
  if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|heic|heif|svg)$/.test(n)) return "image";
  if (mime.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|opus|weba|aac|flac)$/.test(n) || (mime === "video/webm" && n.includes("sprachnotiz"))) return "audio";
  if (mime.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/.test(n)) return "video";
  if (mime === "application/pdf" || n.endsWith(".pdf")) return "pdf";
  return "other";
}

export function getAttachmentIcon(mime = "", name = "") {
  const m = (mime || "").toLowerCase();
  const n = (name || "").toLowerCase();
  if (m.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|heic|heif|svg)$/.test(n)) return ICONS.fileImage;
  if (m.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|opus|weba|aac|flac)$/.test(n)) return ICONS.fileAudio;
  if (m.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/.test(n)) return ICONS.fileVideo;
  if (m === "application/pdf" || n.endsWith(".pdf")) return ICONS.filePdf;
  return ICONS.fileGeneric;
}

export function revokeAllInlineAudioUrls() {
  if (!state.inlineAudioUrls) return;
  for (const url of state.inlineAudioUrls.values()) {
    try { URL.revokeObjectURL(url); } catch {}
  }
  state.inlineAudioUrls.clear();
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
export function getTotalInlineThumbBytes(channelId = null) {
  let total = 0;
  for (const entry of state.entries) {
    if (channelId && entry.channelId !== channelId) continue;
    for (const att of entry.attachments || []) {
      if (typeof att.thumb === "string") total += att.thumb.length;
    }
  }
  return total;
}

export function renderAttachmentThumbHtml(att) {
  const cat = getAttachmentMediaCategory(att);
  const isVideo = cat === "video";
  const isPdf = cat === "pdf";
  const isAudio = cat === "audio";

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
      : isAudio
        ? "text-violet-300 bg-violet-500/12 border-violet-400/25"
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
