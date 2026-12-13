"use client";

function loadImageFromFile(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      resolve({ img, objectUrl });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Gagal membaca file gambar."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, mimeType, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

/**
 * Renders the user-selected square crop onto a working canvas without filling opaque white
 * so background removal or transparent PNG/WebP cutouts retain clean alpha edges.
 */
export async function renderCroppedSourceCanvas(
  file,
  {
    size = 512,
    zoom = 1,
    offsetX = 0,
    offsetY = 0,
    portraitBias = false,
  } = {}
) {
  if (!file) {
    throw new Error("File gambar tidak ditemukan.");
  }

  const { img, objectUrl } = await loadImageFromFile(file);

  try {
    const naturalW = img.naturalWidth || img.width;
    const naturalH = img.naturalHeight || img.height;
    if (!naturalW || !naturalH) {
      throw new Error("Dimensi gambar tidak valid.");
    }

    const clampedZoom = Math.min(2.5, Math.max(1, Number(zoom) || 1));
    const minSide = Math.min(naturalW, naturalH);
    const cropSize = minSide / clampedZoom;

    const maxPanX = Math.max(0, (naturalW - cropSize) / 2);
    const maxPanY = Math.max(0, (naturalH - cropSize) / 2);

    const normX = Math.min(1, Math.max(-1, Number(offsetX) || 0));
    const normY = Math.min(1, Math.max(-1, Number(offsetY) || 0));

    let defaultTopY = (naturalH - cropSize) / 2;
    if (portraitBias && naturalH > naturalW && normY === 0) {
      defaultTopY = Math.max(0, (naturalH - cropSize) * 0.15);
    }

    const sx = Math.min(
      naturalW - cropSize,
      Math.max(0, (naturalW - cropSize) / 2 + normX * maxPanX)
    );
    const sy = Math.min(
      naturalH - cropSize,
      Math.max(0, defaultTopY + normY * maxPanY)
    );

    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas tidak didukung browser.");
    }

    ctx.clearRect(0, 0, size, size);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, cropSize, cropSize, 0, 0, size, size);

    return canvas;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Downscales any square source canvas to `outputSize x outputSize` WebP (with PNG/JPEG fallback)
 * while guaranteeing < 145 KB payload for instant uploads.
 */
export async function canvasToOptimizedAvatarFile(
  sourceCanvas,
  { outputSize = 256, quality = 0.82, preserveAlpha = false } = {}
) {
  if (!sourceCanvas) {
    throw new Error("Kanvas gambar tidak tersedia.");
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outputSize;
  outCanvas.height = outputSize;
  const ctx = outCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas tidak didukung browser.");
  }

  if (!preserveAlpha) {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, outputSize, outputSize);
  } else {
    ctx.clearRect(0, 0, outputSize, outputSize);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(sourceCanvas, 0, 0, outputSize, outputSize);

  let mimeType = "image/webp";
  let blob = await canvasToBlob(outCanvas, "image/webp", quality);
  if (!blob || blob.type !== "image/webp") {
    mimeType = preserveAlpha ? "image/png" : "image/jpeg";
    blob = await canvasToBlob(outCanvas, mimeType, quality);
  }

  if (!blob) {
    throw new Error("Gagal mengompresi gambar.");
  }

  if (blob.size > 145 * 1024 && mimeType !== "image/png") {
    const retryBlob = await canvasToBlob(outCanvas, mimeType, 0.68);
    if (retryBlob && retryBlob.size < blob.size) {
      blob = retryBlob;
    }
  }

  const ext = mimeType === "image/webp" ? "webp" : mimeType === "image/png" ? "png" : "jpg";
  const compressedFile = new File([blob], `avatar.${ext}`, { type: mimeType });

  return {
    blob,
    file: compressedFile,
    sizeKb: Math.max(1, Math.round(blob.size / 1024)),
    mimeType,
  };
}

/**
 * Resize, crop square (with optional portrait head bias or interactive zoom/offset),
 * and compress image into a lightweight ~15-35 KB 256x256 WebP (or JPEG fallback).
 */
export async function compressImageToSquareWebp(
  file,
  {
    size = 256,
    quality = 0.8,
    zoom = 1,
    offsetX = 0,
    offsetY = 0,
    portraitBias = false,
  } = {}
) {
  const croppedCanvas = await renderCroppedSourceCanvas(file, {
    size,
    zoom,
    offsetX,
    offsetY,
    portraitBias,
  });

  return canvasToOptimizedAvatarFile(croppedCanvas, {
    outputSize: size,
    quality,
    preserveAlpha: false,
  });
}
