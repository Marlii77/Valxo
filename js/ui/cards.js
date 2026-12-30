// =========================================================================
// KARTEN- & GALERIE-ANSICHT, GEMEINSAME EINTRAGS-AKTIONEN & VIEW-ORCHESTRIERUNG
// =========================================================================

import { ICONS } from "../config.js";
import {
  state,
  getActiveChannel,
  resolveChannelForEntry,
  getDriveFolderForChannel,
  getChannelIcon,
  formatChatTextWithSpoilers,
  escapeHtml,
  formatBytes,
  inferMimeType,
  getAttachmentIcon,
  renderAttachmentThumbHtml
} from "../state.js";
import {
  deleteEncryptedFileChunks,
  persistVault
} from "../firebase.js";
import { deleteDriveFile } from "../drive.js";
import {
  showToast,
  copyText,
  openConfirmModal,
  openEntryModal
} from "./modals.js";
import { openFileViewer, downloadAttachmentDirect } from "./viewer.js";
import { updateOverviewStats, renderCategories } from "./channels.js";
import { renderChatStream } from "./chat.js";

export function getFilteredEntries() {
  const q = state.searchQuery.trim().toLowerCase();
  return state.entries.filter((entry) => {
    if (state.activeChannelId !== "all" && entry.channelId !== state.activeChannelId) {
      return false;
    }
    if (!q) return true;
    const ch = resolveChannelForEntry(entry);
    const haystacks = [
      entry.title || "",
      entry.category || "",
      ch?.name || "",
      entry.note || "",
      ...(entry.fields || []).map((f) => `${f.label || ""} ${f.secret ? "" : (f.value || "")}`),
      ...(entry.attachments || []).map((a) => a.name || "")
    ];
    return haystacks.some((text) => String(text).toLowerCase().includes(q));
  });
}

export function renderAttachmentRowHtml(entryId, att) {
  const isDrive = att.storage === "drive";
  const badge = isDrive ? "Drive" : "Firebase";
  const fmt = att.format ? ` · ${escapeHtml(att.format)}` : "";
  return `<div class="att-row w-full rounded-xl bg-white/[0.035] hover:bg-white/[0.065] border border-white/[0.07] hover:border-white/[0.13] p-2 flex items-center justify-between gap-2 transition-all min-w-0">
    <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entryId)}" data-att="${escapeHtml(att.id)}" class="flex items-center gap-2.5 min-w-0 flex-1 text-left focus:outline-none">
      ${renderAttachmentThumbHtml(att)}
      <div class="min-w-0 flex-1">
        <div class="text-xs font-medium text-zinc-100 truncate">${escapeHtml(att.name)}</div>
        <div class="text-[10px] text-zinc-500 font-mono truncate mt-0.5">${badge}${fmt} · ${formatBytes(att.size)}</div>
      </div>
    </button>
    <div class="flex items-center gap-1.5 shrink-0">
      <button type="button" data-action="download-attachment" data-entry="${escapeHtml(entryId)}" data-att="${escapeHtml(att.id)}" title="Direkt herunterladen" aria-label="Direkt herunterladen" class="btn-quick-dl w-7 h-7 rounded-full flex items-center justify-center">
        ${ICONS.download}
      </button>
      <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entryId)}" data-att="${escapeHtml(att.id)}" class="btn-open text-[10px] font-semibold px-2.5 py-1.5 rounded-full">
        Öffnen
      </button>
    </div>
  </div>`;
}

export function renderFieldsRowsHtml(entry) {
  return (entry.fields || []).map((field, idx) => {
    const isSecret = Boolean(field.secret);
    return `<div class="rounded-xl bg-black/35 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2 min-w-0 transition-colors hover:border-white/[0.12]">
      <div class="min-w-0 flex-1">
        <div class="text-[10px] font-medium text-zinc-500 truncate">${escapeHtml(field.label || "Feld")}</div>
        <div class="field-val text-xs sm:text-sm font-mono text-zinc-100 break-all mt-0.5 ${isSecret ? "secret-masked" : ""}" data-entry="${escapeHtml(entry.id)}" data-idx="${idx}" data-revealed="0">${isSecret ? "••••••••" : escapeHtml(field.value || "")}</div>
      </div>
      <div class="flex items-center gap-1 shrink-0">
        ${isSecret ? `<button type="button" data-action="toggle-reveal" data-entry="${escapeHtml(entry.id)}" data-idx="${idx}" title="Ein-/Ausblenden" aria-label="Ein-/Ausblenden" class="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors">${ICONS.eye}</button>` : ""}
        <button type="button" data-action="copy-field" data-entry="${escapeHtml(entry.id)}" data-idx="${idx}" title="Kopieren" aria-label="Kopieren" class="p-1.5 rounded-lg text-zinc-400 hover:text-emerald-300 hover:bg-white/10 transition-colors">${ICONS.copy}</button>
      </div>
    </div>`;
  }).join("");
}

export function bindEntryCardActions(rootEl) {
  if (!rootEl) return;

  // Spoiler im Chat/Notiz klickbar machen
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
      const entry = state.entries.find((e) => e.id === btn.dataset.entry);
      if (!entry) return;

      if (action === "edit-entry") {
        openEntryModal(entry);
      } else if (action === "toggle-pin") {
        entry.pinned = !entry.pinned;
        await persistVault();
        renderEntries(false);
        showToast(entry.pinned ? "Angeheftet" : "Anheftung entfernt");
      } else if (action === "delete-quick") {
        const ok = await openConfirmModal(
          "Beitrag löschen?",
          "Möchtest du diesen Beitrag inklusive aller verschlüsselten Anhänge dauerhaft löschen?",
          "Löschen",
          true
        );
        if (!ok) return;
        for (const att of entry.attachments || []) {
          if (att.storage === "drive" && att.driveFileId) await deleteDriveFile(att.driveFileId);
          else if (att.storage === "firebase") await deleteEncryptedFileChunks(att, state.user.uid);
        }
        state.entries = state.entries.filter((e) => e.id !== entry.id);
        await persistVault();
        renderEntries(false);
        showToast("Gelöscht");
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
      } else if (action === "view-attachment") {
        const att = (entry.attachments || []).find((a) => a.id === btn.dataset.att);
        if (att) openFileViewer(att, getDriveFolderForChannel(entry.channelId));
      } else if (action === "download-attachment") {
        const att = (entry.attachments || []).find((a) => a.id === btn.dataset.att);
        if (att) downloadAttachmentDirect(att, getDriveFolderForChannel(entry.channelId));
      }
    });
  });
}

export function renderGalleryGrid(filtered) {
  const gallery = document.getElementById("gallery-grid");
  const empty = document.getElementById("empty-state");
  const emptyTitle = document.getElementById("empty-state-title");
  const emptyDesc = document.getElementById("empty-state-desc");
  const emptyReset = document.getElementById("empty-reset-btn");

  const items = [];
  filtered
    .slice()
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0))
    .forEach((entry) => {
      (entry.attachments || []).forEach((att) => {
        items.push({ entry, att });
      });
    });

  if (items.length === 0) {
    gallery.classList.add("hidden");
    gallery.innerHTML = "";
    empty.classList.remove("hidden");
    emptyTitle.textContent = "Noch keine Dateien in dieser Galerie";
    emptyDesc.textContent = "Lade Fotos, Videos oder PDFs in diesem Channel hoch – alle Dateien erscheinen hier verschlüsselt als Galerie.";
    emptyReset.classList.toggle("hidden", state.searchQuery.trim() === "");
    return;
  }

  empty.classList.add("hidden");
  gallery.classList.remove("hidden");

  gallery.innerHTML = items.map(({ entry, att }, idx) => {
    const mime = inferMimeType(att.name, att.type).toLowerCase();
    const isVideo = mime.startsWith("video/");
    const hasThumb = att.thumb && typeof att.thumb === "string" && att.thumb.startsWith("data:image/");
    const badge = att.storage === "drive" ? "Drive" : "Firebase";

    const mediaBox = hasThumb
      ? `<img src="${att.thumb}" alt="" loading="lazy" class="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" />
         ${isVideo ? `<span class="absolute inset-0 bg-black/30 flex items-center justify-center"><span class="w-9 h-9 rounded-full bg-black/60 border border-white/20 flex items-center justify-center">${ICONS.playTiny}</span></span>` : ""}`
      : `<div class="w-full h-full flex flex-col items-center justify-center gap-2 text-emerald-300/80 bg-white/[0.02]">
           <div class="scale-150">${getAttachmentIcon(att.type, att.name)}</div>
           <span class="text-[10px] font-mono text-zinc-500 uppercase">${escapeHtml((att.name.split(".").pop() || "DATEI").slice(0, 5))}</span>
         </div>`;

    return `<article class="glass-card entry-card-anim group rounded-2xl overflow-hidden flex flex-col" style="animation-delay:${Math.min(idx, 10) * 35}ms">
      <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entry.id)}" data-att="${escapeHtml(att.id)}" class="relative aspect-square w-full bg-black/40 overflow-hidden focus:outline-none">
        ${mediaBox}
        <span class="absolute top-2 left-2 text-[9px] font-mono font-semibold px-2 py-0.5 rounded-full bg-black/70 backdrop-blur-md text-zinc-200 border border-white/10">${badge}</span>
      </button>
      <div class="p-3 space-y-2 flex-1 flex flex-col justify-between">
        <div class="min-w-0">
          <div class="text-xs font-medium text-white truncate" title="${escapeHtml(att.name)}">${escapeHtml(att.name)}</div>
          <div class="text-[10px] text-zinc-500 font-mono truncate mt-0.5">${formatBytes(att.size)} · ${escapeHtml(entry.title || "Beitrag")}</div>
        </div>
        <div class="flex items-center gap-1.5 pt-1">
          <button type="button" data-action="download-attachment" data-entry="${escapeHtml(entry.id)}" data-att="${escapeHtml(att.id)}" title="Direkt herunterladen" class="btn-quick-dl w-7 h-7 rounded-full flex items-center justify-center shrink-0">${ICONS.download}</button>
          <button type="button" data-action="view-attachment" data-entry="${escapeHtml(entry.id)}" data-att="${escapeHtml(att.id)}" class="btn-open flex-1 text-[10px] font-semibold py-1.5 rounded-full text-center">Öffnen</button>
        </div>
      </div>
    </article>`;
  }).join("");

  bindEntryCardActions(gallery);
}

export function renderEntries(animateCards = true) {
  const grid = document.getElementById("entries-grid");
  const chatWrap = document.getElementById("chat-stream-wrap");
  const gallery = document.getElementById("gallery-grid");
  const empty = document.getElementById("empty-state");
  const emptyTitle = document.getElementById("empty-state-title");
  const emptyDesc = document.getElementById("empty-state-desc");
  const emptyReset = document.getElementById("empty-reset-btn");
  const countEl = document.getElementById("entry-count");

  const filtered = getFilteredEntries();
  updateOverviewStats();
  renderCategories();
  if (countEl) countEl.textContent = `${filtered.length} ${filtered.length === 1 ? "Eintrag" : "Einträge"}`;

  // Erst alle 3 Views verstecken
  grid.classList.add("hidden");
  chatWrap.classList.add("hidden");
  gallery.classList.add("hidden");

  if (state.viewMode === "gallery") {
    renderGalleryGrid(filtered);
    return;
  }

  if (filtered.length === 0) {
    grid.innerHTML = "";
    document.getElementById("chat-stream").innerHTML = "";
    empty.classList.remove("hidden");
    const hasSearch = state.searchQuery.trim() !== "";
    const activeCh = getActiveChannel();
    if (hasSearch) {
      emptyTitle.textContent = "Keine Treffer";
      emptyDesc.textContent = "Für deine Suche wurden keine passenden Einträge gefunden.";
      emptyReset.classList.remove("hidden");
    } else if (state.viewMode === "chat") {
      emptyTitle.textContent = activeCh ? `Willkommen in #${activeCh.name}` : "Noch keine Nachrichten";
      emptyDesc.textContent = "Tippe einfach unten in die Leiste (inkl. ||Spoiler||, Passwort-Karten über das Schlüssel-Icon oder Dateien).";
      emptyReset.classList.add("hidden");
    } else {
      emptyTitle.textContent = activeCh ? `#${activeCh.name} ist noch leer` : "Noch keine Einträge";
      emptyDesc.textContent = "Lege deinen ersten Eintrag an oder wechsle oben auf den Chat-Modus zum schnellen Reinwerfen.";
      emptyReset.classList.add("hidden");
    }
    return;
  }

  empty.classList.add("hidden");

  if (state.viewMode === "chat") {
    renderChatStream(filtered, animateCards, {
      renderFieldsRowsHtml,
      renderAttachmentRowHtml,
      bindEntryCardActions
    });
    return;
  }

  // KARTEN-MODUS (Angeheftete zuerst, dann neueste)
  grid.classList.remove("hidden");
  const sortedCards = filtered.slice().sort((a, b) => {
    if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1;
    return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
  });

  grid.innerHTML = sortedCards.map((entry, cardIdx) => {
    const ch = resolveChannelForEntry(entry);
    const fieldsHtml = renderFieldsRowsHtml(entry);
    const attachmentsHtml = (entry.attachments || []).map((att) => renderAttachmentRowHtml(entry.id, att)).join("");
    const noteText = String(entry.note || "").trim();
    const noteHtml = noteText
      ? `<div class="text-xs text-zinc-400 leading-relaxed whitespace-pre-wrap break-words border-t border-white/[0.06] pt-3">${formatChatTextWithSpoilers(noteText)}</div>`
      : "";

    const animStyle = animateCards ? `style="animation-delay:${Math.min(cardIdx, 8) * 42}ms"` : "";
    return `<article class="glass-card ${entry.pinned ? "border-emerald-400/25" : ""} ${animateCards ? "entry-card-anim" : ""} rounded-2xl p-4 sm:p-5 flex flex-col gap-3.5 min-w-0" ${animStyle}>
      <div class="flex items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <span class="inline-flex items-center gap-1 text-[10px] font-medium text-zinc-300 bg-white/[0.06] border border-white/[0.08] px-2.5 py-1 rounded-full">${getChannelIcon(ch)}<span>${escapeHtml(ch.name)}</span></span>
            ${entry.pinned ? `<span class="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-300 bg-emerald-400/10 border border-emerald-400/20 px-2 py-0.5 rounded-full">Angeheftet</span>` : ""}
          </div>
          <h3 class="text-sm sm:text-base font-semibold text-white tracking-tight mt-2.5 break-words">${escapeHtml(entry.title || "Beitrag")}</h3>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" data-action="toggle-pin" data-entry="${escapeHtml(entry.id)}" title="${entry.pinned ? "Lösen" : "Anheften"}" class="p-2 rounded-xl ${entry.pinned ? "text-emerald-300 bg-emerald-400/15 border-emerald-400/25" : "text-zinc-400 hover:text-emerald-300 bg-white/[0.04] hover:bg-white/[0.1] border-white/[0.07]"} border transition-colors">${ICONS.pin}</button>
          <button type="button" data-action="edit-entry" data-entry="${escapeHtml(entry.id)}" title="Bearbeiten" aria-label="Bearbeiten" class="p-2 rounded-xl text-zinc-400 hover:text-white bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.07] transition-colors">${ICONS.edit}</button>
        </div>
      </div>
      ${fieldsHtml ? `<div class="space-y-2">${fieldsHtml}</div>` : ""}
      ${attachmentsHtml ? `<div class="space-y-2 ${fieldsHtml ? "pt-2 border-t border-white/[0.06]" : ""}"><div class="text-[10px] uppercase tracking-wider text-zinc-500 font-medium">Anhänge</div>${attachmentsHtml}</div>` : ""}
      ${noteHtml}
    </article>`;
  }).join("");

  // Subtiler Maus-Spotlight-Effekt auf Desktop-Karten
  grid.querySelectorAll("article.glass-card").forEach((card) => {
    card.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty("--mx", `${e.clientX - rect.left}px`);
      card.style.setProperty("--my", `${e.clientY - rect.top}px`);
    });
  });

  bindEntryCardActions(grid);
}
