// =========================================================================
// MODALS, TOASTS, AUTO-CLIPBOARD-WIPE, ENTRY-EDITOR (TEMPLATES/TAGS/TOTP/
// VERLAUF), SETTINGS (THEMES/DEK-PASSWORT/BIOMETRIE/CHECK/RECOVERY-KIT) &
// GLOBALE SCHNELLSUCHE (STRG+K)
// =========================================================================

import {
  MAX_FIRESTORE_DOC_BYTES,
  MAX_FIREBASE_FILE_SIZE,
  MAX_DRIVE_FILE_SIZE,
  MAX_ATTACHMENTS_PER_ENTRY,
  MAX_TOTAL_INLINE_THUMB_BYTES,
  ENTRY_TEMPLATES,
  ENTRY_ICONS,
  TAG_COLORS,
  TAG_COLOR_KEYS,
  THEMES,
  ICONS
} from "../config.js";
import {
  enc,
  base64ToBytes,
  decryptWithKey,
  extractVerifiedRawDek,
  rewrapVaultWithNewPassword
} from "../crypto.js";
import { parseOtpAuthOrSecret, isValidTotpSecret } from "../totp.js";
import {
  generateCustomSecret,
  evaluateSecretStrength,
  analyzeVaultSecurity
} from "../security.js";
import {
  isWebAuthnAvailable,
  hasBiometricUnlock,
  enrollBiometricUnlock,
  removeBiometricUnlock
} from "../webauthn.js";
import { createPdfFileFromImages } from "../pdf.js";
import {
  renderQrSvg,
  renderQrToPngBlob,
  buildWifiQrPayload,
  buildSepaGiroCodePayload,
  detectFieldQrContext
} from "../qr.js";
import {
  PHOTO_COMPRESSION_PRESETS,
  processImageFile,
  isAudioRecordingSupported,
  pickSupportedAudioMime,
  createVoiceRecorder,
  generateRichAttachmentPreview
} from "../media.js";
import {
  state,
  applyTheme,
  isDriveAttachment,
  isFirebaseAttachment,
  getActiveEntries,
  getTrashedEntries,
  getChannelById,
  getActiveChannel,
  resolveChannelForEntry,
  getDriveFolderForChannel,
  getChannelIcon,
  inferEntryIconId,
  renderEntryIconSvg,
  normalizeTagName,
  normalizeEntryTags,
  getAllTagsWithCounts,
  renderTagPillHtml,
  renderExpiryBadgeHtml,
  formatChatTimestamp,
  escapeHtml,
  generateId,
  formatBytes,
  formatEta,
  toTimestamp,
  inferMimeType,
  getTotalInlineThumbBytes,
  renderAttachmentThumbHtml,
  generateThumbnailDataUrl,
  triggerBlobDownload
} from "../state.js";
import {
  FIRESTORE_RULES_SNIPPET,
  uploadEncryptedFileToFirestore,
  deleteEncryptedFileChunks,
  updateSyncIndicator,
  saveLocalCache,
  fetchVaultSnapshot,
  pushVaultBlob,
  persistVault,
  scheduleSettingsPersist,
  flushPendingSync,
  buildCurrentMainPayload,
  hydrateUnlockedVault,
  migrateVaultToSchemaV2,
  buildEncryptedBackupObject,
  restoreV2MultiChannelBackup
} from "../firebase.js";
import {
  isDriveConnected,
  updateDriveStatusUI,
  clearDriveSession,
  fetchDriveQuota,
  connectGoogleDrive,
  moveDriveFileToCategory,
  deleteDriveFile,
  uploadEncryptedFileToDrive,
  listAllValxoDriveFiles
} from "../drive.js";

const hooks = {
  renderEntries: () => {},
  checkAutoLock: () => {},
  lockVault: () => {},
  handleLogout: () => {},
  selectChannel: () => {},
  jumpToEntry: () => {},
  filterByTag: () => {}
};

// =========================================================================
// TOAST, AUTO-CLIPBOARD-WIPE (30 SEK.) & PASSWORD TOGGLE
// =========================================================================
let toastTimer = null;

export function showToast(text, type = "ok") {
  const toast = document.getElementById("toast");
  const icon = document.getElementById("toast-icon");
  const label = document.getElementById("toast-text");
  if (!toast || !label) return;
  label.textContent = String(text || "");
  if (icon) {
    const colorClass = type === "error"
      ? "text-rose-400"
      : type === "warn"
        ? "text-amber-300"
        : "text-emerald-300";
    icon.setAttribute("class", `w-4 h-4 shrink-0 ${colorClass}`);
    icon.innerHTML = type === "error"
      ? `<circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line>`
      : type === "warn"
        ? `<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>`
        : `<polyline points="20 6 9 17 4 12"></polyline>`;
  }
  toast.classList.remove("opacity-0", "-translate-y-2");
  toast.classList.add("opacity-100", "translate-y-0");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.remove("opacity-100", "translate-y-0");
    toast.classList.add("opacity-0", "-translate-y-2");
  }, 2600);
}

export function stopClipboardTimer() {
  if (state.clipboardInterval) {
    clearInterval(state.clipboardInterval);
    state.clipboardInterval = null;
  }
  state.clipboardClearAt = 0;
  document.getElementById("clipboard-pill")?.classList.add("hidden");
}

async function performClipboardOverwrite() {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText("");
      return true;
    } catch {
      try {
        await navigator.clipboard.writeText(" ");
        return true;
      } catch {
        return false;
      }
    }
  }
  return false;
}

export async function clearClipboardNow(silent = false) {
  stopClipboardTimer();
  const wiped = await performClipboardOverwrite();
  if (wiped) {
    state.clipboardNeedsFocusWipe = false;
    if (!silent) showToast("Zwischenablage geleert");
  } else {
    state.clipboardNeedsFocusWipe = true;
    if (!silent) showToast("Zwischenablage wird beim Fokus geleert", "warn");
  }
}

function startClipboardWipeCountdown(seconds = 30) {
  stopClipboardTimer();
  state.clipboardNeedsFocusWipe = false;
  state.clipboardClearAt = Date.now() + seconds * 1000;
  const pill = document.getElementById("clipboard-pill");
  const timerEl = document.getElementById("clipboard-timer");
  pill?.classList.remove("hidden");

  const tick = () => {
    const remSec = Math.ceil((state.clipboardClearAt - Date.now()) / 1000);
    if (remSec <= 0) {
      clearClipboardNow(false);
      return;
    }
    if (timerEl) timerEl.textContent = `${remSec}s`;
  };
  tick();
  state.clipboardInterval = setInterval(tick, 1000);
}

export async function copyText(text, label = "Wert", { autoWipe = true } = {}) {
  const value = String(text ?? "");
  let copied = false;
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(value);
      copied = true;
    } catch {}
  }
  if (!copied) {
    try {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      ta.setSelectionRange(0, value.length);
      copied = document.execCommand("copy");
      document.body.removeChild(ta);
    } catch {
      copied = false;
    }
  }
  if (copied) {
    if (autoWipe && state.isUnlocked) {
      startClipboardWipeCountdown(30);
      showToast(`${label} kopiert · wird in 30s geleert`);
    } else {
      showToast(`${label} kopiert`);
    }
  } else {
    showToast("Kopieren nicht möglich", "error");
  }
}

export function resetPasswordVisibility(inputId, btnId) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (input) input.type = "password";
  if (btn) btn.innerHTML = ICONS.eye;
}

export function bindPasswordToggle(inputId, btnId) {
  const input = document.getElementById(inputId);
  const btn = document.getElementById(btnId);
  if (!input || !btn) return;
  btn.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    btn.innerHTML = show ? ICONS.eyeOff : ICONS.eye;
  });
}

// =========================================================================
// CONFIRM MODAL (Kein natives confirm/alert)
// =========================================================================
export function openConfirmModal(title, message, okLabel = "Bestätigen", danger = true) {
  if (state.confirmResolve) {
    state.confirmResolve(false);
    state.confirmResolve = null;
  }
  document.getElementById("confirm-title").textContent = title;
  document.getElementById("confirm-message").textContent = message;
  const okBtn = document.getElementById("confirm-ok-btn");
  okBtn.textContent = okLabel;
  okBtn.className = danger
    ? "px-4 py-2 rounded-full text-xs font-semibold bg-rose-500 hover:bg-rose-400 text-white transition-colors"
    : "btn-primary px-4 py-2 rounded-full text-xs font-semibold";
  document.getElementById("confirm-modal").classList.remove("hidden");

  return new Promise((resolve) => {
    state.confirmResolve = resolve;
  });
}

export function closeConfirmModal(result) {
  document.getElementById("confirm-modal").classList.add("hidden");
  if (state.confirmResolve) {
    const fn = state.confirmResolve;
    state.confirmResolve = null;
    fn(result);
  }
}

// =========================================================================
// PASSWORT- & PIN-GENERATOR MODAL (Paket 2.5)
// =========================================================================
let pwGenMode = "password";
let pwGenValue = "";
let pwGenApplyCallback = null;

function refreshPwGenOutput() {
  const rangeEl = document.getElementById("pwgen-range");
  const rangeValEl = document.getElementById("pwgen-range-val");
  const rangeTitleEl = document.getElementById("pwgen-range-title");
  const optsEl = document.getElementById("pwgen-password-opts");
  const outEl = document.getElementById("pwgen-output");
  const barEl = document.getElementById("pwgen-strength-bar");
  const lblEl = document.getElementById("pwgen-strength-label");
  const entEl = document.getElementById("pwgen-entropy-label");

  const n = Number(rangeEl?.value) || 18;
  if (rangeValEl) rangeValEl.textContent = String(n);
  if (rangeTitleEl) {
    rangeTitleEl.textContent = pwGenMode === "passphrase" ? "Wörter" : (pwGenMode === "pin" ? "PIN-Ziffern" : "Zeichenlänge");
  }
  optsEl?.classList.toggle("hidden", pwGenMode !== "password");

  pwGenValue = generateCustomSecret({
    mode: pwGenMode,
    length: n,
    words: n,
    upper: document.getElementById("pwgen-upper")?.checked !== false,
    lower: document.getElementById("pwgen-lower")?.checked !== false,
    digits: document.getElementById("pwgen-digits")?.checked !== false,
    symbols: document.getElementById("pwgen-symbols")?.checked !== false,
    excludeAmbiguous: document.getElementById("pwgen-no-amb")?.checked === true
  });

  if (outEl) outEl.textContent = pwGenValue;
  const evalRes = evaluateSecretStrength(pwGenValue, pwGenMode === "pin");
  if (barEl) {
    barEl.style.width = `${evalRes.score}%`;
    barEl.className = `h-full rounded-full transition-all duration-200 ${evalRes.barClass}`;
  }
  if (lblEl) {
    lblEl.textContent = evalRes.label;
    lblEl.className = evalRes.textClass;
  }
  if (entEl) entEl.textContent = `~${evalRes.bits} Bit`;
}

function setPwGenMode(mode) {
  pwGenMode = mode;
  document.querySelectorAll("#pwgen-modes button[data-pwgen-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.pwgenMode === mode);
  });
  const rangeEl = document.getElementById("pwgen-range");
  if (rangeEl) {
    if (mode === "pin") {
      rangeEl.min = "4";
      rangeEl.max = "12";
      rangeEl.value = "6";
    } else if (mode === "passphrase") {
      rangeEl.min = "3";
      rangeEl.max = "7";
      rangeEl.value = "4";
    } else {
      rangeEl.min = "8";
      rangeEl.max = "48";
      rangeEl.value = "18";
    }
  }
  refreshPwGenOutput();
}

export function openPwGenModal(onApply = null, initialMode = "password") {
  pwGenApplyCallback = typeof onApply === "function" ? onApply : null;
  document.getElementById("pwgen-apply-btn")?.classList.toggle("hidden", !pwGenApplyCallback);
  setPwGenMode(initialMode);
  document.getElementById("pwgen-modal")?.classList.remove("hidden");
}

export function closePwGenModal() {
  pwGenApplyCallback = null;
  document.getElementById("pwgen-modal")?.classList.add("hidden");
}

// =========================================================================
// MASTER-PASSWORT ÄNDERN (DEK v2, Paket 2.1)
// =========================================================================
export function openChangePwModal() {
  document.getElementById("cpw-current").value = "";
  document.getElementById("cpw-new").value = "";
  document.getElementById("cpw-confirm").value = "";
  const errEl = document.getElementById("cpw-error");
  if (errEl) {
    errEl.textContent = "";
    errEl.classList.add("hidden");
  }
  updateChangePwStrength("");
  document.getElementById("change-pw-modal")?.classList.remove("hidden");
  setTimeout(() => document.getElementById("cpw-current")?.focus(), 40);
}

export function closeChangePwModal() {
  document.getElementById("cpw-current").value = "";
  document.getElementById("cpw-new").value = "";
  document.getElementById("cpw-confirm").value = "";
  document.getElementById("change-pw-modal")?.classList.add("hidden");
}

function updateChangePwStrength(val) {
  const bar = document.getElementById("cpw-strength-bar");
  const lbl = document.getElementById("cpw-strength-label");
  if (!bar || !lbl) return;
  if (!val) {
    bar.style.width = "0%";
    bar.className = "h-full bg-zinc-600 rounded-full transition-all duration-200";
    lbl.textContent = "Mindestens 8 Zeichen";
    lbl.className = "text-[10px] font-mono text-zinc-500";
    return;
  }
  const res = evaluateSecretStrength(val, false);
  bar.style.width = `${res.score}%`;
  bar.className = `h-full rounded-full transition-all duration-200 ${res.barClass}`;
  lbl.textContent = `${res.label} · ~${res.bits} Bit`;
  lbl.className = `text-[10px] font-mono ${res.textClass}`;
}

// =========================================================================
// OFFLINE-SICHERHEITS-CHECK MODAL (Paket 2.5)
// =========================================================================
export function openSecurityAuditModal() {
  const body = document.getElementById("security-audit-body");
  if (!body) return;
  const report = analyzeVaultSecurity(getActiveEntries());

  const scoreTone = report.score >= 80
    ? "text-emerald-300 border-emerald-400/30 bg-emerald-400/10"
    : report.score >= 50
      ? "text-amber-300 border-amber-400/30 bg-amber-400/10"
      : "text-rose-300 border-rose-500/30 bg-rose-500/10";

  const weakHtml = report.weakItems.length > 0
    ? `<div class="space-y-2">
        <h3 class="text-[11px] font-semibold uppercase tracking-wider text-rose-300">Schwache Passwörter / PINs (${report.weakItems.length})</h3>
        ${report.weakItems.map((item) => `<button type="button" data-audit-entry="${escapeHtml(item.entryId)}" class="w-full text-left rounded-xl bg-rose-500/8 hover:bg-rose-500/15 border border-rose-500/20 px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors">
          <div class="min-w-0">
            <div class="text-xs font-semibold text-white truncate">${escapeHtml(item.entryTitle)}</div>
            <div class="text-[11px] text-rose-200/80 truncate mt-0.5">${escapeHtml(item.fieldLabel)} · ${escapeHtml(item.reason)}</div>
          </div>
          <span class="text-[10px] font-semibold text-rose-200 shrink-0">Prüfen →</span>
        </button>`).join("")}
      </div>`
    : "";

  const reusedHtml = report.reusedGroups.length > 0
    ? `<div class="space-y-2">
        <h3 class="text-[11px] font-semibold uppercase tracking-wider text-amber-300">Doppelt verwendete Passwörter (${report.reusedGroups.length} ${report.reusedGroups.length === 1 ? "Gruppe" : "Gruppen"})</h3>
        ${report.reusedGroups.map((group, idx) => `<div class="rounded-xl bg-amber-500/8 border border-amber-400/20 p-3 space-y-1.5">
          <div class="text-[10px] font-mono text-amber-200/90">Gleiches Geheimnis #${idx + 1} (${group.length} Felder)</div>
          <div class="space-y-1">
            ${group.map((g) => `<button type="button" data-audit-entry="${escapeHtml(g.entryId)}" class="w-full text-left rounded-lg bg-black/30 hover:bg-black/50 px-2.5 py-1.5 flex items-center justify-between gap-2 text-xs transition-colors">
              <span class="text-white truncate">${escapeHtml(g.entryTitle)} <span class="text-zinc-400">(${escapeHtml(g.fieldLabel)})</span></span>
              <span class="text-[10px] text-amber-200 shrink-0">Bearbeiten →</span>
            </button>`).join("")}
          </div>
        </div>`).join("")}
      </div>`
    : "";

  const allCleanHtml = report.weakItems.length === 0 && report.reusedGroups.length === 0
    ? `<div class="rounded-2xl bg-emerald-400/10 border border-emerald-400/25 p-5 text-center space-y-1.5">
        <div class="text-sm font-semibold text-emerald-200">Alles im grünen Bereich</div>
        <div class="text-xs text-zinc-300">${report.totalSecrets > 0 ? "Keine schwachen oder doppelt verwendeten Geheimnisse gefunden." : "Noch keine Geheimfelder im Tresor vorhanden."}</div>
      </div>`
    : "";

  body.innerHTML = `
    <div class="grid grid-cols-3 gap-2.5">
      <div class="rounded-2xl border p-3.5 text-center ${scoreTone}">
        <div class="text-2xl font-bold font-mono">${report.score}%</div>
        <div class="text-[10px] mt-0.5 opacity-85">Score</div>
      </div>
      <div class="glass-card rounded-2xl p-3.5 text-center">
        <div class="text-2xl font-semibold text-white font-mono">${report.totalSecrets}</div>
        <div class="text-[10px] text-zinc-400 mt-0.5">Geheimnisse</div>
      </div>
      <div class="glass-card rounded-2xl p-3.5 text-center">
        <div class="text-2xl font-semibold ${report.weakItems.length + report.reusedCount > 0 ? "text-amber-300" : "text-emerald-300"} font-mono">${report.weakItems.length + report.reusedGroups.length}</div>
        <div class="text-[10px] text-zinc-400 mt-0.5">Hinweise</div>
      </div>
    </div>
    ${allCleanHtml}
    ${weakHtml}
    ${reusedHtml}
    <p class="text-[10px] text-zinc-500 text-center pt-1">Analyse läuft 100 % offline im Arbeitsspeicher – kein Wert verlässt dein Gerät.</p>
  `;

  body.querySelectorAll("button[data-audit-entry]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const entry = state.entries.find((e) => e.id === btn.dataset.auditEntry);
      if (entry) {
        closeSecurityAuditModal();
        closeSettingsModal();
        openEntryModal(entry);
      }
    });
  });

  document.getElementById("security-audit-modal")?.classList.remove("hidden");
}

export function closeSecurityAuditModal() {
  document.getElementById("security-audit-modal")?.classList.add("hidden");
}

// =========================================================================
// DRUCKBARES NOTFALL- & RECOVERY-KIT (Paket 2.8)
// =========================================================================
export function openRecoveryKitModal() {
  const sheet = document.getElementById("recovery-kit-sheet");
  if (!sheet) return;
  const email = state.user?.email || "-";
  const nowStr = new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  const vaultFormat = Number(state.remoteBlob?.v) === 2 ? "v2 (DEK Envelope · AES-256-GCM)" : "v1 (PBKDF2 · AES-256-GCM)";
  const activeCount = getActiveEntries().length;
  const driveAcc = state.driveAccountEmail || "(Optional handschriftlich ergänzen)";

  sheet.innerHTML = `
    <div class="flex items-start justify-between gap-4 border-b-2 border-zinc-900 pb-4">
      <div class="flex items-center gap-3">
        <div class="w-11 h-11 rounded-xl bg-zinc-950 flex items-center justify-center shrink-0">
          <svg class="w-7 h-7 text-white" viewBox="0 0 24 24" fill="currentColor"><path fill-rule="evenodd" clip-rule="evenodd" d="M12 1.4L21.2 6.7V17.3L12 22.6L2.8 17.3V6.7L12 1.4ZM12 5.4C11.4 8.5 10.1 9.8 6.8 10.6C10.1 11.4 11.2 12.6 12 21.6C12.8 12.6 13.9 11.4 17.2 10.6C13.9 9.8 12.6 8.5 12 5.4Z" /></svg>
        </div>
        <div>
          <h3 class="text-lg font-bold tracking-tight text-zinc-950">Valxo — Notfall- &amp; Recovery-Kit</h3>
          <p class="text-xs text-zinc-600">Zero-Knowledge Tresor · Sicher &amp; offline aufbewahren</p>
        </div>
      </div>
      <div class="text-right text-[11px] font-mono text-zinc-600">
        <div>Erstellt: ${escapeHtml(nowStr)}</div>
        <div>${activeCount} Einträge · ${state.channels.length} Channels</div>
      </div>
    </div>

    <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
      <div class="rounded-xl border border-zinc-300 p-3">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Valxo Web-App URL</div>
        <div class="font-mono font-semibold text-zinc-950 mt-1 break-all">https://marlii77.github.io/Valxo/</div>
      </div>
      <div class="rounded-xl border border-zinc-300 p-3">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Konto-E-Mail (Firebase)</div>
        <div class="font-mono font-semibold text-zinc-950 mt-1 break-all">${escapeHtml(email)}</div>
      </div>
      <div class="rounded-xl border border-zinc-300 p-3">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Google Drive Konto (5 TB Anhänge)</div>
        <div class="font-mono text-zinc-900 mt-1 break-all">${escapeHtml(driveAcc)}</div>
      </div>
      <div class="rounded-xl border border-zinc-300 p-3">
        <div class="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">Verschlüsselungs-Format</div>
        <div class="font-mono text-zinc-900 mt-1">${escapeHtml(vaultFormat)}</div>
      </div>
    </div>

    <div class="space-y-3">
      <div class="text-xs font-bold uppercase tracking-wider text-zinc-800">Handschriftlich nach dem Ausdrucken eintragen</div>
      <div class="rounded-xl border-2 border-dashed border-zinc-400 p-4 space-y-4 bg-zinc-50">
        <div>
          <div class="text-[11px] font-semibold text-zinc-700">Master-Passwort (entschlüsselt Tresor &amp; alle Dateien)</div>
          <div class="h-8 border-b border-zinc-400 mt-1"></div>
        </div>
        <div>
          <div class="text-[11px] font-semibold text-zinc-700">Firebase Konto-Passwort</div>
          <div class="h-8 border-b border-zinc-400 mt-1"></div>
        </div>
        <div>
          <div class="text-[11px] font-semibold text-zinc-700">Ablageort des letzten verschlüsselten JSON-Backups (z. B. USB-Stick / Safe)</div>
          <div class="h-8 border-b border-zinc-400 mt-1"></div>
        </div>
      </div>
    </div>

    <div class="rounded-xl border border-zinc-300 p-4 space-y-1.5 text-xs text-zinc-700 leading-relaxed">
      <div class="font-bold text-zinc-950">Wiederherstellung im Notfall</div>
      <ol class="list-decimal pl-4 space-y-1">
        <li>Öffne <span class="font-mono">https://marlii77.github.io/Valxo/</span> in einem modernen Browser (Chrome, Safari, Edge).</li>
        <li>Melde dich mit deiner Konto-E-Mail und dem Firebase-Passwort an.</li>
        <li>Entsperre den Tresor mit deinem Master-Passwort (PBKDF2 · 200.000 Iterationen).</li>
        <li>Für große Dateien (&gt; 10 MB) verbinde in den Einstellungen Google Drive (<span class="font-mono">Ordner: Valxo/</span>).</li>
      </ol>
    </div>

    <div class="text-[10px] text-zinc-500 border-t border-zinc-200 pt-3 flex items-center justify-between gap-2">
      <span>Sicherheitshinweis: Valxo druckt niemals Klartext-Passwörter automatisch aus.</span>
      <span class="font-mono">Valxo Zero-Knowledge</span>
    </div>
  `;

  document.getElementById("recovery-kit-modal")?.classList.remove("hidden");
}

export function closeRecoveryKitModal() {
  document.getElementById("recovery-kit-modal")?.classList.add("hidden");
}

// =========================================================================
// QR-CODE MODAL (Offline SVG/PNG, WLAN & SEPA GiroCode, Paket 3.6)
// =========================================================================
let qrMode = "raw";
let qrCurrentPayload = "";
let qrIsSecret = false;

function refreshQrPreview() {
  const box = document.getElementById("qr-svg-box");
  const errEl = document.getElementById("qr-error");
  const previewTxt = document.getElementById("qr-payload-preview");
  const secretWarn = document.getElementById("qr-secret-warn");
  if (!box) return;

  errEl?.classList.add("hidden");
  qrCurrentPayload = "";

  try {
    let payload = "";
    let sensitive = qrIsSecret;
    if (qrMode === "raw") {
      payload = document.getElementById("qr-raw-input")?.value || "";
    } else if (qrMode === "wifi") {
      const ssid = document.getElementById("qr-wifi-ssid")?.value || "";
      const password = document.getElementById("qr-wifi-pass")?.value || "";
      const security = document.getElementById("qr-wifi-sec")?.value || "WPA";
      payload = buildWifiQrPayload({ ssid, password, security });
      sensitive = Boolean(password);
    } else if (qrMode === "sepa") {
      payload = buildSepaGiroCodePayload({
        recipient: document.getElementById("qr-sepa-recipient")?.value || "",
        iban: document.getElementById("qr-sepa-iban")?.value || "",
        bic: document.getElementById("qr-sepa-bic")?.value || "",
        amount: document.getElementById("qr-sepa-amount")?.value || "",
        reference: document.getElementById("qr-sepa-ref")?.value || ""
      });
      sensitive = false;
    }

    const svg = renderQrSvg(payload);
    qrCurrentPayload = payload;
    box.innerHTML = svg;
    secretWarn?.classList.toggle("hidden", !sensitive);
    if (previewTxt) {
      previewTxt.textContent = sensitive ? "•••••••• (Geheimwert im QR-Code kodiert)" : payload;
    }
  } catch (err) {
    box.innerHTML = `<div class="p-6 text-center text-xs text-zinc-500">Bitte gültige Daten eingeben</div>`;
    if (errEl) {
      errEl.textContent = err?.message || "QR-Code konnte nicht erzeugt werden.";
      errEl.classList.remove("hidden");
    }
    if (previewTxt) previewTxt.textContent = "";
  }
}

function setQrMode(mode) {
  qrMode = ["raw", "wifi", "sepa"].includes(mode) ? mode : "raw";
  document.querySelectorAll("#qr-modes button[data-qr-mode]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.qrMode === qrMode);
  });
  document.getElementById("qr-panel-raw")?.classList.toggle("hidden", qrMode !== "raw");
  document.getElementById("qr-panel-wifi")?.classList.toggle("hidden", qrMode !== "wifi");
  document.getElementById("qr-panel-sepa")?.classList.toggle("hidden", qrMode !== "sepa");
  refreshQrPreview();
}

export function openQrModal(entry, field) {
  const ctx = detectFieldQrContext(entry, field);
  qrIsSecret = Boolean(field?.secret);

  const titleEl = document.getElementById("qr-modal-subtitle");
  if (titleEl) {
    titleEl.textContent = `${entry?.title || "Eintrag"} · ${field?.label || "Feld"}`;
  }

  const rawInp = document.getElementById("qr-raw-input");
  const wSsid = document.getElementById("qr-wifi-ssid");
  const wPass = document.getElementById("qr-wifi-pass");
  const wSec = document.getElementById("qr-wifi-sec");
  const sRec = document.getElementById("qr-sepa-recipient");
  const sIban = document.getElementById("qr-sepa-iban");
  const sBic = document.getElementById("qr-sepa-bic");
  const sAmt = document.getElementById("qr-sepa-amount");
  const sRef = document.getElementById("qr-sepa-ref");

  if (rawInp) rawInp.value = ctx.rawValue;
  if (wSsid) wSsid.value = ctx.wifi.ssid;
  if (wPass) wPass.value = ctx.wifi.password;
  if (wSec) wSec.value = ctx.wifi.security;
  if (sRec) sRec.value = ctx.sepa.recipient;
  if (sIban) sIban.value = ctx.sepa.iban;
  if (sBic) sBic.value = ctx.sepa.bic;
  if (sAmt) sAmt.value = "";
  if (sRef) sRef.value = "";

  setQrMode(ctx.defaultMode);
  document.getElementById("qr-modal")?.classList.remove("hidden");
}

export function closeQrModal() {
  qrCurrentPayload = "";
  const box = document.getElementById("qr-svg-box");
  if (box) box.innerHTML = "";
  ["qr-raw-input", "qr-wifi-ssid", "qr-wifi-pass", "qr-sepa-recipient", "qr-sepa-iban", "qr-sepa-bic", "qr-sepa-amount", "qr-sepa-ref"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.value = "";
  });
  document.getElementById("qr-modal")?.classList.add("hidden");
}

// =========================================================================
// MULTI-FOTO -> PDF BUILDER MODAL (Lokal im Browser, Paket 3.4)
// =========================================================================
let pdfDraftPages = []; // [{ id, file, name, previewUrl, rotation }]
let pdfOnCreatedCallback = null;
let isBuildingPdf = false;

function clearPdfDraftPages() {
  for (const p of pdfDraftPages) {
    if (p.previewUrl) {
      try { URL.revokeObjectURL(p.previewUrl); } catch {}
    }
  }
  pdfDraftPages = [];
}

function renderPdfBuilderPages() {
  const listEl = document.getElementById("pdf-pages-list");
  const buildBtn = document.getElementById("pdf-build-btn");
  const countEl = document.getElementById("pdf-page-count");
  if (!listEl) return;

  if (countEl) {
    countEl.textContent = `${pdfDraftPages.length} ${pdfDraftPages.length === 1 ? "Seite" : "Seiten"}`;
  }
  if (buildBtn) {
    buildBtn.disabled = pdfDraftPages.length === 0 || isBuildingPdf;
  }

  if (pdfDraftPages.length === 0) {
    listEl.innerHTML = `<div class="rounded-2xl border border-dashed border-white/12 bg-black/25 p-6 text-center text-xs text-zinc-400">
      Füge Fotos aus der Galerie hinzu oder scanne Seiten direkt mit der Kamera. Alle Seiten werden lokal im Browser zu einer PDF gebündelt.
    </div>`;
    return;
  }

  listEl.innerHTML = pdfDraftPages.map((p, idx) => `<div class="rounded-xl bg-black/35 border border-white/[0.08] p-2.5 flex items-center justify-between gap-2.5">
    <div class="flex items-center gap-3 min-w-0 flex-1">
      <div class="w-12 h-14 rounded-lg bg-zinc-900 border border-white/10 overflow-hidden flex items-center justify-center shrink-0">
        <img src="${p.previewUrl}" alt="" class="max-w-full max-h-full object-contain transition-transform duration-150" style="transform: rotate(${p.rotation}deg);" />
      </div>
      <div class="min-w-0">
        <div class="text-xs font-semibold text-white">Seite ${idx + 1}</div>
        <div class="text-[10px] text-zinc-400 truncate mt-0.5">${escapeHtml(p.name)}</div>
        <div class="text-[10px] font-mono text-zinc-500">${formatBytes(p.file.size)}${p.rotation ? ` · ${p.rotation}°` : ""}</div>
      </div>
    </div>
    <div class="flex items-center gap-1 shrink-0">
      <button type="button" data-pdf-act="up" data-idx="${idx}" ${idx === 0 ? "disabled" : ""} title="Nach oben" class="btn-ghost p-1.5 rounded-lg disabled:opacity-30">${ICONS.arrowUp}</button>
      <button type="button" data-pdf-act="down" data-idx="${idx}" ${idx === pdfDraftPages.length - 1 ? "disabled" : ""} title="Nach unten" class="btn-ghost p-1.5 rounded-lg disabled:opacity-30">${ICONS.arrowDown}</button>
      <button type="button" data-pdf-act="rotate" data-idx="${idx}" title="90° drehen" class="btn-ghost p-1.5 rounded-lg">${ICONS.rotateCw}</button>
      <button type="button" data-pdf-act="remove" data-idx="${idx}" title="Entfernen" class="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors">${ICONS.trash}</button>
    </div>
  </div>`).join("");

  listEl.querySelectorAll("button[data-pdf-act]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.idx);
      const act = btn.dataset.pdfAct;
      if (act === "up" && idx > 0) {
        const tmp = pdfDraftPages[idx - 1];
        pdfDraftPages[idx - 1] = pdfDraftPages[idx];
        pdfDraftPages[idx] = tmp;
      } else if (act === "down" && idx < pdfDraftPages.length - 1) {
        const tmp = pdfDraftPages[idx + 1];
        pdfDraftPages[idx + 1] = pdfDraftPages[idx];
        pdfDraftPages[idx] = tmp;
      } else if (act === "rotate" && pdfDraftPages[idx]) {
        pdfDraftPages[idx].rotation = (pdfDraftPages[idx].rotation + 90) % 360;
      } else if (act === "remove" && pdfDraftPages[idx]) {
        const rem = pdfDraftPages.splice(idx, 1)[0];
        if (rem?.previewUrl) {
          try { URL.revokeObjectURL(rem.previewUrl); } catch {}
        }
      }
      renderPdfBuilderPages();
    });
  });
}

function addImagesToPdfBuilder(fileList) {
  const files = Array.from(fileList || []);
  for (const f of files) {
    if (pdfDraftPages.length >= 40) {
      showToast("Maximal 40 Seiten pro PDF", "warn");
      break;
    }
    const mime = inferMimeType(f.name, f.type).toLowerCase();
    if (!mime.startsWith("image/")) {
      showToast(`„${f.name}“ ist kein Bild`, "warn");
      continue;
    }
    pdfDraftPages.push({
      id: generateId(),
      file: f,
      name: f.name,
      previewUrl: URL.createObjectURL(f),
      rotation: 0
    });
  }
  renderPdfBuilderPages();
}

export function openPdfBuilderModal(onCreated) {
  clearPdfDraftPages();
  pdfOnCreatedCallback = typeof onCreated === "function" ? onCreated : null;
  isBuildingPdf = false;
  const nameInp = document.getElementById("pdf-filename-input");
  if (nameInp) {
    nameInp.value = `Dokument-${new Date().toISOString().slice(0, 10)}.pdf`;
  }
  const bwChk = document.getElementById("pdf-bw-toggle");
  if (bwChk) bwChk.checked = state.settings.photoCompression === "document";
  const progEl = document.getElementById("pdf-build-status");
  if (progEl) {
    progEl.textContent = "";
    progEl.classList.add("hidden");
  }
  renderPdfBuilderPages();
  document.getElementById("pdf-builder-modal")?.classList.remove("hidden");
}

export function closePdfBuilderModal() {
  clearPdfDraftPages();
  pdfOnCreatedCallback = null;
  isBuildingPdf = false;
  const listEl = document.getElementById("pdf-pages-list");
  if (listEl) listEl.innerHTML = "";
  document.getElementById("pdf-builder-modal")?.classList.add("hidden");
}

// =========================================================================
// AUDIO-SPRACHNOTIZ MODAL (MediaRecorder, Paket 3.5)
// =========================================================================
const voiceRecorder = createVoiceRecorder();
let voiceOnRecordedCallback = null;
let voiceState = "idle"; // "idle" | "recording" | "preview"
let voiceTimerId = null;
let voiceStartMs = 0;
let voicePreviewBlob = null;
let voicePreviewExt = "m4a";
let voicePreviewUrl = null;

function formatVoiceDuration(sec) {
  const s = Math.max(0, Math.floor(sec));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

function clearVoicePreview() {
  if (voicePreviewUrl) {
    try { URL.revokeObjectURL(voicePreviewUrl); } catch {}
    voicePreviewUrl = null;
  }
  voicePreviewBlob = null;
  const audioEl = document.getElementById("voice-preview-audio");
  if (audioEl) {
    audioEl.pause();
    audioEl.removeAttribute("src");
    audioEl.load();
  }
}

function stopVoiceClock() {
  if (voiceTimerId) {
    clearInterval(voiceTimerId);
    voiceTimerId = null;
  }
}

function renderVoiceModalState() {
  const idleBox = document.getElementById("voice-state-idle");
  const recBox = document.getElementById("voice-state-recording");
  const prevBox = document.getElementById("voice-state-preview");
  const fmtEl = document.getElementById("voice-format-label");
  const errEl = document.getElementById("voice-error");

  idleBox?.classList.toggle("hidden", voiceState !== "idle");
  recBox?.classList.toggle("hidden", voiceState !== "recording");
  prevBox?.classList.toggle("hidden", voiceState !== "preview");
  errEl?.classList.add("hidden");

  if (fmtEl) {
    const info = pickSupportedAudioMime();
    fmtEl.textContent = isAudioRecordingSupported()
      ? `Format: ${info.label} · 100 % lokal verschlüsselt`
      : "Mikrofon-Aufnahme in diesem Browser nicht verfügbar";
  }
}

export function stopActiveVoiceRecording() {
  stopVoiceClock();
  voiceRecorder.cancel();
  clearVoicePreview();
  voiceState = "idle";
}

export function openVoiceRecorderModal(onRecorded) {
  stopActiveVoiceRecording();
  voiceOnRecordedCallback = typeof onRecorded === "function" ? onRecorded : null;
  voiceState = "idle";
  const timerEl = document.getElementById("voice-timer");
  if (timerEl) timerEl.textContent = "00:00";
  renderVoiceModalState();
  document.getElementById("voice-recorder-modal")?.classList.remove("hidden");
}

export function closeVoiceRecorderModal() {
  stopActiveVoiceRecording();
  voiceOnRecordedCallback = null;
  document.getElementById("voice-recorder-modal")?.classList.add("hidden");
}

// =========================================================================
// SPEICHER-ANALYSE & GOOGLE-DRIVE-MANAGER MODAL (Paket 3.7)
// =========================================================================
let scannedDriveOrphans = [];

function renderStorageManagerBody() {
  const statsEl = document.getElementById("storage-stats-body");
  if (!statsEl) return;

  const vaultBytes = state.remoteBlob ? enc.encode(JSON.stringify(state.remoteBlob)).length : 0;
  const vaultPct = Math.min(100, Math.round((vaultBytes / MAX_FIRESTORE_DOC_BYTES) * 100));
  const vaultBarCls = vaultPct >= 88 ? "bg-rose-400" : (vaultPct >= 70 ? "bg-amber-400" : "accent-bg-bar");
  const isV2Schema = state.vaultSchemaVersion === 2;

  const thumbBytes = getTotalInlineThumbBytes();
  const thumbBudget = isV2Schema ? MAX_TOTAL_INLINE_THUMB_BYTES * Math.max(1, state.channels.length) : MAX_TOTAL_INLINE_THUMB_BYTES;
  const thumbPct = Math.min(100, Math.round((thumbBytes / thumbBudget) * 100));

  let fbCount = 0;
  let fbBytes = 0;
  let driveCount = 0;
  let driveBytes = 0;
  const allAtts = [];

  for (const entry of state.entries) {
    const ch = resolveChannelForEntry(entry);
    const trashed = Boolean(entry.deletedAt);
    for (const att of entry.attachments || []) {
      const sz = Number(att.size) || 0;
      if (isDriveAttachment(att)) {
        driveCount++;
        driveBytes += sz;
      } else {
        fbCount++;
        fbBytes += sz;
      }
      allAtts.push({ entry, att, ch, trashed, size: sz });
    }
  }

  allAtts.sort((a, b) => b.size - a.size);
  const topFiles = allAtts.slice(0, 10);

  const driveQuotaUsed = Number(state.driveQuota?.usage) || 0;
  const driveQuotaLimit = Number(state.driveQuota?.limit) || 0;
  const driveQuotaText = driveQuotaLimit > 0
    ? `${formatBytes(driveQuotaUsed)} / ${formatBytes(driveQuotaLimit)}`
    : (isDriveConnected() ? "Verbunden" : "Nicht verbunden");

  const activeCount = getActiveEntries().length;
  const trashCount = getTrashedEntries().length;

  const topHtml = topFiles.length > 0
    ? topFiles.map(({ entry, att, ch, trashed }) => `<button type="button" data-storage-jump="${escapeHtml(entry.id)}" class="w-full text-left rounded-xl bg-black/35 hover:bg-white/[0.06] border border-white/[0.07] px-3 py-2 flex items-center justify-between gap-2 transition-colors">
        <div class="min-w-0 flex-1">
          <div class="text-xs font-medium text-white truncate">${escapeHtml(att.name)}</div>
          <div class="text-[10px] font-mono text-zinc-400 truncate mt-0.5">${isDriveAttachment(att) ? "Drive" : "Firebase"} · #${escapeHtml(ch?.name || "vault")}${trashed ? " · Papierkorb" : ""}</div>
        </div>
        <span class="text-xs font-mono accent-text shrink-0">${formatBytes(att.size)}</span>
      </button>`).join("")
    : `<div class="text-xs text-zinc-500 text-center py-4">Noch keine verschlüsselten Dateien gespeichert.</div>`;

  const channelUsageHtml = isV2Schema
    ? `<div class="pt-3 border-t border-white/[0.06] space-y-2">
        <div class="text-[11px] font-medium text-zinc-300">Pro-Channel Firestore Belegung (je 1-MB-Limit)</div>
        <div class="space-y-1.5 max-h-40 overflow-y-auto pr-0.5">
          ${state.channels.map((ch) => {
            const chBlob = state.channelBlobs?.[ch.id];
            const chBytes = chBlob ? enc.encode(JSON.stringify(chBlob)).length : 0;
            const chPct = Math.min(100, Math.round((chBytes / MAX_FIRESTORE_DOC_BYTES) * 100));
            const chBar = chPct >= 85 ? "bg-rose-400" : (chPct >= 65 ? "bg-amber-400" : "accent-bg-bar");
            const chCount = state.entries.filter((e) => e.channelId === ch.id).length;
            return `<div class="space-y-0.5">
              <div class="flex items-center justify-between text-[10px] font-mono text-zinc-400">
                <span class="truncate text-zinc-200">#${escapeHtml(ch.name)} (${chCount})</span>
                <span class="shrink-0">${formatBytes(chBytes)} / ${formatBytes(MAX_FIRESTORE_DOC_BYTES)}</span>
              </div>
              <div class="w-full h-1 rounded-full bg-white/10 overflow-hidden"><div class="h-full rounded-full ${chBar}" style="width:${Math.max(chBytes > 0 ? 2 : 0, chPct)}%"></div></div>
            </div>`;
          }).join("")}
        </div>
      </div>`
    : `<div class="pt-3 border-t border-white/[0.06] flex flex-wrap items-center justify-between gap-2">
        <span class="text-[11px] text-zinc-400">Schema v1: Alle Einträge teilen sich 1 MB.</span>
        <button type="button" data-storage-migrate="1" class="text-[11px] font-semibold accent-text hover:underline shrink-0">Auf Multi-Channel v2 skalieren →</button>
      </div>`;

  statsEl.innerHTML = `
    <!-- Firestore Hauptdokument & Thumbnails -->
    <div class="glass-card rounded-2xl p-4 space-y-3.5">
      <div class="space-y-1.5">
        <div class="flex items-center justify-between text-xs gap-2">
          <span class="font-medium text-white">${isV2Schema ? "Root-Manifest (data/main · Schema v2)" : "Tresor-Dokument (Firestore 1-MB-Limit)"}</span>
          <span class="font-mono text-zinc-300">${formatBytes(vaultBytes)} / ${formatBytes(MAX_FIRESTORE_DOC_BYTES)} (${vaultPct}%)</span>
        </div>
        <div class="w-full h-2 rounded-full bg-white/10 overflow-hidden">
          <div class="h-full rounded-full transition-all duration-300 ${vaultBarCls}" style="width:${Math.max(2, vaultPct)}%"></div>
        </div>
        <div class="text-[10px] text-zinc-500">${activeCount} aktive Einträge${trashCount > 0 ? ` · ${trashCount} im Papierkorb` : ""} · ${state.channels.length} Channels</div>
      </div>

      <div class="pt-3 border-t border-white/[0.06] space-y-1.5">
        <div class="flex items-center justify-between text-xs gap-2">
          <span class="text-zinc-300">Inline-Vorschaubilder ${isV2Schema ? "(pro Channel 420 KB)" : "Budget"}</span>
          <span class="font-mono text-zinc-400">${formatBytes(thumbBytes)} / ${formatBytes(thumbBudget)} (${thumbPct}%)</span>
        </div>
        <div class="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div class="h-full bg-cyan-400/80 rounded-full transition-all duration-300" style="width:${Math.max(thumbBytes > 0 ? 2 : 0, thumbPct)}%"></div>
        </div>
      </div>
      ${channelUsageHtml}
    </div>

    <!-- Firebase vs Google Drive -->
    <div class="grid grid-cols-2 gap-3">
      <div class="glass-card rounded-2xl p-3.5 space-y-1">
        <div class="text-[10px] uppercase tracking-wider text-sky-300 font-semibold">Firebase Chunks</div>
        <div class="text-lg font-semibold font-mono text-white">${formatBytes(fbBytes)}</div>
        <div class="text-[11px] text-zinc-400">${fbCount} ${fbCount === 1 ? "Datei" : "Dateien"} (≤ 10 MB)</div>
      </div>
      <div class="mint-glow-card rounded-2xl p-3.5 space-y-1">
        <div class="text-[10px] uppercase tracking-wider accent-text font-semibold">Google Drive (VLX2)</div>
        <div class="text-lg font-semibold font-mono text-white">${formatBytes(driveBytes)}</div>
        <div class="text-[11px] text-zinc-300 truncate">${driveCount} ${driveCount === 1 ? "Datei" : "Dateien"} · ${escapeHtml(driveQuotaText)}</div>
      </div>
    </div>

    <!-- Größte Dateien -->
    <div class="space-y-2">
      <h3 class="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">Größte Dateien im Tresor</h3>
      <div class="space-y-1.5">${topHtml}</div>
    </div>
  `;

  statsEl.querySelectorAll("button[data-storage-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.storageJump;
      closeStorageManagerModal();
      closeSettingsModal();
      hooks.jumpToEntry(id);
    });
  });

  statsEl.querySelector("button[data-storage-migrate]")?.addEventListener("click", () => {
    closeStorageManagerModal();
    openMigrationModal();
  });
}

function renderDriveOrphansList(summaryMsg = "") {
  const listEl = document.getElementById("drive-orphans-list");
  const actionsEl = document.getElementById("drive-orphans-actions");
  const statusEl = document.getElementById("drive-orphans-status");
  if (!listEl || !actionsEl || !statusEl) return;

  if (summaryMsg) {
    statusEl.textContent = summaryMsg;
    statusEl.classList.remove("hidden");
  }

  if (scannedDriveOrphans.length === 0) {
    listEl.innerHTML = "";
    actionsEl.classList.add("hidden");
    return;
  }

  const totalOrphanBytes = scannedDriveOrphans.reduce((s, f) => s + (Number(f.size) || 0), 0);
  statusEl.textContent = `${scannedDriveOrphans.length} verwaiste ${scannedDriveOrphans.length === 1 ? "Datei" : "Dateien"} gefunden (${formatBytes(totalOrphanBytes)}) – nicht im aktuellen Tresor oder Papierkorb verknüpft.`;
  statusEl.classList.remove("hidden");
  actionsEl.classList.remove("hidden");

  listEl.innerHTML = scannedDriveOrphans.map((f, idx) => {
    const modDate = f.modifiedTime ? formatChatTimestamp(Date.parse(f.modifiedTime)) : "";
    return `<label class="rounded-xl bg-amber-500/8 border border-amber-400/20 px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer hover:bg-amber-500/14 transition-colors">
      <span class="flex items-center gap-2.5 min-w-0 flex-1">
        <input type="checkbox" data-orphan-idx="${idx}" class="accent-rose-400 shrink-0" />
        <span class="min-w-0">
          <span class="block text-xs font-mono text-white truncate">${escapeHtml(f.name)}</span>
          <span class="block text-[10px] text-zinc-400 truncate">${escapeHtml(f.folderName)}${modDate ? ` · ${escapeHtml(modDate)}` : ""}</span>
        </span>
      </span>
      <span class="text-[11px] font-mono text-amber-200 shrink-0">${formatBytes(f.size)}</span>
    </label>`;
  }).join("");
}

export function openStorageManagerModal() {
  scannedDriveOrphans = [];
  renderStorageManagerBody();
  const statusEl = document.getElementById("drive-orphans-status");
  const listEl = document.getElementById("drive-orphans-list");
  const actionsEl = document.getElementById("drive-orphans-actions");
  if (statusEl) {
    statusEl.textContent = "";
    statusEl.classList.add("hidden");
  }
  if (listEl) listEl.innerHTML = "";
  actionsEl?.classList.add("hidden");
  document.getElementById("storage-manager-modal")?.classList.remove("hidden");
}

export function closeStorageManagerModal() {
  scannedDriveOrphans = [];
  document.getElementById("storage-manager-modal")?.classList.add("hidden");
}

// =========================================================================
// FIRESTORE SKALIERUNG / MULTI-CHANNEL MIGRATION MODAL (Paket 4)
// =========================================================================
async function downloadEncryptedBackupFile() {
  const backupObj = await buildEncryptedBackupObject();
  const dataStr = JSON.stringify(backupObj, null, 2);
  const blob = new Blob([dataStr], { type: "application/json" });
  const suffix = state.vaultSchemaVersion === 2 ? "-v2" : "";
  triggerBlobDownload(blob, `valxo-backup${suffix}-${new Date().toISOString().slice(0, 10)}.json`);
}

export function updateArchitectureSettingsUI() {
  const badge = document.getElementById("schema-version-badge");
  const desc = document.getElementById("schema-version-desc");
  const btn = document.getElementById("open-migration-modal-btn");
  const isV2 = state.vaultSchemaVersion === 2;

  if (badge) {
    badge.textContent = isV2 ? "Schema v2" : "Schema v1";
    setClassIfChanged(badge, isV2
      ? "text-[9px] font-mono px-1.5 py-0.5 rounded bg-emerald-400/15 text-emerald-300 border border-emerald-400/30"
      : "text-[9px] font-mono px-1.5 py-0.5 rounded bg-white/[0.07] text-zinc-300 border border-white/10");
  }
  if (desc) {
    desc.textContent = isV2
      ? `Aktiv: 1 MB pro Channel (${state.channels.length} verschlüsselte Channel-Docs + AAD)`
      : "Aktuell 1-MB-Limit gesamt · Skalierbar auf 1 MB pro Channel";
  }
  if (btn) {
    btn.textContent = isV2 ? "Details & Rules" : "Auf v2 skalieren";
  }
}

export function openMigrationModal() {
  const isV2 = state.vaultSchemaVersion === 2;
  const statusEl = document.getElementById("migration-status-banner");
  const rulesEl = document.getElementById("migration-rules-code");
  const backupWrap = document.getElementById("migration-backup-opt");
  const startBtn = document.getElementById("start-migration-btn");
  const progWrap = document.getElementById("migration-progress-wrap");
  const errEl = document.getElementById("migration-error");

  if (rulesEl) rulesEl.textContent = FIRESTORE_RULES_SNIPPET;
  progWrap?.classList.add("hidden");
  errEl?.classList.add("hidden");

  if (statusEl) {
    if (isV2) {
      statusEl.className = "rounded-2xl p-4 border bg-emerald-400/10 border-emerald-400/25 space-y-1";
      statusEl.innerHTML = `<div class="text-xs font-semibold text-emerald-200">✓ Multi-Channel Architektur (Schema v2) ist aktiv</div>
        <div class="text-[11px] text-zinc-300 leading-relaxed">Jeder deiner ${state.channels.length} Channels hat sein eigenes AES-256-GCM-Dokument (<span class="font-mono">vaults/{uid}/channels/{channelId}</span>) mit eigenem 1-MB-Limit und AAD-Bindung.</div>`;
    } else {
      const bytes = state.remoteBlob ? enc.encode(JSON.stringify(state.remoteBlob)).length : 0;
      statusEl.className = "rounded-2xl p-4 border bg-white/[0.04] border-white/[0.1] space-y-1";
      statusEl.innerHTML = `<div class="text-xs font-semibold text-white">Aktuell: Einzeldokument (Schema v1 · ${formatBytes(bytes)} / 950 KB)</div>
        <div class="text-[11px] text-zinc-400 leading-relaxed">Die Migration schreibt erst alle ${state.channels.length} verschlüsselten Channel-Dokumente, prüft sie zu 100 % per Rücklese-Check und schaltet erst danach atomar um. Bei Abbruch bleibt dein v1-Stand unberührt.</div>`;
    }
  }

  backupWrap?.classList.toggle("hidden", isV2);
  startBtn?.classList.toggle("hidden", isV2);
  if (startBtn) {
    startBtn.disabled = false;
    startBtn.textContent = "Jetzt sicher auf v2 migrieren";
  }

  document.getElementById("migration-modal")?.classList.remove("hidden");
}

export function closeMigrationModal() {
  document.getElementById("migration-modal")?.classList.add("hidden");
}

// =========================================================================
// ENTRY TEMPLATES, MODULARE BAUSTEINE, TAG EDITOR & HISTORY
// =========================================================================
let currentEditingHistoryCount = 0;
let lastTemplateAutoTag = "";
let userPickedIconManually = false;
let suppressSectionTabRender = false;
let lastChannelSelectSig = "";
let lastTagSuggestionsSig = "";
let lastSectionTabsHtml = "";

function setClassIfChanged(el, nextClass) {
  if (el && el.className !== nextClass) el.className = nextClass;
}

function getEffectiveDraftIconId() {
  if (state.draftIcon && state.draftIcon !== "auto") return state.draftIcon;
  const ch = getChannelById(document.getElementById("entry-category")?.value);
  return inferEntryIconId({
    icon: null,
    fields: state.draftFields,
    attachments: state.draftAttachments,
    note: document.getElementById("entry-note")?.value || ""
  }, ch);
}

function updateEntryIconPickerUI() {
  const previewBtn = document.getElementById("entry-icon-btn");
  const autoBtn = document.getElementById("entry-icon-auto-btn");
  const grid = document.getElementById("entry-icon-grid");
  const isAuto = !state.draftIcon || state.draftIcon === "auto";
  const effectiveId = getEffectiveDraftIconId();

  if (previewBtn) {
    previewBtn.innerHTML = renderEntryIconSvg(effectiveId, "w-4 h-4", 1.85);
    const meta = ENTRY_ICONS.find((ic) => ic.id === effectiveId);
    previewBtn.title = isAuto
      ? `Kachel-Icon: Auto (${meta?.label || "Notiz"})`
      : `Kachel-Icon: ${meta?.label || effectiveId}`;
  }
  if (autoBtn) {
    setClassIfChanged(autoBtn, isAuto
      ? "text-[10px] font-semibold px-2.5 py-1 rounded-full border accent-pill-active transition-colors"
      : "text-[10px] font-medium px-2.5 py-1 rounded-full border entry-sec-chip transition-colors");
  }
  if (grid) {
    grid.querySelectorAll("button[data-entry-icon]").forEach((btn) => {
      const selected = !isAuto && btn.dataset.entryIcon === state.draftIcon;
      setClassIfChanged(btn, selected
        ? "h-9 rounded-xl flex items-center justify-center accent-pill-active border transition-colors"
        : "h-9 rounded-xl flex items-center justify-center bg-white/[0.04] hover:bg-white/[0.11] text-zinc-300 hover:text-white border border-white/[0.07] transition-colors");
    });
  }
}

function renderEntryIconPicker() {
  const grid = document.getElementById("entry-icon-grid");
  if (!grid) return;
  if (grid.dataset.built !== "1") {
    grid.dataset.built = "1";
    grid.innerHTML = ENTRY_ICONS.map((ic) =>
      `<button type="button" data-entry-icon="${escapeHtml(ic.id)}" title="${escapeHtml(ic.label)}" aria-label="${escapeHtml(ic.label)}" class="h-9 rounded-xl flex items-center justify-center bg-white/[0.04] hover:bg-white/[0.11] text-zinc-300 hover:text-white border border-white/[0.07] transition-colors">${renderEntryIconSvg(ic.id, "w-4 h-4", 1.8)}</button>`
    ).join("");

    grid.querySelectorAll("button[data-entry-icon]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.draftIcon = btn.dataset.entryIcon || "auto";
        userPickedIconManually = true;
        updateEntryIconPickerUI();
        document.getElementById("entry-icon-picker")?.classList.add("hidden");
        document.getElementById("entry-icon-btn")?.setAttribute("aria-expanded", "false");
      });
    });
  }
  updateEntryIconPickerUI();
}

function updateEntryTemplatesBarActive() {
  const bar = document.getElementById("entry-templates-bar");
  if (!bar) return;
  const activeId = state.draftTemplateId || "text";
  bar.querySelectorAll("button[data-template-id]").forEach((btn) => {
    const isAct = btn.dataset.templateId === activeId;
    setClassIfChanged(btn, isAct
      ? "shrink-0 px-3 py-1.5 rounded-full text-[11px] font-semibold accent-pill-active transition-colors"
      : "shrink-0 px-3 py-1.5 rounded-full text-[11px] font-medium bg-white/[0.045] hover:bg-white/[0.11] text-zinc-300 hover:text-white border border-white/[0.09] hover:border-white/20 transition-colors");
  });
}

function renderEntrySectionTabs() {
  if (suppressSectionTabRender) return;
  const wrap = document.getElementById("entry-section-tabs");
  if (!wrap) return;
  const sec = state.draftSections || { text: true, fields: false, attachments: false, meta: false, history: false };
  const noteHasText = Boolean((document.getElementById("entry-note")?.value || "").trim());
  const fieldCount = state.draftFields.filter((f) => f.label.trim() || f.value.trim()).length || state.draftFields.length;
  const attCount = state.draftAttachments.length;
  const expiryVal = (document.getElementById("entry-expires-at")?.value || "").trim();
  const metaCount = state.draftTags.length + (expiryVal ? 1 : 0);

  const items = [
    { key: "text", label: "Text", badge: noteHasText ? "●" : "" },
    { key: "fields", label: "Felder & 2FA", badge: fieldCount > 0 ? String(fieldCount) : "" },
    { key: "attachments", label: "Anhänge", badge: attCount > 0 ? String(attCount) : "" },
    { key: "meta", label: "Tags & Frist", badge: metaCount > 0 ? String(metaCount) : "" }
  ];
  if (currentEditingHistoryCount > 0) {
    items.push({ key: "history", label: "Verlauf", badge: String(currentEditingHistoryCount) });
  }

  const nextHtml = items.map((item) => {
    const active = Boolean(sec[item.key]);
    const prefix = active
      ? `<span class="w-1.5 h-1.5 rounded-full accent-dot shrink-0"></span>`
      : `<span class="text-zinc-500 font-semibold leading-none">+</span>`;
    const badgeHtml = item.badge
      ? `<span class="text-[10px] font-mono px-1.5 py-0.5 rounded-full ${active ? "bg-white/15 text-white" : "bg-white/[0.08] text-zinc-300"}">${escapeHtml(item.badge)}</span>`
      : "";
    return `<button type="button" data-entry-sec="${item.key}" aria-pressed="${active ? "true" : "false"}" class="entry-sec-chip ${active ? "active" : ""} inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-medium">
      ${prefix}
      <span>${escapeHtml(item.label)}</span>
      ${badgeHtml}
    </button>`;
  }).join("");
  if (nextHtml === lastSectionTabsHtml) return;
  lastSectionTabsHtml = nextHtml;
  wrap.innerHTML = nextHtml;

  wrap.querySelectorAll("button[data-entry-sec]").forEach((btn) => {
    btn.addEventListener("click", () => toggleEntrySection(btn.dataset.entrySec));
  });
}

function syncEntrySectionsUI() {
  const sec = state.draftSections || { text: true, fields: false, attachments: false, meta: false, history: false };
  document.getElementById("entry-sec-text")?.classList.toggle("hidden", !sec.text);
  document.getElementById("entry-sec-fields")?.classList.toggle("hidden", !sec.fields);
  document.getElementById("entry-sec-attachments")?.classList.toggle("hidden", !sec.attachments);
  document.getElementById("entry-sec-meta")?.classList.toggle("hidden", !sec.meta);

  const histWrap = document.getElementById("entry-history-wrap");
  const histList = document.getElementById("entry-history-list");
  if (histWrap) {
    const showHist = currentEditingHistoryCount > 0 && Boolean(sec.history);
    histWrap.classList.toggle("hidden", !showHist);
    if (showHist && histList) histList.classList.remove("hidden");
  }
  renderEntrySectionTabs();
}

function toggleEntrySection(secKey) {
  if (!state.draftSections || !(secKey in state.draftSections)) return;
  const next = !state.draftSections[secKey];
  state.draftSections[secKey] = next;

  if (next && secKey === "fields" && state.draftFields.length === 0) {
    state.draftFields.push({ label: "", value: "", secret: false });
    renderFieldsEditor();
  }

  syncEntrySectionsUI();

  if (next) {
    if (secKey === "text") {
      setTimeout(() => document.getElementById("entry-note")?.focus(), 40);
    } else if (secKey === "fields") {
      setTimeout(() => document.querySelector('#fields-editor input[data-field-prop="label"]')?.focus(), 40);
    } else if (secKey === "meta") {
      setTimeout(() => document.getElementById("entry-tag-input")?.focus(), 40);
    }
  }
}

function applyEntryTemplate(templateId, { silent = false } = {}) {
  const tpl = ENTRY_TEMPLATES.find((t) => t.id === templateId);
  if (!tpl) return;

  state.draftTemplateId = tpl.id;
  if (!userPickedIconManually && tpl.suggestedIcon) {
    state.draftIcon = tpl.suggestedIcon;
  }
  const titleEl = document.getElementById("entry-title");
  if (titleEl && !titleEl.value.trim()) {
    titleEl.placeholder = tpl.titlePlaceholder;
  }

  if (tpl.suggestedChannelId && getChannelById(tpl.suggestedChannelId)) {
    const catSel = document.getElementById("entry-category");
    if (catSel) catSel.value = tpl.suggestedChannelId;
    updateDriveStatusUI();
  }

  suppressSectionTabRender = true;
  try {
    // Wenn Nutzer noch keine eigenen Feldwerte eingetippt hat, Vorlagen-Felder sauber tauschen
    const hasTypedFieldValue = state.draftFields.some((f) => (f.value || "").trim() !== "");
    if (!hasTypedFieldValue) {
      state.draftFields = (tpl.fields || []).map((f) => ({ ...f }));
    } else if ((tpl.fields || []).length > 0 && state.draftFields.length === 0) {
      state.draftFields = tpl.fields.map((f) => ({ ...f }));
    }
    renderFieldsEditor();

    // Vorherigen unberührten Vorlagen-Tag ggf. sauber austauschen
    if (lastTemplateAutoTag && (!tpl.suggestedTag || tpl.suggestedTag.name !== lastTemplateAutoTag)) {
      state.draftTags = state.draftTags.filter((t) => t.name !== lastTemplateAutoTag);
      lastTemplateAutoTag = "";
    }
    if (tpl.suggestedTag && !state.draftTags.some((t) => t.name === tpl.suggestedTag.name)) {
      state.draftTags.push({ ...tpl.suggestedTag });
      lastTemplateAutoTag = tpl.suggestedTag.name;
    }
    renderTagsEditor();

    // Nur passende Bausteine öffnen (+ bereits befüllte Bausteine offen halten)
    const wanted = new Set(tpl.sections || ["text"]);
    const hasNote = Boolean((document.getElementById("entry-note")?.value || "").trim());
    const hasAtts = state.draftAttachments.length > 0;
    const hasExpiry = Boolean((document.getElementById("entry-expires-at")?.value || "").trim());
    state.draftSections = {
      text: wanted.has("text") || hasNote,
      fields: wanted.has("fields") || hasTypedFieldValue,
      attachments: wanted.has("attachments") || hasAtts,
      meta: wanted.has("meta") || hasExpiry,
      history: false
    };
  } finally {
    suppressSectionTabRender = false;
  }

  updateEntryTemplatesBarActive();
  updateEntryIconPickerUI();
  syncEntrySectionsUI();
  if (!silent) showToast(`Vorlage „${tpl.label}“ aktiv`);
}

function renderEntryTemplatesBar() {
  const bar = document.getElementById("entry-templates-bar");
  if (!bar) return;
  if (bar.dataset.built !== "1") {
    bar.dataset.built = "1";
    bar.innerHTML = ENTRY_TEMPLATES.map((tpl) =>
      `<button type="button" data-template-id="${escapeHtml(tpl.id)}" class="shrink-0 px-3 py-1.5 rounded-full text-[11px] font-medium bg-white/[0.045] hover:bg-white/[0.11] text-zinc-300 hover:text-white border border-white/[0.09] hover:border-white/20 transition-colors">${escapeHtml(tpl.label)}</button>`
    ).join("");

    bar.querySelectorAll("button[data-template-id]").forEach((btn) => {
      btn.addEventListener("click", () => applyEntryTemplate(btn.dataset.templateId));
    });
  }
  updateEntryTemplatesBarActive();
}

function updateTagColorPickerSelection() {
  const wrap = document.getElementById("entry-tag-colors");
  if (!wrap) return;
  wrap.querySelectorAll("button[data-tag-color]").forEach((btn) => {
    const selected = btn.dataset.tagColor === state.draftTagColor;
    setClassIfChanged(btn, `w-5 h-5 rounded-full flex items-center justify-center border transition-transform ${selected ? "border-white scale-110" : "border-white/15 opacity-65 hover:opacity-100"}`);
  });
}

function renderTagColorPicker() {
  const wrap = document.getElementById("entry-tag-colors");
  if (!wrap) return;
  if (wrap.dataset.built === "1") {
    updateTagColorPickerSelection();
    return;
  }
  wrap.dataset.built = "1";
  wrap.innerHTML = TAG_COLOR_KEYS.map((key) => {
    const meta = TAG_COLORS[key];
    return `<button type="button" data-tag-color="${key}" title="Farbe: ${meta.label}" aria-label="Tag-Farbe ${meta.label}" class="w-5 h-5 rounded-full flex items-center justify-center border transition-transform border-white/15 opacity-65 hover:opacity-100"><span class="w-3 h-3 rounded-full ${meta.dot}"></span></button>`;
  }).join("");

  wrap.querySelectorAll("button[data-tag-color]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.draftTagColor = btn.dataset.tagColor;
      updateTagColorPickerSelection();
    });
  });
  updateTagColorPickerSelection();
}

function populateTagSuggestions() {
  const list = document.getElementById("entry-tag-suggestions");
  if (!list) return;
  const existing = getAllTagsWithCounts();
  const sig = existing.map((t) => t.name).join("|");
  if (sig === lastTagSuggestionsSig) return;
  lastTagSuggestionsSig = sig;
  list.innerHTML = existing.map((t) => `<option value="#${escapeHtml(t.name)}"></option>`).join("");
}

export function renderTagsEditor() {
  const container = document.getElementById("tags-editor-list");
  if (!container) return;
  if (state.draftTags.length === 0) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = state.draftTags.map((tag, idx) => {
    const meta = TAG_COLORS[tag.color] || TAG_COLORS.emerald;
    return `<span class="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-full border ${meta.pill}">
      <span>#${escapeHtml(tag.name)}</span>
      <button type="button" data-remove-tag="${idx}" aria-label="Tag entfernen" class="opacity-70 hover:opacity-100 leading-none">&times;</button>
    </span>`;
  }).join("");

  container.querySelectorAll("button[data-remove-tag]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.draftTags.splice(Number(btn.dataset.removeTag), 1);
      renderTagsEditor();
      renderEntrySectionTabs();
    });
  });
  renderEntrySectionTabs();
}

function addDraftTagFromInput() {
  const inp = document.getElementById("entry-tag-input");
  if (!inp) return;
  const name = normalizeTagName(inp.value);
  if (!name) return;
  if (state.draftTags.length >= 12) {
    showToast("Maximal 12 Tags pro Eintrag", "warn");
    return;
  }
  const existingIdx = state.draftTags.findIndex((t) => t.name === name);
  if (existingIdx >= 0) {
    state.draftTags[existingIdx].color = state.draftTagColor;
  } else {
    const vaultTag = getAllTagsWithCounts().find((t) => t.name === name);
    state.draftTags.push({ name, color: vaultTag?.color || state.draftTagColor });
  }
  inp.value = "";
  renderTagsEditor();
}

function buildHistorySnapshot(entry) {
  return {
    savedAt: Number(entry.updatedAt) || Date.now(),
    title: String(entry.title || ""),
    fields: (entry.fields || []).map((f) => {
      const clean = { label: f.label || "", value: f.value || "", secret: Boolean(f.secret) };
      if (f.type === "totp") {
        clean.type = "totp";
        if (f.totp) clean.totp = { ...f.totp };
      }
      return clean;
    }),
    note: String(entry.note || "").slice(0, 1500),
    expiresAt: entry.expiresAt || null
  };
}

function entryContentSignature(obj) {
  return JSON.stringify({
    title: obj.title || "",
    fields: (obj.fields || []).map((f) => ({ l: f.label || "", v: f.value || "", s: Boolean(f.secret), t: f.type || "" })),
    note: obj.note || "",
    expiresAt: obj.expiresAt || null
  });
}

function renderEntryHistory(entry) {
  const wrap = document.getElementById("entry-history-wrap");
  const countEl = document.getElementById("entry-history-count");
  const listEl = document.getElementById("entry-history-list");
  if (!wrap || !countEl || !listEl) return;

  const history = Array.isArray(entry?.history) ? entry.history : [];
  currentEditingHistoryCount = history.length;
  if (history.length === 0) {
    wrap.classList.add("hidden");
    listEl.classList.add("hidden");
    listEl.innerHTML = "";
    return;
  }

  wrap.classList.add("hidden");
  listEl.classList.remove("hidden");
  countEl.textContent = String(history.length);

  listEl.innerHTML = history.map((snap, idx) => `<div class="rounded-xl bg-black/35 border border-white/[0.06] px-3 py-2 flex items-center justify-between gap-2">
    <div class="min-w-0">
      <div class="text-xs font-medium text-zinc-200 truncate">${escapeHtml(snap.title || "Beitrag")}</div>
      <div class="text-[10px] font-mono text-zinc-500 mt-0.5">${escapeHtml(formatChatTimestamp(snap.savedAt))} · ${(snap.fields || []).length} Felder</div>
    </div>
    <button type="button" data-restore-history="${idx}" class="btn-ghost px-2.5 py-1.5 rounded-lg text-[10px] font-semibold shrink-0">Laden</button>
  </div>`).join("");

  listEl.querySelectorAll("button[data-restore-history]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const snap = history[Number(btn.dataset.restoreHistory)];
      if (!snap) return;
      document.getElementById("entry-title").value = snap.title || "";
      document.getElementById("entry-note").value = snap.note || "";
      document.getElementById("entry-expires-at").value = snap.expiresAt || "";
      state.draftFields = (snap.fields || []).map((f) => ({
        label: f.label || "",
        value: f.value || "",
        secret: Boolean(f.secret),
        ...(f.type === "totp" ? { type: "totp", totp: f.totp ? { ...f.totp } : { digits: 6, period: 30, algorithm: "SHA-1" } } : {})
      }));
      if (snap.note) state.draftSections.text = true;
      if (state.draftFields.length > 0) state.draftSections.fields = true;
      if (snap.expiresAt) state.draftSections.meta = true;
      renderFieldsEditor();
      syncEntrySectionsUI();
      showToast("Früherer Stand geladen – zum Übernehmen speichern");
    });
  });
}

// =========================================================================
// ENTRY CREATE / EDIT MODAL
// =========================================================================
export function renderFieldsEditor() {
  const container = document.getElementById("fields-editor");
  if (!container) return;

  if (state.draftFields.length === 0) {
    container.innerHTML = `<div class="text-[11px] text-zinc-500 bg-white/[0.02] border border-dashed border-white/10 rounded-xl px-3.5 py-3 text-center">Noch keine Felder. Tippe oben auf „+ Feld“ oder „+ 2FA“.</div>`;
    renderEntrySectionTabs();
    return;
  }

  container.innerHTML = state.draftFields.map((f, idx) => {
    const isTotp = f.type === "totp";
    const modeLabel = isTotp ? "2FA" : (f.secret ? "Geheim" : "Offen");
    const modeClass = isTotp
      ? "bg-cyan-400/15 border-cyan-400/35 text-cyan-200"
      : f.secret
        ? "bg-emerald-400/15 border-emerald-400/30 text-emerald-300"
        : "bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white";
    const valPlaceholder = isTotp
      ? "Base32-Secret (z. B. JBSW Y3DP...) oder otpauth://totp/..."
      : "Wert eingeben";
    const totpStatus = isTotp && f.value.trim()
      ? (isValidTotpSecret(f.value)
        ? `<div class="text-[10px] text-emerald-300 font-mono">✓ Gültiges 2FA-Secret (${f.totp?.digits || 6} Stellen · ${f.totp?.period || 30}s)</div>`
        : `<div class="text-[10px] text-rose-300 font-mono">Ungültiges Base32-Secret</div>`)
      : "";

    return `<div class="rounded-xl bg-black/30 border border-white/[0.07] p-3 space-y-2">
      <div class="flex items-center gap-2">
        <input type="text" data-field-prop="label" data-idx="${idx}" value="${escapeHtml(f.label)}" placeholder="${isTotp ? "Bezeichnung (z. B. 2FA Google)" : "Bezeichnung (z. B. IBAN, Passwort)"}" autocomplete="off" class="glass-input flex-1 min-w-0 rounded-lg px-3 py-2 text-xs" />
        <button type="button" data-field-action="mode" data-idx="${idx}" title="Feldtyp umschalten (Offen / Geheim / 2FA)" class="px-2.5 py-2 rounded-lg text-[11px] font-medium border transition-colors shrink-0 ${modeClass}">${modeLabel}</button>
        <button type="button" data-field-action="remove" data-idx="${idx}" aria-label="Feld entfernen" class="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0">${ICONS.trash}</button>
      </div>
      <div class="flex items-center gap-1.5">
        <input type="text" data-field-prop="value" data-idx="${idx}" value="${escapeHtml(f.value)}" placeholder="${valPlaceholder}" autocomplete="off" class="glass-input flex-1 min-w-0 rounded-lg px-3 py-2 text-xs font-mono" />
        ${f.secret && !isTotp ? `<button type="button" data-field-action="generate" data-idx="${idx}" title="Passwort / PIN generieren" aria-label="Passwort / PIN generieren" class="p-2 rounded-lg bg-white/[0.05] hover:bg-emerald-400/15 border border-white/[0.09] accent-text transition-colors shrink-0">${ICONS.sparkles}</button>` : ""}
      </div>
      ${totpStatus}
    </div>`;
  }).join("");

  container.querySelectorAll("input[data-field-prop]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const idx = Number(inp.dataset.idx);
      const prop = inp.dataset.fieldProp;
      const item = state.draftFields[idx];
      if (!item) return;
      item[prop] = inp.value;

      // Automatisches Parsen von otpauth://totp/... URIs beim Einfügen
      if (prop === "value" && item.type === "totp" && inp.value.trim().toLowerCase().startsWith("otpauth://")) {
        const parsed = parseOtpAuthOrSecret(inp.value);
        if (parsed.secret) {
          item.value = parsed.secret;
          item.totp = { digits: parsed.digits, period: parsed.period, algorithm: parsed.algorithm };
          if (!item.label.trim() && parsed.label) item.label = `2FA · ${parsed.label}`;
          renderFieldsEditor();
          showToast("otpauth://-Link automatisch erkannt");
        }
      }
    });
  });

  container.querySelectorAll("button[data-field-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.idx);
      const item = state.draftFields[idx];
      if (!item) return;
      const action = btn.dataset.fieldAction;

      if (action === "mode") {
        // Zyklus: Offen -> Geheim -> 2FA -> Offen
        if (item.type === "totp") {
          delete item.type;
          delete item.totp;
          item.secret = false;
        } else if (item.secret) {
          item.type = "totp";
          item.secret = true;
          item.totp = { digits: 6, period: 30, algorithm: "SHA-1" };
          if (!item.label.trim()) item.label = "2FA Authenticator";
        } else {
          item.secret = true;
        }
        renderFieldsEditor();
      } else if (action === "generate") {
        const isPin = /\b(pin|puk|cvv|code)\b/i.test(item.label || "");
        openPwGenModal((generated) => {
          if (state.draftFields[idx]) {
            state.draftFields[idx].value = generated;
            renderFieldsEditor();
          }
        }, isPin ? "pin" : "password");
      } else if (action === "remove") {
        state.draftFields.splice(idx, 1);
        renderFieldsEditor();
      }
    });
  });
  renderEntrySectionTabs();
}

export function renderAttachmentsEditor() {
  const container = document.getElementById("attachments-editor");
  if (!container) return;

  if (state.draftAttachments.length === 0) {
    container.innerHTML = "";
    renderEntrySectionTabs();
    return;
  }

  container.innerHTML = state.draftAttachments.map((att, idx) => {
    const isNew = Boolean(att.isNew);
    const canChooseTarget = isNew && att.size <= MAX_FIREBASE_FILE_SIZE;
    const target = isNew ? att.target : (isDriveAttachment(att) ? "drive" : "firebase");

    const targetHtml = canChooseTarget
      ? `<div class="inline-flex rounded-lg bg-black/40 border border-white/10 p-0.5 shrink-0">
          <button type="button" data-att-target="drive" data-idx="${idx}" class="px-2 py-1 rounded-md text-[10px] font-medium transition-colors ${target === "drive" ? "accent-pill-active" : "text-zinc-400 hover:text-white"}">Drive</button>
          <button type="button" data-att-target="firebase" data-idx="${idx}" class="px-2 py-1 rounded-md text-[10px] font-medium transition-colors ${target === "firebase" ? "bg-sky-400 text-[#08110e] font-semibold" : "text-zinc-400 hover:text-white"}">Firebase</button>
        </div>`
      : `<span class="text-[10px] font-medium px-2 py-0.5 rounded-full shrink-0 ${target === "drive" ? "bg-emerald-400/10 text-emerald-300 border border-emerald-400/20" : "bg-sky-400/10 text-sky-300 border border-sky-400/20"}">${target === "drive" ? (isNew ? "Drive (Pflicht > 10 MB)" : "Drive") : "Firebase"}</span>`;

    return `<div class="att-row rounded-xl bg-black/30 border border-white/[0.07] px-2.5 py-2 flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2.5 min-w-0 flex-1">
        ${renderAttachmentThumbHtml(att)}
        <div class="min-w-0">
          <div class="text-xs font-medium text-zinc-100 truncate">${escapeHtml(att.name)}</div>
          <div class="text-[10px] text-zinc-500 font-mono">${formatBytes(att.size)}${isNew ? " · neu" : ""}</div>
        </div>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">
        ${targetHtml}
        <button type="button" data-att-remove="${idx}" aria-label="Anhang entfernen" class="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors">${ICONS.trash}</button>
      </div>
    </div>`;
  }).join("");

  container.querySelectorAll("button[data-att-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.idx);
      const item = state.draftAttachments[idx];
      if (item && item.isNew) {
        item.target = btn.dataset.attTarget;
        renderAttachmentsEditor();
      }
    });
  });

  container.querySelectorAll("button[data-att-remove]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.attRemove);
      const removed = state.draftAttachments.splice(idx, 1)[0];
      if (removed && !removed.isNew) {
        state.removedAttachments.push(removed);
      }
      renderAttachmentsEditor();
    });
  });
  renderEntrySectionTabs();
}

function updatePhotoCompressionActive() {
  const wrap = document.getElementById("entry-photo-compression");
  if (!wrap) return;
  const active = state.settings.photoCompression || "original";
  wrap.querySelectorAll("button[data-photo-comp]").forEach((btn) => {
    const isAct = btn.dataset.photoComp === active;
    setClassIfChanged(btn, `flex-1 py-1.5 px-2 rounded-lg text-[10px] font-medium transition-colors truncate ${isAct ? "accent-pill-active" : "text-zinc-400 hover:text-white"}`);
  });
}

export function renderPhotoCompressionPicker() {
  const wrap = document.getElementById("entry-photo-compression");
  if (!wrap) return;
  if (wrap.dataset.built === "1") {
    updatePhotoCompressionActive();
    return;
  }
  wrap.dataset.built = "1";
  wrap.innerHTML = PHOTO_COMPRESSION_PRESETS.map((p) =>
    `<button type="button" data-photo-comp="${p.id}" title="${escapeHtml(p.desc)}" class="flex-1 py-1.5 px-2 rounded-lg text-[10px] font-medium transition-colors truncate text-zinc-400 hover:text-white">${escapeHtml(p.label)}</button>`
  ).join("");

  wrap.querySelectorAll("button[data-photo-comp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const next = btn.dataset.photoComp || "original";
      if (state.settings.photoCompression === next) return;
      state.settings.photoCompression = next;
      const settingsSel = document.getElementById("settings-photo-compression");
      if (settingsSel) settingsSel.value = next;
      updatePhotoCompressionActive();
      if (state.isUnlocked) scheduleSettingsPersist(400);
    });
  });
  updatePhotoCompressionActive();
}

export async function addFilesToDraft(fileList, { overrideCompression = null } = {}) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  const preset = overrideCompression || state.settings.photoCompression || "original";
  let savedBytes = 0;
  let compressedCount = 0;

  for (const rawFile of files) {
    if (state.draftAttachments.length >= MAX_ATTACHMENTS_PER_ENTRY) {
      showToast(`Maximal ${MAX_ATTACHMENTS_PER_ENTRY} Anhänge pro Eintrag`, "warn");
      break;
    }
    if (rawFile.size > MAX_DRIVE_FILE_SIZE) {
      showToast(`${rawFile.name} überschreitet 100 GB`, "error");
      continue;
    }

    const processed = await processImageFile(rawFile, preset);
    const file = processed.file;
    if (processed.changed) {
      compressedCount++;
      savedBytes += Math.max(0, processed.originalSize - processed.compressedSize);
    }

    const defaultTarget = file.size > MAX_FIREBASE_FILE_SIZE
      ? "drive"
      : (isDriveConnected() ? "drive" : "firebase");

    const mime = inferMimeType(file.name, file.type);
    const draftItem = {
      id: generateId(),
      file,
      name: file.name,
      type: mime,
      size: file.size,
      target: defaultTarget,
      thumb: null,
      waveform: null,
      textPreview: null,
      isNew: true
    };
    state.draftAttachments.push(draftItem);

    if (mime.startsWith("image/") || mime.startsWith("video/")) {
      generateThumbnailDataUrl(file, mime).then((thumbUrl) => {
        if (!thumbUrl) return;
        const found = state.draftAttachments.find((a) => a.id === draftItem.id);
        if (found) {
          found.thumb = thumbUrl;
          renderAttachmentsEditor();
        }
      });
    } else {
      generateRichAttachmentPreview(file, mime, file.name).then((rich) => {
        if (!rich) return;
        const found = state.draftAttachments.find((a) => a.id === draftItem.id);
        if (found) {
          if (rich.thumb) found.thumb = rich.thumb;
          if (rich.waveform) found.waveform = rich.waveform;
          if (rich.textPreview) found.textPreview = rich.textPreview;
          renderAttachmentsEditor();
        }
      });
    }
  }

  if (compressedCount > 0 && savedBytes > 0) {
    showToast(`${compressedCount === 1 ? "Foto" : `${compressedCount} Fotos`} optimiert · ${formatBytes(savedBytes)} gespart`);
  }
  if (state.draftAttachments.length > 0 && state.draftSections) {
    state.draftSections.attachments = true;
    syncEntrySectionsUI();
  }
  renderAttachmentsEditor();
}

export function populateEntryChannelSelect(selectedChannelId) {
  const sel = document.getElementById("entry-category");
  if (!sel) return;
  const sig = state.channels.map((ch) => `${ch.id}:${ch.name}:${ch.group || ""}`).join("|");
  if (sig !== lastChannelSelectSig) {
    lastChannelSelectSig = sig;
    sel.innerHTML = state.channels.map((ch) => {
      const label = `#${ch.name} (${ch.group || "Channel"})`;
      return `<option value="${escapeHtml(ch.id)}">${escapeHtml(label)}</option>`;
    }).join("");
  }
  const targetId = getChannelById(selectedChannelId)
    ? selectedChannelId
    : (getActiveChannel()?.id || state.channels[0]?.id || "");
  sel.value = targetId;
}

export function openEntryModalWithTemplate(templateId) {
  openEntryModal(null);
  if (templateId) applyEntryTemplate(templateId, { silent: true });
}

export function openEntryModal(entry = null, prefillFiles = null) {
  const isEdit = Boolean(entry);
  const hasPrefillFiles = !isEdit && Boolean(prefillFiles && prefillFiles.length > 0);
  document.getElementById("entry-modal-title").textContent = isEdit ? "Eintrag bearbeiten" : "Neuer Eintrag";
  document.getElementById("entry-id").value = isEdit ? entry.id : "";

  const titleEl = document.getElementById("entry-title");
  titleEl.placeholder = "z. B. Schnelle Notiz oder Liste";
  titleEl.value = isEdit ? (entry.title || "") : "";

  populateEntryChannelSelect(isEdit ? entry.channelId : state.activeChannelId);
  document.getElementById("entry-expires-at").value = isEdit ? (entry.expiresAt || "") : "";
  const noteEl = document.getElementById("entry-note");
  noteEl.value = isEdit ? (entry.note || "") : "";
  noteEl.dataset.hasNote = noteEl.value.trim() ? "1" : "0";
  document.getElementById("entry-tag-input").value = "";

  lastTemplateAutoTag = "";
  userPickedIconManually = Boolean(isEdit && entry?.icon);
  state.draftTemplateId = "text";
  state.draftIcon = isEdit && entry?.icon ? entry.icon : "auto";
  document.getElementById("entry-icon-picker")?.classList.add("hidden");
  document.getElementById("entry-icon-btn")?.setAttribute("aria-expanded", "false");
  document.getElementById("entry-templates-wrap")?.classList.toggle("hidden", isEdit);
  renderEntryTemplatesBar();
  renderEntryIconPicker();

  // Standard beim neuen Eintrag: sauberer Nur-Text-Modus (0 leere Felder!)
  state.draftFields = isEdit
    ? (entry.fields || []).map((f) => ({
        label: f.label || "",
        value: f.value || "",
        secret: Boolean(f.secret),
        ...(f.type === "totp" ? { type: "totp", totp: f.totp ? { ...f.totp } : { digits: 6, period: 30, algorithm: "SHA-1" } } : {})
      }))
    : [];
  state.draftTags = isEdit
    ? normalizeEntryTags(entry)
    : (state.activeTagFilter ? [{ name: state.activeTagFilter, color: getAllTagsWithCounts().find((t) => t.name === state.activeTagFilter)?.color || "emerald" }] : []);
  state.draftAttachments = isEdit
    ? (entry.attachments || []).map((a) => ({ ...a, isNew: false }))
    : [];
  state.removedAttachments = [];

  if (isEdit) {
    const hasText = Boolean((entry.note || "").trim());
    const hasFields = state.draftFields.length > 0;
    const hasAtts = state.draftAttachments.length > 0;
    const hasMeta = state.draftTags.length > 0 || Boolean(entry.expiresAt);
    state.draftSections = {
      text: hasText || (!hasFields && !hasAtts && !hasMeta),
      fields: hasFields,
      attachments: hasAtts,
      meta: hasMeta,
      history: false
    };
  } else {
    state.draftSections = {
      text: !hasPrefillFiles,
      fields: false,
      attachments: hasPrefillFiles,
      meta: false,
      history: false
    };
  }

  // Upload-Qualitätsoptionen standardmäßig eingeklappt halten
  document.getElementById("entry-att-opts-panel")?.classList.add("hidden");
  document.getElementById("entry-att-opts-toggle")?.setAttribute("aria-expanded", "false");

  if (hasPrefillFiles) {
    addFilesToDraft(prefillFiles);
    const firstFile = prefillFiles[0];
    if (firstFile?.name && !titleEl.value.trim()) {
      titleEl.value = firstFile.name.replace(/\.[^/.]+$/, "");
    }
  }

  suppressSectionTabRender = true;
  try {
    populateTagSuggestions();
    renderTagColorPicker();
    renderTagsEditor();
    renderEntryHistory(isEdit ? entry : null);

    document.getElementById("delete-entry-btn").classList.toggle("hidden", !isEdit);
    document.getElementById("entry-upload-progress").classList.add("hidden");
    document.getElementById("save-entry-btn").disabled = false;
    updateDriveStatusUI();
    renderPhotoCompressionPicker();
    renderFieldsEditor();
    renderAttachmentsEditor();
    updateEntryIconPickerUI();
  } finally {
    suppressSectionTabRender = false;
  }
  syncEntrySectionsUI();
  document.getElementById("entry-modal").classList.remove("hidden");
  if (!isEdit) setTimeout(() => titleEl?.focus({ preventScroll: true }), 170);
}

export function closeEntryModal() {
  if (state.isSavingEntry && state.uploadAbortController) {
    state.uploadAbortController.abort();
  }
  document.getElementById("entry-modal").classList.add("hidden");
  currentEditingHistoryCount = 0;
  lastTemplateAutoTag = "";
  userPickedIconManually = false;
  state.draftTemplateId = "text";
  state.draftIcon = "auto";
  state.draftSections = { text: true, fields: false, attachments: false, meta: false, history: false };
  state.draftFields = [];
  state.draftTags = [];
  state.draftAttachments = [];
  state.removedAttachments = [];
}

// =========================================================================
// SETTINGS MODAL, THEMES & BIOMETRIE-STATUS (Paket 1.8 & 2.7)
// =========================================================================
function updateThemePickerSelection() {
  const grid = document.getElementById("settings-themes-grid");
  if (!grid) return;
  const activeTheme = state.settings.theme || "cyan";
  grid.querySelectorAll("button[data-theme-pick]").forEach((btn) => {
    const active = btn.dataset.themePick === activeTheme;
    btn.classList.toggle("active", active);
    btn.querySelector("[data-theme-check]")?.classList.toggle("hidden", !active);
  });
}

export function renderThemePicker() {
  const grid = document.getElementById("settings-themes-grid");
  if (!grid) return;
  if (grid.dataset.built === "1") {
    updateThemePickerSelection();
    return;
  }
  grid.dataset.built = "1";
  grid.innerHTML = THEMES.map((t) => {
    const swatchBg = t.swatchGradient || `radial-gradient(circle at 30% 30%, ${t.primary}, ${t.strong})`;
    return `<button type="button" data-theme-pick="${t.id}" class="theme-swatch-card glass-card rounded-2xl p-3 text-left flex items-center gap-3">
      <span class="w-8 h-8 rounded-xl shrink-0 border border-white/15 flex items-center justify-center shadow-inner" style="background: ${swatchBg};">
        <svg data-theme-check="1" class="hidden w-4 h-4 text-[#08110e]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>
      </span>
      <span class="min-w-0">
        <span class="block text-xs font-semibold text-white truncate">${escapeHtml(t.name)}</span>
        <span class="block text-[10px] text-zinc-400 truncate">${escapeHtml(t.desc)}</span>
      </span>
    </button>`;
  }).join("");

  grid.querySelectorAll("button[data-theme-pick]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextTheme = btn.dataset.themePick;
      if (state.settings.theme === nextTheme) return;
      state.settings.theme = nextTheme;
      applyTheme(nextTheme);
      updateThemePickerSelection();
      scheduleSettingsPersist(420);
      showToast("Theme gewechselt");
    });
  });
  updateThemePickerSelection();
}

export function updateSecuritySettingsUI() {
  const badge = document.getElementById("vault-format-badge");
  if (badge) {
    const isV2 = Number(state.remoteBlob?.v) === 2;
    badge.textContent = isV2 ? "v2 DEK" : "v1 Legacy";
  }

  const bioDot = document.getElementById("bio-status-dot");
  const bioTxt = document.getElementById("bio-status-text");
  const bioSetupBtn = document.getElementById("bio-setup-btn");
  const bioRemoveBtn = document.getElementById("bio-remove-btn");
  const bioForm = document.getElementById("bio-enroll-form");
  bioForm?.classList.add("hidden");

  if (!bioDot || !bioTxt || !bioSetupBtn || !bioRemoveBtn) return;

  if (!isWebAuthnAvailable()) {
    setClassIfChanged(bioDot, "w-2 h-2 rounded-full bg-zinc-600 shrink-0");
    bioTxt.textContent = "Nicht unterstützt (HTTPS / moderner Browser nötig)";
    bioSetupBtn.classList.add("hidden");
    bioRemoveBtn.classList.add("hidden");
    return;
  }

  const enabled = hasBiometricUnlock(state.user?.uid);
  if (enabled) {
    setClassIfChanged(bioDot, "w-2 h-2 rounded-full bg-emerald-300 shrink-0");
    bioTxt.textContent = "Auf diesem Gerät aktiv (Master-Passwort bleibt Fallback)";
    bioSetupBtn.classList.add("hidden");
    bioRemoveBtn.classList.remove("hidden");
  } else {
    setClassIfChanged(bioDot, "w-2 h-2 rounded-full bg-zinc-500 shrink-0");
    bioTxt.textContent = "Auf diesem Gerät nicht eingerichtet";
    bioSetupBtn.classList.remove("hidden");
    bioRemoveBtn.classList.add("hidden");
  }
}

export function openSettingsModal() {
  updateDriveStatusUI();
  renderThemePicker();
  updateSecuritySettingsUI();
  updateArchitectureSettingsUI();
  document.getElementById("autolock-select").value = String(state.settings.autoLockMinutes ?? 5);
  const expSel = document.getElementById("expiry-warn-select");
  if (expSel) expSel.value = String(state.settings.expiryWarnDays ?? 60);
  const stealthChk = document.getElementById("stealth-autoblur-toggle");
  if (stealthChk) stealthChk.checked = Boolean(state.settings.stealthAutoBlur);
  const compSel = document.getElementById("settings-photo-compression");
  if (compSel) compSel.value = state.settings.photoCompression || "original";
  document.getElementById("settings-modal").classList.remove("hidden");
}

export function closeSettingsModal() {
  document.getElementById("bio-enroll-form")?.classList.add("hidden");
  const bioPw = document.getElementById("bio-confirm-pw");
  if (bioPw) bioPw.value = "";
  document.getElementById("settings-modal").classList.add("hidden");
}

// =========================================================================
// GLOBALE SCHNELLSUCHE / COMMAND PALETTE (Strg+K / Cmd+K, Paket 1.5)
// =========================================================================
let quickSearchItems = [];
let quickSearchActiveIdx = 0;

function buildQuickSearchItems(query) {
  const q = String(query || "").trim().toLowerCase();
  const qTag = q.startsWith("#") ? q.slice(1) : q;
  const results = [];

  state.channels.forEach((ch) => {
    if (!q || ch.name.toLowerCase().includes(q) || (ch.group || "").toLowerCase().includes(q)) {
      const count = getActiveEntries().filter((e) => e.channelId === ch.id).length;
      results.push({
        kind: "channel",
        id: ch.id,
        title: `#${ch.name}`,
        subtitle: `${ch.group || "Channel"} · ${count} ${count === 1 ? "Eintrag" : "Einträge"}`,
        iconHtml: getChannelIcon(ch)
      });
    }
  });

  getAllTagsWithCounts().forEach((tag) => {
    if (!q || tag.name.includes(qTag)) {
      results.push({
        kind: "tag",
        tag: tag.name,
        color: tag.color,
        title: `#${tag.name}`,
        subtitle: `Tag-Filter · ${tag.count} ${tag.count === 1 ? "Eintrag" : "Einträge"}`
      });
    }
  });

  const activeEntries = getActiveEntries()
    .slice()
    .sort((a, b) => (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0));

  for (const entry of activeEntries) {
    const ch = resolveChannelForEntry(entry);
    const tags = normalizeEntryTags(entry);
    const haystacks = [
      entry.title || "",
      ch?.name || "",
      entry.note || "",
      ...tags.map((t) => `#${t.name}`),
      ...(entry.fields || []).map((f) => `${f.label || ""} ${f.secret ? "" : (f.value || "")}`),
      ...(entry.attachments || []).map((a) => a.name || "")
    ];
    if (!q || haystacks.some((h) => String(h).toLowerCase().includes(q))) {
      const attCount = (entry.attachments || []).length;
      results.push({
        kind: "entry",
        entryId: entry.id,
        channelId: entry.channelId,
        title: entry.title || "Beitrag",
        subtitle: `#${ch.name}${attCount ? ` · ${attCount} ${attCount === 1 ? "Datei" : "Dateien"}` : ""}`,
        expiryHtml: renderExpiryBadgeHtml(entry.expiresAt),
        tags
      });
    }
    if (results.length >= 40) break;
  }

  return results;
}

function executeQuickSearchItem(item) {
  if (!item) return;
  closeQuickSearchModal();
  if (item.kind === "channel") {
    hooks.selectChannel(item.id);
  } else if (item.kind === "tag") {
    hooks.filterByTag(item.tag);
  } else if (item.kind === "entry") {
    hooks.jumpToEntry(item.entryId);
  }
}

function renderQuickSearchResults() {
  const container = document.getElementById("quick-search-results");
  if (!container) return;

  if (quickSearchItems.length === 0) {
    container.innerHTML = `<div class="py-10 text-center text-xs text-zinc-500">Keine passenden Einträge, Channels oder Tags gefunden.</div>`;
    return;
  }

  quickSearchActiveIdx = Math.max(0, Math.min(quickSearchActiveIdx, quickSearchItems.length - 1));

  container.innerHTML = quickSearchItems.map((item, idx) => {
    const active = idx === quickSearchActiveIdx;
    const badge = item.kind === "channel"
      ? `<span class="text-[10px] font-mono text-zinc-400 bg-white/[0.05] px-2 py-0.5 rounded-full shrink-0">Channel</span>`
      : item.kind === "tag"
        ? renderTagPillHtml({ name: item.tag, color: item.color }, { clickable: false })
        : `${item.expiryHtml || ""}<span class="text-[10px] font-mono text-zinc-500 shrink-0">Eintrag</span>`;

    return `<button type="button" data-cmd-idx="${idx}" class="cmd-item ${active ? "cmd-active" : ""} w-full text-left px-3 py-2.5 rounded-2xl border border-transparent hover:bg-white/[0.05] flex items-center justify-between gap-3">
      <div class="min-w-0 flex-1">
        <div class="text-xs sm:text-sm font-medium text-white truncate">${escapeHtml(item.title)}</div>
        <div class="text-[11px] text-zinc-400 truncate mt-0.5">${escapeHtml(item.subtitle)}</div>
      </div>
      <div class="flex items-center gap-1.5 shrink-0">${badge}</div>
    </button>`;
  }).join("");

  container.querySelectorAll("button[data-cmd-idx]").forEach((btn) => {
    btn.addEventListener("click", () => {
      executeQuickSearchItem(quickSearchItems[Number(btn.dataset.cmdIdx)]);
    });
    btn.addEventListener("mouseenter", () => {
      quickSearchActiveIdx = Number(btn.dataset.cmdIdx);
      container.querySelectorAll("button[data-cmd-idx]").forEach((el, i) => {
        el.classList.toggle("cmd-active", i === quickSearchActiveIdx);
      });
    });
  });

  const activeEl = container.querySelector(`button[data-cmd-idx="${quickSearchActiveIdx}"]`);
  activeEl?.scrollIntoView({ block: "nearest" });
}

export function openQuickSearchModal() {
  if (!state.isUnlocked) return;
  const modal = document.getElementById("quick-search-modal");
  const input = document.getElementById("quick-search-input");
  if (!modal || !input) return;
  input.value = "";
  quickSearchActiveIdx = 0;
  quickSearchItems = buildQuickSearchItems("");
  renderQuickSearchResults();
  modal.classList.remove("hidden");
  setTimeout(() => input.focus(), 30);
}

export function closeQuickSearchModal() {
  document.getElementById("quick-search-modal")?.classList.add("hidden");
}

// =========================================================================
// INITIALISIERUNG ALLER MODAL-EVENTS
// =========================================================================
export function initModals(callbacks = {}) {
  Object.assign(hooks, callbacks);

  // Clipboard Sofort-Löschen & Fokus-Nachholung
  document.getElementById("clipboard-clear-btn")?.addEventListener("click", () => clearClipboardNow(false));
  window.addEventListener("focus", () => {
    if (state.clipboardNeedsFocusWipe) clearClipboardNow(false);
  });

  // Confirm Modal
  document.getElementById("confirm-cancel-btn")?.addEventListener("click", () => closeConfirmModal(false));
  document.getElementById("confirm-ok-btn")?.addEventListener("click", () => closeConfirmModal(true));

  // Quick Search Modal (Strg+K)
  document.getElementById("open-quick-search-btn")?.addEventListener("click", openQuickSearchModal);
  document.getElementById("close-quick-search-modal")?.addEventListener("click", closeQuickSearchModal);
  document.getElementById("quick-search-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "quick-search-modal") closeQuickSearchModal();
  });
  document.getElementById("quick-search-input")?.addEventListener("input", (e) => {
    quickSearchActiveIdx = 0;
    quickSearchItems = buildQuickSearchItems(e.target.value);
    renderQuickSearchResults();
  });
  document.getElementById("quick-search-input")?.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (quickSearchItems.length > 0) {
        quickSearchActiveIdx = (quickSearchActiveIdx + 1) % quickSearchItems.length;
        renderQuickSearchResults();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (quickSearchItems.length > 0) {
        quickSearchActiveIdx = (quickSearchActiveIdx - 1 + quickSearchItems.length) % quickSearchItems.length;
        renderQuickSearchResults();
      }
    } else if (e.key === "Enter") {
      e.preventDefault();
      executeQuickSearchItem(quickSearchItems[quickSearchActiveIdx]);
    }
  });

  // Passwort- & PIN-Generator Modal
  document.getElementById("close-pwgen-modal")?.addEventListener("click", closePwGenModal);
  document.querySelectorAll("#pwgen-modes button[data-pwgen-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setPwGenMode(btn.dataset.pwgenMode));
  });
  document.getElementById("pwgen-range")?.addEventListener("input", refreshPwGenOutput);
  ["pwgen-upper", "pwgen-lower", "pwgen-digits", "pwgen-symbols", "pwgen-no-amb"].forEach((id) => {
    document.getElementById(id)?.addEventListener("change", refreshPwGenOutput);
  });
  document.getElementById("pwgen-refresh-btn")?.addEventListener("click", refreshPwGenOutput);
  document.getElementById("pwgen-copy-btn")?.addEventListener("click", () => {
    if (pwGenValue) copyText(pwGenValue, "Generierter Wert");
  });
  document.getElementById("pwgen-apply-btn")?.addEventListener("click", () => {
    if (pwGenApplyCallback && pwGenValue) {
      pwGenApplyCallback(pwGenValue);
      showToast("Wert übernommen");
    }
    closePwGenModal();
  });

  // Master-Passwort ändern Modal (DEK v2)
  document.getElementById("open-change-pw-btn")?.addEventListener("click", openChangePwModal);
  document.getElementById("close-change-pw-modal")?.addEventListener("click", closeChangePwModal);
  document.getElementById("cancel-change-pw-btn")?.addEventListener("click", closeChangePwModal);
  document.getElementById("cpw-new")?.addEventListener("input", (e) => updateChangePwStrength(e.target.value));
  document.getElementById("change-pw-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const curPw = document.getElementById("cpw-current").value;
    const newPw = document.getElementById("cpw-new").value;
    const confPw = document.getElementById("cpw-confirm").value;
    const errEl = document.getElementById("cpw-error");
    const btn = document.getElementById("submit-change-pw-btn");

    errEl.classList.add("hidden");
    if (newPw.length < 8) {
      errEl.textContent = "Das neue Master-Passwort muss mindestens 8 Zeichen lang sein.";
      errEl.classList.remove("hidden");
      return;
    }
    if (newPw !== confPw) {
      errEl.textContent = "Die beiden neuen Passwörter stimmen nicht überein.";
      errEl.classList.remove("hidden");
      return;
    }
    if (newPw === curPw) {
      errEl.textContent = "Das neue Master-Passwort sollte sich vom aktuellen unterscheiden.";
      errEl.classList.remove("hidden");
      return;
    }

    btn.disabled = true;
    btn.textContent = "Wickle DEK neu ein...";
    try {
      const payload = buildCurrentMainPayload();
      const { key, blob } = await rewrapVaultWithNewPassword(state.remoteBlob, payload, curPw, newPw);
      await pushVaultBlob(blob);
      state.masterKey = key;
      updateSecuritySettingsUI();
      closeChangePwModal();
      showToast("Master-Passwort geändert (DEK v2 aktiv)");
    } catch (err) {
      errEl.textContent = err?.name === "OperationError"
        ? "Das aktuelle Master-Passwort ist falsch."
        : (err?.message || "Passwort konnte nicht geändert werden.");
      errEl.classList.remove("hidden");
    } finally {
      btn.disabled = false;
      btn.textContent = "Passwort ändern";
    }
  });

  // Biometrie Einrichtung / Entfernen
  document.getElementById("bio-setup-btn")?.addEventListener("click", () => {
    const form = document.getElementById("bio-enroll-form");
    const errEl = document.getElementById("bio-enroll-error");
    errEl?.classList.add("hidden");
    form?.classList.remove("hidden");
    document.getElementById("bio-confirm-pw")?.focus();
  });
  document.getElementById("bio-confirm-cancel")?.addEventListener("click", () => {
    document.getElementById("bio-enroll-form")?.classList.add("hidden");
    document.getElementById("bio-confirm-pw").value = "";
  });
  document.getElementById("bio-enroll-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const curPw = document.getElementById("bio-confirm-pw").value;
    const errEl = document.getElementById("bio-enroll-error");
    const btn = document.getElementById("bio-confirm-submit");
    errEl.classList.add("hidden");
    if (!curPw) return;

    btn.disabled = true;
    btn.textContent = "Prüfe...";
    let rawDek = null;
    try {
      const extracted = await extractVerifiedRawDek(state.remoteBlob, curPw);
      rawDek = extracted.rawDek;

      // Falls noch v1-Tresor, sauber auf v2-DEK upgraden (0 Datei-Re-Uploads!)
      if (Number(state.remoteBlob?.v) !== 2) {
        const payload = buildCurrentMainPayload();
        const { key, blob } = await rewrapVaultWithNewPassword(state.remoteBlob, payload, curPw, curPw);
        await pushVaultBlob(blob);
        state.masterKey = key;
      }

      await enrollBiometricUnlock(state.user.uid, state.user.email, rawDek);
      document.getElementById("bio-confirm-pw").value = "";
      updateSecuritySettingsUI();
      showToast("Biometrie-Entsperren aktiviert");
    } catch (err) {
      errEl.textContent = err?.name === "OperationError"
        ? "Falsches Master-Passwort."
        : (err?.message || "Biometrie-Einrichtung fehlgeschlagen.");
      errEl.classList.remove("hidden");
    } finally {
      if (rawDek) rawDek.fill(0);
      btn.disabled = false;
      btn.textContent = "Aktivieren";
    }
  });
  document.getElementById("bio-remove-btn")?.addEventListener("click", async () => {
    const ok = await openConfirmModal(
      "Biometrie entfernen?",
      "Der lokale Biometrie-Schlüssel wird von diesem Gerät gelöscht. Du entsperrst danach wieder mit deinem Master-Passwort.",
      "Entfernen",
      true
    );
    if (!ok) return;
    removeBiometricUnlock(state.user?.uid);
    updateSecuritySettingsUI();
    showToast("Biometrie entfernt");
  });

  // Sicherheits-Check, Notfall-Kit & Firestore-Migration Modals
  document.getElementById("open-security-audit-btn")?.addEventListener("click", openSecurityAuditModal);
  document.getElementById("close-security-audit-modal")?.addEventListener("click", closeSecurityAuditModal);
  document.getElementById("open-recovery-kit-btn")?.addEventListener("click", openRecoveryKitModal);
  document.getElementById("close-recovery-kit-modal")?.addEventListener("click", closeRecoveryKitModal);
  document.getElementById("print-recovery-kit-btn")?.addEventListener("click", () => window.print());

  document.getElementById("open-migration-modal-btn")?.addEventListener("click", openMigrationModal);
  document.getElementById("close-migration-modal")?.addEventListener("click", closeMigrationModal);
  document.getElementById("migration-copy-rules-btn")?.addEventListener("click", () => {
    copyText(FIRESTORE_RULES_SNIPPET, "Firestore Security Rules", { autoWipe: false });
  });
  document.getElementById("start-migration-btn")?.addEventListener("click", async () => {
    const startBtn = document.getElementById("start-migration-btn");
    const progWrap = document.getElementById("migration-progress-wrap");
    const progTxt = document.getElementById("migration-progress-text");
    const progBar = document.getElementById("migration-progress-bar");
    const errEl = document.getElementById("migration-error");
    const wantBackup = document.getElementById("migration-auto-backup-chk")?.checked !== false;

    errEl?.classList.add("hidden");
    if (startBtn) {
      startBtn.disabled = true;
      startBtn.textContent = "Migriere...";
    }
    progWrap?.classList.remove("hidden");
    if (progBar) progBar.style.width = "6%";
    if (progTxt) progTxt.textContent = wantBackup ? "Erstelle Sicherheits-Backup..." : "Starte Migration...";

    try {
      if (wantBackup) {
        await downloadEncryptedBackupFile();
      }
      const res = await migrateVaultToSchemaV2((stepText, pct) => {
        if (progTxt) progTxt.textContent = stepText;
        if (progBar) progBar.style.width = `${pct}%`;
      });
      updateArchitectureSettingsUI();
      openMigrationModal();
      showToast(`Migration auf Schema v2 fertig (${res.channelCount} Channels)`);
    } catch (err) {
      if (errEl) {
        errEl.textContent = err?.message || "Migration abgebrochen. Dein bestehender Tresor blieb unverändert.";
        errEl.classList.remove("hidden");
      }
      progWrap?.classList.add("hidden");
      if (startBtn) {
        startBtn.disabled = false;
        startBtn.textContent = "Erneut versuchen";
      }
    }
  });

  // QR-Code Modal (Paket 3.6)
  document.getElementById("close-qr-modal")?.addEventListener("click", closeQrModal);
  document.getElementById("qr-modal")?.addEventListener("click", (e) => {
    if (e.target.id === "qr-modal") closeQrModal();
  });
  document.querySelectorAll("#qr-modes button[data-qr-mode]").forEach((btn) => {
    btn.addEventListener("click", () => setQrMode(btn.dataset.qrMode));
  });
  [
    "qr-raw-input",
    "qr-wifi-ssid",
    "qr-wifi-pass",
    "qr-wifi-sec",
    "qr-sepa-recipient",
    "qr-sepa-iban",
    "qr-sepa-bic",
    "qr-sepa-amount",
    "qr-sepa-ref"
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener(el.tagName === "SELECT" ? "change" : "input", refreshQrPreview);
  });
  document.getElementById("qr-copy-btn")?.addEventListener("click", () => {
    if (qrCurrentPayload) copyText(qrCurrentPayload, "QR-Inhalt");
  });
  document.getElementById("qr-download-png-btn")?.addEventListener("click", async () => {
    if (!qrCurrentPayload) return;
    try {
      const pngBlob = await renderQrToPngBlob(qrCurrentPayload, 512);
      triggerBlobDownload(pngBlob, `valxo-qr-${qrMode}.png`);
      showToast("QR-Code als PNG gespeichert");
    } catch (err) {
      showToast(err?.message || "PNG-Export fehlgeschlagen", "error");
    }
  });

  // Multi-Foto -> PDF Builder Modal (Paket 3.4)
  const pdfPhotosInput = document.getElementById("pdf-photos-input");
  const pdfCameraInput = document.getElementById("pdf-camera-input");
  document.getElementById("close-pdf-builder-modal")?.addEventListener("click", closePdfBuilderModal);
  document.getElementById("cancel-pdf-builder-btn")?.addEventListener("click", closePdfBuilderModal);
  document.getElementById("pdf-add-photos-btn")?.addEventListener("click", () => pdfPhotosInput?.click());
  document.getElementById("pdf-add-camera-btn")?.addEventListener("click", () => pdfCameraInput?.click());
  pdfPhotosInput?.addEventListener("change", (e) => {
    addImagesToPdfBuilder(e.target.files);
    e.target.value = "";
  });
  pdfCameraInput?.addEventListener("change", (e) => {
    addImagesToPdfBuilder(e.target.files);
    e.target.value = "";
  });
  document.getElementById("pdf-build-btn")?.addEventListener("click", async () => {
    if (isBuildingPdf || pdfDraftPages.length === 0) return;
    isBuildingPdf = true;
    const btn = document.getElementById("pdf-build-btn");
    const statusEl = document.getElementById("pdf-build-status");
    if (btn) btn.disabled = true;
    if (statusEl) {
      statusEl.textContent = "Erstelle PDF lokal im Browser...";
      statusEl.classList.remove("hidden");
    }
    try {
      const filename = document.getElementById("pdf-filename-input")?.value || "Valxo-Scan.pdf";
      const bwDocument = Boolean(document.getElementById("pdf-bw-toggle")?.checked);
      const pdfFile = await createPdfFileFromImages(pdfDraftPages, {
        filename,
        bwDocument,
        onProgress: (cur, total) => {
          if (statusEl) statusEl.textContent = `Verarbeite Seite ${cur} / ${total}...`;
        }
      });
      const cb = pdfOnCreatedCallback;
      closePdfBuilderModal();
      if (cb) await cb(pdfFile);
      showToast(`PDF erstellt (${formatBytes(pdfFile.size)})`);
    } catch (err) {
      showToast(err?.message || "PDF konnte nicht erstellt werden", "error");
    } finally {
      isBuildingPdf = false;
      if (btn) btn.disabled = pdfDraftPages.length === 0;
      statusEl?.classList.add("hidden");
    }
  });

  // Audio-Sprachnotizen Modal (Paket 3.5)
  document.getElementById("close-voice-recorder-modal")?.addEventListener("click", closeVoiceRecorderModal);
  document.getElementById("voice-start-btn")?.addEventListener("click", async () => {
    const errEl = document.getElementById("voice-error");
    errEl?.classList.add("hidden");
    try {
      await voiceRecorder.start();
      voiceState = "recording";
      voiceStartMs = Date.now();
      renderVoiceModalState();
      const timerEl = document.getElementById("voice-timer");
      if (timerEl) timerEl.textContent = "00:00";
      stopVoiceClock();
      voiceTimerId = setInterval(() => {
        if (timerEl) timerEl.textContent = formatVoiceDuration((Date.now() - voiceStartMs) / 1000);
      }, 250);
    } catch (err) {
      if (errEl) {
        errEl.textContent = err?.name === "NotAllowedError"
          ? "Mikrofon-Zugriff wurde verweigert. Bitte erlaube das Mikrofon in den Browser-Einstellungen."
          : (err?.message || "Aufnahme konnte nicht gestartet werden.");
        errEl.classList.remove("hidden");
      }
    }
  });
  document.getElementById("voice-stop-btn")?.addEventListener("click", async () => {
    stopVoiceClock();
    try {
      const { blob, ext } = await voiceRecorder.stop();
      clearVoicePreview();
      voicePreviewBlob = blob;
      voicePreviewExt = ext;
      voicePreviewUrl = URL.createObjectURL(blob);
      const audioEl = document.getElementById("voice-preview-audio");
      if (audioEl) audioEl.src = voicePreviewUrl;
      const nameInp = document.getElementById("voice-filename-input");
      if (nameInp) {
        const now = new Date();
        const hh = String(now.getHours()).padStart(2, "0");
        const mm = String(now.getMinutes()).padStart(2, "0");
        nameInp.value = `Sprachnotiz-${now.toISOString().slice(0, 10)}_${hh}-${mm}.${ext}`;
      }
      const sizeEl = document.getElementById("voice-preview-size");
      if (sizeEl) sizeEl.textContent = `${formatBytes(blob.size)} · Bereit zum Verschlüsseln`;
      voiceState = "preview";
      renderVoiceModalState();
    } catch (err) {
      showToast(err?.message || "Aufnahme beendet ohne Audiodaten", "warn");
      voiceState = "idle";
      renderVoiceModalState();
    }
  });
  document.getElementById("voice-cancel-rec-btn")?.addEventListener("click", () => {
    stopActiveVoiceRecording();
    renderVoiceModalState();
  });
  document.getElementById("voice-retry-btn")?.addEventListener("click", () => {
    stopActiveVoiceRecording();
    renderVoiceModalState();
  });
  document.getElementById("voice-attach-btn")?.addEventListener("click", async () => {
    if (!voicePreviewBlob) return;
    const rawName = (document.getElementById("voice-filename-input")?.value || `Sprachnotiz.${voicePreviewExt}`).trim();
    const safeName = rawName.replace(/[\\/:*?"<>|]+/g, "-");
    const finalName = /\.[a-z0-9]{2,5}$/i.test(safeName) ? safeName : `${safeName}.${voicePreviewExt}`;
    const audioFile = new File([voicePreviewBlob], finalName, {
      type: voicePreviewBlob.type || (voicePreviewExt === "webm" ? "audio/webm" : "audio/mp4"),
      lastModified: Date.now()
    });
    const cb = voiceOnRecordedCallback;
    closeVoiceRecorderModal();
    if (cb) await cb(audioFile);
    showToast(`Sprachnotiz angehängt (${formatBytes(audioFile.size)})`);
  });

  // Speicher-Analyse & Drive-Manager Modal (Paket 3.7)
  document.getElementById("open-storage-manager-btn")?.addEventListener("click", openStorageManagerModal);
  document.getElementById("close-storage-manager-modal")?.addEventListener("click", closeStorageManagerModal);
  document.getElementById("drive-scan-orphans-btn")?.addEventListener("click", async () => {
    const btn = document.getElementById("drive-scan-orphans-btn");
    const statusEl = document.getElementById("drive-orphans-status");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "Scanne Valxo/*...";
    }
    try {
      if (!isDriveConnected()) {
        await connectGoogleDrive();
      }
      const inv = await listAllValxoDriveFiles();
      if (!inv.rootFound) {
        scannedDriveOrphans = [];
        renderDriveOrphansList("Kein Ordner „Valxo“ in Google Drive vorhanden – keine verwaisten Dateien.");
        return;
      }
      // Alle bekannten driveFileIds aus AKTIVEN + PAPIERKORB-Einträgen sammeln (Papierkorb niemals löschen!)
      const knownIds = new Set();
      for (const entry of state.entries) {
        for (const att of entry.attachments || []) {
          if (att?.driveFileId) knownIds.add(att.driveFileId);
        }
      }
      scannedDriveOrphans = inv.files
        .filter((f) => !knownIds.has(f.id))
        .sort((a, b) => b.size - a.size);

      if (scannedDriveOrphans.length === 0) {
        renderDriveOrphansList(`Alles sauber: ${inv.files.length} Drive-${inv.files.length === 1 ? "Datei" : "Dateien"} in ${inv.foldersCount + 1} Ordnern geprüft, 0 verwaiste Dateien.`);
      } else {
        renderDriveOrphansList();
      }
    } catch (err) {
      if (statusEl) {
        statusEl.textContent = err?.message || "Drive-Scan fehlgeschlagen.";
        statusEl.classList.remove("hidden");
      }
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "Verwaiste Dateien suchen";
      }
    }
  });
  document.getElementById("drive-select-all-orphans-btn")?.addEventListener("click", () => {
    const checks = document.querySelectorAll('#drive-orphans-list input[type="checkbox"]');
    const allChecked = checks.length > 0 && Array.from(checks).every((c) => c.checked);
    checks.forEach((c) => { c.checked = !allChecked; });
  });
  document.getElementById("drive-delete-orphans-btn")?.addEventListener("click", async () => {
    const selectedIdxs = Array.from(document.querySelectorAll('#drive-orphans-list input[type="checkbox"]:checked'))
      .map((c) => Number(c.dataset.orphanIdx))
      .filter((n) => Number.isInteger(n) && scannedDriveOrphans[n]);

    if (selectedIdxs.length === 0) {
      showToast("Bitte mindestens eine verwaiste Datei auswählen", "warn");
      return;
    }

    const totalDelBytes = selectedIdxs.reduce((s, i) => s + (scannedDriveOrphans[i]?.size || 0), 0);
    const ok = await openConfirmModal(
      `${selectedIdxs.length} verwaiste ${selectedIdxs.length === 1 ? "Datei" : "Dateien"} löschen?`,
      `Die ausgewählten Dateien (${formatBytes(totalDelBytes)}) werden endgültig aus deinem Google-Drive-Ordner „Valxo“ entfernt. Aktive Einträge und Papierkorb sind nicht betroffen.`,
      "Endgültig aus Drive löschen",
      true
    );
    if (!ok) return;

    const btn = document.getElementById("drive-delete-orphans-btn");
    if (btn) btn.disabled = true;
    let deletedCount = 0;
    const deletedIds = new Set();
    try {
      for (const idx of selectedIdxs) {
        const file = scannedDriveOrphans[idx];
        if (file && await deleteDriveFile(file.id)) {
          deletedCount++;
          deletedIds.add(file.id);
        }
      }
      scannedDriveOrphans = scannedDriveOrphans.filter((f) => !deletedIds.has(f.id));
      renderDriveOrphansList(
        scannedDriveOrphans.length === 0
          ? `${deletedCount} verwaiste ${deletedCount === 1 ? "Datei" : "Dateien"} aus Google Drive entfernt.`
          : ""
      );
      await fetchDriveQuota();
      renderStorageManagerBody();
      showToast(`${deletedCount} ${deletedCount === 1 ? "Datei" : "Dateien"} bereinigt`);
    } finally {
      if (btn) btn.disabled = false;
    }
  });

  // Entry Modal: Tags, Expiry, History, Fields, TOTP & Upload-Optionen
  document.getElementById("add-tag-btn")?.addEventListener("click", addDraftTagFromInput);
  document.getElementById("entry-tag-input")?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      addDraftTagFromInput();
    }
  });
  document.getElementById("entry-expires-at")?.addEventListener("change", renderEntrySectionTabs);
  document.getElementById("entry-expires-clear-btn")?.addEventListener("click", () => {
    const inp = document.getElementById("entry-expires-at");
    if (inp) inp.value = "";
    renderEntrySectionTabs();
  });
  document.getElementById("entry-note")?.addEventListener("input", (e) => {
    const next = (e.target.value || "").trim() ? "1" : "0";
    if (e.target.dataset.hasNote !== next) {
      e.target.dataset.hasNote = next;
      renderEntrySectionTabs();
    }
  });
  document.getElementById("entry-att-opts-toggle")?.addEventListener("click", () => {
    const panel = document.getElementById("entry-att-opts-panel");
    const btn = document.getElementById("entry-att-opts-toggle");
    if (!panel) return;
    const willOpen = panel.classList.contains("hidden");
    panel.classList.toggle("hidden", !willOpen);
    btn?.setAttribute("aria-expanded", willOpen ? "true" : "false");
  });
  document.getElementById("entry-history-toggle-btn")?.addEventListener("click", () => {
    document.getElementById("entry-history-list")?.classList.toggle("hidden");
  });

  document.getElementById("entry-icon-btn")?.addEventListener("click", () => {
    const picker = document.getElementById("entry-icon-picker");
    const btn = document.getElementById("entry-icon-btn");
    if (!picker) return;
    const willOpen = picker.classList.contains("hidden");
    picker.classList.toggle("hidden", !willOpen);
    btn?.setAttribute("aria-expanded", willOpen ? "true" : "false");
  });
  document.getElementById("entry-icon-auto-btn")?.addEventListener("click", () => {
    state.draftIcon = "auto";
    userPickedIconManually = false;
    updateEntryIconPickerUI();
    document.getElementById("entry-icon-picker")?.classList.add("hidden");
    document.getElementById("entry-icon-btn")?.setAttribute("aria-expanded", "false");
  });
  document.getElementById("entry-category")?.addEventListener("change", () => {
    updateDriveStatusUI();
    updateEntryIconPickerUI();
  });
  document.getElementById("add-field-btn")?.addEventListener("click", () => {
    state.draftFields.push({ label: "", value: "", secret: false });
    state.draftSections.fields = true;
    renderFieldsEditor();
    syncEntrySectionsUI();
  });
  document.getElementById("add-totp-btn")?.addEventListener("click", () => {
    state.draftFields.push({
      label: "2FA Code",
      value: "",
      secret: true,
      type: "totp",
      totp: { digits: 6, period: 30, algorithm: "SHA-1" }
    });
    state.draftSections.fields = true;
    renderFieldsEditor();
    syncEntrySectionsUI();
  });

  const dropzone = document.getElementById("attachment-dropzone");
  const fileInput = document.getElementById("attachment-file-input");
  const entryCamInput = document.getElementById("camera-scan-entry-input");
  dropzone?.addEventListener("click", () => fileInput?.click());
  dropzone?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput?.click();
    }
  });
  dropzone?.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("border-white/50", "bg-white/[0.06]");
  });
  dropzone?.addEventListener("dragleave", () => {
    dropzone.classList.remove("border-white/50", "bg-white/[0.06]");
  });
  dropzone?.addEventListener("drop", (e) => {
    e.preventDefault();
    e.stopPropagation();
    dropzone.classList.remove("border-white/50", "bg-white/[0.06]");
    addFilesToDraft(e.dataTransfer?.files);
  });
  fileInput?.addEventListener("change", (e) => {
    addFilesToDraft(e.target.files);
    e.target.value = "";
  });

  // Kamera-Scan, Fotos -> PDF & Sprachnotiz im Entry-Modal (Paket 3.3, 3.4, 3.5)
  document.getElementById("entry-camera-btn")?.addEventListener("click", () => entryCamInput?.click());
  entryCamInput?.addEventListener("change", (e) => {
    addFilesToDraft(e.target.files);
    e.target.value = "";
  });
  document.getElementById("entry-pdf-btn")?.addEventListener("click", () => {
    openPdfBuilderModal((pdfFile) => addFilesToDraft([pdfFile], { overrideCompression: "original" }));
  });
  document.getElementById("entry-voice-btn")?.addEventListener("click", () => {
    openVoiceRecorderModal((audioFile) => addFilesToDraft([audioFile], { overrideCompression: "original" }));
  });

  document.getElementById("entry-drive-connect-btn")?.addEventListener("click", async () => {
    try { await connectGoogleDrive(); } catch {}
  });
  document.getElementById("entry-upload-cancel-btn")?.addEventListener("click", () => {
    if (state.uploadAbortController) state.uploadAbortController.abort();
  });

  document.getElementById("entry-form")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (state.isSavingEntry) return;

    addDraftTagFromInput();

    const id = document.getElementById("entry-id").value || generateId();
    const title = document.getElementById("entry-title").value.trim();
    const selectedChannelId = document.getElementById("entry-category").value;
    const targetChannel = getChannelById(selectedChannelId) || state.channels[0];
    const driveFolder = getDriveFolderForChannel(targetChannel);
    const expiresAt = document.getElementById("entry-expires-at").value.trim() || null;
    const note = document.getElementById("entry-note").value.trim();
    if (!title) {
      showToast("Bitte gib einen Titel ein", "warn");
      return;
    }

    // TOTP-Felder vor dem Speichern validieren
    for (const f of state.draftFields) {
      if (f.type === "totp" && f.value.trim()) {
        if (!isValidTotpSecret(f.value)) {
          showToast(`Ungültiges 2FA-Secret in „${f.label || "2FA"}“`, "error");
          return;
        }
      }
    }

    const needsDrive = state.draftAttachments.some((a) => a.isNew && a.target === "drive");
    if (needsDrive && !isDriveConnected()) {
      try {
        await connectGoogleDrive();
      } catch {
        showToast("Bitte verbinde Google Drive oder wähle Firebase (≤ 10 MB).", "warn");
        return;
      }
    }

    const saveBtn = document.getElementById("save-entry-btn");
    const progressWrap = document.getElementById("entry-upload-progress");
    const progressLabel = document.getElementById("entry-upload-label");
    const progressPct = document.getElementById("entry-upload-pct");
    const progressBar = document.getElementById("entry-upload-bar");
    const progressStats = document.getElementById("entry-upload-stats");

    const newItems = state.draftAttachments.filter((a) => a.isNew);
    const existingItems = state.draftAttachments.filter((a) => !a.isNew);
    const uploadedThisRun = [];

    state.isSavingEntry = true;
    saveBtn.disabled = true;
    state.uploadAbortController = new AbortController();
    const signal = state.uploadAbortController.signal;

    if (newItems.length > 0) {
      progressWrap.classList.remove("hidden");
      state.activeTransfers++;
    }

    try {
      for (let idx = 0; idx < newItems.length; idx++) {
        const item = newItems[idx];
        progressLabel.textContent = `(${idx + 1}/${newItems.length}) ${item.name}`;
        progressPct.textContent = "0%";
        progressBar.style.width = "0%";
        progressStats.textContent = `Ziel: ${item.target === "drive" ? "Google Drive (VLX2)" : "Firebase Firestore"}`;

        const onProgress = ({ pct, sentBytes, totalBytes, speed, eta }) => {
          progressPct.textContent = `${pct}%`;
          progressBar.style.width = `${pct}%`;
          progressStats.textContent = `${formatBytes(sentBytes)} / ${formatBytes(totalBytes)} · ${formatBytes(speed)}/s${eta ? ` · ${formatEta(eta)}` : ""}`;
        };

        const meta = item.target === "drive"
          ? await uploadEncryptedFileToDrive(item.file, driveFolder, state.masterKey, signal, onProgress)
          : await uploadEncryptedFileToFirestore(item.file, state.masterKey, state.user.uid, signal, onProgress);

        let thumbData = item.thumb;
        let waveformData = item.waveform || null;
        let textPrevData = item.textPreview || null;
        if (!thumbData && (item.type.startsWith("image/") || item.type.startsWith("video/"))) {
          thumbData = await generateThumbnailDataUrl(item.file, item.type);
        } else if (!thumbData && !waveformData && !textPrevData) {
          const rich = await generateRichAttachmentPreview(item.file, item.type, item.name);
          if (rich?.thumb) thumbData = rich.thumb;
          if (rich?.waveform) waveformData = rich.waveform;
          if (rich?.textPreview) textPrevData = rich.textPreview;
        }
        const thumbScopeChannelId = state.vaultSchemaVersion === 2 ? targetChannel.id : null;
        if (thumbData && (getTotalInlineThumbBytes(thumbScopeChannelId) + thumbData.length) < MAX_TOTAL_INLINE_THUMB_BYTES) {
          meta.thumb = thumbData;
        }
        if (waveformData) meta.waveform = waveformData;
        if (textPrevData) meta.textPreview = textPrevData;
        uploadedThisRun.push(meta);
      }

      const oldEntry = state.entries.find((en) => en.id === id);
      if (oldEntry && oldEntry.channelId !== targetChannel.id && isDriveConnected()) {
        for (const att of existingItems) {
          if (isDriveAttachment(att) && att.driveFileId) {
            const movedFolder = await moveDriveFileToCategory(att.driveFileId, driveFolder);
            if (movedFolder) att.driveFolder = movedFolder;
          }
        }
      }

      const cleanFields = state.draftFields
        .filter((f) => f.label.trim() !== "" || f.value.trim() !== "")
        .map((f) => {
          if (f.type === "totp") {
            const parsed = parseOtpAuthOrSecret(f.value, f.totp || {});
            return {
              label: f.label.trim() || "2FA Code",
              value: parsed.secret,
              secret: true,
              type: "totp",
              totp: { digits: parsed.digits, period: parsed.period, algorithm: parsed.algorithm }
            };
          }
          return { label: f.label.trim(), value: f.value, secret: Boolean(f.secret) };
        });

      const cleanTags = state.draftTags.map((t) => ({ name: t.name, color: t.color }));

      const entryObj = {
        id,
        kind: oldEntry?.kind || "card",
        channelId: targetChannel.id,
        category: targetChannel.legacyCategory || targetChannel.name,
        title,
        fields: cleanFields,
        attachments: [...existingItems, ...uploadedThisRun],
        note,
        pinned: Boolean(oldEntry?.pinned),
        createdAt: oldEntry?.createdAt || Date.now(),
        updatedAt: Date.now()
      };
      if (state.draftIcon && state.draftIcon !== "auto") entryObj.icon = state.draftIcon;
      if (cleanTags.length > 0) entryObj.tags = cleanTags;
      if (expiresAt) entryObj.expiresAt = expiresAt;
      if (oldEntry?.deletedAt) entryObj.deletedAt = oldEntry.deletedAt;

      // Eintrags-Verlauf (letzte 5 Stände lokal verschlüsselt, Paket 2.6)
      if (oldEntry) {
        const prevHistory = Array.isArray(oldEntry.history) ? oldEntry.history.slice(0, 5) : [];
        if (entryContentSignature(oldEntry) !== entryContentSignature(entryObj)) {
          entryObj.history = [buildHistorySnapshot(oldEntry), ...prevHistory].slice(0, 5);
        } else if (prevHistory.length > 0) {
          entryObj.history = prevHistory;
        }
      }

      const existingIndex = state.entries.findIndex((en) => en.id === id);
      if (existingIndex >= 0) state.entries[existingIndex] = entryObj;
      else state.entries.unshift(entryObj);

      // Sofort lokal verschlüsseln & cachen; Cloud-Sync läuft ohne UI-Freeze im Hintergrund!
      await persistVault({ backgroundCloud: true });

      const removedSnapshot = state.removedAttachments.slice();
      const uidSnap = state.user.uid;
      if (removedSnapshot.length > 0) {
        (async () => {
          const seenRemoved = new Set();
          for (const rem of removedSnapshot) {
            if (!rem?.id || seenRemoved.has(rem.id)) continue;
            seenRemoved.add(rem.id);
            if (isDriveAttachment(rem) && rem.driveFileId) await deleteDriveFile(rem.driveFileId);
            else if (isFirebaseAttachment(rem)) await deleteEncryptedFileChunks(rem, uidSnap);
          }
        })().catch(() => {});
      }

      if (uploadedThisRun.some((a) => isDriveAttachment(a))) fetchDriveQuota();
      closeEntryModal();
      hooks.renderEntries(false);
      showToast(existingIndex >= 0 ? "Eintrag aktualisiert" : "Eintrag gespeichert");
    } catch (err) {
      for (const up of uploadedThisRun) {
        if (isDriveAttachment(up) && up.driveFileId) await deleteDriveFile(up.driveFileId);
        else if (isFirebaseAttachment(up)) await deleteEncryptedFileChunks(up, state.user.uid);
      }
      if (err?.name === "AbortError") {
        showToast("Upload abgebrochen", "warn");
      } else {
        showToast(err?.message || "Speichern fehlgeschlagen", "error");
      }
    } finally {
      if (newItems.length > 0) state.activeTransfers = Math.max(0, state.activeTransfers - 1);
      state.isSavingEntry = false;
      state.uploadAbortController = null;
      saveBtn.disabled = false;
      progressWrap.classList.add("hidden");
    }
  });

  // Soft-Delete (Papierkorb)
  document.getElementById("delete-entry-btn")?.addEventListener("click", async () => {
    const id = document.getElementById("entry-id").value;
    const entry = state.entries.find((e) => e.id === id);
    if (!entry) return;

    if (entry.deletedAt) {
      const ok = await openConfirmModal(
        "Endgültig löschen?",
        `„${entry.title}“ und alle verschlüsselten Anhänge werden unwiderruflich entfernt.`,
        "Endgültig löschen",
        true
      );
      if (!ok) return;
      const allAtts = [...(entry.attachments || []), ...state.removedAttachments];
      const seenIds = new Set();
      for (const att of allAtts) {
        if (!att?.id || seenIds.has(att.id)) continue;
        seenIds.add(att.id);
        if (isDriveAttachment(att) && att.driveFileId) await deleteDriveFile(att.driveFileId);
        else if (isFirebaseAttachment(att)) await deleteEncryptedFileChunks(att, state.user.uid);
      }
      state.entries = state.entries.filter((e) => e.id !== id);
      await persistVault();
      hooks.renderEntries();
      closeEntryModal();
      showToast("Endgültig gelöscht");
      return;
    }

    const ok = await openConfirmModal(
      "In den Papierkorb?",
      `„${entry.title}“ wird in den Papierkorb verschoben und kann dort jederzeit wiederhergestellt werden.`,
      "In Papierkorb",
      true
    );
    if (!ok) return;

    entry.deletedAt = Date.now();
    entry.pinned = false;
    entry.updatedAt = Date.now();
    closeEntryModal();
    hooks.renderEntries(false);
    showToast("In Papierkorb verschoben");
    persistVault({ backgroundCloud: true }).catch((err) => showToast(err?.message || "Sync fehlgeschlagen", "error"));
  });

  document.getElementById("close-entry-modal")?.addEventListener("click", closeEntryModal);
  document.getElementById("cancel-entry-btn")?.addEventListener("click", closeEntryModal);

  // Settings Modal & Backup
  document.getElementById("open-settings-btn")?.addEventListener("click", openSettingsModal);
  document.getElementById("sidebar-settings-btn")?.addEventListener("click", openSettingsModal);
  document.getElementById("mob-nav-settings")?.addEventListener("click", openSettingsModal);
  document.getElementById("close-settings-modal")?.addEventListener("click", closeSettingsModal);
  document.getElementById("settings-logout-btn")?.addEventListener("click", () => hooks.handleLogout());

  document.getElementById("settings-drive-connect-btn")?.addEventListener("click", async () => {
    try { await connectGoogleDrive(); } catch {}
  });
  document.getElementById("settings-drive-disconnect-btn")?.addEventListener("click", () => {
    clearDriveSession(true);
    showToast("Google Drive getrennt");
  });
  document.getElementById("overview-drive-btn")?.addEventListener("click", async () => {
    if (isDriveConnected()) openSettingsModal();
    else {
      try { await connectGoogleDrive(); } catch {}
    }
  });

  document.getElementById("autolock-select")?.addEventListener("change", (e) => {
    const val = Number(e.target.value);
    state.settings.autoLockMinutes = Number.isFinite(val) ? val : 5;
    hooks.checkAutoLock();
    scheduleSettingsPersist(350);
    showToast("Auto-Lock aktualisiert");
  });

  document.getElementById("expiry-warn-select")?.addEventListener("change", (e) => {
    const val = Number(e.target.value);
    state.settings.expiryWarnDays = [30, 60, 90].includes(val) ? val : 60;
    hooks.renderEntries(false);
    scheduleSettingsPersist(350);
    showToast(`Vorwarnzeit auf ${state.settings.expiryWarnDays} Tage gesetzt`);
  });

  document.getElementById("stealth-autoblur-toggle")?.addEventListener("change", (e) => {
    state.settings.stealthAutoBlur = Boolean(e.target.checked);
    scheduleSettingsPersist(350);
    showToast(state.settings.stealthAutoBlur ? "Auto-Stealth aktiviert" : "Auto-Stealth deaktiviert");
  });

  document.getElementById("settings-photo-compression")?.addEventListener("change", (e) => {
    const val = e.target.value;
    state.settings.photoCompression = ["original", "optimized", "document"].includes(val) ? val : "original";
    updatePhotoCompressionActive();
    scheduleSettingsPersist(350);
    showToast("Foto-Komprimierung aktualisiert");
  });

  document.getElementById("manual-sync-btn")?.addEventListener("click", async () => {
    const icon = document.getElementById("manual-sync-icon");
    icon?.classList.add("animate-spin-slow");
    try {
      const uid = state.user?.uid;
      if (!uid) return;
      const snap = await fetchVaultSnapshot(uid, 8000);
      if (!snap.exists()) {
        if (state.remoteBlob) {
          await pushVaultBlob(state.remoteBlob);
          showToast("Tresor in Cloud hochgeladen");
        }
        return;
      }
      const incoming = snap.data();
      const remoteTs = toTimestamp(incoming?.updatedAt);
      const localTs = toTimestamp(state.remoteBlob?.updatedAt);

      if ((state.pendingSync || state.pendingChannelIds.size > 0) && remoteTs > localTs) {
        const keepLocal = await openConfirmModal(
          "Sync-Konflikt",
          "Es gibt sowohl lokale Offline-Änderungen als auch eine neuere Version in der Cloud. Möchtest du deinen lokalen Stand behalten und die Cloud überschreiben?",
          "Lokal behalten",
          false
        );
        if (keepLocal) {
          await flushPendingSync();
          showToast("Lokaler Stand hochgeladen");
          return;
        }
      } else if (state.pendingSync || state.pendingChannelIds.size > 0) {
        await flushPendingSync();
        showToast("Offline-Änderungen hochgeladen");
        return;
      }

      if (
        incoming.salt !== state.remoteBlob?.salt ||
        Number(incoming.v || 1) !== Number(state.remoteBlob?.v || 1) ||
        (incoming.wrappedDek || "") !== (state.remoteBlob?.wrappedDek || "")
      ) {
        state.remoteBlob = incoming;
        saveLocalCache(uid, incoming);
        hooks.lockVault("Tresor oder Master-Passwort wurde extern geändert – bitte erneut entsperren.", "warn");
        return;
      }

      const payload = await decryptWithKey(incoming, state.masterKey);
      state.remoteBlob = incoming;
      saveLocalCache(uid, incoming);
      await hydrateUnlockedVault(payload, state.masterKey);
      updateArchitectureSettingsUI();
      state.lastSyncAt = Date.now();
      updateSyncIndicator("online");
      hooks.renderEntries();
      showToast("Synchronisiert");
    } catch (err) {
      updateSyncIndicator(navigator.onLine ? "error" : "offline");
      showToast(err?.message || "Sync fehlgeschlagen", "error");
    } finally {
      icon?.classList.remove("animate-spin-slow");
    }
  });

  // Verschlüsseltes Backup exportieren (unterstützt v1 Einzeldokument & v2 Multi-Channel!)
  document.getElementById("export-backup-btn")?.addEventListener("click", async () => {
    if (!state.remoteBlob) {
      showToast("Kein Tresor zum Exportieren vorhanden", "warn");
      return;
    }
    try {
      await downloadEncryptedBackupFile();
      showToast(state.vaultSchemaVersion === 2 ? "Multi-Channel-Backup (v2) exportiert" : "Backup exportiert");
    } catch (err) {
      showToast(err?.message || "Backup-Export fehlgeschlagen", "error");
    }
  });

  // Verschlüsseltes Backup importieren (unterstützt v1-Einzeldokumente UND v2-Multi-Channel-Backups!)
  const backupInput = document.getElementById("backup-file-input");
  document.getElementById("import-backup-btn")?.addEventListener("click", () => backupInput?.click());
  backupInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    let parsed;
    let isV2MultiBackup = false;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);

      if (Number(parsed?.valxoBackupFormat) === 2 && parsed?.manifest && parsed?.channels && typeof parsed.channels === "object") {
        isV2MultiBackup = true;
        const m = parsed.manifest;
        if (!m?.salt || !m?.iv || !m?.ciphertext) {
          throw new Error("Ungültiges v2-Backup (Manifest-Daten fehlen).");
        }
        base64ToBytes(m.salt);
        base64ToBytes(m.iv);
        base64ToBytes(m.ciphertext);
        if (Number(m.v) === 2) {
          if (!m.kekIv || !m.wrappedDek) throw new Error("Ungültiges v2-Backup (kekIv/wrappedDek fehlt).");
          base64ToBytes(m.kekIv);
          base64ToBytes(m.wrappedDek);
        }
        for (const [chId, chDoc] of Object.entries(parsed.channels)) {
          if (!chDoc?.iv || !chDoc?.ciphertext) {
            throw new Error(`Ungültiges Channel-Dokument (${chId}) im Backup.`);
          }
          if (enc.encode(JSON.stringify(chDoc)).length > MAX_FIRESTORE_DOC_BYTES) {
            throw new Error(`Channel-Dokument (${chId}) überschreitet 1 MB.`);
          }
          base64ToBytes(chDoc.iv);
          base64ToBytes(chDoc.ciphertext);
        }
      } else {
        if (enc.encode(text).length > MAX_FIRESTORE_DOC_BYTES) {
          throw new Error("Backup-Datei ist größer als das Firestore-Limit (1 MB).");
        }
        if (!parsed?.salt || !parsed?.iv || !parsed?.ciphertext) {
          throw new Error("Ungültige Backup-Struktur (salt/iv/ciphertext fehlt).");
        }
        base64ToBytes(parsed.salt);
        base64ToBytes(parsed.iv);
        base64ToBytes(parsed.ciphertext);
        if (Number(parsed.v) === 2) {
          if (!parsed.kekIv || !parsed.wrappedDek) {
            throw new Error("Ungültige v2-Backup-Struktur (kekIv/wrappedDek fehlt).");
          }
          base64ToBytes(parsed.kekIv);
          base64ToBytes(parsed.wrappedDek);
        }
      }
    } catch (err) {
      showToast(err?.message || "Backup-Datei ungültig", "error");
      return;
    }

    const ok = await openConfirmModal(
      isV2MultiBackup ? "Multi-Channel-Backup (v2) importieren?" : "Backup importieren?",
      "Dein aktueller Tresor-Inhalt in der Cloud wird durch das importierte Backup ersetzt. Du musst dich danach ggf. neu entsperren.",
      "Importieren",
      true
    );
    if (!ok) return;

    try {
      if (isV2MultiBackup) {
        await restoreV2MultiChannelBackup(parsed);
      } else {
        parsed.updatedAt = Date.now();
        await pushVaultBlob(parsed);
      }
      hooks.lockVault("Backup importiert – bitte erneut entsperren.", "ok");
    } catch (err) {
      showToast(err?.message || "Netzwerkfehler beim Importieren", "error");
    }
  });
}
