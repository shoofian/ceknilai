/**
 * Generator PDF 1.4 murni tanpa dependensi eksternal untuk mengekspor elemen
 * HTMLCanvasElement (hasil html2canvas) menjadi dokumen PDF A4 multi-halaman.
 */

const A4_WIDTH_PT = 595.28;
const A4_HEIGHT_PT = 841.89;
const DEFAULT_MARGIN_PT = 24;
const MIN_PAGE_SLICE_PX = 40;
const MIN_BLOCK_GAP_PX = 4;

const asciiEncoder = new TextEncoder();

/**
 * Mengonversi warna hex (#RGB atau #RRGGBB) menjadi triplet RGB ternormalisasi [0..1]
 * dalam format string 4 desimal untuk operator `rg` pada content stream PDF.
 * @param {string} hex
 * @returns {[string, string, string]}
 */
export function parseHexColorToPdfRgb(hex) {
  const raw = typeof hex === "string" ? hex.trim().replace(/^#/, "") : "";
  let normalized = raw;
  if (/^[0-9a-fA-F]{3}$/.test(raw)) {
    normalized = raw
      .split("")
      .map((ch) => ch + ch)
      .join("");
  }
  if (!/^[0-9a-fA-F]{6}$/.test(normalized)) {
    return ["1.0000", "1.0000", "1.0000"];
  }
  const r = parseInt(normalized.slice(0, 2), 16) / 255;
  const g = parseInt(normalized.slice(2, 4), 16) / 255;
  const b = parseInt(normalized.slice(4, 6), 16) / 255;
  return [r.toFixed(4), g.toFixed(4), b.toFixed(4)];
}

/**
 * Mengonversi string base64 (atau data URL JPEG) menjadi Uint8Array biner.
 * @param {string} base64
 * @returns {Uint8Array}
 */
export function base64ToUint8Array(base64) {
  if (typeof base64 !== "string" || base64.length === 0) {
    return new Uint8Array(0);
  }
  const clean = base64.includes(",") ? base64.split(",")[1] : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Menghitung potongan halaman vertikal `{ y, height }` agar blok konten/kartu
 * tidak terpotong di tengah batas halaman selama tingginya muat dalam satu halaman.
 * @param {number} canvasHeight
 * @param {number} maxSliceHeight
 * @param {Array<{ top: number, bottom: number }>} [blocks]
 * @returns {Array<{ y: number, height: number }>}
 */
export function computeSmartPageSlices(canvasHeight, maxSliceHeight, blocks = []) {
  const totalHeight = Math.floor(canvasHeight);
  const maxStep = Math.floor(maxSliceHeight);
  if (!(totalHeight > 0) || !(maxStep > 0)) {
    return [];
  }

  const validBlocks = Array.isArray(blocks)
    ? blocks
        .filter(
          (b) =>
            b &&
            Number.isFinite(b.top) &&
            Number.isFinite(b.bottom) &&
            b.bottom > b.top
        )
        .map((b) => ({ top: b.top, bottom: b.bottom }))
        .sort((a, b) => a.top - b.top || a.bottom - b.bottom)
    : [];

  const slices = [];
  let cursor = 0;

  while (cursor < totalHeight) {
    if (cursor + maxStep >= totalHeight) {
      slices.push({ y: cursor, height: totalHeight - cursor });
      break;
    }

    const idealEnd = cursor + maxStep;
    const straddling = validBlocks.find(
      (block) => block.top < idealEnd && block.bottom > idealEnd
    );

    let cutY = idealEnd;
    if (straddling && straddling.bottom - straddling.top <= maxStep) {
      let prevBottom = null;
      for (const block of validBlocks) {
        if (block.bottom <= straddling.top && (prevBottom === null || block.bottom > prevBottom)) {
          prevBottom = block.bottom;
        }
      }

      const gap = prevBottom !== null ? straddling.top - prevBottom : 0;
      const candidateCut =
        gap >= MIN_BLOCK_GAP_PX
          ? Math.floor((prevBottom + straddling.top) / 2)
          : Math.floor(straddling.top);

      if (candidateCut > cursor + MIN_PAGE_SLICE_PX) {
        cutY = candidateCut;
      }
    }

    const nextCursor = Math.max(cursor + 1, Math.min(totalHeight, Math.floor(cutY)));
    slices.push({ y: cursor, height: nextCursor - cursor });
    cursor = nextCursor;
  }

  return slices;
}

/**
 * Merakit dokumen PDF 1.4 valid dalam Uint8Array dari kumpulan gambar JPEG per halaman.
 * @param {Array<{
 *   jpegBytes: Uint8Array,
 *   widthPx: number,
 *   heightPx: number,
 *   drawWidthPt: number,
 *   drawHeightPt: number
 * }>} pages
 * @param {{
 *   pageWidthPt?: number,
 *   pageHeightPt?: number,
 *   marginPt?: number,
 *   backgroundColor?: string
 * }} [options]
 * @returns {Uint8Array}
 */
export function buildPdfFromJpegPages(pages, options = {}) {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new Error("Minimal satu halaman diperlukan untuk membuat PDF.");
  }

  const pageWidthPt = Number.isFinite(options.pageWidthPt) ? options.pageWidthPt : A4_WIDTH_PT;
  const pageHeightPt = Number.isFinite(options.pageHeightPt) ? options.pageHeightPt : A4_HEIGHT_PT;
  const marginPt = Number.isFinite(options.marginPt) ? options.marginPt : DEFAULT_MARGIN_PT;
  const [bgR, bgG, bgB] = parseHexColorToPdfRgb(options.backgroundColor || "#ffffff");

  const chunks = [];
  let byteOffset = 0;

  const pushBytes = (uint8) => {
    chunks.push(uint8);
    byteOffset += uint8.length;
  };

  const pushAscii = (str) => {
    pushBytes(asciiEncoder.encode(str));
  };

  // Header PDF 1.4 + komentar biner 4 byte sesuai spesifikasi PDF
  pushAscii("%PDF-1.4\n");
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  const totalObjects = 2 + pages.length * 3;
  const offsets = new Array(totalObjects + 1).fill(0);
  const pageObjIds = pages.map((_, idx) => 3 + idx * 3);

  // 1: Catalog
  offsets[1] = byteOffset;
  pushAscii("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

  // 2: Pages
  offsets[2] = byteOffset;
  const kidsRef = pageObjIds.map((id) => `${id} 0 R`).join(" ");
  pushAscii(`2 0 obj\n<< /Type /Pages /Kids [${kidsRef}] /Count ${pages.length} >>\nendobj\n`);

  const pageWStr = pageWidthPt.toFixed(2);
  const pageHStr = pageHeightPt.toFixed(2);

  pages.forEach((page, idx) => {
    const pageObjId = 3 + idx * 3;
    const imgObjId = pageObjId + 1;
    const contentObjId = pageObjId + 2;

    const widthPx = Math.max(1, Math.round(page.widthPx));
    const heightPx = Math.max(1, Math.round(page.heightPx));
    const jpegBytes =
      page.jpegBytes instanceof Uint8Array ? page.jpegBytes : new Uint8Array(page.jpegBytes || []);

    // Page object
    offsets[pageObjId] = byteOffset;
    pushAscii(
      `${pageObjId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWStr} ${pageHStr}] /Resources << /XObject << /Im0 ${imgObjId} 0 R >> >> /Contents ${contentObjId} 0 R >>\nendobj\n`
    );

    // JPEG Image XObject
    offsets[imgObjId] = byteOffset;
    pushAscii(
      `${imgObjId} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${widthPx} /Height ${heightPx} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpegBytes.length} >>\nstream\n`
    );
    pushBytes(jpegBytes);
    pushAscii("\nendstream\nendobj\n");

    // Page Content Stream (latar belakang + posisi gambar rata atas & tengah horizontal)
    const xPt = (pageWidthPt - page.drawWidthPt) / 2;
    const yPt = pageHeightPt - marginPt - page.drawHeightPt;
    const contentStream = [
      `q ${bgR} ${bgG} ${bgB} rg 0 0 ${pageWStr} ${pageHStr} re f Q`,
      `q ${page.drawWidthPt.toFixed(2)} 0 0 ${page.drawHeightPt.toFixed(2)} ${xPt.toFixed(2)} ${yPt.toFixed(2)} cm /Im0 Do Q`,
      "",
    ].join("\n");
    const contentBytes = asciiEncoder.encode(contentStream);

    offsets[contentObjId] = byteOffset;
    pushAscii(`${contentObjId} 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`);
    pushBytes(contentBytes);
    pushAscii("\nendstream\nendobj\n");
  });

  // Cross-reference table (tiap baris wajib tepat 20 byte)
  const xrefOffset = byteOffset;
  pushAscii(`xref\n0 ${totalObjects + 1}\n`);
  pushAscii("0000000000 65535 f \n");
  for (let objId = 1; objId <= totalObjects; objId += 1) {
    pushAscii(`${String(offsets[objId]).padStart(10, "0")} 00000 n \n`);
  }

  // Trailer & EOF
  pushAscii(
    `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`
  );

  const output = new Uint8Array(byteOffset);
  let cursor = 0;
  for (const chunk of chunks) {
    output.set(chunk, cursor);
    cursor += chunk.length;
  }
  return output;
}

/**
 * Mengiris HTMLCanvasElement menjadi halaman-halaman PDF A4 dan memicu unduhan di browser.
 * @param {HTMLCanvasElement} canvas
 * @param {string} filename
 * @param {{
 *   backgroundColor?: string,
 *   marginPt?: number,
 *   quality?: number,
 *   blocks?: Array<{ top: number, bottom: number }>
 * }} [options]
 */
export function downloadCanvasAsPdf(canvas, filename, options = {}) {
  if (!canvas || !(canvas.width > 0) || !(canvas.height > 0)) {
    throw new Error("Canvas laporan kosong atau tidak valid.");
  }

  const pageWidthPt = A4_WIDTH_PT;
  const pageHeightPt = A4_HEIGHT_PT;
  const marginPt = Number.isFinite(options.marginPt) ? options.marginPt : DEFAULT_MARGIN_PT;
  const backgroundColor = options.backgroundColor || "#ffffff";
  const quality = Number.isFinite(options.quality) ? options.quality : 0.92;

  const contentWidthPt = pageWidthPt - marginPt * 2;
  const contentHeightPt = pageHeightPt - marginPt * 2;
  const ptPerPx = contentWidthPt / canvas.width;
  const maxSliceHeightPx = Math.max(1, Math.floor(contentHeightPt / ptPerPx));

  const slices = computeSmartPageSlices(canvas.height, maxSliceHeightPx, options.blocks || []);
  if (slices.length === 0) {
    throw new Error("Gagal menghitung potongan halaman PDF.");
  }

  const pages = slices.map((slice) => {
    const sliceCanvas = document.createElement("canvas");
    sliceCanvas.width = canvas.width;
    sliceCanvas.height = slice.height;

    try {
      const ctx = sliceCanvas.getContext("2d");
      if (!ctx) {
        throw new Error("Context 2D canvas tidak tersedia.");
      }

      // Isi latar penuh karena JPEG tidak mendukung transparansi alpha
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, sliceCanvas.width, sliceCanvas.height);
      ctx.drawImage(
        canvas,
        0,
        slice.y,
        canvas.width,
        slice.height,
        0,
        0,
        canvas.width,
        slice.height
      );

      const jpegDataUrl = sliceCanvas.toDataURL("image/jpeg", quality);
      const jpegBytes = base64ToUint8Array(jpegDataUrl);

      let drawWidthPt = contentWidthPt;
      let drawHeightPt = slice.height * ptPerPx;
      if (drawHeightPt > contentHeightPt) {
        const shrinkRatio = contentHeightPt / drawHeightPt;
        drawWidthPt *= shrinkRatio;
        drawHeightPt = contentHeightPt;
      }

      return {
        jpegBytes,
        widthPx: sliceCanvas.width,
        heightPx: sliceCanvas.height,
        drawWidthPt,
        drawHeightPt,
      };
    } finally {
      sliceCanvas.width = 0;
      sliceCanvas.height = 0;
    }
  });

  const pdfBytes = buildPdfFromJpegPages(pages, {
    pageWidthPt,
    pageHeightPt,
    marginPt,
    backgroundColor,
  });

  const blob = new Blob([pdfBytes], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".pdf") ? filename : `${filename}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
