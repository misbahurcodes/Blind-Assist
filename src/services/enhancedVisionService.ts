import { auth } from '../lib/firebase';
import type { RawDetection } from '../types';
import { computeIoU } from '../utils/spatial';

const MAX_SNAPSHOT_WIDTH = 640;
const JPEG_QUALITY = 0.74;

let snapshotCanvas: HTMLCanvasElement | null = null;
let snapshotCtx: CanvasRenderingContext2D | null = null;

interface EnhancedApiItem {
  label: string;
  confidence: number;
  box_2d: [number, number, number, number];
}

interface EnhancedApiResponse {
  objects?: EnhancedApiItem[];
  error?: string;
}

function getApiUrl(endpoint: string): string {
  const base = (import.meta.env?.BASE_URL ?? '/').replace(/\/$/, '');
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  return `${base}${cleanEndpoint}`;
}

/**
 * Captures a compressed JPEG snapshot from the live video element for server-side
 * everyday object detection (pens, pillows, blankets, keys, chargers, stairs, etc.).
 */
export function captureVideoSnapshotBase64(
  video: HTMLVideoElement,
): { imageBase64: string; mimeType: 'image/jpeg'; width: number; height: number } | null {
  if (
    typeof document === 'undefined' ||
    !video ||
    video.paused ||
    video.readyState < 2 ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return null;
  }

  const sourceW = video.videoWidth;
  const sourceH = video.videoHeight;
  const scale = sourceW > MAX_SNAPSHOT_WIDTH ? MAX_SNAPSHOT_WIDTH / sourceW : 1;
  const targetW = Math.max(64, Math.round(sourceW * scale));
  const targetH = Math.max(64, Math.round(sourceH * scale));

  if (!snapshotCanvas) {
    snapshotCanvas = document.createElement('canvas');
    snapshotCtx = snapshotCanvas.getContext('2d', { willReadFrequently: false });
  }
  if (!snapshotCtx) return null;

  if (snapshotCanvas.width !== targetW || snapshotCanvas.height !== targetH) {
    snapshotCanvas.width = targetW;
    snapshotCanvas.height = targetH;
  }

  snapshotCtx.drawImage(video, 0, 0, targetW, targetH);
  const dataUrl = snapshotCanvas.toDataURL('image/jpeg', JPEG_QUALITY);
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return null;

  return {
    imageBase64: dataUrl.slice(commaIdx + 1),
    mimeType: 'image/jpeg',
    width: sourceW,
    height: sourceH,
  };
}

/**
 * Converts normalized [ymin, xmin, ymax, xmax] (0..1000) coordinates returned by
 * the enhanced vision endpoint into intrinsic video pixel [x, y, width, height].
 */
export function mapNormalizedBoxesToPixels(
  items: EnhancedApiItem[],
  frameWidth: number,
  frameHeight: number,
): RawDetection[] {
  const mapped: RawDetection[] = [];

  for (const item of items) {
    if (!item || typeof item.label !== 'string' || !Array.isArray(item.box_2d) || item.box_2d.length !== 4) {
      continue;
    }
    const [ymin, xmin, ymax, xmax] = item.box_2d;
    const x = (xmin / 1000) * frameWidth;
    const y = (ymin / 1000) * frameHeight;
    const w = ((xmax - xmin) / 1000) * frameWidth;
    const h = ((ymax - ymin) / 1000) * frameHeight;
    if (w < 4 || h < 4) continue;

    mapped.push({
      bbox: [x, y, w, h],
      class: item.label.trim().toLowerCase(),
      score: Math.max(0, Math.min(1, item.confidence)),
      source: 'enhanced',
    });
  }

  return mapped;
}

/**
 * Calls the authenticated server-side vision route to detect everyday objects beyond
 * COCO-SSD's 80 classes (pens, pencils, pillows, blankets, keys, chargers, stairs, etc.).
 */
export async function detectEverydayObjects(
  video: HTMLVideoElement,
  signal?: AbortSignal,
  maxObjects = 12,
): Promise<{ detections: RawDetection[]; error: string | null }> {
  const activeUser = auth.currentUser;
  if (!activeUser) {
    return {
      detections: [],
      error: 'Sign in to use Deep Scan for pens, pillows, blankets, and small objects.',
    };
  }

  const snap = captureVideoSnapshotBase64(video);
  if (!snap) {
    return { detections: [], error: null };
  }

  try {
    const idToken = await activeUser.getIdToken();
    const response = await fetch(getApiUrl('/api/vision/detect'), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        imageBase64: snap.imageBase64,
        mimeType: snap.mimeType,
        maxObjects,
      }),
      signal,
    });

    const data = (await response.json().catch(() => ({}))) as EnhancedApiResponse;
    if (!response.ok) {
      return {
        detections: [],
        error: data.error || 'Enhanced object detection is unavailable right now.',
      };
    }

    const items = Array.isArray(data.objects) ? data.objects : [];
    return {
      detections: mapNormalizedBoxesToPixels(items, snap.width, snap.height),
      error: null,
    };
  } catch {
    if (signal?.aborted) {
      return { detections: [], error: null };
    }
    return {
      detections: [],
      error: 'Unable to reach enhanced object detection right now.',
    };
  }
}

/**
 * Merges fast local COCO-SSD detections with enhanced everyday-object detections.
 * Local detections take precedence for overlapping identical labels so fast motion
 * tracking stays tight, while unique items (pen, pillow, blanket, keys, etc.) are added.
 */
export function mergeDetections(
  localDetections: RawDetection[],
  enhancedDetections: RawDetection[],
  iouThreshold = 0.45,
): RawDetection[] {
  const merged: RawDetection[] = localDetections.map((d) => ({
    ...d,
    source: d.source ?? 'local',
  }));

  for (const cand of enhancedDetections) {
    const candLabel = cand.class.trim().toLowerCase();
    const overlapsLocal = merged.some(
      (existing) =>
        existing.class.trim().toLowerCase() === candLabel &&
        computeIoU(existing.bbox, cand.bbox) >= iouThreshold,
    );
    if (!overlapsLocal) {
      merged.push({ ...cand, source: 'enhanced' });
    }
  }

  return merged;
}
