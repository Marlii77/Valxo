// =========================================================================
// MEDIEN-HELFER: FOTO-KOMPRIMIERUNG, DOKUMENT-SCAN & AUDIO-SPRACHNOTIZEN
// 100 % clientseitig, iOS Safari & Desktop kompatibel
// =========================================================================

export const PHOTO_COMPRESSION_PRESETS = [
  { id: "original", label: "Original", desc: "Unverändert in voller Auflösung" },
  { id: "optimized", label: "Optimiert (~400 KB)", desc: "Spart Speicherplatz (max. 1600px)" },
  { id: "document", label: "Dokument S/W", desc: "Hoher Kontrast für Ausweise & Briefe" }
];

function loadImageEl(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Bild konnte nicht gelesen werden."));
    };
    img.src = url;
  });
}

function isCompressibleImage(file) {
  if (!file) return false;
  const type = String(file.type || "").toLowerCase();
  const name = String(file.name || "").toLowerCase();
  if (type === "image/gif" || type === "image/svg+xml" || name.endsWith(".gif") || name.endsWith(".svg")) {
    return false;
  }
  return type.startsWith("image/") || /\.(jpe?g|png|webp|bmp)$/.test(name);
}

function replaceExtWithJpg(filename) {
  const base = String(filename || "foto").replace(/\.[^/.]+$/, "");
  return `${base || "foto"}.jpg`;
}

function applyBwScanFilter(ctx, w, h) {
  const imgData = ctx.getImageData(0, 0, w, h);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    let v = (lum - 128) * 1.6 + 144;
    if (v > 234) v = 255;
    else if (v < 24) v = 0;
    else v = Math.max(0, Math.min(255, Math.round(v)));
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);
}

function canvasToJpegBlob(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Komprimierung fehlgeschlagen."))),
      "image/jpeg",
      quality
    );
  });
}

/**
 * Komprimiert oder optimiert ein Bild lokal im Browser vor der Verschlüsselung.
 * preset: "original" | "optimized" | "document"
 */
export async function processImageFile(file, preset = "original") {
  if (!file || preset === "original" || !isCompressibleImage(file)) {
    return { file, originalSize: file?.size || 0, compressedSize: file?.size || 0, changed: false };
  }

  try {
    const img = await loadImageEl(file);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return { file, originalSize: file.size, compressedSize: file.size, changed: false };
    }

    const isDoc = preset === "document";
    const maxDim = isDoc ? 1800 : 1600;
    const scale = Math.min(1, maxDim / Math.max(srcW, srcH));
    const outW = Math.max(1, Math.round(srcW * scale));
    const outH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = outW;
    canvas.height = outH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { file, originalSize: file.size, compressedSize: file.size, changed: false };

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outW, outH);
    ctx.drawImage(img, 0, 0, outW, outH);

    if (isDoc) {
      applyBwScanFilter(ctx, outW, outH);
    }

    let quality = isDoc ? 0.72 : 0.76;
    let blob = await canvasToJpegBlob(canvas, quality);

    // Zielbereich ~400 KB für "optimized" (sanfte zweite Stufe bei sehr detailreichen Fotos)
    const targetBytes = isDoc ? 450 * 1024 : 420 * 1024;
    if (blob.size > targetBytes) {
      const lower = await canvasToJpegBlob(canvas, isDoc ? 0.56 : 0.6);
      if (lower.size < blob.size) blob = lower;
    }

    // Bei "optimized" Original behalten, falls es ohnehin schon kleiner war
    if (!isDoc && blob.size >= file.size) {
      return { file, originalSize: file.size, compressedSize: file.size, changed: false };
    }

    const outName = replaceExtWithJpg(file.name);
    const outFile = new File([blob], outName, { type: "image/jpeg", lastModified: Date.now() });
    return {
      file: outFile,
      originalSize: file.size,
      compressedSize: outFile.size,
      changed: true
    };
  } catch {
    return { file, originalSize: file.size, compressedSize: file.size, changed: false };
  }
}

// =========================================================================
// AUDIO-SPRACHNOTIZEN (MediaRecorder mit iOS Safari mp4 & Desktop opus)
// =========================================================================
export function isAudioRecordingSupported() {
  return Boolean(
    typeof window !== "undefined" &&
    navigator.mediaDevices &&
    typeof navigator.mediaDevices.getUserMedia === "function" &&
    typeof window.MediaRecorder === "function"
  );
}

export function pickSupportedAudioMime() {
  if (typeof window === "undefined" || typeof window.MediaRecorder !== "function") {
    return { mimeType: "", ext: "m4a", label: "Audio" };
  }
  const candidates = [
    { mimeType: "audio/webm;codecs=opus", ext: "webm", label: "Opus WebM" },
    { mimeType: "audio/webm", ext: "webm", label: "WebM Audio" },
    { mimeType: "audio/mp4;codecs=mp4a.40.2", ext: "m4a", label: "AAC M4A" },
    { mimeType: "audio/mp4", ext: "m4a", label: "M4A Audio" },
    { mimeType: "audio/ogg;codecs=opus", ext: "ogg", label: "Opus OGG" }
  ];
  for (const cand of candidates) {
    try {
      if (typeof MediaRecorder.isTypeSupported === "function" && MediaRecorder.isTypeSupported(cand.mimeType)) {
        return cand;
      }
    } catch {}
  }
  return { mimeType: "", ext: "m4a", label: "Standard-Audio" };
}

export function createVoiceRecorder() {
  let stream = null;
  let recorder = null;
  let chunks = [];
  let chosen = pickSupportedAudioMime();

  const cleanupStream = () => {
    if (stream) {
      try {
        stream.getTracks().forEach((t) => t.stop());
      } catch {}
      stream = null;
    }
    recorder = null;
  };

  return {
    getFormatInfo() {
      return chosen;
    },

    async start() {
      if (!isAudioRecordingSupported()) {
        throw new Error("Sprachaufnahme wird in diesem Browser nicht unterstützt.");
      }
      cleanupStream();
      chunks = [];
      chosen = pickSupportedAudioMime();

      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const opts = chosen.mimeType ? { mimeType: chosen.mimeType } : undefined;
      recorder = opts ? new MediaRecorder(stream, opts) : new MediaRecorder(stream);

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunks.push(ev.data);
      };

      recorder.start(250);
      return chosen;
    },

    stop() {
      return new Promise((resolve, reject) => {
        if (!recorder || recorder.state === "inactive") {
          cleanupStream();
          reject(new Error("Keine aktive Aufnahme."));
          return;
        }
        const rec = recorder;
        const mimeFallback = rec.mimeType || chosen.mimeType || "audio/mp4";
        rec.onstop = () => {
          const blob = new Blob(chunks, { type: mimeFallback });
          chunks = [];
          cleanupStream();
          const actualMime = (blob.type || mimeFallback).toLowerCase();
          const ext = actualMime.includes("webm") ? "webm" : (actualMime.includes("ogg") ? "ogg" : "m4a");
          resolve({ blob, mimeType: actualMime, ext });
        };
        rec.onerror = (ev) => {
          chunks = [];
          cleanupStream();
          reject(ev?.error || new Error("Aufnahme fehlgeschlagen."));
        };
        try {
          rec.stop();
        } catch (err) {
          chunks = [];
          cleanupStream();
          reject(err);
        }
      });
    },

    cancel() {
      if (recorder && recorder.state !== "inactive") {
        try {
          recorder.ondataavailable = null;
          recorder.onstop = null;
          recorder.stop();
        } catch {}
      }
      chunks = [];
      cleanupStream();
    }
  };
}

// =========================================================================
// REICHHALTIGE DATEI-VORSCHAUEN (Bilder, Videos, PDF Seite 1, Audio-Waveform, Text)
// 100 % clientseitig im Browser (Zero-Knowledge)
// =========================================================================
let pdfJsPromise = null;

async function loadPdfJsOptional() {
  if (pdfJsPromise) return pdfJsPromise;
  pdfJsPromise = (async () => {
    try {
      const mod = await import("https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.min.mjs");
      if (mod?.GlobalWorkerOptions) {
        mod.GlobalWorkerOptions.workerSrc = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4.4.168/build/pdf.worker.min.mjs";
      }
      return mod;
    } catch {
      return null;
    }
  })();
  return pdfJsPromise;
}

function drawPreviewToDataUrl(source, srcW, srcH, maxW = 320, maxH = 220, maxChars = 24000, mode = "cover") {
  if (!srcW || !srcH) return null;
  let dstW = maxW;
  let dstH = maxH;
  if (mode === "contain") {
    const scale = Math.min(maxW / srcW, maxH / srcH, 1);
    dstW = Math.max(48, Math.round(srcW * scale));
    dstH = Math.max(48, Math.round(srcH * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = dstW;
  canvas.height = dstH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = mode === "contain" ? "#ffffff" : "#0e1216";
  ctx.fillRect(0, 0, dstW, dstH);

  if (mode === "contain") {
    ctx.drawImage(source, 0, 0, dstW, dstH);
  } else {
    const srcAspect = srcW / srcH;
    const dstAspect = dstW / dstH;
    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;
    if (srcAspect > dstAspect) {
      sw = srcH * dstAspect;
      sx = (srcW - sw) / 2;
    } else {
      sh = srcW / dstAspect;
      sy = (srcH - sh) / 2;
    }
    ctx.drawImage(source, sx, sy, sw, sh, 0, 0, dstW, dstH);
  }

  const tryEncode = (type, q) => {
    try {
      const s = canvas.toDataURL(type, q);
      return s.startsWith(`data:${type}`) ? s : "";
    } catch {
      return "";
    }
  };

  for (const q of [0.74, 0.58, 0.44]) {
    const webp = tryEncode("image/webp", q);
    if (webp && webp.length <= maxChars) return webp;
    const jpg = tryEncode("image/jpeg", q);
    if (jpg && jpg.length <= maxChars) return jpg;
  }
  return null;
}

/**
 * Offline-Extraktor für eingebettete JPEG-Seiten (/DCTDecode) in PDFs (z. B. Valxo-Scans).
 */
export function extractFirstJpegFromPdfBytes(bytes) {
  if (!bytes || bytes.length < 64) return null;
  const limit = Math.min(bytes.length - 4, 4 * 1024 * 1024);
  for (let i = 0; i < limit; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      for (let j = i + 32; j < Math.min(bytes.length - 1, i + 4 * 1024 * 1024); j++) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          const slice = bytes.subarray(i, j + 2);
          if (slice.length >= 1024) {
            return new Blob([slice], { type: "image/jpeg" });
          }
          break;
        }
      }
    }
  }
  return null;
}

export async function generatePdfThumbnailDataUrl(pdfBlob) {
  if (!pdfBlob) return null;
  try {
    const buf = await pdfBlob.arrayBuffer();
    const u8 = new Uint8Array(buf);

    // 1. Schnellster 100%-Offline-Pfad: Eingebettete Scan-JPEG-Seite extrahieren
    const embeddedJpeg = extractFirstJpegFromPdfBytes(u8);
    if (embeddedJpeg) {
      try {
        const img = await loadImageEl(embeddedJpeg);
        const out = drawPreviewToDataUrl(img, img.naturalWidth || img.width, img.naturalHeight || img.height, 260, 320, 22000, "contain");
        if (out) return out;
      } catch {}
    }

    // 2. Vollständiges PDF-Rendering Seite 1 lokal im Browser via pdf.js (wenn verfügbar)
    const pdfjs = await loadPdfJsOptional();
    if (!pdfjs?.getDocument) return null;
    const task = pdfjs.getDocument({ data: u8, disableFontFace: true, isEvalSupported: false });
    const pdfDoc = await task.promise;
    const page = await pdfDoc.getPage(1);
    const baseVp = page.getViewport({ scale: 1 });
    const scale = Math.min(1.5, 280 / Math.max(1, baseVp.width));
    const vp = page.getViewport({ scale });

    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(vp.width));
    canvas.height = Math.max(1, Math.round(vp.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({ canvasContext: ctx, viewport: vp }).promise;
    try { await pdfDoc.destroy(); } catch {}
    return drawPreviewToDataUrl(canvas, canvas.width, canvas.height, 260, 320, 22000, "contain");
  } catch {
    return null;
  }
}

export async function generateAudioWaveformBars(audioBlob, barCount = 24) {
  if (!audioBlob || audioBlob.size > 12 * 1024 * 1024) return null;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  let ctx = null;
  try {
    const arr = await audioBlob.arrayBuffer();
    ctx = new AudioCtx();
    const decoded = await ctx.decodeAudioData(arr.slice(0));
    const chData = decoded.getChannelData(0);
    if (!chData || chData.length === 0) return null;
    const step = Math.max(1, Math.floor(chData.length / barCount));
    const peaks = [];
    let maxPeak = 0.01;
    for (let i = 0; i < barCount; i++) {
      let sum = 0;
      const start = i * step;
      const end = Math.min(chData.length, start + step);
      const stride = Math.max(1, Math.floor((end - start) / 120));
      let count = 0;
      for (let j = start; j < end; j += stride) {
        sum += Math.abs(chData[j]);
        count++;
      }
      const avg = count > 0 ? sum / count : 0;
      peaks.push(avg);
      if (avg > maxPeak) maxPeak = avg;
    }
    return peaks.map((p) => Math.max(14, Math.min(100, Math.round((p / maxPeak) * 100))));
  } catch {
    return null;
  } finally {
    if (ctx) {
      try { await ctx.close(); } catch {}
    }
  }
}

export async function extractTextPreviewSnippet(blob, maxChars = 220) {
  if (!blob || blob.size > 2 * 1024 * 1024) return null;
  try {
    const raw = await blob.slice(0, 4096).text();
    const cleaned = raw
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l, idx) => idx < 6 && l.trim().length > 0)
      .join("\n")
      .slice(0, maxChars);
    return cleaned || null;
  } catch {
    return null;
  }
}

export async function generateRichAttachmentPreview(fileOrBlob, mimeInput = "", nameInput = "") {
  const mime = String(mimeInput || fileOrBlob?.type || "").toLowerCase();
  const name = String(nameInput || fileOrBlob?.name || "").toLowerCase();

  if (mime === "application/pdf" || name.endsWith(".pdf")) {
    const thumb = await generatePdfThumbnailDataUrl(fileOrBlob);
    return thumb ? { thumb } : null;
  }

  if (mime.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|opus|weba|aac|flac)$/.test(name)) {
    const waveform = await generateAudioWaveformBars(fileOrBlob, 24);
    return waveform ? { waveform } : null;
  }

  if (mime.startsWith("text/") || /\.(txt|md|log|csv|json|xml|html|css|js)$/.test(name)) {
    const textPreview = await extractTextPreviewSnippet(fileOrBlob);
    return textPreview ? { textPreview } : null;
  }

  return null;
}
