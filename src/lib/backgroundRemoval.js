"use client";

import { canvasToOptimizedAvatarFile } from "@/lib/imageCropCompress";

export const PAS_FOTO_BG_PRESETS = [
  { id: "original", label: "Asli", color: null },
  { id: "red", label: "Merah", color: "#cc1d24" },
  { id: "blue", label: "Biru", color: "#1d4ed8" },
  { id: "white", label: "Putih", color: "#ffffff" },
  { id: "gray", label: "Abu", color: "#e2e8f0" },
  { id: "transparent", label: "Transparan", color: "transparent" },
];

const MEDIAPIPE_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";
const SELFIE_SEGMENTER_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";

let segmenterPromise = null;

async function getSelfieSegmenter() {
  if (segmenterPromise) return segmenterPromise;

  segmenterPromise = (async () => {
    const visionPkg = await import("@mediapipe/tasks-vision");
    const { FilesetResolver, ImageSegmenter } = visionPkg;
    const vision = await FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_URL);

    try {
      return await ImageSegmenter.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
          delegate: "GPU",
        },
        runningMode: "IMAGE",
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    } catch {
      return await ImageSegmenter.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: SELFIE_SEGMENTER_MODEL_URL,
          delegate: "CPU",
        },
        runningMode: "IMAGE",
        outputCategoryMask: false,
        outputConfidenceMasks: true,
      });
    }
  })().catch((err) => {
    segmenterPromise = null;
    throw err;
  });

  return segmenterPromise;
}

function smoothstep(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function blurAlphaChannel(alphaArr, width, height) {
  const out = new Uint8ClampedArray(alphaArr.length);
  for (let y = 0; y < height; y += 1) {
    const yPrev = Math.max(0, y - 1);
    const yNext = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x += 1) {
      const xPrev = Math.max(0, x - 1);
      const xNext = Math.min(width - 1, x + 1);
      const center = alphaArr[y * width + x];
      // Preserve solid interior and solid exterior; feather soft transition edges
      if (center === 0 || center === 255) {
        out[y * width + x] = center;
        continue;
      }
      const sum =
        alphaArr[yPrev * width + xPrev] +
        alphaArr[yPrev * width + x] +
        alphaArr[yPrev * width + xNext] +
        alphaArr[y * width + xPrev] +
        center +
        alphaArr[y * width + xNext] +
        alphaArr[yNext * width + xPrev] +
        alphaArr[yNext * width + x] +
        alphaArr[yNext * width + xNext];
      out[y * width + x] = Math.round(sum / 9);
    }
  }
  return out;
}

/**
 * Pure-Canvas border-flood offline fallback if MediaPipe WASM/model is blocked or offline.
 */
function fallbackBorderFloodSegmentation(sourceCanvas) {
  const width = sourceCanvas.width;
  const height = sourceCanvas.height;
  const srcCtx = sourceCanvas.getContext("2d");
  const imgData = srcCtx.getImageData(0, 0, width, height);
  const data = imgData.data;

  // Sample perimeter pixels along top, left, and right edges (background studio/wall zone)
  const samples = [];
  for (let x = 0; x < width; x += 8) {
    const idxTop = x * 4;
    samples.push([data[idxTop], data[idxTop + 1], data[idxTop + 2]]);
  }
  for (let y = 0; y < Math.floor(height * 0.7); y += 8) {
    const idxLeft = y * width * 4;
    const idxRight = (y * width + (width - 1)) * 4;
    samples.push([data[idxLeft], data[idxLeft + 1], data[idxLeft + 2]]);
    samples.push([data[idxRight], data[idxRight + 1], data[idxRight + 2]]);
  }

  let meanR = 255;
  let meanG = 255;
  let meanB = 255;
  if (samples.length > 0) {
    const rList = samples.map((s) => s[0]).sort((a, b) => a - b);
    const gList = samples.map((s) => s[1]).sort((a, b) => a - b);
    const bList = samples.map((s) => s[2]).sort((a, b) => a - b);
    const mid = Math.floor(samples.length / 2);
    meanR = rList[mid];
    meanG = gList[mid];
    meanB = bList[mid];
  }

  const totalPixels = width * height;
  const visited = new Uint8Array(totalPixels);
  const bgMask = new Uint8Array(totalPixels);
  const queue = new Int32Array(totalPixels);
  let head = 0;
  let tail = 0;

  const isBgColor = (pixelIdx) => {
    const i = pixelIdx * 4;
    if (data[i + 3] < 40) return true;
    const dr = data[i] - meanR;
    const dg = data[i + 1] - meanG;
    const db = data[i + 2] - meanB;
    return Math.sqrt(dr * dr + dg * dg + db * db) <= 46;
  };

  const enqueueIfBg = (pixelIdx) => {
    if (visited[pixelIdx]) return;
    visited[pixelIdx] = 1;
    if (isBgColor(pixelIdx)) {
      bgMask[pixelIdx] = 1;
      queue[tail] = pixelIdx;
      tail += 1;
    }
  };

  for (let x = 0; x < width; x += 1) {
    enqueueIfBg(x);
  }
  for (let y = 0; y < Math.floor(height * 0.85); y += 1) {
    enqueueIfBg(y * width);
    enqueueIfBg(y * width + (width - 1));
  }

  while (head < tail) {
    const p = queue[head];
    head += 1;
    const x = p % width;
    const y = (p - x) / width;

    if (x > 0) enqueueIfBg(p - 1);
    if (x + 1 < width) enqueueIfBg(p + 1);
    if (y > 0) enqueueIfBg(p - width);
    if (y + 1 < height) enqueueIfBg(p + width);
  }

  const rawAlpha = new Uint8ClampedArray(totalPixels);
  for (let i = 0; i < totalPixels; i += 1) {
    rawAlpha[i] = bgMask[i] ? 0 : data[i * 4 + 3];
  }

  const feathered = blurAlphaChannel(rawAlpha, width, height);
  const outCanvas = document.createElement("canvas");
  outCanvas.width = width;
  outCanvas.height = height;
  const outCtx = outCanvas.getContext("2d");
  const outImg = outCtx.createImageData(width, height);
  outImg.data.set(data);
  for (let i = 0; i < totalPixels; i += 1) {
    outImg.data[i * 4 + 3] = feathered[i];
  }
  outCtx.putImageData(outImg, 0, 0);

  return { cutoutCanvas: outCanvas, engine: "standard" };
}

/**
 * Separates portrait foreground from background using MediaPipe SelfieSegmenter
 * with automatic offline pure-Canvas fallback.
 */
export async function segmentPortraitCanvas(sourceCanvas) {
  if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) {
    throw new Error("Kanvas foto tidak valid.");
  }

  try {
    const segmenter = await getSelfieSegmenter();
    const result = segmenter.segment(sourceCanvas);

    try {
      const masks = result?.confidenceMasks || [];
      if (masks.length === 0) {
        return fallbackBorderFloodSegmentation(sourceCanvas);
      }

      const personMask = masks.length >= 2 ? masks[1] : masks[0];
      const confFloat = personMask.getAsFloat32Array();

      const width = sourceCanvas.width;
      const height = sourceCanvas.height;
      const totalPixels = width * height;
      const srcCtx = sourceCanvas.getContext("2d");
      const srcImg = srcCtx.getImageData(0, 0, width, height);
      const srcData = srcImg.data;

      const rawAlpha = new Uint8ClampedArray(totalPixels);
      for (let i = 0; i < totalPixels; i += 1) {
        const conf = confFloat[i] ?? 0;
        const alphaWeight = smoothstep(0.32, 0.72, conf);
        rawAlpha[i] = Math.round(alphaWeight * srcData[i * 4 + 3]);
      }

      const featheredAlpha = blurAlphaChannel(rawAlpha, width, height);

      const outCanvas = document.createElement("canvas");
      outCanvas.width = width;
      outCanvas.height = height;
      const outCtx = outCanvas.getContext("2d");
      const outImg = outCtx.createImageData(width, height);
      outImg.data.set(srcData);

      for (let i = 0; i < totalPixels; i += 1) {
        outImg.data[i * 4 + 3] = featheredAlpha[i];
      }
      outCtx.putImageData(outImg, 0, 0);

      return { cutoutCanvas: outCanvas, engine: "ai" };
    } finally {
      if (typeof result?.close === "function") {
        result.close();
      }
    }
  } catch (err) {
    console.warn("MediaPipe background segmentation fallback activated:", err);
    return fallbackBorderFloodSegmentation(sourceCanvas);
  }
}

/**
 * Composites segmented foreground cutout onto selected pas-foto background color
 * (or preserves transparency) and returns an optimized ~256x256 WebP avatar file.
 */
export async function compositePortraitBackground(
  cutoutCanvas,
  { background = "transparent", outputSize = 256, quality = 0.82 } = {}
) {
  if (!cutoutCanvas) {
    throw new Error("Potongan subjek tidak tersedia.");
  }

  const preserveAlpha = !background || background === "transparent";
  const compCanvas = document.createElement("canvas");
  compCanvas.width = outputSize;
  compCanvas.height = outputSize;
  const ctx = compCanvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas tidak didukung browser.");
  }

  if (!preserveAlpha) {
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, outputSize, outputSize);
  } else {
    ctx.clearRect(0, 0, outputSize, outputSize);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(cutoutCanvas, 0, 0, outputSize, outputSize);

  return canvasToOptimizedAvatarFile(compCanvas, {
    outputSize,
    quality,
    preserveAlpha,
  });
}
