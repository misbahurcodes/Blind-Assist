import type {
  AgeGroup,
  AgeGroupEstimate,
  ClosenessEstimate,
  DirectionZone,
  EnrichedDetection,
  ProximityLevel,
  RawDetection,
} from '../types';

const SPOKEN_LABELS: Record<string, string> = {
  car: 'vehicle',
  truck: 'large vehicle',
  bus: 'bus',
  motorcycle: 'motorcycle',
  bicycle: 'bicycle',
  train: 'train',
  'cell phone': 'phone',
  'dining table': 'table',
  tv: 'screen',
  pottedplant: 'potted plant',
  'potted plant': 'potted plant',
  'fire hydrant': 'fire hydrant',
  'stop sign': 'stop sign',
  'ballpoint pen': 'pen',
  'fountain pen': 'pen',
  'throw pillow': 'pillow',
  cushion: 'pillow',
  duvet: 'blanket',
  comforter: 'blanket',
  quilt: 'blanket',
  staircase: 'stairs',
  doorway: 'door',
};

const HAZARD_CLASSES = new Set([
  'car',
  'truck',
  'bus',
  'motorcycle',
  'bicycle',
  'train',
  'fire hydrant',
  'dog',
  'horse',
  'stairs',
  'staircase',
]);

export function isHazardClass(rawClass: string): boolean {
  return HAZARD_CLASSES.has(rawClass.trim().toLowerCase());
}

/**
 * Maps an estimated numeric age into a privacy-respecting approximate age group.
 * Always presented as an AI estimate — never an exact age.
 */
export function classifyAgeGroup(estimatedYears: number, nowMs = Date.now()): AgeGroupEstimate {
  const safeYears = Number.isFinite(estimatedYears)
    ? Math.max(1, Math.min(105, Math.round(estimatedYears)))
    : 30;

  let group: AgeGroup;
  let label: string;
  let spokenPhrase: string;

  if (safeYears < 13) {
    group = 'child';
    label = 'Child';
    spokenPhrase = 'a child';
  } else if (safeYears <= 19) {
    group = 'teenager';
    label = 'Teenager';
    spokenPhrase = 'a teenager';
  } else if (safeYears <= 34) {
    group = 'young-adult';
    label = 'Young adult';
    spokenPhrase = 'a young adult';
  } else if (safeYears <= 59) {
    group = 'middle-aged';
    label = 'Middle-aged adult';
    spokenPhrase = 'a middle-aged adult';
  } else {
    group = 'senior';
    label = 'Senior citizen';
    spokenPhrase = 'an elderly person';
  }

  return { group, label, spokenPhrase, approxYears: safeYears, estimatedAt: nowMs };
}

/**
 * Clamps a raw [x, y, width, height] box into valid frame coordinates.
 * Returns null if the resulting box is empty or degenerate.
 */
export function clampBoundingBox(
  bbox: [number, number, number, number],
  frameWidth: number,
  frameHeight: number,
): [number, number, number, number] | null {
  if (
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return null;
  }

  const [rawX, rawY, rawW, rawH] = bbox;
  if (
    !Number.isFinite(rawX) ||
    !Number.isFinite(rawY) ||
    !Number.isFinite(rawW) ||
    !Number.isFinite(rawH)
  ) {
    return null;
  }

  const x1 = Math.max(0, Math.min(rawX, frameWidth));
  const y1 = Math.max(0, Math.min(rawY, frameHeight));
  const x2 = Math.max(0, Math.min(rawX + Math.max(0, rawW), frameWidth));
  const y2 = Math.max(0, Math.min(rawY + Math.max(0, rawH), frameHeight));
  const w = x2 - x1;
  const h = y2 - y1;

  if (w < 4 || h < 4) return null;
  return [x1, y1, w, h];
}

/**
 * Computes Intersection-over-Union (IoU) between two [x, y, w, h] boxes.
 */
export function computeIoU(
  boxA: [number, number, number, number],
  boxB: [number, number, number, number],
): number {
  const [ax, ay, aw, ah] = boxA;
  const [bx, by, bw, bh] = boxB;

  const interX1 = Math.max(ax, bx);
  const interY1 = Math.max(ay, by);
  const interX2 = Math.min(ax + aw, bx + bw);
  const interY2 = Math.min(ay + ah, by + bh);

  const interW = Math.max(0, interX2 - interX1);
  const interH = Math.max(0, interY2 - interY1);
  const interArea = interW * interH;
  if (interArea <= 0) return 0;

  const unionArea = aw * ah + bw * bh - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

/**
 * Suppresses duplicate overlapping detections of the same class using Non-Max Suppression,
 * keeping the highest-confidence box in each overlapping cluster.
 */
export function suppressOverlappingDetections(
  detections: RawDetection[],
  iouThreshold = 0.5,
): RawDetection[] {
  const sorted = [...detections].sort((a, b) => b.score - a.score);
  const kept: RawDetection[] = [];

  for (const candidate of sorted) {
    const label = candidate.class.trim().toLowerCase();
    const isDuplicate = kept.some(
      (existing) =>
        existing.class.trim().toLowerCase() === label &&
        computeIoU(existing.bbox, candidate.bbox) >= iouThreshold,
    );
    if (!isDuplicate) {
      kept.push(candidate);
    }
  }

  return kept;
}

/**
 * Classifies horizontal object center into Left / Ahead / Right thirds.
 * When mirrored is true (front-facing selfie camera), flips left/right so audio cues
 * match the mirrored preview on screen.
 */
export function classifyDirection(
  bbox: [number, number, number, number],
  frameWidth: number,
  mirrored = false,
): DirectionZone {
  if (!Number.isFinite(frameWidth) || frameWidth <= 0) {
    return 'ahead';
  }
  const [x, , width] = bbox;
  const centerX = x + Math.max(0, width) / 2;
  const rawRatio = centerX / frameWidth;
  const ratio = mirrored ? 1 - rawRatio : rawRatio;

  if (ratio < 1 / 3) return 'left';
  if (ratio > 2 / 3) return 'right';
  return 'ahead';
}

/**
 * Rough visual closeness estimate based purely on relative bounding-box size.
 * Explicitly communicates uncertainty since RGB monocular cameras cannot measure true distance.
 */
export function estimateCloseness(
  bbox: [number, number, number, number],
  frameWidth: number,
  frameHeight: number,
): { closeness: ClosenessEstimate; phrase: string; areaRatio: number; heightRatio: number } {
  if (
    !Number.isFinite(frameWidth) ||
    !Number.isFinite(frameHeight) ||
    frameWidth <= 0 ||
    frameHeight <= 0
  ) {
    return {
      closeness: 'further-away',
      phrase: 'distance uncertain',
      areaRatio: 0,
      heightRatio: 0,
    };
  }

  const [, , width, height] = bbox;
  const safeW = Math.max(0, Math.min(width, frameWidth));
  const safeH = Math.max(0, Math.min(height, frameHeight));
  const areaRatio = (safeW * safeH) / (frameWidth * frameHeight);
  const heightRatio = safeH / frameHeight;

  if (areaRatio >= 0.32 || heightRatio >= 0.72) {
    return {
      closeness: 'very-close',
      phrase: 'appears very close',
      areaRatio,
      heightRatio,
    };
  }
  if (areaRatio >= 0.1 || heightRatio >= 0.38) {
    return {
      closeness: 'nearby',
      phrase: 'appears nearby',
      areaRatio,
      heightRatio,
    };
  }
  return {
    closeness: 'further-away',
    phrase: 'appears further away',
    areaRatio,
    heightRatio,
  };
}

/**
 * Classifies proximity into the 4-level smart warning system:
 * far -> medium -> close -> danger
 * Uses larger safety margins for hazards (vehicles, etc.) and approaching motion.
 */
export function classifyProximity(
  areaRatio: number,
  heightRatio: number,
  isHazard = false,
  isApproaching = false,
): { level: ProximityLevel; phrase: string } {
  const dangerArea = isHazard ? 0.3 : 0.44;
  const dangerHeight = isHazard ? 0.65 : 0.84;
  const closeArea = isHazard ? 0.16 : 0.24;
  const closeHeight = isHazard ? 0.5 : 0.62;
  const mediumArea = isHazard ? 0.06 : 0.09;
  const mediumHeight = isHazard ? 0.28 : 0.36;

  if (
    areaRatio >= dangerArea ||
    heightRatio >= dangerHeight ||
    (isApproaching && (areaRatio >= dangerArea * 0.82 || heightRatio >= dangerHeight * 0.9))
  ) {
    return { level: 'danger', phrase: 'dangerously close (estimated)' };
  }
  if (areaRatio >= closeArea || heightRatio >= closeHeight) {
    return { level: 'close', phrase: 'very close (estimated)' };
  }
  if (
    areaRatio >= mediumArea ||
    heightRatio >= mediumHeight ||
    (isApproaching && areaRatio >= 0.05)
  ) {
    return { level: 'medium', phrase: isApproaching ? 'approaching (estimated)' : 'medium distance (estimated)' };
  }
  return { level: 'far', phrase: 'far (estimated)' };
}

/**
 * Returns a natural spoken label for a detected class name.
 */
export function formatSpokenObjectName(rawClass: string): string {
  const normalized = rawClass.trim().toLowerCase();
  if (!normalized) return 'object';
  return SPOKEN_LABELS[normalized] ?? normalized;
}

/**
 * Builds natural, accessible, priority-aware voice announcements.
 * Never claims an exact numeric age or precise distance measurement.
 */
export function buildSpokenDescription(
  spokenName: string,
  direction: DirectionZone,
  closeness: ClosenessEstimate,
  proximityLevel?: ProximityLevel,
  isApproaching = false,
  ageEstimate?: AgeGroupEstimate,
): string {
  const level: ProximityLevel =
    proximityLevel ??
    (closeness === 'very-close'
      ? 'close'
      : closeness === 'nearby'
        ? 'medium'
        : 'far');

  const locationPhrase =
    direction === 'ahead'
      ? 'ahead'
      : direction === 'left'
        ? 'on your left'
        : 'on your right';

  if (level === 'danger') {
    return 'NOOO! STOP! OBJECT VERY CLOSE!';
  }

  const isPerson = spokenName === 'person';
  const subject = isPerson && ageEstimate ? ageEstimate.spokenPhrase : spokenName;
  const capitalized = subject.charAt(0).toUpperCase() + subject.slice(1);

  if (level === 'close') {
    return `WARNING! ${capitalized} very close ${locationPhrase}!`;
  }

  if (level === 'medium') {
    if (isPerson && ageEstimate) {
      if (isApproaching) {
        return `${capitalized} is approaching ${locationPhrase}.`;
      }
      return direction === 'ahead'
        ? `${capitalized} is standing in front of you.`
        : `${capitalized} is nearby ${locationPhrase}.`;
    }
    if (isApproaching) {
      return `${capitalized} approaching ${locationPhrase}.`;
    }
    return `${capitalized} ${locationPhrase}.`;
  }

  // Far distance: calm, concise description
  if (isPerson && ageEstimate) {
    return `${capitalized} ${locationPhrase}.`;
  }
  if (proximityLevel === undefined) {
    return `${capitalized} further ${locationPhrase}.`;
  }
  return `${capitalized} ${locationPhrase}.`;
}

/**
 * Computes a ranking score prioritizing dangerously close hazards, approaching objects,
 * larger/closer objects, and objects directly ahead of the user.
 */
export function computePriorityScore(
  score: number,
  areaRatio: number,
  direction: DirectionZone,
  proximityLevel: ProximityLevel = 'far',
  isHazard = false,
  isApproaching = false,
): number {
  const clampedScore = Math.max(0, Math.min(1, score));
  const clampedArea = Math.max(0, Math.min(1, areaRatio));
  const aheadBoost = direction === 'ahead' ? 1.18 : 1.0;
  const hazardBoost = isHazard ? 1.25 : 1.0;
  const approachingBoost = isApproaching ? 1.15 : 1.0;
  const levelBonus =
    proximityLevel === 'danger'
      ? 2.0
      : proximityLevel === 'close'
        ? 0.65
        : proximityLevel === 'medium'
          ? 0.2
          : 0;

  return (
    ((clampedScore * 0.4 + Math.sqrt(clampedArea) * 0.6) *
      aheadBoost *
      hazardBoost *
      approachingBoost) +
    levelBonus
  );
}

/**
 * Tracks recent bounding box area per object+direction to detect approaching motion.
 */
export class ApproachingTracker {
  private history = new Map<string, { area: number; timestamp: number }>();

  evaluate(
    label: string,
    direction: DirectionZone,
    areaRatio: number,
    nowMs: number,
  ): boolean {
    const key = `${label.toLowerCase()}:${direction}`;
    const prev = this.history.get(key);
    this.history.set(key, { area: areaRatio, timestamp: nowMs });

    // Clean stale entries
    if (this.history.size > 48) {
      for (const [entryKey, entry] of this.history.entries()) {
        if (nowMs - entry.timestamp > 4000) {
          this.history.delete(entryKey);
        }
      }
    }

    if (!prev || nowMs - prev.timestamp > 2500 || nowMs - prev.timestamp < 80) {
      return false;
    }

    // Object is approaching when apparent area increases noticeably (18%+)
    return prev.area >= 0.025 && areaRatio >= prev.area * 1.18;
  }

  reset(): void {
    this.history.clear();
  }
}

/**
 * Clamps, deduplicates (NMS), enriches with proximity/hazard/motion, and sorts raw detections.
 */
export function enrichDetections(
  detections: RawDetection[],
  frameWidth: number,
  frameHeight: number,
  minConfidence = 0.46,
  mirrored = false,
  approachingTracker?: ApproachingTracker,
  nowMs = Date.now(),
  ageByKey?: Map<string, AgeGroupEstimate>,
): EnrichedDetection[] {
  const validRaw: RawDetection[] = [];

  for (const det of detections) {
    if (!det || !Number.isFinite(det.score) || det.score < minConfidence) continue;
    const clampedBox = clampBoundingBox(det.bbox, frameWidth, frameHeight);
    if (!clampedBox) continue;
    validRaw.push({
      bbox: clampedBox,
      class: det.class,
      score: Math.min(1, det.score),
      source: det.source,
    });
  }

  const deduped = suppressOverlappingDetections(validRaw, 0.5);
  const enriched: EnrichedDetection[] = [];

  for (let i = 0; i < deduped.length; i += 1) {
    const det = deduped[i];
    const direction = classifyDirection(det.bbox, frameWidth, mirrored);
    const { closeness, phrase, areaRatio, heightRatio } = estimateCloseness(
      det.bbox,
      frameWidth,
      frameHeight,
    );
    const isHazard = isHazardClass(det.class);
    const isApproaching = approachingTracker
      ? approachingTracker.evaluate(det.class, direction, areaRatio, nowMs)
      : false;
    const proximity = classifyProximity(areaRatio, heightRatio, isHazard, isApproaching);
    const spokenName = formatSpokenObjectName(det.class);
    const ageEstimate =
      spokenName === 'person' && ageByKey ? ageByKey.get(`${direction}`) : undefined;
    const priorityScore = computePriorityScore(
      det.score,
      areaRatio,
      direction,
      proximity.level,
      isHazard,
      isApproaching,
    );
    const description = buildSpokenDescription(
      spokenName,
      direction,
      closeness,
      proximity.level,
      isApproaching,
      ageEstimate,
    );

    enriched.push({
      id: `${det.class}-${direction}-${i}`,
      label: det.class,
      spokenName,
      score: det.score,
      confidencePercent: Math.round(det.score * 100),
      bbox: det.bbox,
      direction,
      closeness,
      closenessPhrase: phrase,
      proximityLevel: proximity.level,
      proximityPhrase: proximity.phrase,
      isHazard,
      isApproaching,
      areaRatio,
      priorityScore,
      description,
      ageEstimate,
      source: det.source ?? 'local',
    });
  }

  return enriched.sort((a, b) => b.priorityScore - a.priorityScore);
}

/**
 * Lightweight temporal filter that prevents 1-frame low-confidence hallucinations
 * while emitting high-confidence and dangerously close hazards immediately with zero lag.
 */
export class DetectionStabilityFilter {
  private lastSeenByClass = new Map<string, number>();

  constructor(
    private readonly instantConfidence = 0.56,
    private readonly confirmWindowMs = 1300,
  ) {}

  filter(detections: EnrichedDetection[], nowMs: number): EnrichedDetection[] {
    const result: EnrichedDetection[] = [];
    const seenThisFrame = new Set<string>();

    for (const det of detections) {
      const key = `${det.label.toLowerCase()}:${det.direction}`;
      seenThisFrame.add(key);

      if (
        det.source === 'enhanced' ||
        det.score >= this.instantConfidence ||
        det.proximityLevel === 'danger' ||
        (det.isHazard && det.score >= 0.48)
      ) {
        this.lastSeenByClass.set(key, nowMs);
        result.push(det);
        continue;
      }

      const prevSeen = this.lastSeenByClass.get(key);
      this.lastSeenByClass.set(key, nowMs);
      if (prevSeen !== undefined && nowMs - prevSeen <= this.confirmWindowMs) {
        result.push(det);
      }
    }

    for (const [key, timestamp] of this.lastSeenByClass.entries()) {
      if (!seenThisFrame.has(key) && nowMs - timestamp > this.confirmWindowMs) {
        this.lastSeenByClass.delete(key);
      }
    }

    return result;
  }

  reset(): void {
    this.lastSeenByClass.clear();
  }
}
