// =========================================================================
// CHAT-STREAM-ANSICHT & STICKY CHAT-COMPOSER (Checklisten, Spoiler, Uploads)
// =========================================================================

import {
  MAX_FIREBASE_FILE_SIZE,
  MAX_DRIVE_FILE_SIZE,
  MAX_ATTACHMENTS_PER_ENTRY,
  MAX_TOTAL_INLINE_THUMB_BYTES,
  ICONS
} from "../config.js";
import {
  state,
  isDriveAttachment,
  isFirebaseAttachment,
  getActiveChannel,
  resolveChannelForEntry,
  getDriveFolderForChannel,
  normalizeEntryTags,
  getAllTagsWithCounts,
  renderTagPillHtml,
  renderExpiryBadgeHtml,
  formatChatTextWithSpoilers,
  formatChatTimestamp,
  escapeHtml,
  generateId,
  formatBytes,
  inferMimeType,
  getTotalInlineThumbBytes,
  renderAttachmentThumbHtml,
  generateThumbnailDataUrl
} from "../state.js";
import {
  uploadEncryptedFileToFirestore,
  deleteEncryptedFileChunks,
  persistVault
} from "../firebase.js";
import {
  isDriveConnected,
  fetchDriveQuota,
  connectGoogleDrive,
  deleteDriveFile,
  uploadEncryptedFileToDrive
} from "../drive.js";
import { processImageFile, generateRichAttachmentPreview } from "../media.js";
import {
  showToast,
  openPwGenModal,
  openPdfBuilderModal,
  openVoiceRecorderModal
} from "./modals.js";

const hooks = {
  renderEntries: () => {}
};

export function renderChatStream(filtered, scrollToBottom = false, helpers = {}) {
  const { renderFieldsRowsHtml, renderAttachmentRowHtml, bindEntryCardActions } = helpers;
  const wrap = document.getElementById("chat-stream-wrap");
  const stream = document.getElementById("chat-stream");
  const pinnedBar = document.getElementById("chat-pinned-bar");
  const pinnedLabel = document.getElementById("chat-pinned-label");
  const togglePinsBtn = document.getElementById("chat-toggle-pins-btn");

  wrap.classList.remove("hidden");

  const pinnedEntries = filtered.filter((e) => e.pinned);
  if (pinnedEntries.length > 0) {
    pinnedBar.classList.remove("hidden");
    pinnedLabel.textContent = `${pinnedEntries.length} angeheftete ${pinnedEntries.length === 1 ? "Nachricht" : "Nachrichten"}`;
    togglePinsBtn.textContent = state.onlyPinnedInChat ? "Alle Nachrichten" : "Nur angeheftete";
  } else {
    pinnedBar.classList.add("hidden");
    state.onlyPinnedInChat = false;
  }

  const list = (state.onlyPinnedInChat ? pinnedEntries : filtered)
    .slice()
    .sort((a, b) => (Number(a.createdAt || a.updatedAt) || 0) - (Number(b.createdAt || b.updatedAt) || 0));

  stream.innerHTML = list.map((entry) => {
    const ch = resolveChannelForEntry(entry);
    const showChannelTag = state.activeChannelId === "all";
    const fieldsHtml = renderFieldsRowsHtml ? renderFieldsRowsHtml(entry) : "";
    const attachmentsHtml = renderAttachmentRowHtml
      ? (entry.attachments || []).map((att) => renderAttachmentRowHtml(entry.id, att)).join("")
      : "";
    const tags = normalizeEntryTags(entry);
    const tagsHtml = tags.map((t) => renderTagPillHtml(t, { active: state.activeTagFilter === t.name })).join("");
    const expiryHtml = renderExpiryBadgeHtml(entry.expiresAt);
    const noteText = String(entry.note || "").trim();
    const showTitle = entry.title && entry.title !== noteText.slice(0, 48);

    return `<article data-entry-card="${escapeHtml(entry.id)}" class="chat-msg-card stealth-peek ${entry.pinned ? "is-pinned" : ""} rounded-2xl p-3.5 sm:p-4 space-y-2.5">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 min-w-0 flex-wrap">
          ${showChannelTag ? `<span class="text-[10px] font-mono font-semibold accent-text bg-white/[0.06] border border-white/[0.1] px-2 py-0.5 rounded-full">#${escapeHtml(ch.name)}</span>` : ""}
          ${showTitle ? `<span class="stealth-target entry-title-accent text-xs sm:text-sm font-bold truncate">${escapeHtml(entry.title)}</span>` : ""}
          ${entry.pinned ? `<span class="text-[10px] font-medium accent-text bg-white/[0.06] px-2 py-0.5 rounded-full">Angeheftet</span>` : ""}
          ${expiryHtml}
          ${tagsHtml}
          <span class="text-[10px] text-zinc-500 font-mono">${formatChatTimestamp(entry.createdAt || entry.updatedAt)}</span>
        </div>
        <div class="flex items-center gap-1 shrink-0">
          <button type="button" data-action="toggle-pin" data-entry="${escapeHtml(entry.id)}" title="${entry.pinned ? "Lösen" : "Anheften"}" class="p-1.5 rounded-lg ${entry.pinned ? "accent-text bg-white/[0.09]" : "text-zinc-500 hover:text-white hover:bg-white/[0.07]"} transition-colors">${ICONS.pin}</button>
          <button type="button" data-action="edit-entry" data-entry="${escapeHtml(entry.id)}" title="Bearbeiten" class="p-1.5 rounded-lg text-zinc-500 hover:text-white hover:bg-white/[0.07] transition-colors">${ICONS.edit}</button>
          <button type="button" data-action="delete-quick" data-entry="${escapeHtml(entry.id)}" title="In Papierkorb" class="p-1.5 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors">${ICONS.trash}</button>
        </div>
      </div>
      ${noteText ? `<div class="stealth-target text-sm text-zinc-200 leading-relaxed whitespace-pre-wrap break-words">${formatChatTextWithSpoilers(noteText, entry.id)}</div>` : ""}
      ${fieldsHtml ? `<div class="space-y-1.5 max-w-xl">${fieldsHtml}</div>` : ""}
      ${attachmentsHtml ? `<div class="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">${attachmentsHtml}</div>` : ""}
    </article>`;
  }).join("");

  if (bindEntryCardActions) bindEntryCardActions(stream);
  if (scrollToBottom) {
    requestAnimationFrame(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: "smooth" });
    });
  }
}

export function renderChatDraftAttachments() {
  const strip = document.getElementById("chat-draft-attachments");
  if (!strip) return;
  if (state.chatDraftAttachments.length === 0) {
    strip.innerHTML = "";
    strip.classList.add("hidden");
    return;
  }
  strip.classList.remove("hidden");
  strip.innerHTML = state.chatDraftAttachments.map((att, idx) => {
    const canToggle = att.size <= MAX_FIREBASE_FILE_SIZE;
    return `<div class="shrink-0 flex items-center gap-2 rounded-xl bg-white/[0.05] border border-white/[0.1] px-2 py-1.5 max-w-[240px]">
      ${renderAttachmentThumbHtml(att)}
      <div class="min-w-0">
        <div class="text-[11px] font-medium text-zinc-100 truncate max-w-[115px]">${escapeHtml(att.name)}</div>
        <div class="flex items-center gap-1.5 mt-0.5">
          <span class="text-[9px] font-mono text-zinc-400">${formatBytes(att.size)}</span>
          ${canToggle ? `<button type="button" data-chat-target="${idx}" class="text-[9px] font-semibold px-1.5 py-0.5 rounded ${att.target === "drive" ? "accent-pill-active" : "bg-sky-400 text-[#08110e]"}">${att.target === "drive" ? "Drive" : "Firebase"}</button>` : `<span class="text-[9px] accent-text font-mono">Drive</span>`}
        </div>
      </div>
      <button type="button" data-chat-rm="${idx}" class="p-1 text-zinc-400 hover:text-rose-400 shrink-0">&times;</button>
    </div>`;
  }).join("");

  strip.querySelectorAll("button[data-chat-target]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const item = state.chatDraftAttachments[Number(btn.dataset.chatTarget)];
      if (item) {
        item.target = item.target === "drive" ? "firebase" : "drive";
        renderChatDraftAttachments();
      }
    });
  });
  strip.querySelectorAll("button[data-chat-rm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.chatDraftAttachments.splice(Number(btn.dataset.chatRm), 1);
      renderChatDraftAttachments();
    });
  });
}

export async function addFilesToChatDraft(fileList, { overrideCompression = null } = {}) {
  const files = Array.from(fileList || []);
  const preset = overrideCompression || state.settings.photoCompression || "original";
  let savedBytes = 0;
  let compressedCount = 0;

  for (const rawFile of files) {
    if (state.chatDraftAttachments.length >= MAX_ATTACHMENTS_PER_ENTRY) {
      showToast(`Maximal ${MAX_ATTACHMENTS_PER_ENTRY} Dateien pro Nachricht`, "warn");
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

    const mime = inferMimeType(file.name, file.type);
    const item = {
      id: generateId(),
      file,
      name: file.name,
      type: mime,
      size: file.size,
      target: file.size > MAX_FIREBASE_FILE_SIZE ? "drive" : (isDriveConnected() ? "drive" : "firebase"),
      thumb: null,
      waveform: null,
      textPreview: null
    };
    state.chatDraftAttachments.push(item);
    if (mime.startsWith("image/") || mime.startsWith("video/")) {
      generateThumbnailDataUrl(file, mime).then((thumb) => {
        if (!thumb) return;
        const found = state.chatDraftAttachments.find((a) => a.id === item.id);
        if (found) {
          found.thumb = thumb;
          renderChatDraftAttachments();
        }
      });
    } else {
      generateRichAttachmentPreview(file, mime, file.name).then((rich) => {
        if (!rich) return;
        const found = state.chatDraftAttachments.find((a) => a.id === item.id);
        if (found) {
          if (rich.thumb) found.thumb = rich.thumb;
          if (rich.waveform) found.waveform = rich.waveform;
          if (rich.textPreview) found.textPreview = rich.textPreview;
          renderChatDraftAttachments();
        }
      });
    }
  }

  if (compressedCount > 0 && savedBytes > 0) {
    showToast(`${compressedCount === 1 ? "Foto" : `${compressedCount} Fotos`} optimiert · ${formatBytes(savedBytes)} gespart`);
  }
  renderChatDraftAttachments();
}

export function toggleChatSecretBox(forceState = null) {
  state.chatSecretOpen = forceState !== null ? forceState : !state.chatSecretOpen;
  document.getElementById("chat-secret-box")?.classList.toggle("hidden", !state.chatSecretOpen);
  const btn = document.getElementById("chat-toggle-secret-btn");
  btn?.classList.toggle("bg-emerald-400/20", state.chatSecretOpen);
  btn?.classList.toggle("accent-text", state.chatSecretOpen);
  if (state.chatSecretOpen) {
    document.getElementById("chat-secret-title")?.focus();
  }
}

export async function sendChatMessage() {
  if (state.isSendingChat || !state.isUnlocked) return;

  const textEl = document.getElementById("chat-input");
  const text = textEl.value.trim();
  const secretTitle = document.getElementById("chat-secret-title").value.trim();
  const secretUser = document.getElementById("chat-secret-user").value.trim();
  const secretPass = document.getElementById("chat-secret-pass").value.trim();

  const fields = [];
  if (secretUser) fields.push({ label: "Account / E-Mail", value: secretUser, secret: false });
  if (secretPass) fields.push({ label: "Passwort / Geheim", value: secretPass, secret: true });

  if (!text && fields.length === 0 && state.chatDraftAttachments.length === 0) return;

  const targetChannel = getActiveChannel() || state.channels[0];
  const driveFolder = getDriveFolderForChannel(targetChannel);
  const needsDrive = state.chatDraftAttachments.some((a) => a.target === "drive");

  if (needsDrive && !isDriveConnected()) {
    try {
      await connectGoogleDrive();
    } catch {
      showToast("Verbinde Google Drive oder stelle Dateien ≤ 10 MB auf Firebase um.", "warn");
      return;
    }
  }

  const sendBtn = document.getElementById("chat-send-btn");
  const progWrap = document.getElementById("chat-upload-progress");
  const progLabel = document.getElementById("chat-upload-label");
  const progPct = document.getElementById("chat-upload-pct");
  const progBar = document.getElementById("chat-upload-bar");

  const hasDraftFiles = state.chatDraftAttachments.length > 0;
  state.isSendingChat = true;
  sendBtn.disabled = true;
  state.chatAbortController = new AbortController();
  const signal = state.chatAbortController.signal;
  const uploaded = [];

  if (hasDraftFiles) {
    progWrap.classList.remove("hidden");
    state.activeTransfers++;
  }

  try {
    for (let i = 0; i < state.chatDraftAttachments.length; i++) {
      const item = state.chatDraftAttachments[i];
      progLabel.textContent = `(${i + 1}/${state.chatDraftAttachments.length}) ${item.name}`;
      progPct.textContent = "0%";
      progBar.style.width = "0%";

      const onProgress = ({ pct }) => {
        progPct.textContent = `${pct}%`;
        progBar.style.width = `${pct}%`;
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
      const thumbScopeChId = state.vaultSchemaVersion === 2 ? targetChannel.id : null;
      if (thumbData && (getTotalInlineThumbBytes(thumbScopeChId) + thumbData.length) < MAX_TOTAL_INLINE_THUMB_BYTES) {
        meta.thumb = thumbData;
      }
      if (waveformData) meta.waveform = waveformData;
      if (textPrevData) meta.textPreview = textPrevData;
      uploaded.push(meta);
    }

    const now = Date.now();
    const fallbackTitle = secretTitle
      || (fields.length ? "Zugangsdaten" : "")
      || (text ? text.replace(/\|\|/g, "").slice(0, 48) : (uploaded[0]?.name || "Beitrag"));

    const newEntry = {
      id: generateId(),
      kind: "chat",
      channelId: targetChannel.id,
      category: targetChannel.legacyCategory || targetChannel.name,
      title: fallbackTitle,
      fields,
      attachments: uploaded,
      note: text,
      pinned: false,
      createdAt: now,
      updatedAt: now
    };

    if (state.activeTagFilter) {
      const color = getAllTagsWithCounts().find((t) => t.name === state.activeTagFilter)?.color || "emerald";
      newEntry.tags = [{ name: state.activeTagFilter, color }];
    }

    state.entries.unshift(newEntry);
    await persistVault({ backgroundCloud: true });

    textEl.value = "";
    textEl.style.height = "auto";
    document.getElementById("chat-secret-title").value = "";
    document.getElementById("chat-secret-user").value = "";
    document.getElementById("chat-secret-pass").value = "";
    state.chatDraftAttachments = [];
    renderChatDraftAttachments();
    if (state.chatSecretOpen) toggleChatSecretBox(false);
    if (uploaded.some((a) => isDriveAttachment(a))) fetchDriveQuota();

    hooks.renderEntries(false);
  } catch (err) {
    for (const up of uploaded) {
      if (isDriveAttachment(up) && up.driveFileId) await deleteDriveFile(up.driveFileId);
      else if (isFirebaseAttachment(up)) await deleteEncryptedFileChunks(up, state.user.uid);
    }
    if (err?.name === "AbortError") showToast("Senden abgebrochen", "warn");
    else showToast(err?.message || "Nachricht konnte nicht gesendet werden", "error");
  } finally {
    if (hasDraftFiles) {
      state.activeTransfers = Math.max(0, state.activeTransfers - 1);
    }
    state.isSendingChat = false;
    state.chatAbortController = null;
    sendBtn.disabled = false;
    progWrap.classList.add("hidden");
  }
}

export function initChat(callbacks = {}) {
  Object.assign(hooks, callbacks);

  document.getElementById("chat-toggle-pins-btn")?.addEventListener("click", () => {
    state.onlyPinnedInChat = !state.onlyPinnedInChat;
    hooks.renderEntries(false);
  });

  document.getElementById("chat-toggle-secret-btn")?.addEventListener("click", () => toggleChatSecretBox());
  document.getElementById("chat-close-secret-btn")?.addEventListener("click", () => toggleChatSecretBox(false));
  document.getElementById("chat-gen-pass-btn")?.addEventListener("click", () => {
    openPwGenModal((generated) => {
      const inp = document.getElementById("chat-secret-pass");
      if (inp) inp.value = generated;
    }, "password");
  });

  const chatFileInput = document.getElementById("chat-file-input");
  const chatCamInput = document.getElementById("camera-scan-chat-input");
  document.getElementById("chat-attach-btn")?.addEventListener("click", () => chatFileInput?.click());
  chatFileInput?.addEventListener("change", (e) => {
    addFilesToChatDraft(e.target.files);
    e.target.value = "";
  });

  // Kamera-Scan, Fotos -> PDF & Sprachnotiz im Chat-Composer (Paket 3.3, 3.4, 3.5)
  document.getElementById("chat-camera-btn")?.addEventListener("click", () => chatCamInput?.click());
  chatCamInput?.addEventListener("change", (e) => {
    addFilesToChatDraft(e.target.files);
    e.target.value = "";
  });
  document.getElementById("chat-pdf-btn")?.addEventListener("click", () => {
    openPdfBuilderModal((pdfFile) => addFilesToChatDraft([pdfFile], { overrideCompression: "original" }));
  });
  document.getElementById("chat-voice-btn")?.addEventListener("click", () => {
    openVoiceRecorderModal((audioFile) => addFilesToChatDraft([audioFile], { overrideCompression: "original" }));
  });

  document.getElementById("chat-upload-cancel-btn")?.addEventListener("click", () => {
    if (state.chatAbortController) state.chatAbortController.abort();
  });

  document.getElementById("chat-send-btn")?.addEventListener("click", sendChatMessage);

  const chatInputEl = document.getElementById("chat-input");
  chatInputEl?.addEventListener("input", () => {
    chatInputEl.style.height = "auto";
    chatInputEl.style.height = `${Math.min(chatInputEl.scrollHeight, 112)}px`;
  });
  chatInputEl?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey && window.innerWidth >= 640) {
      e.preventDefault();
      sendChatMessage();
    }
  });
}
