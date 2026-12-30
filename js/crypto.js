// =========================================================================
// WEB CRYPTO API (AES-256-GCM + PBKDF2-SHA256 + v2 DEK + VLX2 / VLX1 / CHUNK1)
// 100 % abwärtskompatibel zu bestehenden v1-Tresoren und allen Dateiformaten.
// =========================================================================

import {
  PBKDF2_ITERATIONS,
  VLX2_HEADER_SIZE,
  VLX2_BLOCK_OVERHEAD
} from "./config.js";

export const enc = new TextEncoder();
export const dec = new TextDecoder();

const DEK_WRAP_AAD = enc.encode("VLX-DEK-V2");

export function ensureWebCryptoAvailable() {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API ist nicht verfügbar. Bitte öffne Valxo über https:// oder localhost.");
  }
}

export function bytesToBase64(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = "";
  const step = 0x8000;
  for (let i = 0; i < arr.length; i += step) {
    binary += String.fromCharCode.apply(null, arr.subarray(i, i + step));
  }
  return btoa(binary);
}

export function base64ToBytes(b64) {
  const clean = String(b64 || "").replace(/\s+/g, "");
  const binary = atob(clean);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

export async function deriveKeyFromPassword(password, saltBytes, iterations = PBKDF2_ITERATIONS, extractable = false) {
  ensureWebCryptoAvailable();
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: saltBytes,
      iterations,
      hash: "SHA-256"
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    extractable,
    ["encrypt", "decrypt"]
  );
}

export async function importAesGcmKey(rawBytes, extractable = false) {
  ensureWebCryptoAvailable();
  return crypto.subtle.importKey(
    "raw",
    rawBytes,
    { name: "AES-GCM", length: 256 },
    extractable,
    ["encrypt", "decrypt"]
  );
}

export async function wrapRawDekWithKek(rawDekBytes, kek) {
  ensureWebCryptoAvailable();
  const kekIv = crypto.getRandomValues(new Uint8Array(12));
  const wrappedBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: kekIv, additionalData: DEK_WRAP_AAD },
    kek,
    rawDekBytes
  );
  return {
    kekIv: bytesToBase64(kekIv),
    wrappedDek: bytesToBase64(new Uint8Array(wrappedBuf))
  };
}

export async function unwrapRawDekWithKek(kekIvB64, wrappedDekB64, kek) {
  ensureWebCryptoAvailable();
  const kekIv = base64ToBytes(kekIvB64);
  const wrappedBytes = base64ToBytes(wrappedDekB64);
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: kekIv, additionalData: DEK_WRAP_AAD },
    kek,
    wrappedBytes
  );
  return new Uint8Array(plainBuf);
}

// Legacy v1 Direkt-Verschlüsselung (erhalten für bestehende v1-Tresore)
export async function encryptPayload(dataObj, cryptoKey, saltBase64, iterations = PBKDF2_ITERATIONS) {
  ensureWebCryptoAvailable();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = enc.encode(JSON.stringify(dataObj));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, plainBytes);
  return {
    v: 1,
    iterations,
    salt: saltBase64,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    updatedAt: Date.now()
  };
}

// Envelope-aware Verschlüsselung (schreibt v2 mit DEK-Metadaten oder v1 je nach aktuellem Blob)
export async function encryptVaultEnvelope(dataObj, dataKey, currentBlob) {
  ensureWebCryptoAvailable();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plainBytes = enc.encode(JSON.stringify(dataObj));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, dataKey, plainBytes);
  const iterations = Number(currentBlob?.iterations) || PBKDF2_ITERATIONS;

  if (Number(currentBlob?.v) === 2 && currentBlob?.kekIv && currentBlob?.wrappedDek) {
    return {
      v: 2,
      iterations,
      salt: currentBlob.salt,
      kekIv: currentBlob.kekIv,
      wrappedDek: currentBlob.wrappedDek,
      iv: bytesToBase64(iv),
      ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
      updatedAt: Date.now()
    };
  }

  return {
    v: 1,
    iterations,
    salt: currentBlob.salt,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    updatedAt: Date.now()
  };
}

// Erstellt einen brandneuen v2-Tresor mit zufälligem 256-Bit DEK
export async function createNewV2Vault(dataObj, password, iterations = PBKDF2_ITERATIONS) {
  ensureWebCryptoAvailable();
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const saltB64 = bytesToBase64(salt);
  const kek = await deriveKeyFromPassword(password, salt, iterations, false);
  const rawDek = crypto.getRandomValues(new Uint8Array(32));

  try {
    const dekKey = await importAesGcmKey(rawDek, false);
    const { kekIv, wrappedDek } = await wrapRawDekWithKek(rawDek, kek);
    const blob = await encryptVaultEnvelope(dataObj, dekKey, {
      v: 2,
      iterations,
      salt: saltB64,
      kekIv,
      wrappedDek
    });
    return { key: dekKey, blob };
  } finally {
    rawDek.fill(0);
  }
}

export async function decryptWithKey(blob, cryptoKey) {
  ensureWebCryptoAvailable();
  const iv = base64ToBytes(blob.iv);
  const cipherBytes = base64ToBytes(blob.ciphertext);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, cipherBytes);
  return JSON.parse(dec.decode(plainBuf));
}

// Unterstützt transparent v1 (direkter PBKDF2-Key) und v2 (KEK -> unwrap DEK -> decrypt)
export async function decryptWithPassword(blob, password) {
  const salt = base64ToBytes(blob.salt);
  const iterations = Number(blob.iterations) || PBKDF2_ITERATIONS;

  if (Number(blob?.v) === 2 && blob?.kekIv && blob?.wrappedDek) {
    const kek = await deriveKeyFromPassword(password, salt, iterations, false);
    const rawDek = await unwrapRawDekWithKek(blob.kekIv, blob.wrappedDek, kek);
    try {
      const dekKey = await importAesGcmKey(rawDek, false);
      const payload = await decryptWithKey(blob, dekKey);
      return { key: dekKey, payload };
    } finally {
      rawDek.fill(0);
    }
  }

  const key = await deriveKeyFromPassword(password, salt, iterations, false);
  const payload = await decryptWithKey(blob, key);
  return { key, payload };
}

// Extrahiert den aktuellen DEK einmalig nach Verifikation des aktuellen Master-Passworts
// (bei v1 wird der bestehende PBKDF2-Key als Legacy-DEK übernommen -> 0 Re-Uploads von Drive-Dateien!)
export async function extractVerifiedRawDek(currentBlob, currentPassword) {
  ensureWebCryptoAvailable();
  if (!currentBlob?.salt || !currentBlob?.iv || !currentBlob?.ciphertext) {
    throw new Error("Ungültiger Tresor-Zustand.");
  }
  const salt = base64ToBytes(currentBlob.salt);
  const iterations = Number(currentBlob.iterations) || PBKDF2_ITERATIONS;

  if (Number(currentBlob.v) === 2 && currentBlob.kekIv && currentBlob.wrappedDek) {
    const kek = await deriveKeyFromPassword(currentPassword, salt, iterations, false);
    const rawDek = await unwrapRawDekWithKek(currentBlob.kekIv, currentBlob.wrappedDek, kek);
    // Verifizieren, dass der DEK tatsächlich den Tresor entschlüsselt
    const dekKey = await importAesGcmKey(rawDek, false);
    await decryptWithKey(currentBlob, dekKey);
    return { rawDek, dekKey };
  }

  // v1-Tresor: PBKDF2-Key temporär als extractable ableiten, verifizieren & Raw-Bytes exportieren
  const legacyKeyExtractable = await deriveKeyFromPassword(currentPassword, salt, iterations, true);
  await decryptWithKey(currentBlob, legacyKeyExtractable);
  const rawDek = new Uint8Array(await crypto.subtle.exportKey("raw", legacyKeyExtractable));
  const dekKey = await importAesGcmKey(rawDek, false);
  return { rawDek, dekKey };
}

// Master-Passwort-Wechsel in < 1 Sekunde per DEK-Re-Wrapping (v1 -> v2 oder v2 -> v2)
export async function rewrapVaultWithNewPassword(currentBlob, payloadObj, currentPassword, newPassword) {
  ensureWebCryptoAvailable();
  const { rawDek, dekKey } = await extractVerifiedRawDek(currentBlob, currentPassword);

  try {
    const newSalt = crypto.getRandomValues(new Uint8Array(16));
    const newSaltB64 = bytesToBase64(newSalt);
    const newKek = await deriveKeyFromPassword(newPassword, newSalt, PBKDF2_ITERATIONS, false);
    const { kekIv, wrappedDek } = await wrapRawDekWithKek(rawDek, newKek);

    const newBlob = await encryptVaultEnvelope(payloadObj, dekKey, {
      v: 2,
      iterations: PBKDF2_ITERATIONS,
      salt: newSaltB64,
      kekIv,
      wrappedDek
    });
    return { key: dekKey, blob: newBlob };
  } finally {
    rawDek.fill(0);
  }
}

// -------------------------------------------------------------------------
// Pro-Channel Verschlüsselung (Paket 4: AAD-Bindung an channelId gegen
// Cross-Channel-Substitution, AES-256-GCM mit dem Tresor-DEK)
// -------------------------------------------------------------------------
export function buildChannelAad(channelId) {
  return enc.encode(`VLX-CH-V2:${String(channelId || "")}`);
}

export async function encryptChannelDoc(channelId, entries, dataKey, rev = 1) {
  ensureWebCryptoAvailable();
  if (!channelId) throw new Error("Channel-ID fehlt.");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = buildChannelAad(channelId);
  const updatedAt = Date.now();
  const payload = {
    schemaVersion: 2,
    channelId,
    rev: Number(rev) || 1,
    entries: Array.isArray(entries) ? entries : [],
    updatedAt
  };
  const plainBytes = enc.encode(JSON.stringify(payload));
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    dataKey,
    plainBytes
  );
  return {
    v: 2,
    channelId,
    rev: Number(rev) || 1,
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
    updatedAt
  };
}

export async function decryptChannelDoc(channelId, docBlob, dataKey) {
  ensureWebCryptoAvailable();
  if (!docBlob?.iv || !docBlob?.ciphertext) {
    throw new Error(`Beschädigtes Channel-Dokument (${channelId}).`);
  }
  const iv = base64ToBytes(docBlob.iv);
  const cipherBytes = base64ToBytes(docBlob.ciphertext);
  const aad = buildChannelAad(channelId);
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    dataKey,
    cipherBytes
  );
  const parsed = JSON.parse(dec.decode(plainBuf));
  if (parsed?.channelId && parsed.channelId !== channelId) {
    throw new Error("Channel-ID-Prüfung fehlgeschlagen (AAD-Konflikt).");
  }
  return parsed;
}

// -------------------------------------------------------------------------
// VLX2 Blockformat (Google Drive, 8 MiB Blöcke, 36-Byte-Header, AES-GCM AAD)
// -------------------------------------------------------------------------
export function buildVlx2Aad(chunkIndex, isLast, fileTag, legacyLayout = false) {
  const aad = new Uint8Array(9 + fileTag.length);
  aad[0] = 0x56; // V
  aad[1] = 0x4c; // L
  aad[2] = 0x58; // X
  aad[3] = 0x32; // 2
  const view = new DataView(aad.buffer);
  if (legacyLayout) {
    // Legacy-VLX2 (40B Header): ["VLX2"(4)] [fileTag(16)] [chunkIndex(4)] [isFinal(1)]
    aad.set(fileTag, 4);
    view.setUint32(20, chunkIndex, false);
    aad[24] = isLast ? 1 : 0;
  } else {
    // Standard-VLX2 (36B Header): ["VLX2"(4)] [chunkIndex(4)] [isLast(1)] [fileTag(16)]
    view.setUint32(4, chunkIndex, false);
    aad[8] = isLast ? 1 : 0;
    aad.set(fileTag, 9);
  }
  return aad;
}

export function buildVlx2Header(chunkSize, chunkCount, plainSize, fileTag) {
  const header = new Uint8Array(VLX2_HEADER_SIZE);
  header[0] = 0x56; // V
  header[1] = 0x4c; // L
  header[2] = 0x58; // X
  header[3] = 0x32; // 2
  const view = new DataView(header.buffer);
  view.setUint32(4, chunkSize, false);
  view.setUint32(8, chunkCount, false);
  const hi = Math.floor(plainSize / 0x100000000);
  const lo = plainSize >>> 0;
  view.setUint32(12, hi, false);
  view.setUint32(16, lo, false);
  header.set(fileTag, 20);
  return header;
}

export function parseVlx2Header(headerBytes) {
  if (!headerBytes || headerBytes.length < VLX2_HEADER_SIZE) {
    throw new Error("Ungültiger VLX2-Datei-Header.");
  }
  if (headerBytes[0] !== 0x56 || headerBytes[1] !== 0x4c || headerBytes[2] !== 0x58 || headerBytes[3] !== 0x32) {
    throw new Error("Dateiformat nicht erkannt (kein VLX2-Header).");
  }
  const view = new DataView(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength);

  // Automatische Erkennung Legacy-VLX2 (40-Byte-Header: Byte 4 = Version 0x02, Bytes 5..7 = 0x00)
  if (
    headerBytes.length >= 40 &&
    headerBytes[4] === 2 &&
    headerBytes[5] === 0 &&
    headerBytes[6] === 0 &&
    headerBytes[7] === 0
  ) {
    const legChunkSize = view.getUint32(8, false);
    const legHi = view.getUint32(12, false);
    const legLo = view.getUint32(16, false);
    const legPlainSize = legHi * 0x100000000 + legLo;
    const legChunkCount = view.getUint32(20, false);
    const expectedChunks = legPlainSize === 0 ? 0 : Math.ceil(legPlainSize / Math.max(1, legChunkSize));
    if (
      legChunkSize >= 64 * 1024 &&
      legChunkSize <= 64 * 1024 * 1024 &&
      legChunkCount === expectedChunks
    ) {
      return {
        chunkSize: legChunkSize,
        chunkCount: legChunkCount,
        plainSize: legPlainSize,
        fileTag: headerBytes.slice(24, 40),
        headerSize: 40,
        legacyLayout: true
      };
    }
  }

  const chunkSize = view.getUint32(4, false);
  const chunkCount = view.getUint32(8, false);
  const hi = view.getUint32(12, false);
  const lo = view.getUint32(16, false);
  const plainSize = hi * 0x100000000 + lo;
  const fileTag = headerBytes.slice(20, 36);
  if (chunkSize <= 0 || chunkSize > 64 * 1024 * 1024) {
    throw new Error("Ungültige Blockgröße im VLX2-Header.");
  }
  return { chunkSize, chunkCount, plainSize, fileTag, headerSize: VLX2_HEADER_SIZE, legacyLayout: false };
}

export async function encryptVlx2Block(cryptoKey, plainBytes, chunkIndex, isLast, fileTag) {
  ensureWebCryptoAvailable();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = buildVlx2Aad(chunkIndex, isLast, fileTag);
  const cipherBuf = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    cryptoKey,
    plainBytes
  );
  const out = new Uint8Array(12 + cipherBuf.byteLength);
  out.set(iv, 0);
  out.set(new Uint8Array(cipherBuf), 12);
  return out;
}

export async function decryptVlx2Block(cryptoKey, encBytes, chunkIndex, isLast, fileTag, legacyLayout = false) {
  ensureWebCryptoAvailable();
  if (encBytes.length < VLX2_BLOCK_OVERHEAD) {
    throw new Error(`Block ${chunkIndex} ist beschädigt oder zu kurz.`);
  }
  const iv = encBytes.subarray(0, 12);
  const cipher = encBytes.subarray(12);
  const aad = buildVlx2Aad(chunkIndex, isLast, fileTag, legacyLayout);
  const plainBuf = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv, additionalData: aad },
    cryptoKey,
    cipher
  );
  return new Uint8Array(plainBuf);
}

// -------------------------------------------------------------------------
// Legacy VLX1 (Single-Blob Drive) & CHUNK1 (Firestore 480-KiB-Chunks)
// -------------------------------------------------------------------------
export async function decryptVlx1Bytes(cryptoKey, fullBytes) {
  ensureWebCryptoAvailable();
  if (!fullBytes || fullBytes.length < 28) {
    throw new Error("Unbekanntes oder beschädigtes VLX1-Dateiformat.");
  }
  const offset = (fullBytes[0] === 0x56 && fullBytes[1] === 0x4c && fullBytes[2] === 0x58 && fullBytes[3] === 0x31) ? 4 : 0;
  const iv = fullBytes.subarray(offset, offset + 12);
  const cipher = fullBytes.subarray(offset + 12);
  return crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, cipher);
}

export async function encryptChunk1Slice(cryptoKey, sliceBytes) {
  ensureWebCryptoAvailable();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipherBuf = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, cryptoKey, sliceBytes);
  return {
    iv: bytesToBase64(iv),
    data: bytesToBase64(new Uint8Array(cipherBuf))
  };
}

export async function decryptChunk1Slice(cryptoKey, chunkDoc) {
  ensureWebCryptoAvailable();
  const iv = base64ToBytes(chunkDoc.iv);
  const cipherBytes = base64ToBytes(chunkDoc.data || chunkDoc.ciphertext);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, cipherBytes);
  return new Uint8Array(plainBuf);
}

export function concatBytes(a, b) {
  if (!a || a.length === 0) return b;
  if (!b || b.length === 0) return a;
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0);
  out.set(b, a.length);
  return out;
}

export function generateStrongPassword(length = 16) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%&*?";
  const random = new Uint32Array(length);
  crypto.getRandomValues(random);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += chars[random[i] % chars.length];
  }
  return out;
}
