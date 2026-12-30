// =========================================================================
// 2FA-AUTHENTICATOR (RFC 6238 TOTP · OFFLINE VIA WEB CRYPTO HMAC)
// =========================================================================

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function normalizeTotpAlgorithm(alg) {
  const clean = String(alg || "SHA-1").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (clean === "SHA256") return "SHA-256";
  if (clean === "SHA512") return "SHA-512";
  return "SHA-1";
}

export function decodeBase32(secret) {
  const cleaned = String(secret || "")
    .toUpperCase()
    .replace(/[\s\-=]+/g, "");
  if (!cleaned) {
    throw new Error("TOTP-Secret ist leer.");
  }

  let bits = 0;
  let value = 0;
  const out = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) {
      throw new Error(`Ungültiges Base32-Zeichen im 2FA-Secret: „${cleaned[i]}“`);
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }

  if (out.length === 0) {
    throw new Error("TOTP-Secret zu kurz.");
  }
  return new Uint8Array(out);
}

export function parseOtpAuthOrSecret(rawInput, defaults = {}) {
  const text = String(rawInput || "").trim();
  const base = {
    secret: "",
    digits: Number(defaults.digits) === 8 ? 8 : 6,
    period: Number(defaults.period) > 0 ? Number(defaults.period) : 30,
    algorithm: normalizeTotpAlgorithm(defaults.algorithm || "SHA-1"),
    label: ""
  };

  if (!text) return base;

  if (text.toLowerCase().startsWith("otpauth://")) {
    try {
      const url = new URL(text);
      const params = url.searchParams;
      const secret = (params.get("secret") || "").toUpperCase().replace(/[\s\-]+/g, "");
      const digits = Number(params.get("digits")) === 8 ? 8 : 6;
      const period = Math.max(10, Math.min(120, Number(params.get("period")) || 30));
      const algorithm = normalizeTotpAlgorithm(params.get("algorithm") || "SHA-1");
      const rawPath = decodeURIComponent(url.pathname || "").replace(/^\/+/, "");
      const issuer = params.get("issuer") || "";
      const label = rawPath || issuer;
      return { secret, digits, period, algorithm, label };
    } catch {
      // Fallback auf rohes Secret
    }
  }

  return {
    ...base,
    secret: text.toUpperCase().replace(/[\s\-]+/g, "")
  };
}

export function isValidTotpSecret(rawInput) {
  try {
    const parsed = parseOtpAuthOrSecret(rawInput);
    decodeBase32(parsed.secret);
    return true;
  } catch {
    return false;
  }
}

export function formatTotpCode(code) {
  const s = String(code || "");
  if (s.length === 6) return `${s.slice(0, 3)} ${s.slice(3)}`;
  if (s.length === 8) return `${s.slice(0, 4)} ${s.slice(4)}`;
  return s;
}

export async function generateTotp(rawSecretOrField, nowMs = Date.now()) {
  if (!window.crypto || !window.crypto.subtle) {
    throw new Error("Web Crypto API fehlt.");
  }

  const fieldObj = typeof rawSecretOrField === "object" && rawSecretOrField !== null
    ? rawSecretOrField
    : { value: rawSecretOrField };

  const parsed = parseOtpAuthOrSecret(fieldObj.value, fieldObj.totp || {});
  const keyBytes = decodeBase32(parsed.secret);
  const period = parsed.period || 30;
  const digits = parsed.digits === 8 ? 8 : 6;
  const algorithm = normalizeTotpAlgorithm(parsed.algorithm);

  const epochSec = Math.floor(nowMs / 1000);
  const counter = Math.floor(epochSec / period);
  const remaining = period - (epochSec % period);
  const progress = remaining / period;

  // 8-Byte Big-Endian Counter
  const msg = new Uint8Array(8);
  const view = new DataView(msg.buffer);
  view.setUint32(0, Math.floor(counter / 0x100000000), false);
  view.setUint32(4, counter >>> 0, false);

  const hmacKey = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: { name: algorithm } },
    false,
    ["sign"]
  );
  const sigBuf = await crypto.subtle.sign("HMAC", hmacKey, msg);
  const hash = new Uint8Array(sigBuf);

  const offset = hash[hash.length - 1] & 0x0f;
  const binary =
    ((hash[offset] & 0x7f) << 24) |
    ((hash[offset + 1] & 0xff) << 16) |
    ((hash[offset + 2] & 0xff) << 8) |
    (hash[offset + 3] & 0xff);

  const mod = Math.pow(10, digits);
  const code = String(binary % mod).padStart(digits, "0");

  return {
    code,
    formatted: formatTotpCode(code),
    remaining,
    period,
    progress,
    digits,
    algorithm
  };
}
