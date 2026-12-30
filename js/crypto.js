// =========================================================================
// WEB CRYPTO API (AES-256-GCM + PBKDF2-SHA256 + VLX2 / Legacy VLX1 / CHUNK1)
// 100 % abwärtskompatibel zu bestehenden Valxo-Tresoren und -Anhängen.
// =========================================================================

import {
  PBKDF2_ITERATIONS,
  VLX2_HEADER_SIZE,
  VLX2_BLOCK_OVERHEAD
} from "./config.js";

export const enc = new TextEncoder();
export const dec = new TextDecoder();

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

export async function deriveKeyFromPassword(password, saltBytes, iterations = PBKDF2_ITERATIONS) {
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
    false,
    ["encrypt", "decrypt"]
  );
}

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

export async function decryptWithKey(blob, cryptoKey) {
  ensureWebCryptoAvailable();
  const iv = base64ToBytes(blob.iv);
  const cipherBytes = base64ToBytes(blob.ciphertext);
  const plainBuf = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, cryptoKey, cipherBytes);
  return JSON.parse(dec.decode(plainBuf));
}

export async function decryptWithPassword(blob, password) {
  const salt = base64ToBytes(blob.salt);
  const iterations = Number(blob.iterations) || PBKDF2_ITERATIONS;
  const key = await deriveKeyFromPassword(password, salt, iterations);
  const payload = await decryptWithKey(blob, key);
  return { key, payload };
}

// -------------------------------------------------------------------------
// VLX2 Blockformat (Google Drive, 8 MiB Blöcke, 36-Byte-Header, AES-GCM AAD)
// -------------------------------------------------------------------------
export function buildVlx2Aad(chunkIndex, isLast, fileTag) {
  const aad = new Uint8Array(9 + fileTag.length);
  aad[0] = 0x56; // V
  aad[1] = 0x4c; // L
  aad[2] = 0x58; // X
  aad[3] = 0x32; // 2
  const view = new DataView(aad.buffer);
  view.setUint32(4, chunkIndex, false);
  aad[8] = isLast ? 1 : 0;
  aad.set(fileTag, 9);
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
  const chunkSize = view.getUint32(4, false);
  const chunkCount = view.getUint32(8, false);
  const hi = view.getUint32(12, false);
  const lo = view.getUint32(16, false);
  const plainSize = hi * 0x100000000 + lo;
  const fileTag = headerBytes.slice(20, 36);
  if (chunkSize <= 0 || chunkSize > 64 * 1024 * 1024) {
    throw new Error("Ungültige Blockgröße im VLX2-Header.");
  }
  return { chunkSize, chunkCount, plainSize, fileTag };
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

export async function decryptVlx2Block(cryptoKey, encBytes, chunkIndex, isLast, fileTag) {
  ensureWebCryptoAvailable();
  if (encBytes.length < VLX2_BLOCK_OVERHEAD) {
    throw new Error(`Block ${chunkIndex} ist beschädigt oder zu kurz.`);
  }
  const iv = encBytes.subarray(0, 12);
  const cipher = encBytes.subarray(12);
  const aad = buildVlx2Aad(chunkIndex, isLast, fileTag);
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
