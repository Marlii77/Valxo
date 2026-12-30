// =========================================================================
// VALXO ENTRYPOINT: BOOTSTRAP, AUTH/BIOMETRIE, AUTO-LOCK, STEALTH & DROP
// =========================================================================

window.__VALXO_MODULE_OK__ = true;

import { PBKDF2_ITERATIONS, DEFAULT_CHANNELS } from "./config.js";
import {
  ensureWebCryptoAvailable,
  createNewV2Vault,
  decryptWithKey,
  decryptWithPassword
} from "./crypto.js";
import { hasBiometricUnlock, unlockDekWithBiometrics } from "./webauthn.js";
import { state, applyTheme, withTimeout, revokeAllInlineAudioUrls } from "./state.js";
import {
  auth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  configureFirebaseCallbacks,
  updateSyncIndicator,
  fetchVaultBlob,
  pushVaultBlob,
  flushPendingSync,
  cancelScheduledPersist,
  detachRealtimeSync,
  attachRealtimeSync,
  hydrateUnlockedVault
} from "./firebase.js";
import {
  configureDriveCallbacks,
  updateDriveStatusUI,
  clearDriveSession
} from "./drive.js";
import {
  showToast,
  stopClipboardTimer,
  clearClipboardNow,
  resetPasswordVisibility,
  bindPasswordToggle,
  openConfirmModal,
  closeConfirmModal,
  addFilesToDraft,
  openEntryModal,
  openEntryModalWithTemplate,
  closeEntryModal,
  openSettingsModal,
  closeSettingsModal,
  openQuickSearchModal,
  closeQuickSearchModal,
  closeChangePwModal,
  closePwGenModal,
  closeSecurityAuditModal,
  closeRecoveryKitModal,
  closeQrModal,
  openPdfBuilderModal,
  closePdfBuilderModal,
  openVoiceRecorderModal,
  closeVoiceRecorderModal,
  stopActiveVoiceRecording,
  closeStorageManagerModal,
  closeMigrationModal,
  updateArchitectureSettingsUI,
  initModals
} from "./ui/modals.js";
import { stopPreviewHydration } from "./ui/previews.js";
import {
  revokeViewerObjectUrl,
  closeFileViewer,
  initViewer
} from "./ui/viewer.js";
import {
  selectChannel,
  renderCategories,
  resetChannelRenderCache,
  openMobileDrawer,
  closeMobileDrawer,
  closeChannelModal,
  initChannels
} from "./ui/channels.js";
import { addFilesToChatDraft, initChat } from "./ui/chat.js";
import {
  emptyTrash,
  filterByTag,
  jumpToEntry,
  renderEntries,
  renderEntryFilterBar,
  startTotpRefreshLoop,
  stopTotpRefreshLoop
} from "./ui/cards.js";

// =========================================================================
// BOOT-WATCHDOG & SCREEN-WECHSEL
// =========================================================================
let bootWatchdogTimer = null;

function clearBootWatchdog() {
  if (bootWatchdogTimer) {
    clearTimeout(bootWatchdogTimer);
    bootWatchdogTimer = null;
  }
  if (window.__VALXO_BOOT_TIMER__) {
    clearTimeout(window.__VALXO_BOOT_TIMER__);
    window.__VALXO_BOOT_TIMER__ = null;
  }
  document.getElementById("boot-fallback")?.classList.add("hidden");
}

function startBootWatchdog(timeoutMs = 5500) {
  clearBootWatchdog();
  window.__VALXO_BOOT_DONE__ = false;
  bootWatchdogTimer = setTimeout(() => {
    const bootEl = document.getElementById("boot-screen");
    if (bootEl && !bootEl.classList.contains("hidden")) {
      document.getElementById("boot-fallback")?.classList.remove("hidden");
    }
  }, timeoutMs);
}

function showOnlyScreen(screenId) {
  if (screenId !== "boot-screen") {
    window.__VALXO_BOOT_DONE__ = true;
    clearBootWatchdog();
  } else {
    startBootWatchdog(6000);
  }
  ["boot-screen", "auth-screen", "lock-screen", "app-shell"].forEach((id) => {
    document.getElementById(id)?.classList.toggle("hidden", id !== screenId);
  });
}

// =========================================================================
// STEALTH- / SCHULTERBLICK-MODUS (Paket 2.2)
// =========================================================================
function setStealthBlur(enabled, silent = false) {
  state.stealthBlur = Boolean(enabled);
  document.body.classList.toggle("stealth-blur", state.stealthBlur);
  const btn = document.getElementById("stealth-toggle-btn");
  if (btn) {
    btn.classList.toggle("stealth-active", state.stealthBlur);
    btn.setAttribute("aria-pressed", state.stealthBlur ? "true" : "false");
  }
  if (!state.stealthBlur) {
    document.querySelectorAll(".stealth-peek.peek-open").forEach((el) => el.classList.remove("peek-open"));
  }
  if (!silent) {
    showToast(state.stealthBlur ? "Stealth-Modus aktiv (Schulterblick-Schutz)" : "Stealth-Modus deaktiviert");
  }
}

// =========================================================================
// AUTO-LOCK TIMER (Echtzeit-Zeitstempel, iOS-Standby- & Transfer-sicher)
// =========================================================================
function markUserActivity() {
  if (state.isUnlocked) state.lastActivityAt = Date.now();
}

function checkAutoLock() {
  if (!state.isUnlocked) return;
  const timerEl = document.getElementById("autolock-timer");
  const minutes = Number(state.settings.autoLockMinutes) || 0;

  if (minutes <= 0) {
    if (timerEl) timerEl.textContent = "Aus";
    return;
  }

  if (state.activeTransfers > 0) {
    state.lastActivityAt = Date.now();
    if (timerEl) timerEl.textContent = "Transfer";
    return;
  }

  const elapsedMs = Date.now() - state.lastActivityAt;
  const remainingMs = minutes * 60000 - elapsedMs;
  if (remainingMs <= 0) {
    lockVault("Automatisch gesperrt (Inaktivität)", "warn");
    return;
  }

  if (timerEl) {
    const totalSec = Math.ceil(remainingMs / 1000);
    const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const ss = String(totalSec % 60).padStart(2, "0");
    timerEl.textContent = `${mm}:${ss}`;
  }
}

function stopAutoLockTimer() {
  if (state.autoLockInterval) {
    clearInterval(state.autoLockInterval);
    state.autoLockInterval = null;
  }
}

function startAutoLockTimer() {
  stopAutoLockTimer();
  state.lastActivityAt = Date.now();
  checkAutoLock();
  let tickCount = 0;
  state.autoLockInterval = setInterval(() => {
    checkAutoLock();
    tickCount++;
    if (tickCount % 15 === 0) updateDriveStatusUI();
  }, 1000);
}

// =========================================================================
// LOCK / MEMORY WIPE / AUTH & BIOMETRIE-UNLOCK FLOW
// =========================================================================
function completeVaultUnlock() {
  document.getElementById("master-password").value = "";
  document.getElementById("master-password-confirm").value = "";
  state.isUnlocked = true;
  state.lastActivityAt = Date.now();
  updateDriveStatusUI();
  updateArchitectureSettingsUI();
  updateSyncIndicator((state.pendingSync || state.pendingChannelIds.size > 0) ? "pending" : (navigator.onLine ? "online" : "offline"));
  renderCategories();
  renderEntries();
  showOnlyScreen("app-shell");
  startAutoLockTimer();
  startTotpRefreshLoop();
  attachRealtimeSync();

  if ((state.pendingSync || state.pendingChannelIds.size > 0) && navigator.onLine) {
    flushPendingSync();
  }
}

function renderLockScreen(source, errorMsg = "") {
  const unlockForm = document.getElementById("unlock-form");
  const retryWrap = document.getElementById("lock-retry-wrap");
  const fatalEl = document.getElementById("lock-fatal-error");
  const confirmWrap = document.getElementById("confirm-pw-wrapper");
  const confirmInput = document.getElementById("master-password-confirm");
  const subtitle = document.getElementById("lock-subtitle");
  const btnText = document.getElementById("unlock-btn-text");
  const srcLabel = document.getElementById("lock-source-label");
  const errEl = document.getElementById("lock-error");
  const bioBtn = document.getElementById("bio-unlock-btn");

  errEl.classList.add("hidden");
  errEl.textContent = "";
  document.getElementById("master-password").value = "";
  confirmInput.value = "";
  resetPasswordVisibility("master-password", "toggle-master-pw");

  if (source === "error") {
    unlockForm.classList.add("hidden");
    retryWrap.classList.remove("hidden");
    bioBtn?.classList.add("hidden");
    fatalEl.textContent = errorMsg || "Verbindung zu Firestore fehlgeschlagen. Bitte prüfe Internetverbindung und Firestore-Regeln.";
    srcLabel.textContent = "Offline / Fehler";
    return;
  }

  unlockForm.classList.remove("hidden");
  retryWrap.classList.add("hidden");

  if (state.isSetupMode) {
    subtitle.textContent = "Erstelle ein starkes Master-Passwort für deinen neuen verschlüsselten Tresor.";
    confirmWrap.classList.remove("hidden");
    confirmInput.required = true;
    btnText.textContent = "Tresor erstellen";
    srcLabel.textContent = "Ersteinrichtung (DEK v2)";
    bioBtn?.classList.add("hidden");
  } else {
    subtitle.textContent = "Gib dein Master-Passwort ein, um deine Daten lokal zu entschlüsseln.";
    confirmWrap.classList.add("hidden");
    confirmInput.required = false;
    btnText.textContent = "Entsperren";
    srcLabel.textContent = source === "cache" ? "Offline-Cache geladen" : "Cloud bereit";
    const canBio = Boolean(state.remoteBlob && hasBiometricUnlock(state.user?.uid));
    bioBtn?.classList.toggle("hidden", !canBio);
  }
}

async function loadUserVault(user) {
  showOnlyScreen("boot-screen");
  try {
    const { blob, source, error } = await fetchVaultBlob(user.uid);
    if (state.user?.uid !== user.uid) return;
    state.remoteBlob = blob;
    state.isSetupMode = source === "cloud" && !blob;
    renderLockScreen(source, error);
    showOnlyScreen("lock-screen");
  } catch (err) {
    if (state.user?.uid !== user.uid) return;
    state.remoteBlob = null;
    state.isSetupMode = false;
    renderLockScreen("error", err?.message || "Verbindung fehlgeschlagen.");
    showOnlyScreen("lock-screen");
  }
}

function clearVaultMemory(clearDrive = false) {
  const hadActiveClipboard = Boolean(state.clipboardClearAt > 0);
  stopTotpRefreshLoop();
  stopClipboardTimer();
  cancelScheduledPersist();
  resetChannelRenderCache();
  if (hadActiveClipboard) clearClipboardNow(true);
  stopPreviewHydration();
  stopActiveVoiceRecording();
  closePdfBuilderModal();
  closeQrModal();
  closeStorageManagerModal();
  revokeAllInlineAudioUrls();
  state.previewCache?.clear();
  setStealthBlur(false, true);
  document.getElementById("quick-create-menu")?.classList.add("hidden");

  state.isUnlocked = false;
  state.masterKey = null;
  state.vaultSchemaVersion = 1;
  state.channelRevs = {};
  state.channelBlobs = {};
  state.channelSignatures = {};
  state.pendingChannelIds = new Set();
  state.entries = [];
  state.channels = DEFAULT_CHANNELS.map((c) => ({ ...c }));
  state.draftFields = [];
  state.draftTags = [];
  state.draftAttachments = [];
  state.removedAttachments = [];
  state.chatDraftAttachments = [];
  state.chatSecretOpen = false;
  state.onlyPinnedInChat = false;
  state.entryTypeFilter = "all";
  state.filterBarOpen = false;
  state.activeTagFilter = "";
  state.onlyExpiringFilter = false;
  state.sortBy = "newest";
  state.searchQuery = "";
  state.activeChannelId = "all";
  state.viewMode = "cards";
  state.galleryTypeFilter = "all";
  state.viewerList = [];
  state.viewerIndex = -1;
  state.viewerZoom = 1;
  state.viewerPanX = 0;
  state.viewerPanY = 0;

  applyTheme("mono");

  if (state.uploadAbortController) {
    try { state.uploadAbortController.abort(); } catch {}
    state.uploadAbortController = null;
  }
  if (state.chatAbortController) {
    try { state.chatAbortController.abort(); } catch {}
    state.chatAbortController = null;
  }
  if (state.viewerAbortController) {
    try { state.viewerAbortController.abort(); } catch {}
    state.viewerAbortController = null;
  }
  revokeViewerObjectUrl();
  if (clearDrive) clearDriveSession(false);

  const grid = document.getElementById("entries-grid");
  const chatStream = document.getElementById("chat-stream");
  const gallery = document.getElementById("gallery-grid");
  const fe = document.getElementById("fields-editor");
  const ae = document.getElementById("attachments-editor");
  const tagsList = document.getElementById("tags-editor-list");
  const tagFilter = document.getElementById("tag-filter-bar");
  const chatDraft = document.getElementById("chat-draft-attachments");
  const search = document.getElementById("search-input");
  const chatInp = document.getElementById("chat-input");
  const qsResults = document.getElementById("quick-search-results");
  const auditBody = document.getElementById("security-audit-body");
  const recSheet = document.getElementById("recovery-kit-sheet");
  const galleryFilter = document.getElementById("gallery-filter-bar");
  const storageBody = document.getElementById("storage-stats-body");
  const orphansList = document.getElementById("drive-orphans-list");
  if (grid) grid.innerHTML = "";
  if (chatStream) chatStream.innerHTML = "";
  if (gallery) gallery.innerHTML = "";
  if (galleryFilter) { galleryFilter.innerHTML = ""; galleryFilter.classList.add("hidden"); }
  if (fe) fe.innerHTML = "";
  if (ae) ae.innerHTML = "";
  if (tagsList) tagsList.innerHTML = "";
  if (tagFilter) { tagFilter.innerHTML = ""; tagFilter.classList.add("hidden"); }
  if (chatDraft) { chatDraft.innerHTML = ""; chatDraft.classList.add("hidden"); }
  if (qsResults) qsResults.innerHTML = "";
  if (auditBody) auditBody.innerHTML = "";
  if (recSheet) recSheet.innerHTML = "";
  if (storageBody) storageBody.innerHTML = "";
  if (orphansList) orphansList.innerHTML = "";
  if (search) search.value = "";
  if (chatInp) chatInp.value = "";
  document.getElementById("chat-secret-box")?.classList.add("hidden");
  document.getElementById("global-drop-overlay")?.classList.add("hidden");
  resetPasswordVisibility("master-password", "toggle-master-pw");
  [
    "entry-modal",
    "channel-modal",
    "settings-modal",
    "viewer-modal",
    "quick-search-modal",
    "change-pw-modal",
    "pwgen-modal",
    "security-audit-modal",
    "recovery-kit-modal",
    "qr-modal",
    "pdf-builder-modal",
    "voice-recorder-modal",
    "storage-manager-modal",
    "migration-modal",
    "confirm-modal",
    "mobile-drawer"
  ].forEach((id) => {
    document.getElementById(id)?.classList.add("hidden");
  });
}

function lockVault(toastMsg = "", toastType = "ok") {
  detachRealtimeSync();
  stopAutoLockTimer();
  clearVaultMemory(false);
  renderLockScreen(state.remoteBlob ? "cloud" : "error");
  showOnlyScreen("lock-screen");
  if (toastMsg) showToast(toastMsg, toastType);
}

async function handleLogout() {
  const ok = state.isUnlocked
    ? await openConfirmModal("Abmelden?", "Du wirst von Firebase und Google Drive abgemeldet und der Schlüssel wird aus dem RAM gelöscht.", "Abmelden", false)
    : true;
  if (!ok) return;
  detachRealtimeSync();
  stopAutoLockTimer();
  clearVaultMemory(true);
  try { await signOut(auth); } catch {}
  showOnlyScreen("auth-screen");
}

// =========================================================================
// GLOBALES DRAG & DROP AUF DAS GESAMTE FENSTER (Paket 1.7)
// =========================================================================
let globalDragDepth = 0;

function hasDraggedFiles(e) {
  const types = e.dataTransfer?.types;
  if (!types) return false;
  return Array.from(types).includes("Files");
}

function isBlockingModalOpen() {
  return [
    "settings-modal",
    "viewer-modal",
    "channel-modal",
    "confirm-modal",
    "quick-search-modal",
    "change-pw-modal",
    "pwgen-modal",
    "security-audit-modal",
    "recovery-kit-modal",
    "qr-modal",
    "pdf-builder-modal",
    "voice-recorder-modal",
    "storage-manager-modal",
    "migration-modal"
  ].some((id) => !document.getElementById(id)?.classList.contains("hidden"));
}

function hideGlobalDropOverlay() {
  globalDragDepth = 0;
  document.getElementById("global-drop-overlay")?.classList.add("hidden");
}

function showGlobalDropOverlay() {
  const overlay = document.getElementById("global-drop-overlay");
  const titleEl = document.getElementById("global-drop-title");
  const subEl = document.getElementById("global-drop-sub");
  if (!overlay) return;

  const entryModalOpen = !document.getElementById("entry-modal")?.classList.contains("hidden");
  if (entryModalOpen) {
    if (titleEl) titleEl.textContent = "Zu diesem Eintrag hinzufügen";
    if (subEl) subEl.textContent = "Dateien werden direkt an den geöffneten Eintrag angehängt und beim Speichern verschlüsselt.";
  } else if (state.viewMode === "chat" && state.activeChannelId !== "trash") {
    if (titleEl) titleEl.textContent = "Im Chat anhängen";
    if (subEl) subEl.textContent = "Dateien landen direkt im Chat-Composer und werden beim Senden lokal verschlüsselt.";
  } else {
    if (titleEl) titleEl.textContent = "Neuen Eintrag mit Dateien erstellen";
    if (subEl) subEl.textContent = "Öffnet automatisch einen neuen Eintrag mit deinen Dateien als verschlüsselten Anhang.";
  }
  overlay.classList.remove("hidden");
}

window.addEventListener("dragenter", (e) => {
  if (!state.isUnlocked || isBlockingModalOpen() || !hasDraggedFiles(e)) return;
  e.preventDefault();
  globalDragDepth++;
  showGlobalDropOverlay();
});

window.addEventListener("dragover", (e) => {
  if (!state.isUnlocked || isBlockingModalOpen() || !hasDraggedFiles(e)) return;
  e.preventDefault();
  if (e.dataTransfer) e.dataTransfer.dropEffect = "copy";
});

window.addEventListener("dragleave", (e) => {
  if (globalDragDepth <= 0) return;
  globalDragDepth = Math.max(0, globalDragDepth - 1);
  if (globalDragDepth === 0 || (e.clientX === 0 && e.clientY === 0)) {
    hideGlobalDropOverlay();
  }
});

window.addEventListener("drop", (e) => {
  if (!state.isUnlocked || !hasDraggedFiles(e)) {
    hideGlobalDropOverlay();
    return;
  }
  e.preventDefault();
  hideGlobalDropOverlay();
  if (isBlockingModalOpen()) return;

  const files = Array.from(e.dataTransfer?.files || []);
  if (files.length === 0) return;

  const entryModalOpen = !document.getElementById("entry-modal")?.classList.contains("hidden");
  if (entryModalOpen) {
    addFilesToDraft(files);
    showToast(`${files.length} ${files.length === 1 ? "Datei" : "Dateien"} angehängt`);
  } else if (state.viewMode === "chat" && state.activeChannelId !== "trash") {
    addFilesToChatDraft(files);
    document.getElementById("chat-input")?.focus();
    showToast(`${files.length} ${files.length === 1 ? "Datei" : "Dateien"} für Chat bereit`);
  } else {
    if (state.activeChannelId === "trash") {
      state.activeChannelId = "all";
    }
    openEntryModal(null, files);
    showToast(`${files.length} ${files.length === 1 ? "Datei" : "Dateien"} übernommen`);
  }
});

window.addEventListener("blur", () => {
  hideGlobalDropOverlay();
  if (state.isUnlocked && state.settings.stealthAutoBlur && !state.stealthBlur) {
    setStealthBlur(true, true);
  }
});

// =========================================================================
// MODULE VERDRAHTEN & EVENT-LISTENER STARTEN
// =========================================================================
window.__VALXO_RETRY__ = () => {
  if (state.user) loadUserVault(state.user);
  else window.location.reload();
};

configureFirebaseCallbacks({
  onRemoteUpdate: () => renderEntries(),
  onLockRequired: (msg, type) => lockVault(msg, type),
  onToast: (msg, type) => showToast(msg, type)
});

configureDriveCallbacks({
  onToast: (msg, type) => showToast(msg, type),
  onDriveConnected: () => {
    if (state.isUnlocked) renderEntries(false);
  }
});

initModals({
  renderEntries,
  checkAutoLock,
  lockVault,
  handleLogout,
  selectChannel,
  jumpToEntry,
  filterByTag
});

initViewer({ renderEntries });

initChannels({
  renderEntries,
  lockVault,
  openSettingsModal
});

initChat({ renderEntries });

// Auth-Status-Beobachter mit Sicherheits-Fallback
onAuthStateChanged(
  auth,
  async (user) => {
    try {
      state.user = user;
      if (!user) {
        detachRealtimeSync();
        stopAutoLockTimer();
        clearVaultMemory(true);
        resetPasswordVisibility("auth-password", "toggle-auth-pw");
        showOnlyScreen("auth-screen");
        return;
      }
      document.getElementById("lock-user-email").textContent = user.email || user.uid;
      document.getElementById("settings-user-email").textContent = user.email || user.uid;
      await loadUserVault(user);
    } catch (err) {
      console.error("Auth-Flow Fehler:", err);
      showOnlyScreen("auth-screen");
    }
  },
  (err) => {
    console.error("onAuthStateChanged Fehler:", err);
    showOnlyScreen("auth-screen");
  }
);

// Login Form Submit
document.getElementById("auth-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const pw = document.getElementById("auth-password").value;
  const errEl = document.getElementById("auth-error");
  const btn = document.getElementById("auth-submit-btn");
  const txt = document.getElementById("auth-submit-text");

  errEl.classList.add("hidden");
  btn.disabled = true;
  txt.textContent = "Melde an...";

  try {
    await withTimeout(signInWithEmailAndPassword(auth, email, pw), 12000, "Anmeldung hat zu lange gedauert.");
    document.getElementById("auth-password").value = "";
  } catch (err) {
    const code = err?.code || "";
    let msg = "Anmeldung fehlgeschlagen. Bitte überprüfe E-Mail und Passwort.";
    if (code === "auth/invalid-credential" || code === "auth/wrong-password" || code === "auth/user-not-found") {
      msg = "E-Mail oder Passwort ist falsch.";
    } else if (code === "auth/too-many-requests") {
      msg = "Zu viele Versuche. Bitte kurz warten und erneut probieren.";
    } else if (code === "auth/network-request-failed") {
      msg = "Keine Internetverbindung.";
    } else if (err?.message) {
      msg = err.message;
    }
    errEl.textContent = msg;
    errEl.classList.remove("hidden");
    document.getElementById("auth-card").classList.add("animate-shake");
    setTimeout(() => document.getElementById("auth-card").classList.remove("animate-shake"), 360);
  } finally {
    btn.disabled = false;
    txt.textContent = "Anmelden";
  }
});

document.getElementById("lock-logout-btn")?.addEventListener("click", handleLogout);
document.getElementById("lock-retry-btn")?.addEventListener("click", () => {
  if (state.user) loadUserVault(state.user);
});

// Biometrie-Entsperren (Face ID / Windows Hello, Paket 2.7)
document.getElementById("bio-unlock-btn")?.addEventListener("click", async () => {
  const errEl = document.getElementById("lock-error");
  const bioBtn = document.getElementById("bio-unlock-btn");
  if (!state.user?.uid || !state.remoteBlob) return;

  errEl.classList.add("hidden");
  bioBtn.disabled = true;
  try {
    ensureWebCryptoAvailable();
    const dekKey = await unlockDekWithBiometrics(state.user.uid);
    const payload = await decryptWithKey(state.remoteBlob, dekKey);
    state.masterKey = dekKey;
    await hydrateUnlockedVault(payload, dekKey);
    completeVaultUnlock();
  } catch (err) {
    const isCancel = err?.name === "NotAllowedError" || err?.name === "AbortError";
    errEl.textContent = isCancel
      ? "Biometrie abgebrochen – entsperre einfach mit deinem Master-Passwort."
      : (err?.message || "Biometrie-Entsperren fehlgeschlagen. Bitte Master-Passwort eingeben.");
    errEl.classList.remove("hidden");
  } finally {
    bioBtn.disabled = false;
  }
});

// Unlock / Setup Form Submit
document.getElementById("unlock-form")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const pw = document.getElementById("master-password").value;
  const confirmPw = document.getElementById("master-password-confirm").value;
  const errEl = document.getElementById("lock-error");
  const btn = document.getElementById("unlock-btn");
  const btnText = document.getElementById("unlock-btn-text");

  errEl.classList.add("hidden");
  if (!pw) return;

  btn.disabled = true;
  btnText.textContent = state.isSetupMode ? "Verschlüssele..." : "Entschlüssle...";

  try {
    ensureWebCryptoAvailable();

    if (state.isSetupMode) {
      if (pw.length < 8) {
        throw new Error("Bitte wähle ein Master-Passwort mit mindestens 8 Zeichen.");
      }
      if (pw !== confirmPw) {
        throw new Error("Die beiden Passwörter stimmen nicht überein.");
      }
      const initialChannels = DEFAULT_CHANNELS.map((c) => ({ ...c }));
      const initialSettings = { autoLockMinutes: 5, theme: "mono", expiryWarnDays: 60, stealthAutoBlur: false, photoCompression: "original" };
      const initialPayload = { entries: [], channels: initialChannels, settings: initialSettings };
      // Neue Tresore starten direkt im zukunftssicheren v2-DEK-Format
      const { key, blob } = await createNewV2Vault(initialPayload, pw, PBKDF2_ITERATIONS);
      await pushVaultBlob(blob);

      state.masterKey = key;
      state.vaultSchemaVersion = 1;
      state.channelRevs = {};
      state.channelBlobs = {};
      state.channelSignatures = {};
      state.pendingChannelIds = new Set();
      state.isSetupMode = false;
      state.entries = [];
      state.channels = initialChannels;
      state.settings = initialSettings;
      applyTheme(initialSettings.theme);
    } else {
      if (!state.remoteBlob) {
        throw new Error("Kein verschlüsselter Tresor gefunden. Bitte erneut verbinden.");
      }
      const { key, payload } = await decryptWithPassword(state.remoteBlob, pw);
      state.masterKey = key;
      await hydrateUnlockedVault(payload, key);
    }

    completeVaultUnlock();
  } catch (err) {
    const isWrongPw = err?.name === "OperationError";
    errEl.textContent = isWrongPw
      ? "Falsches Master-Passwort. Bitte versuche es erneut."
      : (err?.message || "Tresor konnte nicht entsperrt werden.");
    errEl.classList.remove("hidden");
    document.getElementById("lock-card").classList.add("animate-shake");
    setTimeout(() => document.getElementById("lock-card").classList.remove("animate-shake"), 360);
  } finally {
    btn.disabled = false;
    btnText.textContent = state.isSetupMode ? "Tresor erstellen" : "Entsperren";
  }
});

bindPasswordToggle("auth-password", "toggle-auth-pw");
bindPasswordToggle("master-password", "toggle-master-pw");

// Navigation, Stealth, Suche, Sortierung, Papierkorb, Lock & Tastatur
document.getElementById("stealth-toggle-btn")?.addEventListener("click", () => {
  if (state.isUnlocked) setStealthBlur(!state.stealthBlur);
});

// Luminous Split-Pill Quick-Create Menu (+ Neuer Eintrag | ▾)
const qcMenu = document.getElementById("quick-create-menu");
const qcToggle = document.getElementById("quick-create-toggle-btn");
function closeQuickCreateMenu() {
  qcMenu?.classList.add("hidden");
  qcToggle?.setAttribute("aria-expanded", "false");
}
qcToggle?.addEventListener("click", (e) => {
  e.stopPropagation();
  const willOpen = qcMenu?.classList.contains("hidden");
  qcMenu?.classList.toggle("hidden", !willOpen);
  qcToggle.setAttribute("aria-expanded", willOpen ? "true" : "false");
});
document.addEventListener("click", (e) => {
  if (!qcMenu || qcMenu.classList.contains("hidden")) return;
  if (!e.target.closest("#quick-create-menu, #quick-create-toggle-btn")) {
    closeQuickCreateMenu();
  }
});
qcMenu?.querySelectorAll("button[data-qc]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const mode = btn.dataset.qc;
    closeQuickCreateMenu();
    if (mode === "entry") {
      openEntryModal(null);
    } else if (mode === "pdf") {
      openPdfBuilderModal((pdfFile) => openEntryModal(null, [pdfFile]));
    } else if (mode === "voice") {
      openVoiceRecorderModal((audioFile) => openEntryModal(null, [audioFile]));
    }
  });
});
qcMenu?.querySelectorAll("button[data-qc-tpl]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tpl = btn.dataset.qcTpl;
    closeQuickCreateMenu();
    openEntryModalWithTemplate(tpl);
  });
});

// Interaktiver 3D-Tilt & Laser-Border-Spotlight (rAF-gedrosselt + gecachte Bounding-Box -> 0 Layout-Reflows!)
(function initInteractiveTiltSurfaces() {
  if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  document.querySelectorAll("#auth-card, #lock-card, #overview-cards .tilt-card").forEach((card) => {
    let rect = null;
    let rafId = 0;
    let lastX = 0;
    let lastY = 0;
    const maxDeg = card.id === "auth-card" || card.id === "lock-card" ? 4 : 4.8;

    card.addEventListener("pointerenter", (e) => {
      if (e.pointerType !== "mouse") return;
      rect = card.getBoundingClientRect();
    }, { passive: true });

    card.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      if (!rect) rect = card.getBoundingClientRect();
      lastX = e.clientX - rect.left;
      lastY = e.clientY - rect.top;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!rect || !rect.width || !rect.height) return;
        card.style.setProperty("--mx", `${lastX.toFixed(1)}px`);
        card.style.setProperty("--my", `${lastY.toFixed(1)}px`);
        const nx = (lastX / rect.width) - 0.5;
        const ny = (lastY / rect.height) - 0.5;
        card.style.setProperty("--rx", `${(-ny * maxDeg).toFixed(2)}deg`);
        card.style.setProperty("--ry", `${(nx * maxDeg).toFixed(2)}deg`);
      });
    }, { passive: true });

    card.addEventListener("pointerleave", () => {
      rect = null;
      if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
      card.style.setProperty("--rx", "0deg");
      card.style.setProperty("--ry", "0deg");
    }, { passive: true });
  });
})();

document.getElementById("new-entry-btn-desktop")?.addEventListener("click", () => {
  closeQuickCreateMenu();
  openEntryModal(null);
});
document.getElementById("new-entry-btn-mobile")?.addEventListener("click", () => openEntryModal(null));
document.getElementById("empty-add-btn")?.addEventListener("click", () => openEntryModal(null));
document.getElementById("empty-reset-btn")?.addEventListener("click", () => {
  state.activeChannelId = "all";
  state.viewMode = "cards";
  state.galleryTypeFilter = "all";
  state.entryTypeFilter = "all";
  state.filterBarOpen = false;
  state.activeTagFilter = "";
  state.onlyExpiringFilter = false;
  state.sortBy = "newest";
  state.searchQuery = "";
  document.getElementById("search-input").value = "";
  renderCategories();
  renderEntries();
});

document.getElementById("toggle-filter-bar-btn")?.addEventListener("click", () => {
  state.filterBarOpen = !state.filterBarOpen;
  renderEntryFilterBar();
});

document.getElementById("empty-trash-btn")?.addEventListener("click", emptyTrash);

document.getElementById("sort-select")?.addEventListener("change", (e) => {
  state.sortBy = e.target.value || "newest";
  renderEntries(false);
});

document.getElementById("mob-nav-vault")?.addEventListener("click", () => {
  closeSettingsModal();
  closeEntryModal();
  closeFileViewer();
  closeQuickSearchModal();
  openMobileDrawer();
});

document.getElementById("lock-now-btn")?.addEventListener("click", () => lockVault("Tresor gesperrt"));
document.getElementById("sidebar-lock-btn")?.addEventListener("click", () => lockVault("Tresor gesperrt"));

let searchDebounceTimer = null;
document.getElementById("search-input")?.addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
  searchDebounceTimer = setTimeout(() => {
    searchDebounceTimer = null;
    renderEntries(false);
  }, 110);
});

document.addEventListener("keydown", (e) => {
  // Globale Schnellsuche: Strg+K oder Cmd+K
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
    if (!state.isUnlocked) return;
    e.preventDefault();
    const qsModal = document.getElementById("quick-search-modal");
    if (qsModal?.classList.contains("hidden")) openQuickSearchModal();
    else closeQuickSearchModal();
    return;
  }

  // Stealth-Blur Shortcut: Strg+Shift+B oder Cmd+Shift+B
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "b") {
    if (!state.isUnlocked) return;
    e.preventDefault();
    setStealthBlur(!state.stealthBlur);
    return;
  }

  if (e.key !== "Escape") return;
  closeQuickCreateMenu();
  if (!document.getElementById("confirm-modal").classList.contains("hidden")) {
    closeConfirmModal(false);
  } else if (!document.getElementById("qr-modal").classList.contains("hidden")) {
    closeQrModal();
  } else if (!document.getElementById("voice-recorder-modal").classList.contains("hidden")) {
    closeVoiceRecorderModal();
  } else if (!document.getElementById("pdf-builder-modal").classList.contains("hidden")) {
    closePdfBuilderModal();
  } else if (!document.getElementById("storage-manager-modal").classList.contains("hidden")) {
    closeStorageManagerModal();
  } else if (!document.getElementById("migration-modal").classList.contains("hidden")) {
    closeMigrationModal();
  } else if (!document.getElementById("pwgen-modal").classList.contains("hidden")) {
    closePwGenModal();
  } else if (!document.getElementById("change-pw-modal").classList.contains("hidden")) {
    closeChangePwModal();
  } else if (!document.getElementById("security-audit-modal").classList.contains("hidden")) {
    closeSecurityAuditModal();
  } else if (!document.getElementById("recovery-kit-modal").classList.contains("hidden")) {
    closeRecoveryKitModal();
  } else if (!document.getElementById("quick-search-modal").classList.contains("hidden")) {
    closeQuickSearchModal();
  } else if (!document.getElementById("viewer-modal").classList.contains("hidden")) {
    closeFileViewer();
  } else if (!document.getElementById("entry-modal").classList.contains("hidden")) {
    closeEntryModal();
  } else if (!document.getElementById("channel-modal").classList.contains("hidden")) {
    closeChannelModal();
  } else if (!document.getElementById("settings-modal").classList.contains("hidden")) {
    closeSettingsModal();
  } else if (!document.getElementById("mobile-drawer").classList.contains("hidden")) {
    closeMobileDrawer();
  }
});

// Online / Offline-Handler
window.addEventListener("online", async () => {
  if (!state.isUnlocked || !state.user) return;
  if ((state.pendingSync || state.pendingChannelIds.size > 0) && state.remoteBlob) {
    const ok = await flushPendingSync();
    if (ok) showToast("Offline-Änderungen synchronisiert");
  } else {
    updateSyncIndicator("online");
  }
});

window.addEventListener("offline", () => {
  if (state.isUnlocked) updateSyncIndicator("offline");
});

// Aktivitäts- & Sichtbarkeits-Events für Auto-Lock & Auto-Stealth
["pointerdown", "keydown", "touchstart"].forEach((evt) => {
  window.addEventListener(evt, markUserActivity, { passive: true });
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    if (state.isUnlocked && state.settings.stealthAutoBlur && !state.stealthBlur) {
      setStealthBlur(true, true);
    }
  } else {
    checkAutoLock();
  }
});
window.addEventListener("focus", checkAutoLock);
window.addEventListener("pageshow", checkAutoLock);

// Boot-Watchdog aktivieren, bis onAuthStateChanged feuert
startBootWatchdog(5500);
