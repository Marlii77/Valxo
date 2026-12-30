// =========================================================================
// DISCORD-STYLE CHANNELS, SIDEBAR, MOBILE DRAWER, PAPIERKORB & CHANNEL-MODAL
// =========================================================================

import { ICONS } from "../config.js";
import {
  state,
  getActiveEntries,
  getTrashedEntries,
  getExpiringEntriesCount,
  getChannelById,
  getActiveChannel,
  getChannelIcon,
  escapeHtml,
  generateId,
  formatBytes
} from "../state.js";
import { persistVault } from "../firebase.js";
import { showToast, openConfirmModal } from "./modals.js";

const hooks = {
  renderEntries: () => {},
  lockVault: () => {},
  openSettingsModal: () => {}
};

const prefersReducedMotion = () =>
  typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

function animateStatNumber(el, targetVal) {
  if (!el) return;
  const target = Math.max(0, Math.round(Number(targetVal) || 0));
  const current = Math.max(0, parseInt(el.dataset.statVal ?? el.textContent ?? "0", 10) || 0);
  el.dataset.statVal = String(target);
  if (current === target || prefersReducedMotion()) {
    el.textContent = String(target);
    return;
  }
  const start = performance.now();
  const duration = Math.min(520, 220 + Math.abs(target - current) * 14);
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    const val = Math.round(current + (target - current) * eased);
    el.textContent = String(val);
    if (t < 1 && el.dataset.statVal === String(target)) {
      requestAnimationFrame(step);
    } else {
      el.textContent = String(target);
    }
  };
  requestAnimationFrame(step);
}

export function updateOverviewStats() {
  const entriesEl = document.getElementById("stat-entries");
  const filesEl = document.getElementById("stat-files");
  const filesSizeEl = document.getElementById("stat-files-size");
  const expiringBtn = document.getElementById("stat-expiring-btn");
  if (!entriesEl || !filesEl || !filesSizeEl) return;

  const activeEntries = getActiveEntries();
  let totalFiles = 0;
  let totalFileBytes = 0;
  activeEntries.forEach((entry) => {
    (entry.attachments || []).forEach((att) => {
      totalFiles++;
      totalFileBytes += Number(att.size) || 0;
    });
  });

  animateStatNumber(entriesEl, activeEntries.length);
  animateStatNumber(filesEl, totalFiles);
  filesSizeEl.textContent = formatBytes(totalFileBytes);

  if (expiringBtn) {
    const expCount = getExpiringEntriesCount();
    expiringBtn.classList.toggle("hidden", expCount === 0);
    if (expCount > 0) {
      expiringBtn.textContent = expCount === 1 ? "1 läuft ab" : `${expCount} laufen ab`;
      expiringBtn.classList.toggle("ring-1", state.onlyExpiringFilter);
      expiringBtn.classList.toggle("ring-amber-300", state.onlyExpiringFilter);
    }
  }
}

export function openMobileDrawer() {
  document.getElementById("mobile-drawer")?.classList.remove("hidden");
}

export function closeMobileDrawer() {
  document.getElementById("mobile-drawer")?.classList.add("hidden");
}

export function openChannelModal(channel = null) {
  const isEdit = Boolean(channel);
  document.getElementById("channel-modal-title").textContent = isEdit ? "Channel bearbeiten" : "Neuer Channel";
  document.getElementById("channel-edit-id").value = isEdit ? channel.id : "";
  document.getElementById("channel-name-input").value = isEdit ? channel.name : "";
  document.getElementById("channel-group-input").value = isEdit ? (channel.group || "Schnell-Chat") : "Schnell-Chat";

  const viewVal = isEdit ? (channel.defaultView || "chat") : "chat";
  document.querySelectorAll('input[name="channel-default-view"]').forEach((r) => {
    r.checked = r.value === viewVal;
  });

  // Mindestens 1 Channel muss immer bleiben
  document.getElementById("delete-channel-btn").classList.toggle("hidden", !isEdit || state.channels.length <= 1);
  document.getElementById("channel-modal").classList.remove("hidden");
  setTimeout(() => document.getElementById("channel-name-input")?.focus(), 60);
}

export function closeChannelModal() {
  document.getElementById("channel-modal")?.classList.add("hidden");
}

export function selectChannel(channelId, keepViewMode = false) {
  state.activeChannelId = channelId;
  state.onlyPinnedInChat = false;
  if (channelId === "trash") {
    state.viewMode = "cards";
    state.entryTypeFilter = "all";
    state.filterBarOpen = false;
    state.activeTagFilter = "";
    state.onlyExpiringFilter = false;
  } else if (!keepViewMode) {
    if (channelId === "all") {
      state.viewMode = "cards";
    } else {
      const ch = getChannelById(channelId);
      state.viewMode = ch?.defaultView || "cards";
    }
  }
  closeMobileDrawer();
  renderCategories();
  hooks.renderEntries(true);
}

export function setViewMode(mode) {
  if (state.activeChannelId === "trash") return;
  if (!["chat", "cards", "gallery"].includes(mode)) return;
  state.viewMode = mode;
  renderCategories();
  hooks.renderEntries(true);
}

function buildGroupedChannelsHtml() {
  const activeEntries = getActiveEntries();
  const trashedEntries = getTrashedEntries();
  const allActive = state.activeChannelId === "all";
  const trashActive = state.activeChannelId === "trash";

  const allBtn = `<button type="button" data-channel-id="all" class="w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition-all ${
    allActive
      ? "sidebar-nav-active"
      : "text-zinc-400 hover:text-white hover:bg-white/[0.04] border border-transparent"
  }"><span class="flex items-center gap-2.5 min-w-0">${ICONS["Alle"]}<span class="truncate">Übersicht (Alle)</span></span><span class="text-[10px] font-mono px-1.5 py-0.5 rounded-md ${allActive ? "bg-white/10 accent-text" : "text-zinc-500"}">${activeEntries.length}</span></button>`;

  const groups = new Map();
  state.channels.forEach((ch) => {
    const g = (ch.group || "Channels").trim();
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(ch);
  });

  let html = `<div class="space-y-1">${allBtn}</div>`;

  groups.forEach((channels, groupName) => {
    const itemsHtml = channels.map((ch) => {
      const active = state.activeChannelId === ch.id;
      const count = activeEntries.filter((e) => e.channelId === ch.id).length;
      const modeDot = ch.defaultView === "chat"
        ? "accent-dot opacity-80"
        : ch.defaultView === "gallery"
          ? "bg-cyan-300/70"
          : "bg-zinc-500/70";
      return `<div class="group flex items-center gap-1">
        <button type="button" data-channel-id="${escapeHtml(ch.id)}" class="flex-1 min-w-0 flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-xs font-medium transition-all ${
          active
            ? "sidebar-nav-active"
            : "text-zinc-400 hover:text-white hover:bg-white/[0.04] border border-transparent"
        }">
          <span class="flex items-center gap-2 min-w-0">
            <span class="${active ? "accent-text" : "text-zinc-500"}">${getChannelIcon(ch)}</span>
            <span class="truncate">${escapeHtml(ch.name)}</span>
          </span>
          <span class="flex items-center gap-1.5 shrink-0">
            <span class="w-1.5 h-1.5 rounded-full ${modeDot}" title="${escapeHtml(ch.defaultView)}"></span>
            <span class="text-[10px] font-mono ${active ? "accent-text" : "text-zinc-500"}">${count}</span>
          </span>
        </button>
        <button type="button" data-edit-channel="${escapeHtml(ch.id)}" title="Channel bearbeiten" class="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.08] transition-all shrink-0">
          <svg class="w-3 h-3" viewBox="0 0 24 24" fill="currentColor"><path d="M16.9 3.6a2.1 2.1 0 0 1 3 0l.5.5a2.1 2.1 0 0 1 0 3l-9.9 9.9a2.5 2.5 0 0 1-1.15.65l-3.4.85a1 1 0 0 1-1.22-1.22l.85-3.4c.1-.43.33-.83.65-1.15L16.9 3.6Z"/></svg>
        </button>
      </div>`;
    }).join("");

    html += `<div class="space-y-1">
      <div class="px-2.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
        <span class="truncate">${escapeHtml(groupName)}</span>
      </div>
      <div class="space-y-0.5">${itemsHtml}</div>
    </div>`;
  });

  // Papierkorb-Navigationspunkt (Paket 1.4)
  html += `<div class="pt-2 border-t border-white/[0.06]">
    <button type="button" data-channel-id="trash" class="w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-all ${
      trashActive
        ? "bg-rose-500/15 border border-rose-500/30 text-rose-200"
        : "text-zinc-400 hover:text-rose-200 hover:bg-rose-500/10 border border-transparent"
    }">
      <span class="flex items-center gap-2 min-w-0">${ICONS.trash}<span class="truncate">Papierkorb</span></span>
      <span class="text-[10px] font-mono px-1.5 py-0.5 rounded-md ${trashedEntries.length > 0 ? "bg-rose-500/20 text-rose-300" : "text-zinc-500"}">${trashedEntries.length}</span>
    </button>
  </div>`;

  return html;
}

function bindChannelNavEvents(container) {
  if (!container) return;
  container.querySelectorAll("button[data-channel-id]").forEach((btn) => {
    btn.addEventListener("click", () => selectChannel(btn.dataset.channelId));
  });
  container.querySelectorAll("button[data-edit-channel]").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      const ch = getChannelById(btn.dataset.editChannel);
      if (ch) {
        closeMobileDrawer();
        openChannelModal(ch);
      }
    });
  });
}

let lastSidebarNavHtml = "";
let lastPillsHtml = "";

export function resetChannelRenderCache() {
  lastSidebarNavHtml = "";
  lastPillsHtml = "";
}

export function renderCategories() {
  const isTrash = state.activeChannelId === "trash";
  const activeCh = getActiveChannel();
  const topTitle = document.getElementById("topbar-title");
  const topPrefix = document.getElementById("topbar-channel-prefix");
  const editChBtn = document.getElementById("edit-active-channel-btn");
  const chatInput = document.getElementById("chat-input");
  const viewSwitcher = document.getElementById("view-switcher");

  if (topTitle) {
    topTitle.textContent = isTrash ? "Papierkorb" : (activeCh ? activeCh.name : "Valxo");
  }
  if (topPrefix) {
    topPrefix.classList.toggle("hidden", !activeCh || isTrash);
  }
  if (editChBtn) {
    editChBtn.classList.toggle("hidden", !activeCh || isTrash);
  }
  if (viewSwitcher) {
    viewSwitcher.classList.toggle("hidden", isTrash);
  }
  if (chatInput) {
    const targetCh = activeCh || state.channels[0];
    chatInput.placeholder = `Nachricht an #${targetCh?.name || "allgemein"}... ([ ] Liste · ||Spoiler||)`;
  }

  document.querySelectorAll("#view-switcher button[data-view-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.viewMode === state.viewMode);
  });

  const isChat = !isTrash && state.viewMode === "chat";
  document.getElementById("overview-cards")?.classList.toggle("hidden", isChat || state.activeChannelId !== "all");
  document.getElementById("chat-composer")?.classList.toggle("hidden", !isChat);
  document.getElementById("mobile-bottom-nav")?.classList.toggle("hidden", isChat);
  document.getElementById("trash-banner")?.classList.toggle("hidden", !isTrash);

  const sortSel = document.getElementById("sort-select");
  if (sortSel) sortSel.value = state.sortBy;

  // Desktop Sidebar + Mobile Drawer nur neu rendern, wenn sich das HTML geändert hat!
  const navHtml = buildGroupedChannelsHtml();
  if (navHtml !== lastSidebarNavHtml) {
    lastSidebarNavHtml = navHtml;
    const sidebar = document.getElementById("sidebar-categories");
    const drawer = document.getElementById("drawer-channels");
    if (sidebar) {
      sidebar.innerHTML = navHtml;
      bindChannelNavEvents(sidebar);
    }
    if (drawer) {
      drawer.innerHTML = navHtml;
      bindChannelNavEvents(drawer);
    }
  }

  // Mobile Quick-Pills ebenfalls nur bei Änderung neu aufbauen
  const pills = document.getElementById("category-pills");
  if (pills) {
    const trashedCount = getTrashedEntries().length;
    const pillItems = [
      { id: "all", label: "Alle", isAll: true, isTrash: false },
      ...state.channels.map((ch) => ({ id: ch.id, label: ch.name, isAll: false, isTrash: false })),
      ...(trashedCount > 0 || isTrash ? [{ id: "trash", label: `Papierkorb (${trashedCount})`, isAll: false, isTrash: true }] : [])
    ];
    const pillsHtml = pillItems.map((item) => {
      const active = state.activeChannelId === item.id;
      const cls = item.isTrash
        ? (active ? "bg-rose-500 text-white border-rose-400 font-semibold" : "bg-rose-500/10 text-rose-300 border-rose-500/25")
        : (active ? "accent-pill-active" : "bg-white/[0.04] text-zinc-400 border-white/[0.08] hover:text-white hover:bg-white/[0.08]");
      return `<button type="button" data-channel-id="${escapeHtml(item.id)}" class="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border transition-all ${cls}">${item.isAll || item.isTrash ? "" : `<span class="${active ? "opacity-70" : "accent-text opacity-75"} font-mono">#</span>`}<span>${escapeHtml(item.label)}</span></button>`;
    }).join("") + `<button type="button" id="pill-new-channel-btn" class="shrink-0 flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium border border-dashed border-white/20 text-zinc-300 hover:text-white transition-colors">+ Channel</button>`;

    if (pillsHtml !== lastPillsHtml) {
      lastPillsHtml = pillsHtml;
      pills.innerHTML = pillsHtml;
      pills.querySelectorAll("button[data-channel-id]").forEach((btn) => {
        btn.addEventListener("click", () => selectChannel(btn.dataset.channelId));
      });
      document.getElementById("pill-new-channel-btn")?.addEventListener("click", () => openChannelModal(null));
    }
  }
}

export function initChannels(callbacks = {}) {
  Object.assign(hooks, callbacks);

  document.getElementById("open-mobile-drawer-btn")?.addEventListener("click", openMobileDrawer);
  document.getElementById("close-mobile-drawer")?.addEventListener("click", closeMobileDrawer);
  document.getElementById("mobile-drawer")?.addEventListener("click", (e) => {
    if (e.target.id === "mobile-drawer") closeMobileDrawer();
  });
  document.getElementById("drawer-settings-btn")?.addEventListener("click", () => {
    closeMobileDrawer();
    hooks.openSettingsModal();
  });
  document.getElementById("drawer-lock-btn")?.addEventListener("click", () => {
    closeMobileDrawer();
    hooks.lockVault("Tresor gesperrt");
  });

  document.getElementById("stat-expiring-btn")?.addEventListener("click", () => {
    state.onlyExpiringFilter = !state.onlyExpiringFilter;
    if (state.onlyExpiringFilter) {
      state.activeChannelId = "all";
      state.viewMode = "cards";
      state.sortBy = "expiry-asc";
    }
    renderCategories();
    hooks.renderEntries(true);
  });

  document.getElementById("overview-gallery-btn")?.addEventListener("click", () => {
    state.activeChannelId = "all";
    state.viewMode = "gallery";
    state.galleryTypeFilter = "all";
    renderCategories();
    hooks.renderEntries(true);
  });

  document.getElementById("sidebar-new-channel-btn")?.addEventListener("click", () => openChannelModal(null));
  document.getElementById("drawer-new-channel-btn")?.addEventListener("click", () => {
    closeMobileDrawer();
    openChannelModal(null);
  });
  document.getElementById("edit-active-channel-btn")?.addEventListener("click", () => {
    const ch = getActiveChannel();
    if (ch) openChannelModal(ch);
  });
  document.getElementById("close-channel-modal")?.addEventListener("click", closeChannelModal);
  document.getElementById("cancel-channel-btn")?.addEventListener("click", closeChannelModal);

  document.getElementById("channel-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const editId = document.getElementById("channel-edit-id").value;
    const rawName = document.getElementById("channel-name-input").value.trim().replace(/^#+/, "");
    const group = document.getElementById("channel-group-input").value.trim() || "Channels";
    const defaultView = document.querySelector('input[name="channel-default-view"]:checked')?.value || "chat";
    if (!rawName) {
      showToast("Bitte gib einen Channel-Namen ein", "warn");
      return;
    }

    if (editId) {
      const ch = getChannelById(editId);
      if (ch) {
        ch.name = rawName;
        ch.group = group;
        ch.defaultView = defaultView;
        if (state.activeChannelId === ch.id) state.viewMode = defaultView;
      }
      await persistVault();
      closeChannelModal();
      renderCategories();
      hooks.renderEntries(false);
      showToast(`#${rawName} aktualisiert`);
    } else {
      const newCh = {
        id: `ch-${generateId().slice(0, 8)}`,
        name: rawName,
        group,
        defaultView,
        legacyCategory: null
      };
      state.channels.push(newCh);
      await persistVault();
      closeChannelModal();
      selectChannel(newCh.id);
      showToast(`Channel #${rawName} erstellt`);
    }
  });

  document.getElementById("delete-channel-btn")?.addEventListener("click", async () => {
    const editId = document.getElementById("channel-edit-id").value;
    const ch = getChannelById(editId);
    if (!ch || state.channels.length <= 1) return;

    const count = state.entries.filter((e) => e.channelId === ch.id).length;
    const ok = await openConfirmModal(
      `Channel #${ch.name} löschen?`,
      count > 0
        ? `Die ${count} vorhandenen Einträge in diesem Channel gehen nicht verloren, sondern werden automatisch in den ersten anderen Channel verschoben.`
        : `Der leere Channel #${ch.name} wird entfernt.`,
      "Löschen",
      true
    );
    if (!ok) return;

    state.channels = state.channels.filter((c) => c.id !== ch.id);
    const fallback = state.channels[0];
    state.entries.forEach((entry) => {
      if (entry.channelId === ch.id) entry.channelId = fallback.id;
    });
    if (state.activeChannelId === ch.id) {
      state.activeChannelId = "all";
      state.viewMode = "cards";
    }
    await persistVault();
    closeChannelModal();
    renderCategories();
    hooks.renderEntries(false);
    showToast(`Channel #${ch.name} gelöscht`);
  });

  document.querySelectorAll("#view-switcher button[data-view-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setViewMode(btn.dataset.viewMode));
  });
}
