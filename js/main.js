// =========================================================================
// VALXO ENTRYPOINT: BOOTSTRAP, AUTH-FLOW, AUTO-LOCK & MODUL-VERDRAHTUNG
// =========================================================================

window.__VALXO_MODULE_OK__ = true;

import { PBKDF2_ITERATIONS, DEFAULT_CHANNELS } from "./config.js";
import {
  ensureWebCryptoAvailable,
  bytesToBase64,
  deriveKeyFromPassword,
  encryptPayload,
  decryptWithPassword
} from "./crypto.js";
import { state, withTimeout } from "./state.js";
import {
  auth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut,
  configureFirebaseCallbacks,
  updateSyncIndicator,
  fetchVaultBlob,
  pushVaultBlob,
  detachRealtimeSync,
  attachRealtimeSync,
  applyDecryptedPayload
} from "./firebase.js";
import {
  configureDriveCallbacks,
  updateDriveStatusUI,
  clearDriveSession
} from "./drive.js";
import {
  showToast,
  resetPasswordVisibility,
  bindPasswordToggle,
  openConfirmModal,
  closeConfirmModal,
  openEntryModal,
  closeEntryModal,
  openSettingsModal,
  closeSettingsModal,
  initModals
} from "./ui/modals.js";
import {
  revokeViewerObjectUrl,
  closeFileViewer,
  initViewer
} from "./ui/viewer.js";
import {
  renderCategories,
  openMobileDrawer,
  closeMobileDrawer,
  closeChannelModal,
  initChannels
} from "./ui/channels.js";
import { initChat } from "./ui/chat.js";
import { renderEntries } from "./ui/cards.js";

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
// LOCK / MEMORY WIPE / AUTH FLOW
// =========================================================================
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

  errEl.classList.add("hidden");
  errEl.textContent = "";
  document.getElementById("master-password").value = "";
  confirmInput.value = "";
  resetPasswordVisibility("master-password", "toggle-master-pw");

  if (source === "error") {
    unlockForm.classList.add("hidden");
    retryWrap.classList.remove("hidden");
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
    srcLabel.textContent = "Ersteinrichtung";
  } else {
    subtitle.textContent = "Gib dein Master-Passwort ein, um deine Daten lokal zu entschlüsseln.";
    confirmWrap.classList.add("hidden");
    confirmInput.required = false;
    btnText.textContent = "Entsperren";
    srcLabel.textContent = source === "cache" ? "Offline-Cache geladen" : "Cloud bereit";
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
  state.isUnlocked = false;
  state.masterKey = null;
  state.entries = [];
  state.channels = DEFAULT_CHANNELS.map((c) => ({ ...c }));
  state.draftFields = [];
  state.draftAttachments = [];
  state.removedAttachments = [];
  state.chatDraftAttachments = [];
  state.chatSecretOpen = false;
  state.onlyPinnedInChat = false;
  state.searchQuery = "";
  state.activeChannelId = "all";
  state.viewMode = "cards";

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
  const chatDraft = document.getElementById("chat-draft-attachments");
  const search = document.getElementById("search-input");
  const chatInp = document.getElementById("chat-input");
  if (grid) grid.innerHTML = "";
  if (chatStream) chatStream.innerHTML = "";
  if (gallery) gallery.innerHTML = "";
  if (fe) fe.innerHTML = "";
  if (ae) ae.innerHTML = "";
  if (chatDraft) { chatDraft.innerHTML = ""; chatDraft.classList.add("hidden"); }
  if (search) search.value = "";
  if (chatInp) chatInp.value = "";
  document.getElementById("chat-secret-box")?.classList.add("hidden");
  resetPasswordVisibility("master-password", "toggle-master-pw");
  ["entry-modal", "channel-modal", "settings-modal", "viewer-modal", "confirm-modal", "mobile-drawer"].forEach((id) => {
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
  onToast: (msg, type) => showToast(msg, type)
});

initModals({
  renderEntries,
  checkAutoLock,
  lockVault,
  handleLogout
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
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const saltB64 = bytesToBase64(salt);
      const key = await deriveKeyFromPassword(pw, salt, PBKDF2_ITERATIONS);
      const initialChannels = DEFAULT_CHANNELS.map((c) => ({ ...c }));
      const initialPayload = { entries: [], channels: initialChannels, settings: { autoLockMinutes: 5 } };
      const blob = await encryptPayload(initialPayload, key, saltB64, PBKDF2_ITERATIONS);
      await pushVaultBlob(blob);

      state.masterKey = key;
      state.isSetupMode = false;
      state.entries = [];
      state.channels = initialChannels;
      state.settings = { autoLockMinutes: 5 };
    } else {
      if (!state.remoteBlob) {
        throw new Error("Kein verschlüsselter Tresor gefunden. Bitte erneut verbinden.");
      }
      const { key, payload } = await decryptWithPassword(state.remoteBlob, pw);
      state.masterKey = key;
      applyDecryptedPayload(payload);
    }

    document.getElementById("master-password").value = "";
    document.getElementById("master-password-confirm").value = "";
    state.isUnlocked = true;
    state.lastActivityAt = Date.now();
    updateDriveStatusUI();
    updateSyncIndicator(state.pendingSync ? "pending" : (navigator.onLine ? "online" : "offline"));
    renderCategories();
    renderEntries();
    showOnlyScreen("app-shell");
    startAutoLockTimer();
    attachRealtimeSync();

    if (state.pendingSync && navigator.onLine) {
      pushVaultBlob(state.remoteBlob);
    }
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

// Navigation, Suche, Lock & Tastatur
document.getElementById("new-entry-btn-desktop")?.addEventListener("click", () => openEntryModal(null));
document.getElementById("new-entry-btn-mobile")?.addEventListener("click", () => openEntryModal(null));
document.getElementById("empty-add-btn")?.addEventListener("click", () => openEntryModal(null));
document.getElementById("empty-reset-btn")?.addEventListener("click", () => {
  state.activeChannelId = "all";
  state.viewMode = "cards";
  state.searchQuery = "";
  document.getElementById("search-input").value = "";
  renderCategories();
  renderEntries();
});

document.getElementById("mob-nav-vault")?.addEventListener("click", () => {
  closeSettingsModal();
  closeEntryModal();
  closeFileViewer();
  openMobileDrawer();
});

document.getElementById("lock-now-btn")?.addEventListener("click", () => lockVault("Tresor gesperrt"));
document.getElementById("sidebar-lock-btn")?.addEventListener("click", () => lockVault("Tresor gesperrt"));

document.getElementById("search-input")?.addEventListener("input", (e) => {
  state.searchQuery = e.target.value;
  renderEntries();
});

document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (!document.getElementById("confirm-modal").classList.contains("hidden")) {
    closeConfirmModal(false);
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
  if (state.pendingSync && state.remoteBlob) {
    const ok = await pushVaultBlob(state.remoteBlob);
    if (ok) showToast("Offline-Änderungen synchronisiert");
  } else {
    updateSyncIndicator("online");
  }
});

window.addEventListener("offline", () => {
  if (state.isUnlocked) updateSyncIndicator("offline");
});

// Aktivitäts- & Sichtbarkeits-Events für Auto-Lock
["pointerdown", "keydown", "touchstart"].forEach((evt) => {
  window.addEventListener(evt, markUserActivity, { passive: true });
});
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) checkAutoLock();
});
window.addEventListener("focus", checkAutoLock);
window.addEventListener("pageshow", checkAutoLock);

// Boot-Watchdog aktivieren, bis onAuthStateChanged feuert
startBootWatchdog(5500);
