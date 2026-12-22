import type * as cocoSsdTypes from '@tensorflow-models/coco-ssd';
import type { DetectionMode, RawDetection } from '../types';

let modelPromise: Promise<cocoSsdTypes.ObjectDetection> | null = null;
let loadedModel: cocoSsdTypes.ObjectDetection | null = null;
let loadedMode: DetectionMode | null = null;
let pendingMode: DetectionMode | null = null;
let captureCanvas: HTMLCanvasElement | null = null;
let captureCtx: CanvasRenderingContext2D | null = null;

const MAX_INFERENCE_WIDTH_ACCURATE = 640;
const MAX_INFERENCE_WIDTH_FAST = 448;

function getCaptureCanvas(
  sourceWidth: number,
  sourceHeight: number,
  mode: DetectionMode = 'accurate',
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; scaleX: number; scaleY: number } | null {
  if (typeof document === 'undefined' || sourceWidth <= 0 || sourceHeight <= 0) {
    return null;
  }

  const maxWidth = mode === 'fast' ? MAX_INFERENCE_WIDTH_FAST : MAX_INFERENCE_WIDTH_ACCURATE;
  const downscale = sourceWidth > maxWidth ? maxWidth / sourceWidth : 1;
  const targetWidth = Math.max(64, Math.round(sourceWidth * downscale));
  const targetHeight = Math.max(64, Math.round(sourceHeight * downscale));

  if (!captureCanvas) {
    captureCanvas = document.createElement('canvas');
    captureCtx = captureCanvas.getContext('2d', { willReadFrequently: false });
  }
  if (!captureCtx) return null;

  if (captureCanvas.width !== targetWidth || captureCanvas.height !== targetHeight) {
    captureCanvas.width = targetWidth;
    captureCanvas.height = targetHeight;
  }

  return {
    canvas: captureCanvas,
    ctx: captureCtx,
    scaleX: sourceWidth / targetWidth,
    scaleY: sourceHeight / targetHeight,
  };
}

/**
 * Loads TensorFlow.js and COCO-SSD in either:
 * - 'accurate': mobilenet_v2 (higher precision, falls back to lite_mobilenet_v2)
 * - 'fast': lite_mobilenet_v2 (ultra-low latency for rapid proximity warnings)
 */
export async function loadDetectionModel(
  mode: DetectionMode = 'accurate',
): Promise<cocoSsdTypes.ObjectDetection> {
  if (loadedModel && loadedMode === mode) return loadedModel;
  if (modelPromise && pendingMode === mode) return modelPromise;

  // Switching modes: wait for any in-flight load, dispose previous model cleanly
  if (loadedModel && loadedMode !== mode) {
    try {
      loadedModel.dispose();
    } catch {
      // Ignore disposal errors when switching modes
    }
    loadedModel = null;
    loadedMode = null;
  }

  pendingMode = mode;
  modelPromise = (async () => {
    const tf = await import('@tensorflow/tfjs');
    try {
      await tf.setBackend('webgl');
      await tf.ready();
    } catch {
      await tf.setBackend('cpu');
      await tf.ready();
    }

    const cocoSsd = await import('@tensorflow-models/coco-ssd');
    let model: cocoSsdTypes.ObjectDetection;
    if (mode === 'fast') {
      model = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
    } else {
      try {
        model = await cocoSsd.load({ base: 'mobilenet_v2' });
      } catch {
        model = await cocoSsd.load({ base: 'lite_mobilenet_v2' });
      }
    }

    // Warm up shaders once on a tiny canvas so first live inference responds quickly
    if (typeof document !== 'undefined') {
      try {
        const warm = document.createElement('canvas');
        warm.width = 128;
        warm.height = 128;
        await model.detect(warm, 1, 0.9);
      } catch {
        // Non-fatal warmup failure
      }
    }

    loadedModel = model;
    loadedMode = mode;
    pendingMode = null;
    return model;
  })().catch((err) => {
    modelPromise = null;
    pendingMode = null;
    throw err;
  });

  return modelPromise;
}

/**
 * Detects objects from a live HTMLVideoElement via a normalized offscreen canvas.
 * Drawing to a 2D canvas first prevents stale or unaligned WebGL video-texture reads
 * across mobile Safari, Android Chrome, and desktop browsers, then rescales bounding
 * boxes back to intrinsic video pixel coordinates.
 */
export async function detectObjectsInVideo(
  model: cocoSsdTypes.ObjectDetection,
  video: HTMLVideoElement,
  maxDetections = 12,
  minScore = 0.46,
  mode: DetectionMode = 'accurate',
): Promise<RawDetection[]> {
  if (
    !video ||
    video.paused ||
    video.readyState < 2 ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return [];
  }

  const sourceW = video.videoWidth;
  const sourceH = video.videoHeight;
  const capture = getCaptureCanvas(sourceW, sourceH, mode);

  let predictions: cocoSsdTypes.DetectedObject[];
  let scaleX = 1;
  let scaleY = 1;

  if (capture) {
    capture.ctx.drawImage(video, 0, 0, capture.canvas.width, capture.canvas.height);
    scaleX = capture.scaleX;
    scaleY = capture.scaleY;
    predictions = await model.detect(capture.canvas, maxDetections, minScore);
  } else {
    predictions = await model.detect(video, maxDetections, minScore);
  }

  return predictions.map((item) => {
    const [x, y, w, h] = item.bbox as [number, number, number, number];
    return {
      bbox: [x * scaleX, y * scaleY, w * scaleX, h * scaleY],
      class: item.class,
      score: item.score,
    };
  });
}

export function isModelLoaded(): boolean {
  return loadedModel !== null;
}

export function getLoadedDetectionMode(): DetectionMode | null {
  return loadedMode;
}

export function disposeDetectionModel(): void {
  if (loadedModel) {
    try {
      loadedModel.dispose();
    } catch {
      // Ignore disposal errors during teardown
    }
    loadedModel = null;
    loadedMode = null;
    pendingMode = null;
    modelPromise = null;
  }
  captureCanvas = null;
  captureCtx = null;
}
