import type { EnrichedDetection, ProximityLevel, SpeechPriority } from '../types';

export interface SpeechDecision {
  shouldSpeak: boolean;
  interrupt: boolean;
  priority: SpeechPriority;
  playAlertTone: boolean;
  key: string;
  message: string;
}

const LEVEL_RANK: Record<ProximityLevel, number> = {
  far: 0,
  medium: 1,
  close: 2,
  danger: 3,
};

function levelToPriority(level: ProximityLevel): SpeechPriority {
  if (level === 'danger') return 'danger';
  if (level === 'close') return 'close';
  if (level === 'medium') return 'medium';
  return 'normal';
}

export class SpeechCooldownTracker {
  private lastSpokenByKey = new Map<string, number>();
  private lastGlobalSpokenAt = -Infinity;
  private lastDangerSpokenAt = -Infinity;
  private lastPrimaryKey = '';
  private activeLevelByObject = new Map<string, ProximityLevel>();
  private readonly perObjectCooldownMs: number;
  private readonly globalCooldownMs: number;
  private readonly dangerRepeatMs: number;

  constructor(
    perObjectCooldownMs = 4200,
    globalCooldownMs = 1700,
    dangerRepeatMs = 2400,
  ) {
    this.perObjectCooldownMs = perObjectCooldownMs;
    this.globalCooldownMs = globalCooldownMs;
    this.dangerRepeatMs = dangerRepeatMs;
  }

  /**
   * Decides whether a detection should be spoken immediately based on strict priority:
   * 1. danger  -> interrupts everything immediately, bypasses normal queue
   * 2. close   -> interrupts medium/normal speech
   * 3. medium  -> announces cleanly on cooldown or escalation
   * 4. normal  -> calm low-priority descriptions
   *
   * Automatically resets warning state when an object moves further away so
   * returning danger triggers immediately again.
   */
  evaluate(detection: EnrichedDetection | null | undefined, nowMs: number): SpeechDecision {
    if (!detection) {
      return {
        shouldSpeak: false,
        interrupt: false,
        priority: 'normal',
        playAlertTone: false,
        key: '',
        message: '',
      };
    }

    const level: ProximityLevel =
      detection.proximityLevel ??
      (detection.closeness === 'very-close'
        ? 'close'
        : detection.closeness === 'nearby'
          ? 'medium'
          : 'far');
    const priority = levelToPriority(level);
    const objectKey = `${detection.spokenName}:${detection.direction}`;
    const key = `${objectKey}:${level}`;

    const previousLevel = this.activeLevelByObject.get(objectKey);
    const escalated =
      previousLevel === undefined ? false : LEVEL_RANK[level] > LEVEL_RANK[previousLevel];
    const movedAway =
      previousLevel !== undefined && LEVEL_RANK[level] < LEVEL_RANK[previousLevel];

    if (movedAway) {
      // Reset higher-level cooldowns so if the object rushes back in, warning fires immediately
      this.lastSpokenByKey.delete(`${objectKey}:danger`);
      this.lastSpokenByKey.delete(`${objectKey}:close`);
      if (level === 'far') {
        this.lastDangerSpokenAt = -Infinity;
      }
    }
    this.activeLevelByObject.set(objectKey, level);

    // 1. CRITICAL: Dangerously close bypasses the regular announcement queue
    if (priority === 'danger') {
      const elapsedDanger = nowMs - this.lastDangerSpokenAt;
      const isFreshDanger = previousLevel !== 'danger';
      if (!isFreshDanger && elapsedDanger < this.dangerRepeatMs) {
        return {
          shouldSpeak: false,
          interrupt: false,
          priority,
          playAlertTone: false,
          key,
          message: detection.description,
        };
      }

      this.lastDangerSpokenAt = nowMs;
      this.lastGlobalSpokenAt = nowMs;
      this.lastSpokenByKey.set(key, nowMs);
      this.lastPrimaryKey = key;
      return {
        shouldSpeak: true,
        interrupt: true,
        priority,
        playAlertTone: true,
        key,
        message: detection.description,
      };
    }

    const lastForKey = this.lastSpokenByKey.get(key) ?? -Infinity;
    const elapsedForKey = nowMs - lastForKey;
    const elapsedGlobal = nowMs - this.lastGlobalSpokenAt;

    // 2. Close warning: interrupts calm speech on fresh escalation or after close cooldown
    if (priority === 'close') {
      const closeCooldown = Math.min(this.perObjectCooldownMs, 3000);
      if (!escalated && elapsedForKey < closeCooldown) {
        return {
          shouldSpeak: false,
          interrupt: false,
          priority,
          playAlertTone: false,
          key,
          message: detection.description,
        };
      }

      const isDifferentPrimary = key !== this.lastPrimaryKey;
      this.lastSpokenByKey.set(key, nowMs);
      this.lastGlobalSpokenAt = nowMs;
      this.lastPrimaryKey = key;
      return {
        shouldSpeak: true,
        interrupt: escalated || isDifferentPrimary,
        priority,
        playAlertTone: true,
        key,
        message: detection.description,
      };
    }

    // 3 & 4. Medium / Normal: prevent repetitive chatter
    if (!escalated && elapsedForKey < this.perObjectCooldownMs) {
      return {
        shouldSpeak: false,
        interrupt: false,
        priority,
        playAlertTone: false,
        key,
        message: detection.description,
      };
    }

    if (!escalated && elapsedGlobal < this.globalCooldownMs) {
      return {
        shouldSpeak: false,
        interrupt: false,
        priority,
        playAlertTone: false,
        key,
        message: detection.description,
      };
    }

    this.lastSpokenByKey.set(key, nowMs);
    this.lastGlobalSpokenAt = nowMs;
    this.lastPrimaryKey = key;

    // Prune stale keys to prevent unbounded growth during long sessions
    if (this.lastSpokenByKey.size > 48) {
      for (const [entryKey, timestamp] of this.lastSpokenByKey.entries()) {
        if (nowMs - timestamp > this.perObjectCooldownMs * 4) {
          this.lastSpokenByKey.delete(entryKey);
        }
      }
    }

    return {
      shouldSpeak: true,
      interrupt: false,
      priority,
      playAlertTone: false,
      key,
      message: detection.description,
    };
  }

  /**
   * Call when no dangerous objects remain anywhere in view so future danger alerts fire immediately.
   */
  notifyNoDangerInFrame(): void {
    for (const [objKey, level] of this.activeLevelByObject.entries()) {
      if (level === 'danger') {
        this.activeLevelByObject.set(objKey, 'far');
      }
    }
    this.lastDangerSpokenAt = -Infinity;
  }

  reset(): void {
    this.lastSpokenByKey.clear();
    this.activeLevelByObject.clear();
    this.lastGlobalSpokenAt = -Infinity;
    this.lastDangerSpokenAt = -Infinity;
    this.lastPrimaryKey = '';
  }
}
