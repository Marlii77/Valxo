// =========================================================================
// KARTEN-, GALERIE- & PAPIERKORB-ANSICHT, TOTP-WIDGETS, SORTIERUNG & TAGS
// =========================================================================

import { ICONS, TAG_COLORS } from "../config.js";
import { generateTotp } from "../totp.js";
import {
  state,
  isEntryTrashed,
  isDriveAttachment,
  isFirebaseAttachment,
  getActiveEntries,
  getTrashedEntries,
  getEntryAttachmentBytes,
  getActiveChannel,
  resolveChannelForEntry,
  getDriveFolderForChannel,
  getChannelIcon,
  inferEntryIconId,
  renderEntryIconSvg,
  normalizeEntryTags,
  getAllTagsWithCounts,
  renderTagPillHtml,
  getExpiryInfo,
  renderExpiryBadgeHtml,
  formatChatTextWithSpoilers,
  toggleChecklistItemInNote,
  formatChatTimestamp,
  escapeHtml,
  formatBytes,
  inferMimeType,
  getAttachmentMediaCategory,
  getAttachmentIcon,
  renderAttachmentThumbHtml,
  renderRichAttachmentPreviewHtml,
  revokeAllInlineAudioUrls
} from "../state.js";
import {
  deleteEncryptedFileChunks,
  persistVault
} from "../firebase.js";
import { deleteDriveFile, isDriveConnected, connectGoogleDrive } from "../drive.js";
import {
  showToast,
  copyText,
  openConfirmModal,
  openEntryModal,
  openQrModal
} from "./modals.js";
import { openFileViewer, downloadAttachmentDirect, decryptAttachmentToBlob } from "./viewer.js";
import {
  canAutoHydrateAttachment,
  observeVisiblePreviewSlots,
  stopPreviewHydration
} from "./previews.js";
import { updateOverviewStats, renderCategories } from "./channels.js";
import { renderChatStream } from "./chat.js";

const TOTP_RING_CIRCUMFERENCE = 2 * Math.PI * 9; // r=9 -> ~56.55
let activeGalleryViewerList = [];

export async function refreshVisibleTotpWidgets() {
  if (!state.isUnlocked) return;
  const widgets = document.querySelectorAll(".totp-live-widget[data-totp-entry]");
  if (widgets.length === 0) return;

  const nowMs = Date.now();
  await Promise.all(Array.from(widgets).map(async (el) => {
    const entry = state.entries.find((e) => e.id === el.dataset.totpEntry);
    const field = entry?.fields?.[Number(el.dataset.totpIdx)];
    if (!field || field.type !== "totp") return;

    const codeEl = el.querySelector(".totp-code-val");
    const secEl = el.querySelector(".totp-rem-sec");
    const ringEl = el.querySelector(".totp-ring-progress");
    try {
      const res = await generateTotp(field, nowMs);
      if (codeEl) codeEl.textContent = res.formatted;
      if (secEl) {
        secEl.textContent = `${res.remaining}s`;
        secEl.className = `totp-rem-sec text-[10px] font-mono ${res.remaining <= 5 ? "text-rose-300 font-semibold" : "text-zinc-400"}`;
      }
      if (ringEl) {
        const offset = TOTP_RING_CIRCUMFERENCE * (1 - res.progress);
        ringEl.style.strokeDashoffset = String(offset.toFixed(2));
        ringEl.setAttribute("stroke", res.remaining <= 5 ? "#fb7185" : "var(--accent-mint-strong)");
      }
    } catch {
      if (codeEl) codeEl.textContent = "Ungültig";
      if (secEl) secEl.textContent = "!";
    }
  }));
}

export function stopTotpRefreshLoop() {
  if (state.totpInterval) {
    clearInterval(state.totpInterval);
    state.totpInterval = null;
  }
}

export function startTotpRefreshLoop() {
  stopTotpRefreshLoop();
  refreshVisibleTotpWidgets();
  state.totpInterval = setInterval(() => {
    if (!document.hidden && state.isUnlocked) {
      refreshVisibleTotpWidgets();
    }
  }, 1000);
}

async function permanentlyDeleteEntry(entry) {
  for (const att of entry.attachments || []) {
    if (isDriveAttachment(att) && att.driveFileId) await deleteDriveFile(att.driveFileId);
    else if (isFirebaseAttachment(att)) await deleteEncryptedFileChunks(att, state.user.uid);
  }
  state.entries = state.entries.filter((e) => e.id !== entry.id);
}

export async function emptyTrash() {
  const trashed = getTrashedEntries();
  if (trashed.length === 0) return;

  const ok = await openConfirmModal(
    "Papierkorb leeren?",
    `${trashed.length} ${trashed.length === 1 ? "Eintrag" : "Einträge"} und alle zugehörigen verschlüsselten Anhänge (Drive & Firebase) werden endgültig entfernt.`,
    "Endgültig leeren",
    true
  );
  if (!ok) return;

  for (const entry of trashed) {
    await permanentlyDeleteEntry(entry);
  }
  await persistVault();
  renderEntries(false);
  showToast("Papierkorb geleert");
}

export function filterByTag(tagName) {
  if (state.activeChannelId === "trash") {
    state.activeChannelId = "all";
    state.viewMode = "cards";
  }
  state.activeTagFilter = state.activeTagFilter === tagName ? "" : tagName;
  renderEntries(true);
}

export function jumpToEntry(entryId) {
  const entry = state.entries.find((e) => e.id === entryId);
  if (!entry) return;

  state.searchQuery = "";
  state.entryTypeFilter = "all";
  state.activeTagFilter = "";
  state.onlyExpiringFilter = false;
  const searchEl = document.getElementById("search-input");
  if (searchEl) searchEl.value = "";

  if (isEntryTrashed(entry)) {
    state.activeChannelId = "trash";
    state.viewMode = "cards";
  } else {
    const ch = resolveChannelForEntry(entry);
    state.activeChannelId = ch.id;
    state.viewMode = entry.kind === "chat" && ch.defaultView === "chat" ? "chat" : "cards";
  }

  renderEntries(false);
  requestAnimationFrame(() => {
    const card = document.querySelector(`[data-entry-card="${CSS.escape(entry.id)}"]`);
    if (card) {
      card.scrollIntoView({ behavior: "smooth", block: "center" });
      card.classList.remove("entry-jump-highlight");
      void card.offsetWidth;
      card.classList.add("entry-jump-highlight");
    }
  });
}

function matchesEntryTypeFilter(entry, filterType) {
  if (!filterType || filterType === "all") return true;
  const fields = Array.isArray(entry.fields) ? entry.fields : [];
  const atts = Array.isArray(entry.attachments) ? entry.attachments : [];
  if (filterType === "password") {
    return fields.some((f) => Boolean(f.secret) && f.type !== "totp");
  }
  if (filterType === "totp") {
    return fields.some((f) => f.type === "totp");
  }
  if (filterType === "files") {
    return atts.length > 0;
  }
  if (filterType === "pinned") {
    return Boolean(entry.pinned);
  }
  if (filterType === "text") {
    const hasSecretOrTotp = fields.some((f) => Boolean(f.secret) || f.type === "totp");
    return !hasSecretOrTotp && atts.length === 0 && (Boolean((entry.note || "").trim()) || fields.length === 0);
  }
  return true;
}

export function renderEntryFilterBar() {
  const bar = document.getElementById("entry-filter-bar");
  const toggleBtn = document.getElementById("toggle-filter-bar-btn");
  const badge = document.getElementById("active-filter-badge");
  if (!bar) return;

  const isTrash = state.activeChannelId === "trash";
  if (toggleBtn) toggleBtn.classList.toggle("hidden", isTrash);

  const activeFilterCount =
    (state.entryTypeFilter && state.entryTypeFilter !== "all" ? 1 : 0) +
    (state.onlyExpiringFilter ? 1 : 0) +
    (state.activeTagFilter ? 1 : 0);

  if (badge) {
    badge.classList.toggle("hidden", isTrash || activeFilterCount === 0);
    badge.textContent = String(activeFilterCount);
  }
  if (toggleBtn) {
    const isExpanded = !isTrash && (state.filterBarOpen || state.entryTypeFilter !== "all" || state.onlyExpiringFilter);
    toggleBtn.setAttribute("aria-expanded", isExpanded ? "true" : "false");
    toggleBtn.classList.toggle("border-white/30", isExpanded || activeFilterCount > 0);
  }

  const shouldShow = !isTrash && (state.filterBarOpen || state.entryTypeFilter !== "all" || state.onlyExpiringFilter);
  if (!shouldShow) {
    bar.classList.add("hidden");
    return;
  }

  // Zähler im aktuellen Channel berechnen
  const scopeEntries = getActiveEntries().filter((e) =>
    state.activeChannelId === "all" || e.channelId === state.activeChannelId
  );

  const counts = {
    all: scopeEntries.length,
    text: scopeEntries.filter((e) => matchesEntryTypeFilter(e, "text")).length,
    password: scopeEntries.filter((e) => matchesEntryTypeFilter(e, "password")).length,
    totp: scopeEntries.filter((e) => matchesEntryTypeFilter(e, "totp")).length,
    files: scopeEntries.filter((e) => matchesEntryTypeFilter(e, "files")).length,
    pinned: scopeEntries.filter((e) => matchesEntryTypeFilter(e, "pinned")).length,
    expiring: scopeEntries.filter((e) => getExpiryInfo(e.expiresAt)?.isWarning).length
  };

  const defs = [
    { id: "all", label: "Alle", count: counts.all },
    { id: "text", label: "Nur Text", count: counts.text },
    { id: "password", label: "Passwörter", count: counts.password },
    { id: "totp", label: "2FA", count: counts.totp },
    { id: "files", label: "Dateien", count: counts.files },
    { id: "pinned", label: "Angeheftet", count: counts.pinned }
  ];

  const chipsHtml = defs.map((d) => {
    const active = (state.entryTypeFilter || "all") === d.id && !state.onlyExpiringFilter;
    const isSelectedType = (state.entryTypeFilter || "all") === d.id && d.id !== "all";
    const isActive = d.id === "all" ? active : isSelectedType;
    return `<button type="button" data-entry-filter="${d.id}" class="shrink-0 inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1.5 rounded-full border transition-colors ${
      isActive ? "accent-pill-active" : "entry-sec-chip"
    }"><span>${escapeHtml(d.label)}</span><span class="font-mono text-[10px] ${isActive ? "opacity-80" : "opacity-60"}">${d.count}</span></button>`;
  });

  if (counts.expiring > 0 || state.onlyExpiringFilter) {
    const expActive = Boolean(state.onlyExpiringFilter);
    chipsHtml.push(`<button type="button" data-entry-filter-expiring="1" class="shrink-0 inline-flex items-center gap-1.5 text-[11px] font-medium px-3 py-1.5 rounded-full border transition-colors ${
      expActive
        ? "bg-amber-400/25 text-amber-100 border-amber-300/60 font-semibold"
        : "entry-sec-chip text-amber-200/90"
    }">${ICONS.calendar}<span>Ablaufend</span><span class="font-mono text-[10px] opacity-75">${counts.expiring}</span></button>`);
  }

  if (activeFilterCount > 0) {
    chipsHtml.push(`<button type="button" data-entry-filter-reset="1" class="shrink-0 text-[11px] font-medium px-2.5 py-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/[0.08] transition-colors">Zurücksetzen</button>`);
  }

  bar.classList.remove("hidden");
  bar.innerHTML = chipsHtml.join("");

  bar.querySelectorAll("button[data-entry-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.entryFilter || "all";
      if (next === "all") {
        state.entryTypeFilter = "all";
        state.onlyExpiringFilter = false;
      } else {
        state.entryTypeFilter = state.entryTypeFilter === next ? "all" : next;
      }
      renderEntries(false);
    });
  });

  bar.querySelector("button[data-entry-filter-expiring]")?.addEventListener("click", () => {
    state.onlyExpiringFilter = !state.onlyExpiringFilter;
    renderEntries(false);
  });

  bar.querySelector("button[data-entry-filter-reset]")?.addEventListener("click", () => {
    state.entryTypeFilter = "all";
    state.onlyExpiringFilter = false;
    state.activeTagFilter = "";
    renderEntries(false);
  });
}

function renderTagFilterBar() {
  const bar = document.getElementById("tag-filter-bar");
  if (!bar) return;

  const isTrash = state.activeChannelId === "trash";
  const tags = isTrash ? [] : getAllTagsWithCounts();
  const showExpiringPill = !isTrash && state.onlyExpiringFilter;

  if (isTrash || (tags.length === 0 && !showExpiringPill)) {
    bar.classList.add("hidden");
    bar.innerHTML = "";
    return;
  }

  bar.classList.remove("hidden");
  const parts = [];

  if (showExpiringPill) {
    parts.push(`<button type="button" id="clear-expiring-filter-btn" class="shrink-0 inline-flex items-center gap-1 text-[11px] font-medium px-2.5 py-1 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/35 hover:bg-amber-400/30 transition-colors">${ICONS.calendar}<span>Ablaufend</span><span class="ml-0.5">&times;</span></button>`);
  }

  if (state.activeTagFilter) {
    parts.push(`<button type="button" data-tag-bar-reset="1" class="shrink-0 text-[11px] font-medium px-2.5 py-1 rounded-full bg-white/[0.06] text-zinc-300 border border-white/[0.1] hover:text-white transition-colors">Alle Tags</button>`);
  }

  tags.forEach((tag) => {
    const active = state.activeTagFilter === tag.name;
    const meta = TAG_COLORS[tag.color] || TAG_COLORS.emerald;
    const cls = active ? meta.active : meta.pill;
    parts.push(`<button type="button" data-tag-bar="${escapeHtml(tag.name)}" class="shrink-0 inline-flex items-center gap-1 text-[11px] font-mono px-2.5 py-1 rounded-full border transition-colors ${cls}"><span>#${escapeHtml(tag.name)}</span><span class="opacity-70 text-[10px]">${tag.count}</span></button>`);
  });

  bar.innerHTML = parts.join("");

  document.getElementById("clear-expiring-filter-btn")?.addEventListener("click", () => {
    state.onlyExpiringFilter = false;
    renderEntries(true);
  });
  bar.querySelector("button[data-tag-bar-reset]")?.addEventListener("click", () => {
    state.activeTagFilter = "";
    renderEntries(true);
  });
  bar.querySelectorAll("button[data-tag-bar]").forEach((btn) => {
    btn.addEventListener("click", () => filterByTag(btn.dataset.tagBar));
  });
}

export function getFilteredEntries() {
  const q = state.searchQuery.trim().toLowerCase();
  const isTrash = state.activeChannelId === "trash";
  const baseList = isTrash ? getTrashedEntries() : getActiveEntries();

  return baseList.filter((entry) => {
    if (!isTrash && state.activeChannelId !== "all" && entry.channelId !== state.activeChannelId) {
      return false;
    }
    if (!isTrash && state.entryTypeFilter && state.entryTypeFilter !== "all") {
      if (!matchesEntryTypeFilter(entry, state.entryTypeFilter)) return false;
    }
    if (!isTrash && state.activeTagFilter) {
      const tags = normalizeEntryTags(entry);
      if (!tags.some((t) => t.name === state.activeTagFilter)) return false;
    }
    if (!isTrash && state.onlyExpiringFilter) {
      const info = getExpiryInfo(entry.expiresAt);
      if (!info?.isWarning) return false;
    }
    if (!q) return true;

    const ch = resolveChannelForEntry(entry);
    const tags = normalizeEntryTags(entry);
    const haystacks = [
      entry.title || "",
      entry.category || "",
      ch?.name || "",
      entry.note || "",
      ...tags.map((t) => `#${t.name}`),
      ...(entry.fields || []).map((f) => `${f.label || ""} ${f.secret ? "" : (f.value || "")}`),
      ...(entry.attachments || []).map((a) => a.name || "")
    ];
    return haystacks.some((text) => String(text).toLowerCase().includes(q));
  });
}

function sortCardsEntries(list, isTrash = false) {
  const mode = state.sortBy || "newest";
  return list.slice().sort((a, b) => {
    if (!isTrash && Boolean(a.pinned) !== Boolean(b.pinned)) {
      return a.pinned ? -1 : 1;
    }
    if (mode === "title-asc") {
      return String(a.title || "").localeCompare(String(b.title || ""), "de", { sensitivity: "base" });
    }
    if (mode === "size-desc") {
      const diff = getEntryAttachmentBytes(b) - getEntryAttachmentBytes(a);
      if (diff !== 0) return diff;
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    }
    if (mode === "expiry-asc") {
      const aInfo = getExpiryInfo(a.expiresAt);
      const bInfo = getExpiryInfo(b.expiresAt);
      const aVal = aInfo ? aInfo.daysLeft : Number.MAX_SAFE_INTEGER;
      const bVal = bInfo ? bInfo.daysLeft : Number.MAX_SAFE_INTEGER;
      if (aVal !== bVal) return aVal - bVal;
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    }
    if (isTrash) {
      return (Number(b.deletedAt) || 0) - (Number(a.deletedAt) || 0);
    }
    return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
  });
}

function getAttachmentTypeIconMeta(att) {
  const cat = getAttachmentMediaCategory(att);
  const name = String(att?.name || "").toLowerCase();
  const mime = String(att?.type || "").toLowerCase();
  if (cat === "image") return { icon: ICONS.fileImage, cls: "text-zinc-200" };
  if (cat === "video") return { icon: ICONS.fileVideo, cls: "text-zinc-200" };
  if (cat === "pdf") return { icon: ICONS.filePdf, cls: "text-rose-300" };
  if (cat === "audio") return { icon: ICONS.fileAudio, cls: "text-violet-300" };
  if (mime.startsWith("text/") || /\.(txt|md|json|csv|log|js|ts|html|css|xml|yaml|yml)$/i.test(name)) {
    return { icon: ICONS.fileText, cls: "text-zinc-300" };
  }
  return { icon: ICONS.fileGeneric, cls: "text-zinc-400" };
}

function getFieldIconMeta(field) {
  if (field?.type === "totp") return { icon: ICONS.totp, cls: "text-cyan-200" };
  if (field?.secret) return { icon: ICONS.key, cls: "text-zinc-100" };
  const label = String(field?.label || "").toLowerCase();
  if (/e-?mail|mail/i.test(label)) return { icon: ICONS.mailSmall, cls: "text-zinc-300" };
  if (/benutzer|user|account|login|name|handle/i.test(label)) return { icon: ICONS.userSmall, cls: "text-zinc-300" };
  if (/web|url|link|seite|domain|app|plattform/i.test(label)) return { icon: ICONS.globeSmall, cls: "text-zinc-300" };
  if (/iban|bic|bank|konto|karte|preis|kosten/i.test(label)) return { icon: ICONS.cardSmall, cls: "text-zinc-300" };
  return { icon: ICONS.hash, cls: "text-zinc-400" };
}

export function renderAttachmentRowHtml(entryId, att) {
  const isDrive = isDriveAttachment(att);
  const storageLabel = isDrive ? "Drive" : "Firebase";
  const isAudio = getAttachmentMediaCategory(att) === "audio";
  const canHydrate = canAutoHydrateAttachment(att);
  const hasVisualPreview = Boolean(att.thumb || att.waveform || att.textPreview || state.previewCache?.has(att.id));
  const needsDriveForPreview = isDrive && !isDriveConnected() && !hasVisualPreview;
  const previewHtml = renderRichAttachmentPreviewHtml(att, entryId, { canHydrate, aspectClass: "h-28 sm:h-32" });
  const typeBadge = getAttachmentTypeIconMeta(att);

  return `<div class="att-preview-card att-row group/att stealth-peek w-full flex flex-col min-w-0">
    <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entryId)}" data-att="${escapeHtml(att.id)}" class="relative w-full block focus:outline-none">
      ${previewHtml}
      ${needsDriveForPreview ? `<span class="absolute bottom-1.5 left-1.5 right-1.5 text-[9px] text-center font-medium px-2 py-0.5 rounded-full bg-black/80 text-zinc-300 border border-white/10 truncate">Drive verbinden für Vorschau</span>` : ""}
    </button>
    <div class="p-2.5 space-y-2 border-t border-white/[0.06] min-w-0">
      <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entryId)}" data-att="${escapeHtml(att.id)}" class="w-full text-left flex items-center gap-2 focus:outline-none min-w-0">
        <span class="w-7 h-7 rounded-lg bg-white/[0.045] border border-white/[0.08] flex items-center justify-center shrink-0 ${typeBadge.cls}">${typeBadge.icon}</span>
        <span class="min-w-0 flex-1">
          <span class="stealth-target block text-[11px] font-medium text-zinc-100 truncate" title="${escapeHtml(att.name)}">${escapeHtml(att.name)}</span>
          <span class="block text-[9px] font-mono text-zinc-500 truncate mt-0.5">${storageLabel} · ${formatBytes(att.size)}</span>
        </span>
      </button>
      <div class="flex items-center gap-1.5">
        ${isAudio ? `<button type="button" data-action="play-audio-inline" data-entry="${escapeHtml(entryId)}" data-att="${escapeHtml(att.id)}" title="Direkt abspielen" aria-label="Direkt abspielen" class="px-2 py-1 rounded-full text-[10px] font-semibold bg-violet-500/20 hover:bg-violet-500/35 text-violet-200 border border-violet-400/30 transition-colors shrink-0">▶</button>` : ""}
        <button type="button" data-action="download-attachment" data-entry="${escapeHtml(entryId)}" data-att="${escapeHtml(att.id)}" title="Direkt herunterladen" aria-label="Direkt herunterladen" class="btn-quick-dl w-7 h-7 rounded-full flex items-center justify-center shrink-0">
          ${ICONS.download}
        </button>
        <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entryId)}" data-att="${escapeHtml(att.id)}" class="btn-open flex-1 text-[10px] font-semibold px-2.5 py-1 rounded-full text-center">
          Öffnen
        </button>
      </div>
    </div>
    ${isAudio ? `<div data-inline-audio="${escapeHtml(att.id)}" class="hidden px-2.5 pb-2.5 pt-1 border-t border-white/[0.06] bg-black/35"></div>` : ""}
  </div>`;
}

export function renderFieldsRowsHtml(entry) {
  return (entry.fields || []).map((field, idx) => {
    const iconMeta = getFieldIconMeta(field);

    if (field.type === "totp") {
      return `<div class="totp-live-widget bento-node stealth-peek px-3 py-2.5 flex items-center justify-between gap-2.5 min-w-0 border-cyan-400/20" data-totp-entry="${escapeHtml(entry.id)}" data-totp-idx="${idx}">
        <div class="flex items-center gap-2.5 min-w-0 flex-1">
          <span class="bento-icon-box ${iconMeta.cls}">${iconMeta.icon}</span>
          <div class="min-w-0 flex-1">
            <div class="text-[10px] font-semibold uppercase tracking-[0.09em] text-cyan-200/75 truncate">${escapeHtml(field.label || "2FA Code")}</div>
            <div class="totp-code-val text-base sm:text-lg font-mono font-semibold tracking-widest accent-text leading-tight mt-0.5">••• •••</div>
          </div>
        </div>
        <div class="flex items-center gap-2 shrink-0">
          <div class="flex items-center gap-1.5" title="Gültig noch">
            <svg class="w-6 h-6 -rotate-90 shrink-0" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="9" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="2.4"></circle>
              <circle class="totp-ring-progress" cx="12" cy="12" r="9" fill="none" stroke="var(--accent-mint-strong)" stroke-width="2.4" stroke-linecap="round" stroke-dasharray="${TOTP_RING_CIRCUMFERENCE.toFixed(2)}" stroke-dashoffset="0"></circle>
            </svg>
            <span class="totp-rem-sec text-[10px] font-mono text-zinc-400 w-6 text-right">30s</span>
          </div>
          <button type="button" data-action="copy-totp" data-entry="${escapeHtml(entry.id)}" data-idx="${idx}" title="2FA-Code kopieren" aria-label="2FA-Code kopieren" class="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors">${ICONS.copy}</button>
        </div>
      </div>`;
    }

    const isSecret = Boolean(field.secret);
    const hasVal = String(field.value || "").trim().length > 0;
    return `<div class="bento-node stealth-peek px-3 py-2.5 flex items-center justify-between gap-2.5 min-w-0">
      <div class="flex items-center gap-2.5 min-w-0 flex-1">
        <span class="bento-icon-box ${iconMeta.cls}" title="${isSecret ? "Passwort / Geheim" : "Feld"}">${iconMeta.icon}</span>
        <div class="min-w-0 flex-1">
          <div class="text-[10px] font-semibold uppercase tracking-[0.09em] text-zinc-500 truncate">${escapeHtml(field.label || (isSecret ? "Passwort" : "Feld"))}</div>
          <div class="field-val text-xs sm:text-sm font-mono text-zinc-100 break-all mt-0.5 ${isSecret ? "secret-masked" : ""}" data-entry="${escapeHtml(entry.id)}" data-idx="${idx}" data-revealed="0">${isSecret ? "••••••••" : escapeHtml(field.value || "")}</div>
        </div>
      </div>
      <div class="flex items-center gap-0.5 shrink-0">
        ${isSecret ? `<button type="button" data-action="toggle-reveal" data-entry="${escapeHtml(entry.id)}" data-idx="${idx}" title="Ein-/Ausblenden" aria-label="Ein-/Ausblenden" class="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors">${ICONS.eye}</button>` : ""}
        ${hasVal ? `<button type="button" data-action="qr-field" data-entry="${escapeHtml(entry.id)}" data-idx="${idx}" title="Als QR-Code anzeigen (WLAN / IBAN / Link)" aria-label="QR-Code anzeigen" class="p-1.5 rounded-lg text-zinc-400 hover:text-cyan-300 hover:bg-white/10 transition-colors">${ICONS.qr}</button>` : ""}
        <button type="button" data-action="copy-field" data-entry="${escapeHtml(entry.id)}" data-idx="${idx}" title="Kopieren" aria-label="Kopieren" class="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors">${ICONS.copy}</button>
      </div>
    </div>`;
  }).join("");
}

export function bindEntryCardActions(rootEl) {
  if (!rootEl) return;

  // Tap-to-Peek im Stealth-Modus (Touch-freundlich auf iPhone/iPad)
  rootEl.querySelectorAll(".stealth-peek").forEach((el) => {
    el.addEventListener("click", (e) => {
      if (!state.stealthBlur) return;
      if (e.target.closest("button, a, .chat-spoiler")) return;
      el.classList.toggle("peek-open");
    });
  });

  // Spoiler klickbar machen
  rootEl.querySelectorAll(".chat-spoiler").forEach((sp) => {
    const toggle = () => sp.classList.toggle("revealed");
    sp.addEventListener("click", toggle);
    sp.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
  });

  rootEl.querySelectorAll("button[data-action]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const action = btn.dataset.action;

      if (action === "filter-tag") {
        closeEntryDetailModal();
        filterByTag(btn.dataset.tag || "");
        return;
      }

      const entry = state.entries.find((e) => e.id === btn.dataset.entry);
      if (!entry) return;

      if (action === "open-entry-detail") {
        openEntryDetailModal(entry.id);
      } else if (action === "edit-entry") {
        openEntryModal(entry);
      } else if (action === "toggle-pin") {
        entry.pinned = !entry.pinned;
        renderEntries(false);
        showToast(entry.pinned ? "Angeheftet" : "Anheftung entfernt");
        persistVault({ backgroundCloud: true }).catch((err) => showToast(err?.message || "Sync fehlgeschlagen", "error"));
      } else if (action === "toggle-checklist") {
        const checkIdx = Number(btn.dataset.checkIdx);
        const { note, changed } = toggleChecklistItemInNote(entry.note, checkIdx);
        if (changed) {
          entry.note = note;
          entry.updatedAt = Date.now();
          renderEntries(false);
          persistVault({ backgroundCloud: true }).catch((err) => {
            showToast(err?.message || "Checkliste konnte nicht gespeichert werden", "error");
          });
        }
      } else if (action === "delete-quick") {
        const ok = await openConfirmModal(
          "In den Papierkorb?",
          "Der Beitrag wird in den Papierkorb verschoben und kann dort jederzeit wiederhergestellt werden.",
          "In Papierkorb",
          true
        );
        if (!ok) return;
        entry.deletedAt = Date.now();
        entry.pinned = false;
        entry.updatedAt = Date.now();
        renderEntries(false);
        showToast("In Papierkorb verschoben");
        persistVault({ backgroundCloud: true }).catch((err) => showToast(err?.message || "Sync fehlgeschlagen", "error"));
      } else if (action === "restore-entry") {
        delete entry.deletedAt;
        entry.updatedAt = Date.now();
        renderEntries(false);
        showToast("Eintrag wiederhergestellt");
        persistVault({ backgroundCloud: true }).catch((err) => showToast(err?.message || "Sync fehlgeschlagen", "error"));
      } else if (action === "purge-entry") {
        const ok = await openConfirmModal(
          "Endgültig löschen?",
          `„${entry.title || "Beitrag"}“ und alle zugehörigen verschlüsselten Anhänge werden unwiderruflich gelöscht.`,
          "Endgültig löschen",
          true
        );
        if (!ok) return;
        await permanentlyDeleteEntry(entry);
        await persistVault();
        renderEntries(false);
        showToast("Endgültig gelöscht");
      } else if (action === "copy-totp") {
        const field = entry.fields?.[Number(btn.dataset.idx)];
        if (field && field.type === "totp") {
          try {
            const res = await generateTotp(field);
            await copyText(res.code, field.label || "2FA Code");
            btn.innerHTML = ICONS.check;
            setTimeout(() => { btn.innerHTML = ICONS.copy; }, 1100);
          } catch {
            showToast("2FA-Code konnte nicht berechnet werden", "error");
          }
        }
      } else if (action === "qr-field") {
        const field = entry.fields?.[Number(btn.dataset.idx)];
        if (field) openQrModal(entry, field);
      } else if (action === "copy-field") {
        const field = entry.fields?.[Number(btn.dataset.idx)];
        if (field) {
          copyText(field.value, field.label || "Feld");
          btn.innerHTML = ICONS.check;
          setTimeout(() => { btn.innerHTML = ICONS.copy; }, 1100);
        }
      } else if (action === "toggle-reveal") {
        const idx = Number(btn.dataset.idx);
        const field = entry.fields?.[idx];
        if (!field) return;
        const valEl = rootEl.querySelector(`.field-val[data-entry="${CSS.escape(entry.id)}"][data-idx="${idx}"]`);
        if (!valEl) return;
        const isRevealed = valEl.dataset.revealed === "1";
        valEl.dataset.revealed = isRevealed ? "0" : "1";
        valEl.textContent = isRevealed ? "••••••••" : (field.value || "");
        valEl.classList.toggle("secret-masked", isRevealed);
        valEl.classList.remove("animate-field-reveal");
        void valEl.offsetWidth;
        valEl.classList.add("animate-field-reveal");
        btn.innerHTML = isRevealed ? ICONS.eye : ICONS.eyeOff;
      } else if (action === "play-audio-inline") {
        const att = (entry.attachments || []).find((a) => a.id === btn.dataset.att);
        if (!att) return;
        const slot = btn.closest(".att-row")?.querySelector(`[data-inline-audio="${CSS.escape(att.id)}"]`);
        if (!slot) return;
        if (!slot.classList.contains("hidden") && slot.querySelector("audio")) {
          slot.classList.add("hidden");
          slot.querySelector("audio")?.pause();
          return;
        }
        if (isDriveAttachment(att) && !isDriveConnected()) {
          try {
            await connectGoogleDrive();
          } catch {
            showToast("Bitte Google Drive verbinden, um die Sprachnotiz abzuspielen.", "warn");
            return;
          }
        }
        const existingUrl = state.inlineAudioUrls.get(att.id);
        if (existingUrl) {
          slot.innerHTML = "";
          const audioEl = document.createElement("audio");
          audioEl.src = existingUrl;
          audioEl.controls = true;
          audioEl.playsInline = true;
          audioEl.className = "w-full h-9";
          slot.appendChild(audioEl);
          slot.classList.remove("hidden");
          audioEl.play().catch(() => {});
          return;
        }

        const prevLabel = btn.textContent;
        btn.disabled = true;
        btn.textContent = "Lade...";
        state.activeTransfers++;
        try {
          const blob = await decryptAttachmentToBlob(att, null, "Entschlüssle Audio", ({ pct }) => {
            btn.textContent = `${pct}%`;
          });
          const objUrl = URL.createObjectURL(blob);
          state.inlineAudioUrls.set(att.id, objUrl);
          slot.innerHTML = "";
          const audioEl = document.createElement("audio");
          audioEl.src = objUrl;
          audioEl.controls = true;
          audioEl.playsInline = true;
          audioEl.className = "w-full h-9";
          slot.appendChild(audioEl);
          slot.classList.remove("hidden");
          audioEl.play().catch(() => {});
        } catch (err) {
          showToast(err?.message || "Audio konnte nicht entschlüsselt werden", "error");
        } finally {
          state.activeTransfers = Math.max(0, state.activeTransfers - 1);
          btn.disabled = false;
          btn.textContent = prevLabel;
        }
      } else if (action === "view-attachment") {
        const att = (entry.attachments || []).find((a) => a.id === btn.dataset.att);
        if (att) {
          const ctxList = rootEl.id === "gallery-grid" && activeGalleryViewerList.length > 0
            ? activeGalleryViewerList
            : null;
          openFileViewer(att, getDriveFolderForChannel(entry.channelId), ctxList);
        }
      } else if (action === "download-attachment") {
        const att = (entry.attachments || []).find((a) => a.id === btn.dataset.att);
        if (att) downloadAttachmentDirect(att, getDriveFolderForChannel(entry.channelId));
      }
    });
  });
}

export function renderGalleryGrid(filtered) {
  const gallery = document.getElementById("gallery-grid");
  const filterBar = document.getElementById("gallery-filter-bar");
  const empty = document.getElementById("empty-state");
  const emptyTitle = document.getElementById("empty-state-title");
  const emptyDesc = document.getElementById("empty-state-desc");
  const emptyReset = document.getElementById("empty-reset-btn");

  const allItems = [];
  filtered.forEach((entry) => {
    const ch = resolveChannelForEntry(entry);
    (entry.attachments || []).forEach((att) => {
      allItems.push({ entry, att, ch, mediaCat: getAttachmentMediaCategory(att) });
    });
  });

  // Zähler für Medien-Typ-Filter (Paket 3.2)
  const counts = { all: allItems.length, image: 0, video: 0, pdf: 0, audio: 0 };
  allItems.forEach((it) => {
    if (it.mediaCat === "image") counts.image++;
    else if (it.mediaCat === "video") counts.video++;
    else if (it.mediaCat === "pdf") counts.pdf++;
    else counts.audio++;
  });

  const activeFilter = state.galleryTypeFilter || "all";
  const items = allItems.filter((it) => {
    if (activeFilter === "all") return true;
    if (activeFilter === "audio") return it.mediaCat === "audio" || it.mediaCat === "other";
    return it.mediaCat === activeFilter;
  });

  if (state.sortBy === "title-asc") {
    items.sort((a, b) => String(a.att.name || "").localeCompare(String(b.att.name || ""), "de", { sensitivity: "base" }));
  } else if (state.sortBy === "size-desc") {
    items.sort((a, b) => (Number(b.att.size) || 0) - (Number(a.att.size) || 0));
  } else {
    items.sort((a, b) => (Number(b.att.uploadedAt || b.entry.updatedAt) || 0) - (Number(a.att.uploadedAt || a.entry.updatedAt) || 0));
  }

  activeGalleryViewerList = items.map((it) => ({
    att: it.att,
    category: getDriveFolderForChannel(it.entry.channelId)
  }));

  if (filterBar) {
    if (allItems.length === 0) {
      filterBar.classList.add("hidden");
      filterBar.innerHTML = "";
    } else {
      const totalSize = items.reduce((sum, it) => sum + (Number(it.att.size) || 0), 0);
      const defs = [
        { id: "all", label: "Alle", count: counts.all },
        { id: "image", label: "Fotos", count: counts.image },
        { id: "video", label: "Videos", count: counts.video },
        { id: "pdf", label: "PDFs", count: counts.pdf },
        { id: "audio", label: "Audio & Sonstiges", count: counts.audio }
      ];
      filterBar.classList.remove("hidden");
      filterBar.innerHTML = `<div class="flex items-center gap-1.5 overflow-x-auto no-scrollbar min-w-0 flex-1">
        ${defs.map((d) => {
          const isAct = activeFilter === d.id;
          return `<button type="button" data-gallery-type="${d.id}" class="shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${isAct ? "accent-pill-active" : "bg-white/[0.04] text-zinc-400 border-white/[0.08] hover:text-white hover:bg-white/[0.08]"}"><span>${d.label}</span><span class="text-[10px] font-mono ${isAct ? "opacity-80" : "text-zinc-500"}">${d.count}</span></button>`;
        }).join("")}
      </div>
      <span class="hidden sm:inline text-[11px] font-mono text-zinc-400 shrink-0">${items.length} Dateien · ${formatBytes(totalSize)}</span>`;

      filterBar.querySelectorAll("button[data-gallery-type]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.galleryTypeFilter = btn.dataset.galleryType || "all";
          renderGalleryGrid(filtered);
        });
      });
    }
  }

  if (items.length === 0) {
    gallery.classList.add("hidden");
    gallery.innerHTML = "";
    empty.classList.remove("hidden");
    emptyTitle.textContent = allItems.length > 0 ? "Keine Dateien in diesem Medien-Filter" : "Noch keine Dateien in dieser Galerie";
    emptyDesc.textContent = allItems.length > 0
      ? "Wähle oben einen anderen Medientyp (z. B. Alle) aus."
      : "Lade Fotos, Videos, Sprachnotizen oder PDFs hoch – alle Dateien erscheinen hier verschlüsselt als Galerie.";
    emptyReset.classList.toggle("hidden", !state.searchQuery.trim() && !state.activeTagFilter && !state.onlyExpiringFilter && activeFilter === "all");
    return;
  }

  empty.classList.add("hidden");
  gallery.classList.remove("hidden");

  const showChannelBadge = state.activeChannelId === "all";

  gallery.innerHTML = items.map(({ entry, att, ch }, idx) => {
    const isDrive = isDriveAttachment(att);
    const storageLabel = isDrive ? "Drive" : "Firebase";
    const typeBadge = getAttachmentTypeIconMeta(att);
    const previewBox = renderRichAttachmentPreviewHtml(att, entry.id, {
      canHydrate: canAutoHydrateAttachment(att),
      aspectClass: "aspect-[4/3]"
    });

    return `<article class="glass-card tilt-card stealth-peek entry-card-anim group/att rounded-[22px] overflow-hidden flex flex-col" style="animation-delay:${Math.min(idx, 10) * 35}ms">
      <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entry.id)}" data-att="${escapeHtml(att.id)}" class="relative w-full block focus:outline-none">
        ${previewBox}
        ${showChannelBadge && ch ? `<span class="absolute bottom-2 left-2 max-w-[85%] truncate text-[9px] font-mono px-2 py-0.5 rounded-full bg-black/80 text-zinc-200 border border-white/12">#${escapeHtml(ch.name)}</span>` : ""}
      </button>
      <div class="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
        <div class="flex items-center gap-2 min-w-0">
          <span class="w-7 h-7 rounded-lg bg-white/[0.045] border border-white/[0.08] flex items-center justify-center shrink-0 ${typeBadge.cls}">${typeBadge.icon}</span>
          <div class="min-w-0 flex-1">
            <div class="stealth-target text-xs font-semibold text-white truncate" title="${escapeHtml(att.name)}">${escapeHtml(att.name)}</div>
            <div class="text-[10px] text-zinc-500 font-mono truncate mt-0.5">${storageLabel} · ${formatBytes(att.size)} · ${escapeHtml(entry.title || "Beitrag")}</div>
          </div>
        </div>
        <div class="flex items-center gap-1.5 pt-0.5">
          <button type="button" data-action="download-attachment" data-entry="${escapeHtml(entry.id)}" data-att="${escapeHtml(att.id)}" title="Direkt herunterladen" class="btn-quick-dl w-7 h-7 rounded-full flex items-center justify-center shrink-0">${ICONS.download}</button>
          <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entry.id)}" data-att="${escapeHtml(att.id)}" class="btn-open flex-1 text-[10px] font-semibold py-1.5 rounded-full text-center">Öffnen</button>
        </div>
      </div>
    </article>`;
  }).join("");

  bindEntryCardActions(gallery);
  observeVisiblePreviewSlots(gallery);
}

// =========================================================================
// ENTRY DETAIL MODAL (öffnet alle Felder, Text & Dateien erst auf Klick!)
// =========================================================================
export function closeEntryDetailModal() {
  state.activeDetailEntryId = null;
  const modal = document.getElementById("entry-detail-modal");
  const body = document.getElementById("entry-detail-body");
  const wm = document.getElementById("entry-detail-watermark");
  modal?.classList.add("hidden");
  if (body) body.innerHTML = "";
  if (wm) wm.innerHTML = "";
}

function renderEntryDetailContent(entry) {
  const modal = document.getElementById("entry-detail-modal");
  const titleEl = document.getElementById("entry-detail-title");
  const metaEl = document.getElementById("entry-detail-meta");
  const wmEl = document.getElementById("entry-detail-watermark");
  const pinBtn = document.getElementById("entry-detail-pin-btn");
  const editBtn = document.getElementById("entry-detail-edit-btn");
  const body = document.getElementById("entry-detail-body");
  if (!modal || !body || !entry) return;

  const isTrash = isEntryTrashed(entry);
  const ch = resolveChannelForEntry(entry);
  const entryIconId = inferEntryIconId(entry, ch);
  const expiryHtml = renderExpiryBadgeHtml(entry.expiresAt);

  if (wmEl) {
    wmEl.innerHTML = renderEntryIconSvg(entryIconId, "card-watermark-icon w-20 h-20 sm:w-24 sm:h-24");
  }
  if (titleEl) {
    titleEl.textContent = entry.title || "Beitrag";
  }
  if (metaEl) {
    metaEl.innerHTML = `<span>${escapeHtml(ch.name)}</span>
      ${entry.pinned && !isTrash ? `<span class="text-zinc-600">·</span><span class="accent-text">Angeheftet</span>` : ""}
      ${expiryHtml}
      ${isTrash && entry.deletedAt ? `<span class="text-zinc-600">·</span><span class="text-rose-300">Gelöscht ${escapeHtml(formatChatTimestamp(entry.deletedAt))}</span>` : ""}`;
  }
  if (pinBtn) {
    pinBtn.classList.toggle("hidden", isTrash);
    pinBtn.innerHTML = ICONS.pin;
    pinBtn.title = entry.pinned ? "Lösen" : "Anheften";
    pinBtn.className = `w-9 h-9 rounded-xl border flex items-center justify-center transition-colors ${
      entry.pinned
        ? "accent-text bg-white/[0.11] border-white/25"
        : "bg-white/[0.05] hover:bg-white/[0.12] border-white/10 text-zinc-300 hover:text-white"
    }`;
  }
  if (editBtn) {
    editBtn.classList.toggle("hidden", isTrash);
  }

  const tags = normalizeEntryTags(entry);
  const tagsHtml = tags.length > 0
    ? `<div class="flex items-center gap-1.5 flex-wrap">${tags.map((t) => renderTagPillHtml(t, { clickable: !isTrash, active: state.activeTagFilter === t.name })).join("")}</div>`
    : "";

  const fieldsHtml = renderFieldsRowsHtml(entry);
  const noteText = String(entry.note || "").trim();
  const noteHtml = noteText
    ? `<div class="bento-node px-3.5 py-3 flex items-start gap-2.5 min-w-0">
        <span class="bento-icon-box text-zinc-400 mt-0.5" title="Text / Notiz">${ICONS.noteText}</span>
        <div class="min-w-0 flex-1">
          <div class="text-[10px] font-semibold uppercase tracking-[0.09em] text-zinc-500">Text / Notiz</div>
          <div class="stealth-target text-xs sm:text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words mt-1">${formatChatTextWithSpoilers(noteText, isTrash ? "" : entry.id)}</div>
        </div>
      </div>`
    : "";

  const attList = entry.attachments || [];
  const attachmentsHtml = attList.map((att) => renderAttachmentRowHtml(entry.id, att)).join("");
  const attGridCls = attList.length > 1 ? "grid grid-cols-1 sm:grid-cols-2 gap-3" : "space-y-2.5";

  const emptyContentHtml = !fieldsHtml && !noteHtml && !attachmentsHtml
    ? `<div class="rounded-2xl bg-white/[0.025] border border-white/[0.07] p-6 text-center text-xs text-zinc-400">Dieser Eintrag enthält aktuell noch keine weiteren Inhalte. Tippe oben auf „Bearbeiten“, um Text, Passwörter oder Dateien hinzuzufügen.</div>`
    : "";

  const trashFooterHtml = isTrash
    ? `<div class="pt-3 border-t border-white/[0.07] flex items-center justify-end gap-2">
        <button type="button" data-action="restore-entry" data-entry="${escapeHtml(entry.id)}" class="px-4 py-2 rounded-full text-xs font-semibold bg-emerald-400/15 hover:bg-emerald-400/25 text-emerald-200 border border-emerald-400/30 inline-flex items-center gap-1.5 transition-colors">${ICONS.restore}<span>Wiederherstellen</span></button>
        <button type="button" data-action="purge-entry" data-entry="${escapeHtml(entry.id)}" class="px-4 py-2 rounded-full text-xs font-semibold bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/30 inline-flex items-center gap-1.5 transition-colors">${ICONS.trash}<span>Endgültig löschen</span></button>
      </div>`
    : "";

  body.innerHTML = `
    ${tagsHtml}
    ${fieldsHtml ? `<div class="space-y-2">${fieldsHtml}</div>` : ""}
    ${noteHtml}
    ${attachmentsHtml ? `<div class="space-y-2.5"><div class="text-[10px] font-semibold uppercase tracking-[0.11em] text-zinc-500">Dateien · ${attList.length}</div><div class="${attGridCls}">${attachmentsHtml}</div></div>` : ""}
    ${emptyContentHtml}
    ${trashFooterHtml}
  `;

  bindEntryCardActions(body);
  observeVisiblePreviewSlots(body);
  refreshVisibleTotpWidgets();
}

export function openEntryDetailModal(entryId) {
  const entry = state.entries.find((e) => e.id === entryId);
  if (!entry) return;
  state.activeDetailEntryId = entry.id;
  renderEntryDetailContent(entry);
  document.getElementById("entry-detail-modal")?.classList.remove("hidden");
}

let lastMasonryColCount = 0;

function getMasonryColCount() {
  if (typeof window === "undefined") return 3;
  if (window.innerWidth >= 1280) return 3;
  if (window.innerWidth >= 768) return 2;
  return 1;
}

function estimateCardWeight(entry, summary, tagsCount, badgesCount) {
  let w = 210;
  const titleLen = String(entry?.title || "").length;
  if (titleLen > 24) w += 28;
  if (titleLen > 48) w += 24;
  if (summary.length > 42) w += 22;
  if (badgesCount > 2) w += 32;
  if (tagsCount > 0) w += 34;
  if (entry?.expiresAt) w += 12;
  if (entry?.deletedAt) w += 18;
  return w;
}

export function initEntryDetailModal() {
  const modal = document.getElementById("entry-detail-modal");
  document.getElementById("close-entry-detail-modal")?.addEventListener("click", closeEntryDetailModal);
  modal?.addEventListener("click", (e) => {
    if (e.target === modal) closeEntryDetailModal();
  });
  document.getElementById("entry-detail-pin-btn")?.addEventListener("click", () => {
    const entry = state.entries.find((e) => e.id === state.activeDetailEntryId);
    if (!entry || isEntryTrashed(entry)) return;
    entry.pinned = !entry.pinned;
    renderEntries(false);
    showToast(entry.pinned ? "Angeheftet" : "Anheftung entfernt");
    persistVault({ backgroundCloud: true }).catch((err) => showToast(err?.message || "Sync fehlgeschlagen", "error"));
  });
  document.getElementById("entry-detail-edit-btn")?.addEventListener("click", () => {
    const entry = state.entries.find((e) => e.id === state.activeDetailEntryId);
    if (!entry || isEntryTrashed(entry)) return;
    openEntryModal(entry);
  });

  // Masonry-Spalten nur bei echtem Breakpoint-Wechsel neu verteilen (0 unnötige Re-Renders)
  let resizeTimer = null;
  window.addEventListener("resize", () => {
    if (!state.isUnlocked) return;
    if (state.viewMode !== "cards" && state.activeChannelId !== "trash") return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      const nextCols = getMasonryColCount();
      if (nextCols !== lastMasonryColCount) {
        renderEntries(false);
      }
    }, 120);
  }, { passive: true });
}

function buildOverviewCardSummary(entry) {
  const fields = Array.isArray(entry.fields) ? entry.fields : [];
  const atts = Array.isArray(entry.attachments) ? entry.attachments : [];
  const noteText = String(entry.note || "").trim();

  const totpFields = fields.filter((f) => f.type === "totp");
  const secretFields = fields.filter((f) => f.secret && f.type !== "totp");
  const openFields = fields.filter((f) => !f.secret && f.type !== "totp");

  // Sichere Kurzbeschreibung (niemals Klartext-Geheimwerte oder Spoiler leaken!)
  let summary = "";
  if (noteText) {
    const safePreview = noteText
      .replace(/\|\|([^|]+)\|\|/g, "••••")
      .replace(/^\[[xX ]\]\s*/gm, "• ")
      .replace(/\s+/g, " ")
      .trim();
    summary = safePreview.length > 105 ? `${safePreview.slice(0, 102)}…` : safePreview;
  } else if (atts.length > 0 && fields.length === 0) {
    const totalSize = formatBytes(getEntryAttachmentBytes(entry));
    summary = `${atts.length} verschlüsselte ${atts.length === 1 ? "Datei" : "Dateien"} · ${totalSize}`;
  } else if (fields.length > 0) {
    const labels = fields.map((f) => f.label || (f.secret ? "Passwort" : "Feld")).filter(Boolean).slice(0, 3);
    summary = labels.length > 0 ? labels.join(" · ") : "Verschlüsselte Zugangsdaten";
  } else {
    summary = "Verschlüsselter Eintrag";
  }

  // Kompakte Inhalts-Hinweise mit passenden, unterschiedlichen Icons (Passwort / 2FA / Text / Datei)
  const badges = [];
  if (secretFields.length > 0) {
    badges.push({
      icon: ICONS.key,
      label: secretFields.length === 1 ? "1 Passwort" : `${secretFields.length} Passwörter`,
      cls: "text-zinc-200"
    });
  }
  if (totpFields.length > 0) {
    badges.push({
      icon: ICONS.totp,
      label: totpFields.length === 1 ? "2FA" : `${totpFields.length}× 2FA`,
      cls: "text-cyan-200"
    });
  }
  if (openFields.length > 0 && secretFields.length === 0 && totpFields.length === 0) {
    badges.push({
      icon: ICONS.hash,
      label: openFields.length === 1 ? "1 Feld" : `${openFields.length} Felder`,
      cls: "text-zinc-300"
    });
  }
  if (noteText) {
    badges.push({
      icon: ICONS.noteText,
      label: "Text",
      cls: "text-zinc-300"
    });
  }
  if (atts.length > 0) {
    const firstBadge = getAttachmentTypeIconMeta(atts[0]);
    const totalSize = formatBytes(getEntryAttachmentBytes(entry));
    badges.push({
      icon: firstBadge.icon,
      label: `${atts.length === 1 ? "1 Datei" : `${atts.length} Dateien`} · ${totalSize}`,
      cls: firstBadge.cls
    });
  }

  return { summary, badges };
}

function syncOpenEntryDetailModal() {
  if (!state.activeDetailEntryId) return;
  const detailModal = document.getElementById("entry-detail-modal");
  if (!detailModal || detailModal.classList.contains("hidden")) {
    state.activeDetailEntryId = null;
    return;
  }
  const activeDetail = state.entries.find((e) => e.id === state.activeDetailEntryId);
  if (!activeDetail) {
    closeEntryDetailModal();
    return;
  }
  const inTrashNow = isEntryTrashed(activeDetail);
  const viewingTrash = state.activeChannelId === "trash";
  if (inTrashNow !== viewingTrash) {
    closeEntryDetailModal();
    return;
  }
  renderEntryDetailContent(activeDetail);
}

export function renderEntries(animateCards = true) {
  stopPreviewHydration();
  revokeAllInlineAudioUrls();
  syncOpenEntryDetailModal();
  const grid = document.getElementById("entries-grid");
  const chatWrap = document.getElementById("chat-stream-wrap");
  const gallery = document.getElementById("gallery-grid");
  const galleryFilterBar = document.getElementById("gallery-filter-bar");
  const empty = document.getElementById("empty-state");
  const emptyTitle = document.getElementById("empty-state-title");
  const emptyDesc = document.getElementById("empty-state-desc");
  const emptyReset = document.getElementById("empty-reset-btn");
  const emptyAddBtn = document.getElementById("empty-add-btn");
  const countEl = document.getElementById("entry-count");

  const isTrash = state.activeChannelId === "trash";
  const filtered = getFilteredEntries();
  updateOverviewStats();
  renderCategories();
  renderEntryFilterBar();
  renderTagFilterBar();

  if (countEl) countEl.textContent = `${filtered.length} ${filtered.length === 1 ? "Eintrag" : "Einträge"}`;

  const emptyTrashBtn = document.getElementById("empty-trash-btn");
  if (emptyTrashBtn) emptyTrashBtn.classList.toggle("hidden", !isTrash || getTrashedEntries().length === 0);

  grid.classList.add("hidden");
  chatWrap.classList.add("hidden");
  gallery.classList.add("hidden");
  galleryFilterBar?.classList.add("hidden");

  if (!isTrash && state.viewMode === "gallery") {
    renderGalleryGrid(filtered);
    return;
  }

  if (filtered.length === 0) {
    grid.innerHTML = "";
    document.getElementById("chat-stream").innerHTML = "";
    empty.classList.remove("hidden");
    const hasFilter =
      state.searchQuery.trim() !== "" ||
      Boolean(state.activeTagFilter) ||
      state.onlyExpiringFilter ||
      (state.entryTypeFilter && state.entryTypeFilter !== "all");
    const activeCh = getActiveChannel();
    if (emptyAddBtn) emptyAddBtn.classList.toggle("hidden", isTrash);

    if (isTrash) {
      emptyTitle.textContent = "Papierkorb ist leer";
      emptyDesc.textContent = "Gelöschte Einträge landen zuerst hier und können jederzeit wiederhergestellt werden.";
      emptyReset.classList.add("hidden");
    } else if (hasFilter) {
      emptyTitle.textContent = "Keine Treffer";
      emptyDesc.textContent = "Für deine Suche oder aktiven Filter wurden keine Einträge gefunden.";
      emptyReset.classList.remove("hidden");
    } else if (state.viewMode === "chat") {
      emptyTitle.textContent = activeCh ? `Willkommen in #${activeCh.name}` : "Noch keine Nachrichten";
      emptyDesc.textContent = "Tippe einfach unten in die Leiste (inkl. [ ] Checklisten, ||Spoiler||, Passwort-Karten oder Dateien).";
      emptyReset.classList.add("hidden");
    } else {
      emptyTitle.textContent = activeCh ? `#${activeCh.name} ist noch leer` : "Noch keine Einträge";
      emptyDesc.textContent = "Lege deinen ersten Eintrag mit einer Schnell-Vorlage an oder ziehe Dateien direkt ins Fenster.";
      emptyReset.classList.add("hidden");
    }
    return;
  }

  empty.classList.add("hidden");
  if (emptyAddBtn) emptyAddBtn.classList.remove("hidden");

  if (!isTrash && state.viewMode === "chat") {
    renderChatStream(filtered, animateCards, {
      renderFieldsRowsHtml,
      renderAttachmentRowHtml,
      bindEntryCardActions
    });
    observeVisiblePreviewSlots(document.getElementById("chat-stream"));
    refreshVisibleTotpWidgets();
    return;
  }

  // KARTEN- & PAPIERKORB-MODUS (Lückenloses Masonry-Packing + schlichter Dimension-Stil)
  grid.classList.remove("hidden");
  const sortedCards = sortCardsEntries(filtered, isTrash);

  const renderedCards = sortedCards.map((entry, cardIdx) => {
    const ch = resolveChannelForEntry(entry);
    const entryIconId = inferEntryIconId(entry, ch);
    const tags = normalizeEntryTags(entry);
    const tagsHtml = tags.length > 0
      ? `<div class="flex items-center gap-1.5 flex-wrap">${tags.map((t) => renderTagPillHtml(t, { clickable: !isTrash, active: state.activeTagFilter === t.name })).join("")}</div>`
      : "";
    const expiryHtml = renderExpiryBadgeHtml(entry.expiresAt);
    const { summary, badges } = buildOverviewCardSummary(entry);

    const badgesHtml = badges.length > 0
      ? `<div class="flex items-center gap-1.5 flex-wrap">${badges.map((b) =>
          `<span class="entry-meta-badge inline-flex items-center gap-1.5 text-[11px] font-medium px-2.5 py-1 rounded-lg bg-white/[0.032] border border-white/[0.068] ${b.cls}">${b.icon}<span>${escapeHtml(b.label)}</span></span>`
        ).join("")}</div>`
      : "";

    const cardActions = isTrash
      ? `<div class="flex items-center gap-1.5 shrink-0">
          <button type="button" data-action="restore-entry" data-entry="${escapeHtml(entry.id)}" title="Wiederherstellen" class="px-2.5 py-1 rounded-xl text-[11px] font-semibold bg-emerald-400/15 hover:bg-emerald-400/25 text-emerald-200 border border-emerald-400/30 flex items-center gap-1 transition-colors">${ICONS.restore}<span>Retten</span></button>
          <button type="button" data-action="purge-entry" data-entry="${escapeHtml(entry.id)}" title="Endgültig löschen" aria-label="Endgültig löschen" class="p-1.5 rounded-xl text-rose-300 bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/25 transition-colors">${ICONS.trash}</button>
        </div>`
      : `<div class="flex items-center gap-1 shrink-0 transition-opacity duration-200 ${entry.pinned ? "opacity-90" : "opacity-65 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100"}">
          <button type="button" data-action="toggle-pin" data-entry="${escapeHtml(entry.id)}" title="${entry.pinned ? "Lösen" : "Anheften"}" class="w-7 h-7 rounded-lg flex items-center justify-center ${entry.pinned ? "accent-text bg-white/[0.09] border-white/20" : "text-zinc-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.08]"} border transition-colors">${ICONS.pin}</button>
          <button type="button" data-action="edit-entry" data-entry="${escapeHtml(entry.id)}" title="Bearbeiten" aria-label="Bearbeiten" class="w-7 h-7 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] transition-colors">${ICONS.edit}</button>
        </div>`;

    const animStyle = animateCards ? `style="animation-delay:${Math.min(cardIdx, 8) * 38}ms"` : "";
    const html = `<article data-entry-card="${escapeHtml(entry.id)}" data-open-detail-card="${escapeHtml(entry.id)}" class="glass-card group stealth-peek relative overflow-hidden cursor-pointer ${entry.pinned && !isTrash ? "border-white/20" : ""} ${isTrash ? "border-rose-500/15 opacity-90" : ""} ${animateCards ? "entry-card-anim" : ""} rounded-[24px] p-5 sm:p-6 flex flex-col justify-between gap-4 min-w-0" ${animStyle}>
      ${renderEntryIconSvg(entryIconId, "card-chunky-icon w-[66px] h-[66px] sm:w-[74px] sm:h-[74px]")}

      <div class="relative z-10 pr-20 min-w-0">
        <h3 class="stealth-target entry-title-accent text-lg sm:text-[21px] font-bold tracking-[-0.025em] leading-snug break-words">${escapeHtml(entry.title || "Beitrag")}</h3>
        <div class="flex items-center gap-1.5 flex-wrap mt-1.5">
          <span class="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-500">${escapeHtml(ch.name)}</span>
          ${entry.pinned && !isTrash ? `<span class="text-zinc-600 text-[10px]">·</span><span class="text-[10px] font-semibold uppercase tracking-[0.12em] accent-text">Angeheftet</span>` : ""}
          ${expiryHtml}
        </div>
        ${isTrash && entry.deletedAt ? `<div class="text-[10px] text-rose-300/80 font-mono mt-1">Gelöscht: ${escapeHtml(formatChatTimestamp(entry.deletedAt))}</div>` : ""}
      </div>

      <div class="relative z-10 space-y-3">
        <p class="stealth-target text-xs sm:text-[13px] text-zinc-400 leading-relaxed line-clamp-2 break-words pr-14">${escapeHtml(summary)}</p>
        <div class="flex items-center justify-between gap-2 min-h-[28px]">
          <div class="min-w-0 flex-1">${badgesHtml}</div>
          ${cardActions}
        </div>
        ${tagsHtml}
      </div>

      <div class="relative z-10 pt-1">
        <button type="button" data-action="open-entry-detail" data-entry="${escapeHtml(entry.id)}" class="btn-dimension py-2.5 px-4 text-xs sm:text-[13px] font-semibold">
          <span>Inhalt öffnen</span>
          <span class="btn-arrow">→</span>
        </button>
      </div>
    </article>`;

    return {
      html,
      weight: estimateCardWeight(entry, summary, tags.length, badges.length)
    };
  });

  // Lückenloses Masonry-Spalten-Packing: Karten rücken direkt unter kürzere Kacheln nach oben auf!
  const colCount = getMasonryColCount();
  lastMasonryColCount = colCount;
  if (colCount <= 1) {
    grid.innerHTML = renderedCards.map((c) => c.html).join("");
  } else {
    const cols = Array.from({ length: colCount }, () => []);
    const heights = new Array(colCount).fill(0);
    renderedCards.forEach((card, idx) => {
      let targetCol = idx;
      if (idx >= colCount) {
        targetCol = 0;
        for (let c = 1; c < colCount; c++) {
          if (heights[c] < heights[targetCol]) targetCol = c;
        }
      }
      cols[targetCol].push(card.html);
      heights[targetCol] += card.weight;
    });
    grid.innerHTML = cols
      .map((items) => `<div class="masonry-col flex flex-col gap-4 min-w-0">${items.join("")}</div>`)
      .join("");
  }

  // Klick auf Kachelfläche öffnet ebenfalls direkt das Detail-Modal (Buttons wie Pin/Edit/Tag bleiben unabhängig)
  grid.querySelectorAll("article[data-open-detail-card]").forEach((card) => {
    card.addEventListener("click", (e) => {
      if (e.target.closest("button, a")) return;
      if (state.stealthBlur) return;
      openEntryDetailModal(card.dataset.openDetailCard);
    });
  });

  bindEntryCardActions(grid);
}
