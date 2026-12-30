// =========================================================================
// MODALS, TOASTS, CLIPBOARD, ENTRY-EDITOR & EINSTELLUNGEN / BACKUP
// =========================================================================

import {
  MAX_FIRESTORE_DOC_BYTES,
  MAX_FIREBASE_FILE_SIZE,
  MAX_DRIVE_FILE_SIZE,
  MAX_ATTACHMENTS_PER_ENTRY,
  MAX_TOTAL_INLINE_THUMB_BYTES,
  ICONS
} from "../config.js";
import {
  enc,
  base64ToBytes,
  decryptWithKey
} from "../crypto.js";
import {
  state,
  getChannelById,
  getActiveChannel,
  getDriveFolderForChannel,
  escapeHtml,
  generateId,
  formatBytes,
  formatEta,
  toTimestamp,
  inferMimeType,
  getTotalInlineThumbBytes,
  renderAttachmentThumbHtml,
  generateThumbnailDataUrl
} from "../state.js";
import {
  uploadEncryptedFileToFirestore,
  deleteEncryptedFileChunks,
  updateSyncIndicator,
  saveLocalCache,
  fetchVaultSnapshot,
  pushVaultBlob,
  persistVault,
  applyDecryptedPayload
} from "../firebase.js";
import {
  isDriveConnected,
  updateDriveStatusUI,
  clearDriveSession,
  fetchDriveQuota,
  connectGoogleDrive,
  moveDriveFileToCategory,
  deleteDriveFile,
  uploadEncryptedFileToDrive
} from "../drive.js";

const hooks = {
  renderEntries: () => {},
  checkAutoLock: () => {},
  lockVault: () => {},
  handleLogout: () => {}
};

// =========================================================================
// TOAST, CLIPBOARD & PASSWORD TOGGLE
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

export async function copyText(text, label = "Wert") {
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
  if (copied) showToast(`${label} kopiert`);
  else showToast("Kopieren nicht möglich", "error");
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
// ENTRY CREATE / EDIT MODAL
// =========================================================================
export function renderFieldsEditor() {
  const container = document.getElementById("fields-editor");
  if (!container) return;

  if (state.draftFields.length === 0) {
    container.innerHTML = `<div class="text-[11px] text-zinc-500 bg-white/[0.02] border border-dashed border-white/10 rounded-xl px-3.5 py-3 text-center">Noch keine Felder. Tippe oben auf „Feld hinzufügen“.</div>`;
    return;
  }

  container.innerHTML = state.draftFields.map((f, idx) => `<div class="rounded-xl bg-black/30 border border-white/[0.07] p-3 space-y-2">
    <div class="flex items-center gap-2">
      <input type="text" data-field-prop="label" data-idx="${idx}" value="${escapeHtml(f.label)}" placeholder="Bezeichnung (z. B. IBAN, Nummer)" autocomplete="off" class="glass-input flex-1 min-w-0 rounded-lg px-3 py-2 text-xs" />
      <button type="button" data-field-action="secret" data-idx="${idx}" title="Als Geheimfeld markieren" class="px-2.5 py-2 rounded-lg text-[11px] font-medium border transition-colors shrink-0 ${f.secret ? "bg-emerald-400/15 border-emerald-400/30 text-emerald-300" : "bg-white/[0.04] border-white/[0.08] text-zinc-400 hover:text-white"}">${f.secret ? "Geheim" : "Offen"}</button>
      <button type="button" data-field-action="remove" data-idx="${idx}" aria-label="Feld entfernen" class="p-2 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors shrink-0">${ICONS.trash}</button>
    </div>
    <input type="text" data-field-prop="value" data-idx="${idx}" value="${escapeHtml(f.value)}" placeholder="Wert eingeben" autocomplete="off" class="glass-input w-full rounded-lg px-3 py-2 text-xs font-mono" />
  </div>`).join("");

  container.querySelectorAll("input[data-field-prop]").forEach((inp) => {
    inp.addEventListener("input", () => {
      const idx = Number(inp.dataset.idx);
      const prop = inp.dataset.fieldProp;
      if (state.draftFields[idx]) state.draftFields[idx][prop] = inp.value;
    });
  });

  container.querySelectorAll("button[data-field-action]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const idx = Number(btn.dataset.idx);
      if (btn.dataset.fieldAction === "secret") {
        state.draftFields[idx].secret = !state.draftFields[idx].secret;
        renderFieldsEditor();
      } else if (btn.dataset.fieldAction === "remove") {
        state.draftFields.splice(idx, 1);
        renderFieldsEditor();
      }
    });
  });
}

export function renderAttachmentsEditor() {
  const container = document.getElementById("attachments-editor");
  if (!container) return;

  if (state.draftAttachments.length === 0) {
    container.innerHTML = "";
    return;
  }

  container.innerHTML = state.draftAttachments.map((att, idx) => {
    const isNew = Boolean(att.isNew);
    const canChooseTarget = isNew && att.size <= MAX_FIREBASE_FILE_SIZE;
    const target = isNew ? att.target : att.storage;

    const targetHtml = canChooseTarget
      ? `<div class="inline-flex rounded-lg bg-black/40 border border-white/10 p-0.5 shrink-0">
          <button type="button" data-att-target="drive" data-idx="${idx}" class="px-2 py-1 rounded-md text-[10px] font-medium transition-colors ${target === "drive" ? "bg-[#c9f8e6] text-[#08110e] font-semibold" : "text-zinc-400 hover:text-white"}">Drive</button>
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
}

export function addFilesToDraft(fileList) {
  const files = Array.from(fileList || []);
  if (!files.length) return;

  for (const file of files) {
    if (state.draftAttachments.length >= MAX_ATTACHMENTS_PER_ENTRY) {
      showToast(`Maximal ${MAX_ATTACHMENTS_PER_ENTRY} Anhänge pro Eintrag`, "warn");
      break;
    }
    if (file.size > MAX_DRIVE_FILE_SIZE) {
      showToast(`${file.name} überschreitet 100 GB`, "error");
      continue;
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
      isNew: true
    };
    state.draftAttachments.push(draftItem);

    // Mini-Vorschaubild für Fotos/Videos im Hintergrund erzeugen
    if (mime.startsWith("image/") || mime.startsWith("video/")) {
      generateThumbnailDataUrl(file, mime).then((thumbUrl) => {
        if (!thumbUrl) return;
        const found = state.draftAttachments.find((a) => a.id === draftItem.id);
        if (found) {
          found.thumb = thumbUrl;
          renderAttachmentsEditor();
        }
      });
    }
  }
  renderAttachmentsEditor();
}

export function populateEntryChannelSelect(selectedChannelId) {
  const sel = document.getElementById("entry-category");
  if (!sel) return;
  sel.innerHTML = state.channels.map((ch) => {
    const label = `#${ch.name} (${ch.group || "Channel"})`;
    return `<option value="${escapeHtml(ch.id)}">${escapeHtml(label)}</option>`;
  }).join("");
  const targetId = getChannelById(selectedChannelId)
    ? selectedChannelId
    : (getActiveChannel()?.id || state.channels[0]?.id || "");
  sel.value = targetId;
}

export function openEntryModal(entry = null) {
  const isEdit = Boolean(entry);
  document.getElementById("entry-modal-title").textContent = isEdit ? "Eintrag bearbeiten" : "Neuer Eintrag";
  document.getElementById("entry-id").value = isEdit ? entry.id : "";
  document.getElementById("entry-title").value = isEdit ? (entry.title || "") : "";
  populateEntryChannelSelect(isEdit ? entry.channelId : state.activeChannelId);
  document.getElementById("entry-note").value = isEdit ? (entry.note || "") : "";

  state.draftFields = isEdit
    ? (entry.fields || []).map((f) => ({ label: f.label || "", value: f.value || "", secret: Boolean(f.secret) }))
    : [{ label: "", value: "", secret: false }];
  state.draftAttachments = isEdit
    ? (entry.attachments || []).map((a) => ({ ...a, isNew: false }))
    : [];
  state.removedAttachments = [];

  document.getElementById("delete-entry-btn").classList.toggle("hidden", !isEdit);
  document.getElementById("entry-upload-progress").classList.add("hidden");
  document.getElementById("save-entry-btn").disabled = false;
  updateDriveStatusUI();
  renderFieldsEditor();
  renderAttachmentsEditor();
  document.getElementById("entry-modal").classList.remove("hidden");
}

export function closeEntryModal() {
  if (state.isSavingEntry && state.uploadAbortController) {
    state.uploadAbortController.abort();
  }
  document.getElementById("entry-modal").classList.add("hidden");
  state.draftFields = [];
  state.draftAttachments = [];
  state.removedAttachments = [];
}

// =========================================================================
// SETTINGS MODAL
// =========================================================================
export function openSettingsModal() {
  updateDriveStatusUI();
  document.getElementById("autolock-select").value = String(state.settings.autoLockMinutes ?? 5);
  document.getElementById("settings-modal").classList.remove("hidden");
}

export function closeSettingsModal() {
  document.getElementById("settings-modal").classList.add("hidden");
}

// =========================================================================
// INITIALISIERUNG ALLER MODAL-EVENTS
// =========================================================================
export function initModals(callbacks = {}) {
  Object.assign(hooks, callbacks);

  // Confirm Modal
  document.getElementById("confirm-cancel-btn")?.addEventListener("click", () => closeConfirmModal(false));
  document.getElementById("confirm-ok-btn")?.addEventListener("click", () => closeConfirmModal(true));

  // Entry Modal
  document.getElementById("entry-category")?.addEventListener("change", updateDriveStatusUI);
  document.getElementById("add-field-btn")?.addEventListener("click", () => {
    state.draftFields.push({ label: "", value: "", secret: false });
    renderFieldsEditor();
  });

  const dropzone = document.getElementById("attachment-dropzone");
  const fileInput = document.getElementById("attachment-file-input");
  dropzone?.addEventListener("click", () => fileInput?.click());
  dropzone?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      fileInput?.click();
    }
  });
  dropzone?.addEventListener("dragover", (e) => {
    e.preventDefault();
    dropzone.classList.add("border-emerald-300/60", "bg-white/[0.06]");
  });
  dropzone?.addEventListener("dragleave", () => {
    dropzone.classList.remove("border-emerald-300/60", "bg-white/[0.06]");
  });
  dropzone?.addEventListener("drop", (e) => {
    e.preventDefault();
    dropzone.classList.remove("border-emerald-300/60", "bg-white/[0.06]");
    addFilesToDraft(e.dataTransfer?.files);
  });
  fileInput?.addEventListener("change", (e) => {
    addFilesToDraft(e.target.files);
    e.target.value = "";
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

    const id = document.getElementById("entry-id").value || generateId();
    const title = document.getElementById("entry-title").value.trim();
    const selectedChannelId = document.getElementById("entry-category").value;
    const targetChannel = getChannelById(selectedChannelId) || state.channels[0];
    const driveFolder = getDriveFolderForChannel(targetChannel);
    const note = document.getElementById("entry-note").value.trim();
    if (!title) {
      showToast("Bitte gib einen Titel ein", "warn");
      return;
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
      // Neue Dateien verschlüsselt hochladen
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

        // Verschlüsseltes Mini-Vorschaubild mitnehmen (falls im Firestore-Größenbudget)
        let thumbData = item.thumb;
        if (!thumbData && (item.type.startsWith("image/") || item.type.startsWith("video/"))) {
          thumbData = await generateThumbnailDataUrl(item.file, item.type);
        }
        if (thumbData && (getTotalInlineThumbBytes() + thumbData.length) < MAX_TOTAL_INLINE_THUMB_BYTES) {
          meta.thumb = thumbData;
        }
        uploadedThisRun.push(meta);
      }

      // Bestehende Drive-Anhänge bei Channel-Wechsel verschieben
      const oldEntry = state.entries.find((en) => en.id === id);
      if (oldEntry && oldEntry.channelId !== targetChannel.id && isDriveConnected()) {
        for (const att of existingItems) {
          if (att.storage === "drive" && att.driveFileId) {
            const movedFolder = await moveDriveFileToCategory(att.driveFileId, driveFolder);
            if (movedFolder) att.driveFolder = movedFolder;
          }
        }
      }

      const cleanFields = state.draftFields
        .filter((f) => f.label.trim() !== "" || f.value.trim() !== "")
        .map((f) => ({ label: f.label.trim(), value: f.value, secret: Boolean(f.secret) }));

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

      const existingIndex = state.entries.findIndex((en) => en.id === id);
      if (existingIndex >= 0) state.entries[existingIndex] = entryObj;
      else state.entries.unshift(entryObj);

      await persistVault();

      // Entfernte Dateien nach erfolgreichem Speichern aufräumen
      const seenRemoved = new Set();
      for (const rem of state.removedAttachments) {
        if (!rem?.id || seenRemoved.has(rem.id)) continue;
        seenRemoved.add(rem.id);
        if (rem.storage === "drive" && rem.driveFileId) await deleteDriveFile(rem.driveFileId);
        else if (rem.storage === "firebase") await deleteEncryptedFileChunks(rem, state.user.uid);
      }

      if (uploadedThisRun.some((a) => a.storage === "drive")) fetchDriveQuota();
      hooks.renderEntries();
      closeEntryModal();
      showToast(existingIndex >= 0 ? "Eintrag aktualisiert" : "Eintrag gespeichert");
    } catch (err) {
      // Teilweise hochgeladene Dateien dieses abgebrochenen Speichervorgangs aufräumen
      for (const up of uploadedThisRun) {
        if (up.storage === "drive" && up.driveFileId) await deleteDriveFile(up.driveFileId);
        else if (up.storage === "firebase") await deleteEncryptedFileChunks(up, state.user.uid);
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

  document.getElementById("delete-entry-btn")?.addEventListener("click", async () => {
    const id = document.getElementById("entry-id").value;
    const entry = state.entries.find((e) => e.id === id);
    if (!entry) return;
    const ok = await openConfirmModal(
      "Eintrag löschen?",
      `„${entry.title}“ und alle zugehörigen verschlüsselten Anhänge werden dauerhaft entfernt.`,
      "Löschen",
      true
    );
    if (!ok) return;

    const allAtts = [...(entry.attachments || []), ...state.removedAttachments];
    const seenIds = new Set();
    for (const att of allAtts) {
      if (!att?.id || seenIds.has(att.id)) continue;
      seenIds.add(att.id);
      if (att.storage === "drive" && att.driveFileId) await deleteDriveFile(att.driveFileId);
      else if (att.storage === "firebase") await deleteEncryptedFileChunks(att, state.user.uid);
    }

    state.entries = state.entries.filter((e) => e.id !== id);
    await persistVault();
    hooks.renderEntries();
    closeEntryModal();
    showToast("Eintrag gelöscht");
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

  document.getElementById("autolock-select")?.addEventListener("change", async (e) => {
    const val = Number(e.target.value);
    state.settings.autoLockMinutes = Number.isFinite(val) ? val : 5;
    try {
      await persistVault();
      hooks.checkAutoLock();
      showToast("Auto-Lock aktualisiert");
    } catch (err) {
      showToast(err?.message || "Einstellung konnte nicht gespeichert werden", "error");
    }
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

      if (state.pendingSync && remoteTs > localTs) {
        const keepLocal = await openConfirmModal(
          "Sync-Konflikt",
          "Es gibt sowohl lokale Offline-Änderungen als auch eine neuere Version in der Cloud. Möchtest du deinen lokalen Stand behalten und die Cloud überschreiben?",
          "Lokal behalten",
          false
        );
        if (keepLocal) {
          await pushVaultBlob(state.remoteBlob);
          showToast("Lokaler Stand hochgeladen");
          return;
        }
      } else if (state.pendingSync) {
        await pushVaultBlob(state.remoteBlob);
        showToast("Offline-Änderungen hochgeladen");
        return;
      }

      if (incoming.salt !== state.remoteBlob?.salt) {
        state.remoteBlob = incoming;
        saveLocalCache(uid, incoming);
        hooks.lockVault("Tresor wurde extern ersetzt – bitte erneut entsperren.", "warn");
        return;
      }

      const payload = await decryptWithKey(incoming, state.masterKey);
      state.remoteBlob = incoming;
      saveLocalCache(uid, incoming);
      applyDecryptedPayload(payload);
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

  // Verschlüsseltes Backup exportieren
  document.getElementById("export-backup-btn")?.addEventListener("click", () => {
    if (!state.remoteBlob) {
      showToast("Kein Tresor zum Exportieren vorhanden", "warn");
      return;
    }
    const dataStr = JSON.stringify(state.remoteBlob, null, 2);
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `valxo-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2500); // Verzögert für iOS Safari
    showToast("Backup exportiert");
  });

  // Verschlüsseltes Backup importieren (mit Bestätigung & Validierung)
  const backupInput = document.getElementById("backup-file-input");
  document.getElementById("import-backup-btn")?.addEventListener("click", () => backupInput?.click());
  backupInput?.addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    let parsed;
    try {
      const text = await file.text();
      if (enc.encode(text).length > MAX_FIRESTORE_DOC_BYTES) {
        throw new Error("Backup-Datei ist größer als das Firestore-Limit (1 MB).");
      }
      parsed = JSON.parse(text);
      if (!parsed?.salt || !parsed?.iv || !parsed?.ciphertext) {
        throw new Error("Ungültige Backup-Struktur (salt/iv/ciphertext fehlt).");
      }
      base64ToBytes(parsed.salt);
      base64ToBytes(parsed.iv);
      base64ToBytes(parsed.ciphertext);
    } catch (err) {
      showToast(err?.message || "Backup-Datei ungültig", "error");
      return;
    }

    const ok = await openConfirmModal(
      "Backup importieren?",
      "Dein aktueller Tresor-Inhalt in der Cloud wird durch das importierte Backup ersetzt. Du musst dich danach ggf. neu entsperren.",
      "Importieren",
      true
    );
    if (!ok) return;

    try {
      parsed.updatedAt = Date.now();
      await pushVaultBlob(parsed);
      hooks.lockVault("Backup importiert – bitte erneut entsperren.", "ok");
    } catch (err) {
      showToast(err?.message || "Netzwerkfehler beim Importieren", "error");
    }
  });
}
