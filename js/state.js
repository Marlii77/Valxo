// =========================================================================
// ZENTRALER APP-STATE, STORAGE-HELFER, CHANNEL-, TAG-, ABLAUF- & TEXT-UTILS
// =========================================================================

import { DEFAULT_CHANNELS, ENTRY_ICONS, ICONS, TAG_COLORS, THEMES } from "./config.js";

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
    theme: "cyan",
    expiryWarnDays: 60,
    stealthAutoBlur: false,
    photoCompression: "original"
  },
  stealthBlur: false,
  activeChannelId: "all",   // "all" (Übersicht), "trash" (Papierkorb) oder konkrete Channel-ID
  viewMode: "cards",        // "chat" | "cards" | "gallery"
  galleryTypeFilter: "all", // "all" | "image" | "video" | "pdf" | "audio"
  sortBy: "newest",         // "newest" | "title-asc" | "size-desc" | "expiry-asc"
  entryTypeFilter: "all",   // "all" | "text" | "password" | "totp" | "files" | "pinned"
  filterBarOpen: false,
  activeDetailEntryId: null,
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
  draftTemplateId: "text",
  draftIcon: "auto",
  draftSections: { text: true, fields: false, attachments: false, meta: false, history: false },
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
  previewCache: new Map(),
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
// THEME-HELFER & LEICHTGEWICHTIGE RGB-SPECTRUM-ENGINE (12 Hz, 0 Lag!)
// =========================================================================
const RGB_OVERRIDE_PROPS = [
  "--accent-mint",
  "--accent-mint-hover",
  "--accent-mint-strong",
  "--accent-mint-deep",
  "--accent-ink",
  "--accent-rgb",
  "--accent-soft-rgb",
  "--accent-sec-rgb",
  "--btn-core",
  "--btn-edge",
  "--btn-border",
  "--btn-inner-glow",
  "--btn-outer-glow",
  "--btn-outer-glow-hover",
  "--btn-badge-bg",
  "--btn-badge-ink",
  "--lanyard-front-mid",
  "--lanyard-front-bot",
  "--lanyard-back-mid",
  "--lanyard-back-bot"
];

let rgbRafId = 0;
let rgbActive = false;
let rgbHue = 215;
let rgbLastFrameAt = 0;
let rgbVisBound = false;

function hslToRgbTriplet(h, s, l) {
  const hue = ((h % 360) + 360) % 360;
  const sat = s / 100;
  const lit = l / 100;
  const c = (1 - Math.abs(2 * lit - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lit - c / 2;
  let r = 0, g = 0, b = 0;
  if (hue < 60) { r = c; g = x; }
  else if (hue < 120) { r = x; g = c; }
  else if (hue < 180) { g = c; b = x; }
  else if (hue < 240) { g = x; b = c; }
  else if (hue < 300) { r = x; b = c; }
  else { r = c; b = x; }
  return [
    Math.round((r + m) * 255),
    Math.round((g + m) * 255),
    Math.round((b + m) * 255)
  ];
}

function applyRgbHueTokens(hue) {
  const h = ((hue % 360) + 360) % 360;
  const hSec = (h + 44) % 360;
  const rootStyle = document.documentElement.style;

  const [ar, ag, ab] = hslToRgbTriplet(h, 94, 58);
  const [sr, sg, sb] = hslToRgbTriplet(h, 96, 80);
  const [cr, cg, cb] = hslToRgbTriplet(hSec, 92, 60);

  rootStyle.setProperty("--accent-mint", `hsl(${h.toFixed(1)}, 96%, 82%)`);
  rootStyle.setProperty("--accent-mint-hover", `hsl(${h.toFixed(1)}, 100%, 92%)`);
  rootStyle.setProperty("--accent-mint-strong", `hsl(${h.toFixed(1)}, 94%, 64%)`);
  rootStyle.setProperty("--accent-mint-deep", `hsl(${h.toFixed(1)}, 84%, 44%)`);
  rootStyle.setProperty("--accent-ink", "#07090e");
  rootStyle.setProperty("--accent-rgb", `${ar}, ${ag}, ${ab}`);
  rootStyle.setProperty("--accent-soft-rgb", `${sr}, ${sg}, ${sb}`);
  rootStyle.setProperty("--accent-sec-rgb", `${cr}, ${cg}, ${cb}`);

  rootStyle.setProperty("--btn-core", `hsl(${h.toFixed(1)}, 86%, 44%)`);
  rootStyle.setProperty("--btn-edge", `hsl(${hSec.toFixed(1)}, 92%, 54%)`);
  rootStyle.setProperty("--btn-border", `rgba(${sr}, ${sg}, ${sb}, 0.64)`);
  rootStyle.setProperty("--btn-inner-glow", `rgba(${sr}, ${sg}, ${sb}, 0.54)`);
  rootStyle.setProperty("--btn-outer-glow", `rgba(${ar}, ${ag}, ${ab}, 0.48)`);
  rootStyle.setProperty("--btn-outer-glow-hover", `rgba(${ar}, ${ag}, ${ab}, 0.72)`);
  rootStyle.setProperty("--btn-badge-bg", "rgba(255, 255, 255, 0.94)");
  rootStyle.setProperty("--btn-badge-ink", `hsl(${h.toFixed(1)}, 86%, 36%)`);

  rootStyle.setProperty("--lanyard-front-mid", `hsl(${h.toFixed(1)}, 82%, 38%)`);
  rootStyle.setProperty("--lanyard-front-bot", `hsl(${hSec.toFixed(1)}, 92%, 54%)`);
  rootStyle.setProperty("--lanyard-back-mid", `hsl(${h.toFixed(1)}, 78%, 20%)`);
  rootStyle.setProperty("--lanyard-back-bot", `hsl(${h.toFixed(1)}, 80%, 30%)`);
}

function rgbStep(now) {
  if (!rgbActive) return;
  rgbRafId = requestAnimationFrame(rgbStep);
  if (document.hidden || document.body?.classList.contains("reduced-motion")) {
    rgbLastFrameAt = now;
    return;
  }
  const elapsed = rgbLastFrameAt ? (now - rgbLastFrameAt) : 85;
  // Gedrosselt auf ~12 Hz (alle ~85ms) -> seidiger 12s-Regenbogen bei ~1% CPU-Last!
  if (elapsed < 82) return;
  rgbLastFrameAt = now;
  rgbHue = (rgbHue + Math.min(elapsed, 200) * 0.03) % 360;
  applyRgbHueTokens(rgbHue);
}

function startRgbThemeCycle() {
  if (!rgbVisBound && typeof document !== "undefined") {
    rgbVisBound = true;
    document.addEventListener("visibilitychange", () => {
      if (!rgbActive) return;
      if (document.hidden) {
        if (rgbRafId) { cancelAnimationFrame(rgbRafId); rgbRafId = 0; }
      } else if (!rgbRafId) {
        rgbLastFrameAt = 0;
        rgbRafId = requestAnimationFrame(rgbStep);
      }
    });
  }
  rgbActive = true;
  applyRgbHueTokens(rgbHue);
  if (!rgbRafId && !document.hidden) {
    rgbLastFrameAt = 0;
    rgbRafId = requestAnimationFrame(rgbStep);
  }
}

function stopRgbThemeCycle() {
  rgbActive = false;
  if (rgbRafId) {
    cancelAnimationFrame(rgbRafId);
    rgbRafId = 0;
  }
  const rootStyle = document.documentElement.style;
  for (let i = 0; i < RGB_OVERRIDE_PROPS.length; i++) {
    rootStyle.removeProperty(RGB_OVERRIDE_PROPS[i]);
  }
}

export function applyTheme(themeId = "cyan") {
  const valid = THEMES.some((t) => t.id === themeId) ? themeId : "cyan";
  if (valid === "cyan") {
    document.documentElement.removeAttribute("data-theme");
  } else {
    document.documentElement.setAttribute("data-theme", valid);
  }
  if (valid === "rgb") {
    startRgbThemeCycle();
  } else {
    stopRgbThemeCycle();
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

export function isDriveAttachment(att) {
  if (!att) return false;
  return att.storage === "drive" || att.storage === "gdrive" || Boolean(att.driveFileId);
}

export function isFirebaseAttachment(att) {
  if (!att) return false;
  return !isDriveAttachment(att) && (att.storage === "firebase" || att.storage === "firestore" || Number(att.chunkCount) > 0);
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

export function inferEntryIconId(entry, channel = null) {
  if (entry?.icon && ENTRY_ICONS.some((ic) => ic.id === entry.icon)) {
    return entry.icon;
  }
  const fields = Array.isArray(entry?.fields) ? entry.fields : [];
  const atts = Array.isArray(entry?.attachments) ? entry.attachments : [];
  const ch = channel || resolveChannelForEntry(entry);
  const chName = `${ch?.name || ""} ${ch?.legacyCategory || ""}`.toLowerCase();

  if (fields.some((f) => f.type === "totp")) return "shield";
  if (fields.some((f) => f.secret)) {
    if (chName.includes("identit")) return "id";
    if (chName.includes("finanz") || chName.includes("bank")) return "bank";
    if (chName.includes("gaming") || chName.includes("roblox") || chName.includes("discord")) return "gamepad";
    return "key";
  }
  if (atts.length > 0 && fields.length === 0 && !String(entry?.note || "").trim()) {
    const allMedia = atts.every((a) => String(a.type || "").startsWith("image/") || String(a.type || "").startsWith("video/"));
    return allMedia ? "media" : "folder";
  }
  if (chName.includes("identit")) return "id";
  if (chName.includes("finanz") || chName.includes("bank")) return "bank";
  if (chName.includes("vertr")) return "contract";
  if (chName.includes("auto")) return "car";
  if (chName.includes("passw")) return "key";
  if (chName.includes("gaming") || chName.includes("roblox") || chName.includes("discord")) return "gamepad";
  if (chName.includes("medien")) return "media";
  if (chName.includes("dokum")) return "folder";
  return "note";
}

export function renderEntryIconSvg(iconId, className = "w-5 h-5") {
  const found = ENTRY_ICONS.find((ic) => ic.id === iconId) || ENTRY_ICONS[0];
  return `<svg class="${className}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${found.paths}</svg>`;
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
  const cached = state.previewCache?.get(att.id);
  const thumb = att.thumb || cached?.thumb || null;

  if (thumb && typeof thumb === "string" && thumb.startsWith("data:image/")) {
    return `<div class="thumb-frame">
      <img src="${thumb}" alt="" loading="lazy" decoding="async" class="${isPdf ? "object-top bg-white" : ""}" />
      ${isVideo ? `<span class="absolute inset-0 bg-black/35 flex items-center justify-center">${ICONS.playTiny}</span>` : ""}
    </div>`;
  }

  const ext = escapeHtml((String(att.name || "").split(".").pop() || "FILE").toUpperCase().slice(0, 4));
  if (isPdf) {
    return `<div class="thumb-frame bg-gradient-to-b from-white/95 to-zinc-200/90 border-white/30 flex-col justify-between p-1.5 text-zinc-900">
      <div class="w-full space-y-0.5"><span class="block h-0.5 w-4/5 bg-rose-500/80 rounded-full"></span><span class="block h-0.5 w-full bg-zinc-400 rounded-full"></span><span class="block h-0.5 w-3/4 bg-zinc-400 rounded-full"></span></div>
      <span class="text-[7px] font-mono font-bold text-rose-600 leading-none">PDF</span>
    </div>`;
  }

  if (isAudio) {
    return `<div class="thumb-frame bg-gradient-to-br from-violet-500/20 to-cyan-500/10 border-violet-400/25 gap-[2px] px-1">
      <span class="w-[2px] h-2.5 rounded-full bg-violet-300/80"></span>
      <span class="w-[2px] h-4 rounded-full bg-emerald-300/90"></span>
      <span class="w-[2px] h-3 rounded-full bg-violet-300/90"></span>
      <span class="w-[2px] h-5 rounded-full bg-cyan-300/90"></span>
      <span class="w-[2px] h-2.5 rounded-full bg-violet-300/80"></span>
    </div>`;
  }

  const tintClass = isVideo
    ? "text-cyan-300 bg-cyan-500/10 border-cyan-400/20"
    : "text-emerald-300 bg-emerald-500/10 border-emerald-400/20";

  return `<div class="thumb-frame flex-col gap-0.5 ${tintClass}">
    ${getAttachmentIcon(att.type, att.name)}
    <span class="text-[7px] font-mono opacity-80 leading-none">${ext}</span>
  </div>`;
}

export function renderRichAttachmentPreviewHtml(att, entryId, { canHydrate = false, aspectClass = "aspect-[16/10]" } = {}) {
  const cat = getAttachmentMediaCategory(att);
  const isVideo = cat === "video";
  const isPdf = cat === "pdf";
  const isAudio = cat === "audio";
  const cached = state.previewCache?.get(att.id);
  const thumb = att.thumb || cached?.thumb || null;
  const waveform = att.waveform || cached?.waveform || null;
  const textPreview = att.textPreview || cached?.textPreview || null;
  const ext = escapeHtml((String(att.name || "").split(".").pop() || "DATEI").toUpperCase().slice(0, 5));

  const hydrateAttr = !thumb && !waveform && !textPreview && canHydrate ? 'data-preview-hydrate="1"' : 'data-preview-hydrate="0"';
  const loadingCls = !thumb && !waveform && !textPreview && canHydrate ? "att-preview-loading" : "";

  let innerHtml = "";
  if (thumb && typeof thumb === "string" && thumb.startsWith("data:image/")) {
    const fitCls = isPdf ? "object-cover object-top bg-white" : "object-cover";
    innerHtml = `<img src="${thumb}" alt="" loading="lazy" decoding="async" class="att-preview-visual w-full h-full ${fitCls} group-hover/att:scale-[1.04] transition-transform duration-300" />
      ${isVideo ? `<span class="absolute inset-0 bg-black/25 flex items-center justify-center"><span class="w-9 h-9 rounded-full bg-black/70 border border-white/25 flex items-center justify-center shadow-lg">${ICONS.playTiny}</span></span>` : ""}
      ${isPdf ? `<span class="absolute bottom-1.5 right-1.5 text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded-md bg-rose-500/85 text-white shadow">PDF</span>` : ""}`;
  } else if (Array.isArray(waveform) && waveform.length > 0) {
    innerHtml = `<div class="att-preview-visual att-waveform w-full h-full flex items-center justify-center gap-[3px] px-3 py-2 bg-gradient-to-br from-violet-500/12 via-black/35 to-cyan-500/10">
      ${waveform.map((h) => `<span class="w-[3px] rounded-full bg-gradient-to-t from-violet-400/75 to-emerald-300/90" style="height:${Math.max(16, Math.min(92, h))}%"></span>`).join("")}
    </div>`;
  } else if (textPreview) {
    innerHtml = `<div class="att-preview-visual att-text-snippet w-full h-full p-2.5 bg-[#0c1015] text-[9px] leading-relaxed font-mono text-zinc-300/90 overflow-hidden whitespace-pre-wrap break-words text-left">${escapeHtml(textPreview)}</div>`;
  } else if (isPdf) {
    innerHtml = `<div class="att-preview-visual w-full h-full p-3 flex items-center justify-center bg-gradient-to-br from-rose-500/10 via-[#10141a] to-[#0a0d12]">
      <div class="w-[56%] max-w-[88px] aspect-[3/4] rounded-lg bg-gradient-to-b from-zinc-100 to-zinc-200 shadow-xl p-2 flex flex-col justify-between text-left border border-white/30">
        <div class="space-y-1">
          <div class="h-1.5 w-3/4 rounded-full bg-rose-500/85"></div>
          <div class="h-1 w-full rounded-full bg-zinc-400/80"></div>
          <div class="h-1 w-5/6 rounded-full bg-zinc-400/70"></div>
          <div class="h-1 w-full rounded-full bg-zinc-300"></div>
          <div class="h-1 w-2/3 rounded-full bg-zinc-300"></div>
        </div>
        <div class="flex items-center justify-between pt-1 border-t border-zinc-300">
          <span class="text-[7px] font-mono font-bold text-rose-600">PDF</span>
          <span class="w-2.5 h-1 rounded-full bg-zinc-400"></span>
        </div>
      </div>
    </div>`;
  } else if (isAudio) {
    const bars = [24, 48, 34, 72, 90, 56, 40, 82, 66, 30, 52, 78, 44, 60, 28, 46];
    innerHtml = `<div class="att-preview-visual att-waveform w-full h-full flex items-center justify-center gap-[3px] px-4 bg-gradient-to-br from-violet-500/15 via-[#10131a] to-cyan-500/10">
      ${bars.map((h) => `<span class="w-[3px] rounded-full bg-gradient-to-t from-violet-400/70 to-emerald-300/85 opacity-80" style="height:${h}%"></span>`).join("")}
    </div>`;
  } else if (isVideo) {
    innerHtml = `<div class="att-preview-visual w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-cyan-500/15 via-[#0f141b] to-[#090c10] relative">
      <span class="w-10 h-10 rounded-full bg-black/55 border border-white/20 flex items-center justify-center">${ICONS.playTiny}</span>
      <span class="text-[9px] font-mono text-cyan-200/80 uppercase tracking-wider">${ext} · Video</span>
    </div>`;
  } else {
    innerHtml = `<div class="att-preview-visual w-full h-full p-3 flex items-center justify-center bg-gradient-to-br from-white/[0.04] via-[#10141a] to-[#0a0d11]">
      <div class="w-[62%] max-w-[106px] rounded-lg bg-[#161b22] border border-white/10 p-2.5 space-y-1.5 shadow-lg text-left">
        <div class="flex items-center justify-between gap-1">
          <span class="text-[8px] font-mono font-semibold accent-text">${ext}</span>
          <span class="w-1.5 h-1.5 rounded-full accent-dot opacity-75"></span>
        </div>
        <div class="space-y-1">
          <div class="h-1 w-full rounded-full bg-white/15"></div>
          <div class="h-1 w-4/5 rounded-full bg-white/10"></div>
          <div class="h-1 w-2/3 rounded-full bg-white/10"></div>
        </div>
      </div>
    </div>`;
  }

  return `<div class="relative ${aspectClass} w-full overflow-hidden bg-black/45 ${loadingCls}" data-preview-slot="${escapeHtml(att.id)}" data-preview-entry="${escapeHtml(entryId)}" ${hydrateAttr}>${innerHtml}</div>`;
}

export function drawCroppedThumb(source, srcW, srcH, dstW = 260, dstH = 176) {
  if (!srcW || !srcH) return null;
  const canvas = document.createElement("canvas");
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#0e1216";
  ctx.fillRect(0, 0, dstW, dstH);

  const srcAspect = srcW / srcH;
  const dstAspect = dstW / dstH;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcAspect > dstAspect) {
    sw = srcH * dstAspect;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstAspect;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dstW, dstH);

  for (const q of [0.72, 0.56, 0.42]) {
    let out = "";
    try { out = canvas.toDataURL("image/webp", q); } catch { out = ""; }
    if (out.startsWith("data:image/webp") && out.length <= 22000) return out;
    try { out = canvas.toDataURL("image/jpeg", q); } catch { out = ""; }
    if (out.startsWith("data:image/jpeg") && out.length <= 22000) return out;
  }
  return null;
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
      return drawCroppedThumb(img, img.naturalWidth || img.width, img.naturalHeight || img.height, 260, 176);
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

      return drawCroppedThumb(video, video.videoWidth, video.videoHeight, 260, 176);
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
