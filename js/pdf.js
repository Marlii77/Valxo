// =========================================================================
// LOKALER MULTI-FOTO -> PDF 1.4 GENERATOR (Pure JS, Zero Dependencies)
// Bettet JPEG-Seiten direkt via /DCTDecode in eine standardkonforme PDF ein.
// =========================================================================

const asciiEnc = new TextEncoder();

function concatByteArrays(chunks) {
  let total = 0;
  for (const c of chunks) total += c.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const c of chunks) {
    out.set(c, off);
    off += c.length;
  }
  return out;
}

function loadImageFromFile(fileOrBlob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Bild konnte nicht geladen werden."));
    };
    img.src = url;
  });
}

function applyDocumentBwContrast(ctx, width, height) {
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  for (let i = 0; i < d.length; i += 4) {
    // Rec. 701 Luminanz + knackige Dokument-Kontrastkurve
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    let v = (lum - 128) * 1.55 + 142;
    if (v > 232) v = 255;
    else if (v < 24) v = 0;
    else v = Math.max(0, Math.min(255, Math.round(v)));
    d[i] = v;
    d[i + 1] = v;
    d[i + 2] = v;
  }
  ctx.putImageData(imgData, 0, 0);
}

/**
 * Konvertiert eine Bilddatei lokal per Canvas (inkl. Drehung & optionalem S/W-Dokumentfilter)
 * in JPEG-Bytes für die PDF-Einbettung.
 */
export async function imageFileToPdfPage(file, {
  rotation = 0,
  maxDim = 1800,
  quality = 0.82,
  bwDocument = false
} = {}) {
  const img = await loadImageFromFile(file);
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  if (!srcW || !srcH) throw new Error("Ungültige Bildgröße.");

  const rot = ((Number(rotation) || 0) % 360 + 360) % 360;
  const swap = rot === 90 || rot === 270;
  const rawW = swap ? srcH : srcW;
  const rawH = swap ? srcW : srcH;

  const scale = Math.min(1, maxDim / Math.max(rawW, rawH));
  const outW = Math.max(1, Math.round(rawW * scale));
  const outH = Math.max(1, Math.round(rawH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas-Kontext nicht verfügbar.");

  // Weißer Hintergrund (wichtig für transparente PNGs)
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, outW, outH);

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((rot * Math.PI) / 180);
  const drawW = swap ? outH : outW;
  const drawH = swap ? outW : outH;
  ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
  ctx.restore();

  if (bwDocument) {
    applyDocumentBwContrast(ctx, outW, outH);
  }

  const jpegBlob = await new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("JPEG-Kodierung fehlgeschlagen."))),
      "image/jpeg",
      quality
    );
  });

  const jpegBytes = new Uint8Array(await jpegBlob.arrayBuffer());
  return { jpegBytes, width: outW, height: outH };
}

/**
 * Erzeugt eine standardkonforme PDF 1.4 Datei aus einem Array von JPEG-Seiten:
 * pages: [{ jpegBytes: Uint8Array, width: number, height: number }]
 */
export function buildPdfBytesFromJpegPages(pages) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error("Mindestens eine Seite für die PDF benötigt.");
  }

  // Objekt-Layout:
  // 1 = Catalog
  // 2 = Pages
  // Pro Seite i (0..n-1):
  //   pageObj = 3 + i * 3
  //   imgObj  = 4 + i * 3
  //   contObj = 5 + i * 3
  const chunks = [];
  const offsets = [0]; // Index 0 = freies Objekt
  let byteLen = 0;

  const pushBytes = (u8) => {
    chunks.push(u8);
    byteLen += u8.length;
  };
  const pushStr = (s) => pushBytes(asciiEnc.encode(s));

  // Header + Binärkommentar
  pushBytes(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const pageRefs = pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ");

  // Obj 1: Catalog
  offsets.push(byteLen);
  pushStr("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // Obj 2: Pages
  offsets.push(byteLen);
  pushStr(`2 0 obj\n<< /Type /Pages /Kids [ ${pageRefs} ] /Count ${pages.length} >>\nendobj\n`);

  // A4 in PDF Points (72 DPI): 595.28 x 841.89
  const A4_SHORT = 595.28;
  const A4_LONG = 841.89;
  const MARGIN = 18; // ~6.3 mm sauberer Rand

  pages.forEach((page, i) => {
    const pageObjId = 3 + i * 3;
    const imgObjId = 4 + i * 3;
    const contObjId = 5 + i * 3;
    const imgName = `/Im${i + 1}`;

    const isLandscape = page.width > page.height;
    const pageW = isLandscape ? A4_LONG : A4_SHORT;
    const pageH = isLandscape ? A4_SHORT : A4_LONG;

    const maxDrawW = pageW - MARGIN * 2;
    const maxDrawH = pageH - MARGIN * 2;
    const ratio = Math.min(maxDrawW / page.width, maxDrawH / page.height);
    const drawW = page.width * ratio;
    const drawH = page.height * ratio;
    const posX = (pageW - drawW) / 2;
    const posY = (pageH - drawH) / 2;

    // Page Object
    offsets.push(byteLen);
    pushStr(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [ 0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)} ] ` +
      `/Resources << /XObject << ${imgName} ${imgObjId} 0 R >> >> /Contents ${contObjId} 0 R >>\nendobj\n`
    );

    // Image XObject (DCTDecode = natives JPEG)
    offsets.push(byteLen);
    pushStr(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} ` +
      `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpegBytes.length} >>\nstream\n`
    );
    pushBytes(page.jpegBytes);
    pushStr("\nendstream\nendobj\n");

    // Page Content Stream
    const contentStr = `q\n${drawW.toFixed(2)} 0 0 ${drawH.toFixed(2)} ${posX.toFixed(2)} ${posY.toFixed(2)} cm\n${imgName} Do\nQ\n`;
    const contentBytes = asciiEnc.encode(contentStr);
    offsets.push(byteLen);
    pushStr(`${contObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushStr("endstream\nendobj\n");
  });

  // Cross-reference table
  const xrefOffset = byteLen;
  const totalObjects = offsets.length;
  pushStr(`xref\n0 ${totalObjects}\n`);
  pushStr("0000000000 65535 f \n");
  for (let id = 1; id < totalObjects; id++) {
    pushStr(`${String(offsets[id]).padStart(10, "0")} 00000 n \n`);
  }

  pushStr(`trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);

  return concatByteArrays(chunks);
}

/**
 * High-Level-Helfer: Erstellt aus einer Liste von Seiten-Einträgen eine fertige PDF-File.
 * pageEntries: [{ file: File, rotation: 0|90|180|270 }]
 */
export async function createPdfFileFromImages(pageEntries, {
  filename = "Valxo-Scan.pdf",
  bwDocument = false,
  quality = 0.8,
  maxDim = 1800,
  onProgress = null
} = {}) {
  const safeName = String(filename || "Valxo-Scan.pdf").trim().replace(/[\\/:*?"<>|]+/g, "-");
  const finalName = safeName.toLowerCase().endsWith(".pdf") ? safeName : `${safeName}.pdf`;

  const renderedPages = [];
  for (let i = 0; i < pageEntries.length; i++) {
    const entry = pageEntries[i];
    if (onProgress) onProgress(i + 1, pageEntries.length);
    const page = await imageFileToPdfPage(entry.file, {
      rotation: entry.rotation || 0,
      maxDim,
      quality,
      bwDocument
    });
    renderedPages.push(page);
  }

  const pdfBytes = buildPdfBytesFromJpegPages(renderedPages);
  return new File([pdfBytes], finalName, { type: "application/pdf", lastModified: Date.now() });
}
