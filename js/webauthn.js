// =========================================================================
// BIOMETRIE-ENTSPERREN (FACE ID / WINDOWS HELLO PER WEBAUTHN-PRF)
// Speichert NIEMALS Master-Passwort oder Klartext-DEK – nur per PRF-Output
// AES-256-GCM-gewrappten DEK lokal auf diesem Gerät.
// =========================================================================

import {
  enc,
  bytesToBase64,
  base64ToBytes,
  importAesGcmKey
} from "./crypto.js";
import {
  safeStorageGet,
  safeStorageSet,
  safeStorageRemove
} from "./state.js";

const BIO_WRAP_AAD = enc.encode("VLX-BIO-V1");
const BIO_HKDF_INFO = enc.encode("Valxo-WebAuthn-PRF-DEK-v1");

function getBioStorageKey(uid) {
  return `valxo_bio_${uid}`;
}

export function isWebAuthnAvailable() {
  return Boolean(
    window.isSecureContext &&
    window.PublicKeyCredential &&
    navigator.credentials &&
    typeof navigator.credentials.create === "function" &&
    typeof navigator.credentials.get === "function"
  );
}

export function loadBiometricRecord(uid) {
  if (!uid) return null;
  try {
    const raw = safeStorageGet(getBioStorageKey(uid));
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.credentialId || !parsed?.prfSalt || !parsed?.bioIv || !parsed?.wrappedDek) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function hasBiometricUnlock(uid) {
  return Boolean(isWebAuthnAvailable() && loadBiometricRecord(uid));
}

export function removeBiometricUnlock(uid) {
  if (!uid) return;
  safeStorageRemove(getBioStorageKey(uid));
}

async function deriveBioWrappingKey(prfOutputBytes, prfSaltBytes) {
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    prfOutputBytes,
    "HKDF",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "HKDF",
      hash: "SHA-256",
      salt: prfSaltBytes,
      info: BIO_HKDF_INFO
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function fetchPrfOutputForCredential(credentialIdBytes, prfSaltBytes) {
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const assertion = await navigator.credentials.get({
    publicKey: {
      challenge,
      rpId: window.location.hostname,
      allowCredentials: [{ type: "public-key", id: credentialIdBytes }],
      userVerification: "required",
      timeout: 60000,
      extensions: {
        prf: {
          eval: { first: prfSaltBytes }
        }
      }
    }
  });

  const ext = assertion?.getClientExtensionResults?.();
  const first = ext?.prf?.results?.first;
  if (!first) {
    throw new Error("Dieser Browser oder Authenticator unterstützt die WebAuthn-PRF-Erweiterung leider noch nicht. Master-Passwort bleibt weiterhin aktiv.");
  }
  return new Uint8Array(first);
}

export async function enrollBiometricUnlock(uid, email, rawDekBytes) {
  if (!isWebAuthnAvailable()) {
    throw new Error("WebAuthn / Biometrie ist in diesem Browser nicht verfügbar (HTTPS oder localhost erforderlich).");
  }

  const prfSalt = crypto.getRandomValues(new Uint8Array(32));
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userIdBytes = enc.encode(String(uid).slice(0, 64));

  const credential = await navigator.credentials.create({
    publicKey: {
      challenge,
      rp: {
        name: "Valxo",
        id: window.location.hostname
      },
      user: {
        id: userIdBytes,
        name: email || uid,
        displayName: email || "Valxo Nutzer"
      },
      pubKeyCredParams: [
        { type: "public-key", alg: -7 },   // ES256
        { type: "public-key", alg: -257 }  // RS256
      ],
      authenticatorSelection: {
        authenticatorAttachment: "platform",
        userVerification: "required",
        residentKey: "preferred"
      },
      timeout: 60000,
      extensions: {
        prf: {
          eval: { first: prfSalt }
        }
      }
    }
  });

  if (!credential?.rawId) {
    throw new Error("Biometrie-Einrichtung wurde abgebrochen.");
  }

  const credIdBytes = new Uint8Array(credential.rawId);
  const ext = credential.getClientExtensionResults?.();
  let prfBytes = ext?.prf?.results?.first ? new Uint8Array(ext.prf.results.first) : null;

  if (!prfBytes) {
    if (ext?.prf && ext.prf.enabled === false) {
      throw new Error("Dein Gerät/Browser unterstützt WebAuthn-PRF noch nicht. Master-Passwort bleibt aktiv.");
    }
    // Viele Browser liefern den PRF-Wert erst beim ersten get()-Aufruf
    prfBytes = await fetchPrfOutputForCredential(credIdBytes, prfSalt);
  }

  try {
    const bioKey = await deriveBioWrappingKey(prfBytes, prfSalt);
    const bioIv = crypto.getRandomValues(new Uint8Array(12));
    const wrappedBuf = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: bioIv, additionalData: BIO_WRAP_AAD },
      bioKey,
      rawDekBytes
    );

    const record = {
      v: 1,
      credentialId: bytesToBase64(credIdBytes),
      prfSalt: bytesToBase64(prfSalt),
      bioIv: bytesToBase64(bioIv),
      wrappedDek: bytesToBase64(new Uint8Array(wrappedBuf)),
      createdAt: Date.now()
    };
    if (!safeStorageSet(getBioStorageKey(uid), JSON.stringify(record))) {
      throw new Error("Lokaler Speicher ist blockiert – Biometrie-Daten konnten nicht gesichert werden.");
    }
    return record;
  } finally {
    prfBytes.fill(0);
  }
}

export async function unlockDekWithBiometrics(uid) {
  if (!isWebAuthnAvailable()) {
    throw new Error("Biometrie ist in diesem Browser nicht verfügbar.");
  }
  const record = loadBiometricRecord(uid);
  if (!record) {
    throw new Error("Biometrie ist auf diesem Gerät nicht eingerichtet.");
  }

  const credIdBytes = base64ToBytes(record.credentialId);
  const prfSalt = base64ToBytes(record.prfSalt);
  const prfBytes = await fetchPrfOutputForCredential(credIdBytes, prfSalt);

  let rawDek = null;
  try {
    const bioKey = await deriveBioWrappingKey(prfBytes, prfSalt);
    const bioIv = base64ToBytes(record.bioIv);
    const wrappedBytes = base64ToBytes(record.wrappedDek);
    const plainBuf = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: bioIv, additionalData: BIO_WRAP_AAD },
      bioKey,
      wrappedBytes
    );
    rawDek = new Uint8Array(plainBuf);
    return await importAesGcmKey(rawDek, false);
  } finally {
    prfBytes.fill(0);
    if (rawDek) rawDek.fill(0);
  }
}
