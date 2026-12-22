import type { AgeGroupEstimate } from '../types';
import { classifyAgeGroup } from '../utils/spatial';

const FACE_API_MODEL_URL = 'https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/';
const MAX_CROP_WIDTH = 256;

type FaceApiModule = typeof import('@vladmandic/face-api');

let faceApiModule: FaceApiModule | null = null;
let loadPromise: Promise<boolean> | null = null;
let modelsReady = false;
let loadFailed = false;
let cropCanvas: HTMLCanvasElement | null = null;
let cropCtx: CanvasRenderingContext2D | null = null;

function getCropCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} | null {
  if (typeof document === 'undefined' || width < 16 || height < 16) return null;

  const scale = width > MAX_CROP_WIDTH ? MAX_CROP_WIDTH / width : 1;
  const targetW = Math.max(48, Math.round(width * scale));
  const targetH = Math.max(48, Math.round(height * scale));

  if (!cropCanvas) {
    cropCanvas = document.createElement('canvas');
    cropCtx = cropCanvas.getContext('2d', { willReadFrequently: false });
  }
  if (!cropCtx) return null;

  if (cropCanvas.width !== targetW || cropCanvas.height !== targetH) {
    cropCanvas.width = targetW;
    cropCanvas.height = targetH;
  }

  return { canvas: cropCanvas, ctx: cropCtx };
}

/**
 * Loads ONLY the lightweight TinyFaceDetector and AgeGenderNet models on-device.
 * Intentionally does NOT load faceRecognitionNet or any identity/embedding model,
 * and never uploads camera frames off the user's device.
 */
export async function loadAgeEstimationModel(): Promise<boolean> {
  if (modelsReady) return true;
  if (loadFailed) return false;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const mod = await import('@vladmandic/face-api');
      faceApiModule = mod;

      await Promise.all([
        mod.nets.tinyFaceDetector.loadFromUri(FACE_API_MODEL_URL),
        mod.nets.ageGenderNet.loadFromUri(FACE_API_MODEL_URL),
      ]);

      modelsReady = true;
      return true;
    } catch {
      // Offline, blocked CDN, or unsupported WebGL — degrade gracefully without breaking object detection
      loadFailed = true;
      return false;
    } finally {
      loadPromise = null;
    }
  })();

  return loadPromise;
}

export function isAgeModelLoaded(): boolean {
  return modelsReady;
}

export function hasAgeModelFailed(): boolean {
  return loadFailed;
}

/**
 * Estimates an approximate age group from the upper portion of a detected `person` box.
 * Never returns an identity, never claims exact age, and returns null when no clear face is visible.
 */
export async function estimateAgeForPersonCrop(
  video: HTMLVideoElement,
  personBbox: [number, number, number, number],
  nowMs = Date.now(),
): Promise<AgeGroupEstimate | null> {
  if (
    !video ||
    video.paused ||
    video.readyState < 2 ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0
  ) {
    return null;
  }

  const ready = modelsReady ? true : await loadAgeEstimationModel();
  if (!ready || !faceApiModule) return null;

  const [bx, by, bw, bh] = personBbox;
  if (bw < 36 || bh < 48) return null;

  // Focus on the upper 65% of the person box where head/face is typically located
  const padX = bw * 0.08;
  const padY = bh * 0.04;
  const sx = Math.max(0, bx - padX);
  const sy = Math.max(0, by - padY);
  const sw = Math.min(video.videoWidth - sx, bw + padX * 2);
  const sh = Math.min(video.videoHeight - sy, bh * 0.65 + padY * 2);

  const crop = getCropCanvas(sw, sh);
  if (!crop) return null;

  try {
    crop.ctx.drawImage(video, sx, sy, sw, sh, 0, 0, crop.canvas.width, crop.canvas.height);

    const options = new faceApiModule.TinyFaceDetectorOptions({
      inputSize: 160,
      scoreThreshold: 0.45,
    });

    const result = await faceApiModule
      .detectSingleFace(crop.canvas, options)
      .withAgeAndGender();

    if (!result || !Number.isFinite(result.age) || result.age <= 0) {
      return null;
    }

    return classifyAgeGroup(result.age, nowMs);
  } catch {
    return null;
  }
}

export function resetAgeEstimatorCache(): void {
  cropCanvas = null;
  cropCtx = null;
}

export function retryAgeModelLoad(): Promise<boolean> {
  loadFailed = false;
  return loadAgeEstimationModel();
}
