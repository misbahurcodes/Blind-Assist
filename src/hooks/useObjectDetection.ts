import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type * as cocoSsdTypes from '@tensorflow-models/coco-ssd';
import { estimateAgeForPersonCrop, isAgeModelLoaded } from '../services/ageEstimationService';
import {
  detectObjectsInVideo,
  loadDetectionModel,
} from '../services/detectionService';
import {
  detectEverydayObjects,
  mergeDetections,
} from '../services/enhancedVisionService';
import type {
  AgeGroupEstimate,
  DetectionMode,
  EnrichedDetection,
  ModelStatus,
  RawDetection,
} from '../types';
import {
  ApproachingTracker,
  DetectionStabilityFilter,
  enrichDetections,
} from '../utils/spatial';

export type EnhancedScanStatus = 'idle' | 'scanning' | 'ready' | 'error';

interface UseObjectDetectionOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  intervalMs?: number;
  minConfidence?: number;
  mirrored?: boolean;
  mode?: DetectionMode;
  ageEstimationEnabled?: boolean;
  enhancedScanEnabled?: boolean;
  isSignedIn?: boolean;
  onTopDetection?: (top: EnrichedDetection | null, all: EnrichedDetection[]) => void;
}

const AGE_REFRESH_INTERVAL_MS = 900;
const AGE_CACHE_TTL_MS = 3800;
const ENHANCED_SCAN_INTERVAL_MS = 3400;
const ENHANCED_CACHE_TTL_MS = 5500;

export function useObjectDetection({
  videoRef,
  intervalMs = 180,
  minConfidence = 0.46,
  mirrored = false,
  mode = 'accurate',
  ageEstimationEnabled = true,
  enhancedScanEnabled = true,
  isSignedIn = false,
  onTopDetection,
}: UseObjectDetectionOptions) {
  const [modelStatus, setModelStatus] = useState<ModelStatus>('idle');
  const [modelError, setModelError] = useState<string | null>(null);
  const [enhancedStatus, setEnhancedStatus] = useState<EnhancedScanStatus>('idle');
  const [enhancedError, setEnhancedError] = useState<string | null>(null);
  const [detections, setDetections] = useState<EnrichedDetection[]>([]);
  const [frameSize, setFrameSize] = useState<{ width: number; height: number }>({
    width: 640,
    height: 480,
  });
  const [isDetecting, setIsDetecting] = useState(false);
  const [ageModelReady, setAgeModelReady] = useState(isAgeModelLoaded());

  const modelRef = useRef<cocoSsdTypes.ObjectDetection | null>(null);
  const loadedModeRef = useRef<DetectionMode | null>(null);
  const timerRef = useRef<number | null>(null);
  const runningRef = useRef(false);
  const busyRef = useRef(false);
  const ageBusyRef = useRef(false);
  const lastAgeRunAtRef = useRef(0);

  const enhancedBusyRef = useRef(false);
  const lastEnhancedRunAtRef = useRef(0);
  const enhancedAbortRef = useRef<AbortController | null>(null);
  const enhancedCacheRef = useRef<{ items: RawDetection[]; timestamp: number }>({
    items: [],
    timestamp: 0,
  });

  const mirroredRef = useRef(mirrored);
  mirroredRef.current = mirrored;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const ageEnabledRef = useRef(ageEstimationEnabled);
  ageEnabledRef.current = ageEstimationEnabled;
  const enhancedEnabledRef = useRef(enhancedScanEnabled);
  enhancedEnabledRef.current = enhancedScanEnabled;
  const isSignedInRef = useRef(isSignedIn);
  isSignedInRef.current = isSignedIn;
  const onTopDetectionRef = useRef(onTopDetection);
  onTopDetectionRef.current = onTopDetection;

  const stabilityRef = useRef(new DetectionStabilityFilter(0.56, 1300));
  const approachingRef = useRef(new ApproachingTracker());
  const ageCacheRef = useRef<Map<string, AgeGroupEstimate>>(new Map());

  const clearDetections = useCallback(() => {
    stabilityRef.current.reset();
    approachingRef.current.reset();
    ageCacheRef.current.clear();
    enhancedCacheRef.current = { items: [], timestamp: 0 };
    setDetections([]);
    onTopDetectionRef.current?.(null, []);
  }, []);

  // Reset tracking state when flipping between front and rear cameras
  useEffect(() => {
    stabilityRef.current.reset();
    approachingRef.current.reset();
    ageCacheRef.current.clear();
    enhancedCacheRef.current = { items: [], timestamp: 0 };
    setDetections([]);
  }, [mirrored]);

  useEffect(() => {
    if (!ageEstimationEnabled) {
      ageCacheRef.current.clear();
    }
  }, [ageEstimationEnabled]);

  useEffect(() => {
    if (!enhancedScanEnabled) {
      enhancedAbortRef.current?.abort();
      enhancedCacheRef.current = { items: [], timestamp: 0 };
      setEnhancedStatus('idle');
      setEnhancedError(null);
    }
  }, [enhancedScanEnabled]);

  const ensureModelLoaded = useCallback(
    async (targetMode: DetectionMode = modeRef.current): Promise<cocoSsdTypes.ObjectDetection | null> => {
      if (modelRef.current && loadedModeRef.current === targetMode) {
        setModelStatus('ready');
        return modelRef.current;
      }

      setModelStatus('loading');
      setModelError(null);

      try {
        const model = await loadDetectionModel(targetMode);
        modelRef.current = model;
        loadedModeRef.current = targetMode;
        setModelStatus('ready');
        return model;
      } catch {
        const message =
          'Unable to load the AI detection model. Please check your connection and retry.';
        setModelStatus('error');
        setModelError(message);
        return null;
      }
    },
    [],
  );

  // Hot-switch model cleanly if user toggles Fast / Accurate while actively scanning
  useEffect(() => {
    if (!isDetecting || loadedModeRef.current === mode) return;
    let cancelled = false;
    (async () => {
      const nextModel = await ensureModelLoaded(mode);
      if (cancelled || !nextModel) return;
      stabilityRef.current.reset();
      approachingRef.current.reset();
    })();
    return () => {
      cancelled = true;
    };
  }, [ensureModelLoaded, isDetecting, mode]);

  const stopDetection = useCallback(() => {
    runningRef.current = false;
    busyRef.current = false;
    ageBusyRef.current = false;
    enhancedBusyRef.current = false;
    enhancedAbortRef.current?.abort();
    enhancedAbortRef.current = null;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsDetecting(false);
    setEnhancedStatus('idle');
    setEnhancedError(null);
    clearDetections();
  }, [clearDetections]);

  const runEnhancedScanNow = useCallback(
    async (
      video: HTMLVideoElement,
      force = false,
    ): Promise<{ detections: EnrichedDetection[]; error: string | null }> => {
      if (enhancedBusyRef.current) return { detections: [], error: null };
      const nowMs = Date.now();
      if (!force && nowMs - lastEnhancedRunAtRef.current < ENHANCED_SCAN_INTERVAL_MS) {
        return { detections: [], error: null };
      }

      lastEnhancedRunAtRef.current = nowMs;
      enhancedBusyRef.current = true;
      enhancedAbortRef.current?.abort();
      const controller = new AbortController();
      enhancedAbortRef.current = controller;
      setEnhancedStatus('scanning');

      try {
        const { detections: found, error } = await detectEverydayObjects(
          video,
          controller.signal,
          12,
        );
        if (controller.signal.aborted) return { detections: [], error: null };

        if (error) {
          setEnhancedStatus('error');
          setEnhancedError(error);
          return { detections: [], error };
        }

        enhancedCacheRef.current = { items: found, timestamp: Date.now() };
        setEnhancedStatus('ready');
        setEnhancedError(null);

        if (found.length > 0 && video.videoWidth > 0 && video.videoHeight > 0) {
          const enriched = enrichDetections(
            found,
            video.videoWidth,
            video.videoHeight,
            minConfidence,
            mirroredRef.current,
            approachingRef.current,
            Date.now(),
            ageEnabledRef.current ? ageCacheRef.current : undefined,
          );
          if (force) {
            setDetections((prev) => {
              const prevRaw: RawDetection[] = prev.map((d) => ({
                bbox: d.bbox,
                class: d.label,
                score: d.score,
                source: d.source,
              }));
              const merged = mergeDetections(
                prevRaw.filter((d) => d.source !== 'enhanced'),
                found,
              );
              const next = enrichDetections(
                merged,
                video.videoWidth,
                video.videoHeight,
                minConfidence,
                mirroredRef.current,
                approachingRef.current,
                Date.now(),
                ageEnabledRef.current ? ageCacheRef.current : undefined,
              );
              onTopDetectionRef.current?.(next[0] ?? null, next);
              return next;
            });
          }
          return { detections: enriched, error: null };
        }
        return { detections: [], error: null };
      } finally {
        enhancedBusyRef.current = false;
      }
    },
    [minConfidence],
  );

  const triggerEnhancedScan = useCallback(async (): Promise<{
    detections: EnrichedDetection[];
    error: string | null;
  }> => {
    const video = videoRef.current;
    if (!video || video.paused || video.readyState < 2 || video.videoWidth <= 0) {
      const msg =
        'Start the camera first to scan for pens, pillows, blankets, and everyday objects.';
      setEnhancedError(msg);
      setEnhancedStatus('error');
      return { detections: [], error: msg };
    }
    return runEnhancedScanNow(video, true);
  }, [runEnhancedScanNow, videoRef]);

  const scheduleAgeEstimation = useCallback(
    (video: HTMLVideoElement, current: EnrichedDetection[], nowMs: number) => {
      if (!ageEnabledRef.current || ageBusyRef.current) return;
      if (nowMs - lastAgeRunAtRef.current < AGE_REFRESH_INTERVAL_MS) return;

      for (const [key, value] of ageCacheRef.current.entries()) {
        if (nowMs - value.estimatedAt > AGE_CACHE_TTL_MS) {
          ageCacheRef.current.delete(key);
        }
      }

      const people = current
        .filter((d) => d.spokenName === 'person')
        .slice(0, 2);
      if (people.length === 0) return;

      lastAgeRunAtRef.current = nowMs;
      ageBusyRef.current = true;

      void (async () => {
        try {
          for (const person of people) {
            if (!runningRef.current || !ageEnabledRef.current) break;
            const estimate = await estimateAgeForPersonCrop(video, person.bbox, Date.now());
            if (isAgeModelLoaded()) {
              setAgeModelReady(true);
            }
            if (estimate) {
              ageCacheRef.current.set(`${person.direction}`, estimate);
            }
          }
        } finally {
          ageBusyRef.current = false;
        }
      })();
    },
    [],
  );

  const startDetection = useCallback(async (): Promise<boolean> => {
    const model = await ensureModelLoaded(modeRef.current);
    if (!model) return false;

    runningRef.current = true;
    stabilityRef.current.reset();
    approachingRef.current.reset();
    ageCacheRef.current.clear();
    enhancedCacheRef.current = { items: [], timestamp: 0 };
    lastEnhancedRunAtRef.current = 0;
    setIsDetecting(true);

    const runCycle = async () => {
      if (!runningRef.current) return;

      const video = videoRef.current;
      const activeModel = modelRef.current;
      if (
        video &&
        activeModel &&
        !video.paused &&
        video.readyState >= 2 &&
        video.videoWidth > 0 &&
        !busyRef.current
      ) {
        busyRef.current = true;
        try {
          const width = video.videoWidth;
          const height = video.videoHeight;
          const nowMs = Date.now();
          const localRaw = await detectObjectsInVideo(
            activeModel,
            video,
            12,
            minConfidence,
            modeRef.current,
          );
          if (!runningRef.current) return;

          // Kick off non-blocking authenticated everyday object scan (pens, pillows, blankets, etc.)
          if (enhancedEnabledRef.current && isSignedInRef.current) {
            void runEnhancedScanNow(video, false);
          }

          // Merge cached enhanced detections while still fresh
          const cacheAge = nowMs - enhancedCacheRef.current.timestamp;
          const cachedEnhanced =
            enhancedEnabledRef.current && cacheAge <= ENHANCED_CACHE_TTL_MS
              ? enhancedCacheRef.current.items
              : [];

          const combinedRaw = mergeDetections(localRaw, cachedEnhanced);

          const enriched = enrichDetections(
            combinedRaw,
            width,
            height,
            minConfidence,
            mirroredRef.current,
            approachingRef.current,
            nowMs,
            ageEnabledRef.current ? ageCacheRef.current : undefined,
          );
          const stabilized = stabilityRef.current.filter(enriched, nowMs);

          scheduleAgeEstimation(video, stabilized, nowMs);

          setModelError(null);
          setFrameSize({ width, height });
          setDetections(stabilized);
          onTopDetectionRef.current?.(stabilized[0] ?? null, stabilized);
        } catch {
          if (runningRef.current) {
            setModelError('Object detection encountered a frame error. Continuing live scan.');
          }
        } finally {
          busyRef.current = false;
        }
      }

      if (runningRef.current) {
        const delay = modeRef.current === 'fast' ? Math.min(intervalMs, 140) : intervalMs;
        timerRef.current = window.setTimeout(runCycle, delay);
      }
    };

    runCycle();
    return true;
  }, [ensureModelLoaded, intervalMs, minConfidence, runEnhancedScanNow, scheduleAgeEstimation, videoRef]);

  useEffect(() => {
    return () => {
      runningRef.current = false;
      enhancedAbortRef.current?.abort();
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  return {
    modelStatus,
    modelError,
    enhancedStatus,
    enhancedError,
    detections,
    frameSize,
    isDetecting,
    ageModelReady,
    startDetection,
    stopDetection,
    triggerEnhancedScan,
    clearDetections,
    ensureModelLoaded,
  };
}
