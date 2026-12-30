// =========================================================================
// OFFLINE QR-CODE GENERATOR (Pure Client-Side QR Model 2, Byte-Mode, ECC M)
// Zero-Knowledge: Kein externer Dienst, alle Daten bleiben im RAM!
// =========================================================================

// GF(256) Tabellen (Primitivpolynom x^8 + x^4 + x^3 + x^2 + 1 = 0x11D)
const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) {
    GF_EXP[i] = GF_EXP[i - 255];
  }
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(degree) {
  let poly = new Uint8Array([1]);
  for (let i = 0; i < degree; i++) {
    const next = new Uint8Array(poly.length + 1);
    const root = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsComputeEcc(data, ecCount) {
  const gen = rsGeneratorPoly(ecCount);
  const rem = new Uint8Array(ecCount);
  for (let i = 0; i < data.length; i++) {
    const factor = data[i] ^ rem[0];
    for (let j = 0; j < ecCount - 1; j++) {
      rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
    }
    rem[ecCount - 1] = gfMul(gen[ecCount], factor);
  }
  return rem;
}

// Version-Metadaten für ECC-Level M (Index = Version 1..20)
// [totalCodewords, ecCodewordsPerBlock, numBlocksGroup1, dataCodewordsGroup1, numBlocksGroup2, dataCodewordsGroup2]
const VERSION_M_TABLE = [
  null,
  [26, 10, 1, 16, 0, 0],     // v1
  [44, 16, 1, 28, 0, 0],     // v2
  [70, 26, 1, 44, 0, 0],     // v3
  [100, 18, 2, 32, 0, 0],    // v4
  [134, 24, 2, 43, 0, 0],    // v5
  [172, 16, 4, 27, 0, 0],    // v6
  [196, 18, 4, 31, 0, 0],    // v7
  [242, 22, 2, 38, 2, 39],   // v8
  [292, 22, 3, 36, 2, 37],   // v9
  [346, 26, 4, 43, 1, 44],   // v10
  [404, 30, 1, 50, 4, 51],   // v11
  [466, 22, 6, 36, 2, 37],   // v12
  [532, 22, 8, 37, 1, 38],   // v13
  [581, 24, 4, 40, 5, 41],   // v14
  [655, 24, 5, 41, 5, 42],   // v15
  [733, 28, 7, 45, 3, 46],   // v16
  [815, 28, 10, 46, 1, 47],  // v17
  [901, 26, 9, 43, 4, 44],   // v18
  [991, 26, 3, 44, 11, 45],  // v19
  [1085, 26, 3, 41, 13, 42]  // v20
];

const ALIGNMENT_POSITIONS = [
  null,
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
  [6, 30, 54],
  [6, 32, 58],
  [6, 34, 62],
  [6, 26, 46, 66],
  [6, 26, 48, 70],
  [6, 26, 50, 74],
  [6, 30, 54, 78],
  [6, 30, 56, 82],
  [6, 30, 58, 86],
  [6, 34, 62, 90]
];

function getByteCapacityM(version) {
  const row = VERSION_M_TABLE[version];
  const dataCodewords = row[2] * row[3] + row[4] * row[5];
  const countBits = version < 10 ? 8 : 16;
  return Math.floor((dataCodewords * 8 - 4 - countBits) / 8);
}

function chooseVersion(byteLen) {
  for (let v = 1; v < VERSION_M_TABLE.length; v++) {
    if (byteLen <= getByteCapacityM(v)) return v;
  }
  throw new Error("Text ist zu lang für einen QR-Code (max. ~660 Zeichen).");
}

function encodeDataCodewords(bytes, version) {
  const row = VERSION_M_TABLE[version];
  const totalDataCw = row[2] * row[3] + row[4] * row[5];
  const bits = [];
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };

  // Mode indicator: Byte mode = 0100
  pushBits(0b0100, 4);
  pushBits(bytes.length, version < 10 ? 8 : 16);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);

  // Terminator (bis zu 4 Null-Bits)
  const capBits = totalDataCw * 8;
  const termLen = Math.min(4, capBits - bits.length);
  for (let i = 0; i < termLen; i++) bits.push(0);

  // Auf Byte-Grenze auffüllen
  while (bits.length % 8 !== 0) bits.push(0);

  const out = new Uint8Array(totalDataCw);
  const byteCount = bits.length / 8;
  for (let i = 0; i < byteCount; i++) {
    let b = 0;
    for (let j = 0; j < 8; j++) b = (b << 1) | bits[i * 8 + j];
    out[i] = b;
  }

  // Pad-Bytes (0xEC, 0x11)
  const pads = [0xec, 0x11];
  for (let i = byteCount, p = 0; i < totalDataCw; i++, p ^= 1) {
    out[i] = pads[p];
  }
  return out;
}

function interleaveBlocks(dataCw, version) {
  const [totalCw, ecPerBlock, g1Count, g1DataLen, g2Count, g2DataLen] = VERSION_M_TABLE[version];
  const blocks = [];
  let offset = 0;
  for (let i = 0; i < g1Count; i++) {
    const slice = dataCw.subarray(offset, offset + g1DataLen);
    blocks.push({ data: slice, ecc: rsComputeEcc(slice, ecPerBlock) });
    offset += g1DataLen;
  }
  for (let i = 0; i < g2Count; i++) {
    const slice = dataCw.subarray(offset, offset + g2DataLen);
    blocks.push({ data: slice, ecc: rsComputeEcc(slice, ecPerBlock) });
    offset += g2DataLen;
  }

  const out = new Uint8Array(totalCw);
  let pos = 0;
  const maxDataLen = Math.max(g1DataLen, g2DataLen);
  for (let i = 0; i < maxDataLen; i++) {
    for (const blk of blocks) {
      if (i < blk.data.length) out[pos++] = blk.data[i];
    }
  }
  for (let i = 0; i < ecPerBlock; i++) {
    for (const blk of blocks) {
      out[pos++] = blk.ecc[i];
    }
  }
  return out;
}

function computeFormatBitsM(maskPattern) {
  // ECC Level M = 00
  const data = (0b00 << 3) | (maskPattern & 7);
  let rem = data << 10;
  const poly = 0b10100110111;
  for (let i = 14; i >= 10; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 10);
  }
  return ((data << 10) | rem) ^ 0b101010000010010;
}

function computeVersionBits(version) {
  let rem = version << 12;
  const poly = 0b1111100100101;
  for (let i = 17; i >= 12; i--) {
    if ((rem >>> i) & 1) rem ^= poly << (i - 12);
  }
  return (version << 12) | rem;
}

function maskCondition(mask, r, c) {
  switch (mask) {
    case 0: return (r + c) % 2 === 0;
    case 1: return r % 2 === 0;
    case 2: return c % 3 === 0;
    case 3: return (r + c) % 3 === 0;
    case 4: return (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;
    case 5: return ((r * c) % 2 + (r * c) % 3) === 0;
    case 6: return (((r * c) % 2 + (r * c) % 3) % 2) === 0;
    case 7: return (((r + c) % 2 + (r * c) % 3) % 2) === 0;
    default: return false;
  }
}

function buildBaseMatrix(version) {
  const size = version * 4 + 17;
  const modules = Array.from({ length: size }, () => new Uint8Array(size));
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

  const setFunc = (r, c, val) => {
    if (r < 0 || r >= size || c < 0 || c >= size) return;
    modules[r][c] = val ? 1 : 0;
    isFunc[r][c] = 1;
  };

  // Finder patterns + separators
  const drawFinder = (top, left) => {
    for (let dy = -1; dy <= 7; dy++) {
      for (let dx = -1; dx <= 7; dx++) {
        const r = top + dy;
        const c = left + dx;
        if (r < 0 || r >= size || c < 0 || c >= size) continue;
        const dist = Math.max(Math.abs(dy - 3), Math.abs(dx - 3));
        const dark = dist !== 2 && dist !== 4;
        setFunc(r, c, dark ? 1 : 0);
      }
    }
  };
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Alignment patterns
  const align = ALIGNMENT_POSITIONS[version] || [];
  for (let i = 0; i < align.length; i++) {
    for (let j = 0; j < align.length; j++) {
      const cy = align[i];
      const cx = align[j];
      if ((i === 0 && j === 0) || (i === 0 && j === align.length - 1) || (i === align.length - 1 && j === 0)) {
        continue;
      }
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const dist = Math.max(Math.abs(dy), Math.abs(dx));
          setFunc(cy + dy, cx + dx, dist !== 1 ? 1 : 0);
        }
      }
    }
  }

  // Timing patterns
  for (let i = 8; i < size - 8; i++) {
    if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0 ? 1 : 0);
    if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0 ? 1 : 0);
  }

  // Dark module
  setFunc(size - 8, 8, 1);

  // Format info reservieren
  for (let i = 0; i < 9; i++) {
    if (i !== 6) {
      setFunc(8, i, 0);
      setFunc(i, 8, 0);
    }
  }
  for (let i = 0; i < 8; i++) {
    setFunc(8, size - 1 - i, 0);
    setFunc(size - 1 - i, 8, 0);
  }

  // Version info für v >= 7
  if (version >= 7) {
    const vBits = computeVersionBits(version);
    for (let i = 0; i < 18; i++) {
      const bit = (vBits >>> i) & 1;
      const a = Math.floor(i / 3);
      const b = size - 11 + (i % 3);
      setFunc(a, b, bit);
      setFunc(b, a, bit);
    }
  }

  return { size, modules, isFunc };
}

function drawFormatInfo(modules, size, maskPattern) {
  const bits = computeFormatBitsM(maskPattern);
  // Erste Kopie (oben links, ISO/IEC 18004 Fig. 25: bit 0 bei (0,8) bis bit 14 bei (8,0))
  for (let i = 0; i <= 5; i++) modules[i][8] = (bits >>> i) & 1;
  modules[7][8] = (bits >>> 6) & 1;
  modules[8][8] = (bits >>> 7) & 1;
  modules[8][7] = (bits >>> 8) & 1;
  for (let i = 9; i < 15; i++) modules[8][14 - i] = (bits >>> i) & 1;

  // Zweite Kopie (oben rechts bit 0..7 & unten links bit 8..14)
  for (let i = 0; i < 8; i++) modules[8][size - 1 - i] = (bits >>> i) & 1;
  for (let i = 8; i < 15; i++) modules[size - 15 + i][8] = (bits >>> i) & 1;
}

function placeCodewords(modules, isFunc, size, codewords) {
  let bitIdx = 0;
  const totalBits = codewords.length * 8;
  let upward = true;

  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step++) {
      const r = upward ? (size - 1 - step) : step;
      for (let colOff = 0; colOff < 2; colOff++) {
        const c = right - colOff;
        if (isFunc[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (codewords[bitIdx >>> 3] >>> (7 - (bitIdx & 7))) & 1;
          bitIdx++;
        }
        modules[r][c] = bit;
      }
    }
    upward = !upward;
  }
}

function evaluatePenalty(modules, size) {
  let score = 0;

  // Regel 1: 5+ gleiche Module in Folge
  for (let r = 0; r < size; r++) {
    let runColor = modules[r][0];
    let runLen = 1;
    for (let c = 1; c < size; c++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }
  for (let c = 0; c < size; c++) {
    let runColor = modules[0][c];
    let runLen = 1;
    for (let r = 1; r < size; r++) {
      if (modules[r][c] === runColor) {
        runLen++;
      } else {
        if (runLen >= 5) score += 3 + (runLen - 5);
        runColor = modules[r][c];
        runLen = 1;
      }
    }
    if (runLen >= 5) score += 3 + (runLen - 5);
  }

  // Regel 2: 2x2 Blöcke
  for (let r = 0; r < size - 1; r++) {
    for (let c = 0; c < size - 1; c++) {
      const v = modules[r][c];
      if (v === modules[r][c + 1] && v === modules[r + 1][c] && v === modules[r + 1][c + 1]) {
        score += 3;
      }
    }
  }

  // Regel 4: Verhältnis dunkel/hell
  let dark = 0;
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) dark += modules[r][c];
  }
  const pct = (dark * 100) / (size * size);
  const k = Math.floor(Math.abs(pct - 50) / 5);
  score += k * 10;

  return score;
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ""));
  if (bytes.length === 0) throw new Error("QR-Inhalt darf nicht leer sein.");
  const version = chooseVersion(bytes.length);
  const dataCw = encodeDataCodewords(bytes, version);
  const finalCw = interleaveBlocks(dataCw, version);

  const { size, modules: base, isFunc } = buildBaseMatrix(version);
  placeCodewords(base, isFunc, size, finalCw);

  let bestMask = 0;
  let bestScore = Infinity;
  let bestMatrix = null;

  for (let mask = 0; mask < 8; mask++) {
    const candidate = base.map((row) => new Uint8Array(row));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isFunc[r][c] && maskCondition(mask, r, c)) {
          candidate[r][c] ^= 1;
        }
      }
    }
    drawFormatInfo(candidate, size, mask);
    const penalty = evaluatePenalty(candidate, size);
    if (penalty < bestScore) {
      bestScore = penalty;
      bestMask = mask;
      bestMatrix = candidate;
    }
  }

  return { size, version, mask: bestMask, modules: bestMatrix };
}

export function renderQrSvg(text, { margin = 4, fg = "#090b0d", bg = "#ffffff" } = {}) {
  const { size, modules } = generateQrMatrix(text);
  const full = size + margin * 2;
  const parts = [];
  for (let r = 0; r < size; r++) {
    let runStart = -1;
    for (let c = 0; c <= size; c++) {
      const dark = c < size && modules[r][c] === 1;
      if (dark && runStart < 0) {
        runStart = c;
      } else if (!dark && runStart >= 0) {
        const len = c - runStart;
        parts.push(`M${runStart + margin},${r + margin}h${len}v1h-${len}z`);
        runStart = -1;
      }
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${full} ${full}" shape-rendering="crispEdges" class="w-full h-full block" role="img" aria-label="QR-Code">
    <rect width="${full}" height="${full}" fill="${bg}"/>
    <path d="${parts.join("")}" fill="${fg}"/>
  </svg>`;
}

export function renderQrToPngBlob(text, pixelSize = 512) {
  const { size, modules } = generateQrMatrix(text);
  const margin = 4;
  const full = size + margin * 2;
  const scale = Math.max(4, Math.floor(pixelSize / full));
  const canvasSize = full * scale;
  const canvas = document.createElement("canvas");
  canvas.width = canvasSize;
  canvas.height = canvasSize;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas nicht verfügbar");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvasSize, canvasSize);
  ctx.fillStyle = "#090b0d";
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (modules[r][c] === 1) {
        ctx.fillRect((c + margin) * scale, (r + margin) * scale, scale, scale);
      }
    }
  }

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("PNG-Export fehlgeschlagen"));
    }, "image/png");
  });
}

// =========================================================================
// SMART PAYLOAD BUILDER (WLAN & SEPA GIROCODE)
// =========================================================================
function escapeWifiValue(str) {
  return String(str || "").replace(/([\\;,:"])/g, "\\$1");
}

export function buildWifiQrPayload({ ssid = "", password = "", security = "WPA", hidden = false } = {}) {
  const cleanSsid = String(ssid || "").trim();
  if (!cleanSsid) throw new Error("Bitte WLAN-Name (SSID) angeben.");
  const sec = ["WPA", "WEP", "nopass"].includes(security) ? security : "WPA";
  const pwPart = sec === "nopass" ? "" : `P:${escapeWifiValue(password)};`;
  const hiddenPart = hidden ? "H:true;" : "";
  return `WIFI:T:${sec};S:${escapeWifiValue(cleanSsid)};${pwPart}${hiddenPart};`;
}

export function normalizeIban(raw) {
  return String(raw || "").replace(/\s+/g, "").toUpperCase();
}

export function looksLikeIban(raw) {
  const iban = normalizeIban(raw);
  return /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(iban);
}

export function buildSepaGiroCodePayload({ bic = "", recipient = "", iban = "", amount = "", reference = "" } = {}) {
  const cleanIban = normalizeIban(iban);
  if (!looksLikeIban(cleanIban)) {
    throw new Error("Ungültige IBAN (z. B. DE89 3704 0044 0532 0130 00).");
  }
  const cleanRecipient = String(recipient || "").trim().slice(0, 70);
  if (!cleanRecipient) {
    throw new Error("Bitte einen Empfänger-Namen für den GiroCode angeben.");
  }
  const cleanBic = String(bic || "").replace(/\s+/g, "").toUpperCase().slice(0, 11);
  let amountLine = "";
  const amtNum = Number(String(amount || "").replace(",", ".").trim());
  if (Number.isFinite(amtNum) && amtNum > 0) {
    amountLine = `EUR${amtNum.toFixed(2)}`;
  }
  const cleanRef = String(reference || "").trim().slice(0, 140);

  // EPC069-12 (SEPA GiroCode v002, UTF-8)
  return [
    "BCD",
    "002",
    "1",
    "SCT",
    cleanBic,
    cleanRecipient,
    cleanIban,
    amountLine,
    "",
    "",
    cleanRef
  ].join("\n");
}

export function detectFieldQrContext(entry, field) {
  const val = String(field?.value || "").trim();
  const label = String(field?.label || "").toLowerCase();
  const title = String(entry?.title || "").toLowerCase();
  const fields = Array.isArray(entry?.fields) ? entry.fields : [];

  const isIban = looksLikeIban(val) || /\biban\b/.test(label);
  const isWifi = /\b(wlan|wifi|wi-fi|ssid|router|fritzbox|gast-wlan)\b/.test(`${title} ${label}`);

  // Passende Nachbarfelder aus dem Eintrag vorausfüllen
  const findFieldVal = (re) => {
    const f = fields.find((x) => x.type !== "totp" && re.test(String(x.label || "").toLowerCase()) && String(x.value || "").trim());
    return f ? String(f.value).trim() : "";
  };

  const wifiSsid = findFieldVal(/\b(ssid|wlan|wifi|netzwerk|name)\b/) || (!field?.secret ? val : (entry?.title || ""));
  const wifiPassword = findFieldVal(/\b(passwort|password|key|schlüssel|psk|pw)\b/) || (field?.secret ? val : "");
  const iban = isIban ? normalizeIban(val) : normalizeIban(findFieldVal(/\biban\b/));
  const bic = findFieldVal(/\b(bic|swift)\b/);
  const recipient = findFieldVal(/\b(inhaber|empfänger|kontoinhaber|name)\b/) || entry?.title || "";

  let defaultMode = "raw";
  if (isIban) defaultMode = "sepa";
  else if (isWifi) defaultMode = "wifi";

  return {
    defaultMode,
    rawValue: val,
    wifi: { ssid: wifiSsid, password: wifiPassword, security: wifiPassword ? "WPA" : "nopass" },
    sepa: { iban, bic, recipient, amount: "", reference: "" }
  };
}
