import type { SpeechPriority } from '../types';
import { clampSpeechSpeed, clampSpeechVolume } from '../utils/validation';

export interface SpeakOptions {
  rate?: number;
  volume?: number;
  lang?: string;
  voiceURI?: string;
  priority?: SpeechPriority;
  interrupt?: boolean;
  playAlertTone?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
  onCancel?: () => void;
}

const PRIORITY_RANK: Record<SpeechPriority, number> = {
  normal: 0,
  medium: 1,
  close: 2,
  danger: 3,
};

let activePriority: SpeechPriority = 'normal';
let isCurrentlySpeaking = false;
let activeCancelHandler: (() => void) | null = null;
let audioCtx: AudioContext | null = null;
let interruptTimer: number | null = null;

function flushActiveCancelHandler(): void {
  const cb = activeCancelHandler;
  activeCancelHandler = null;
  cb?.();
}

export function isSpeechSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  );
}

/**
 * Scores installed browser voices to automatically pick the clearest,
 * most natural human-like English voice and avoid robotic fallbacks.
 */
function scoreVoiceNaturalness(voice: SpeechSynthesisVoice, targetLang: string): number {
  const name = voice.name.toLowerCase();
  const lang = voice.lang.toLowerCase();
  const targetPrefix = targetLang.split('-')[0].toLowerCase();

  let score = 0;
  if (lang === targetLang.toLowerCase()) score += 45;
  else if (lang.startsWith(targetPrefix)) score += 30;
  else return -100;

  // Strongly prefer modern neural/natural/enhanced human voices
  if (/natural|neural|online|enhanced|premium/.test(name)) score += 60;
  if (/aria|jenny|guy|sonia|libby|samantha|ava|allison|karen|moira|serena|daniel|oliver/.test(name)) {
    score += 40;
  }
  if (/google us english|google uk english/.test(name)) score += 32;
  if (/siri|microsoft/.test(name)) score += 16;

  // Penalize robotic / legacy voices
  if (/espeak|festival|compact|fred|ralph|albert|bells|zarvox|trinoids|whisper/.test(name)) {
    score -= 80;
  }
  if (voice.localService) score += 6; // Low latency

  return score;
}

export function getAvailableVoices(langPrefix = 'en'): SpeechSynthesisVoice[] {
  if (!isSpeechSupported()) return [];
  const voices = window.speechSynthesis.getVoices();
  if (!langPrefix) return voices;
  const prefix = langPrefix.split('-')[0].toLowerCase();
  const matching = voices.filter((v) => v.lang.toLowerCase().startsWith(prefix));
  const pool = matching.length > 0 ? matching : voices;
  return [...pool].sort(
    (a, b) => scoreVoiceNaturalness(b, langPrefix) - scoreVoiceNaturalness(a, langPrefix),
  );
}

export function selectBestVoice(
  lang: string,
  preferredVoiceURI?: string,
): SpeechSynthesisVoice | null {
  if (!isSpeechSupported()) return null;
  const all = window.speechSynthesis.getVoices();
  if (all.length === 0) return null;

  if (preferredVoiceURI) {
    const exact = all.find((v) => v.voiceURI === preferredVoiceURI);
    if (exact) return exact;
  }

  const ranked = [...all].sort(
    (a, b) => scoreVoiceNaturalness(b, lang) - scoreVoiceNaturalness(a, lang),
  );
  return ranked[0] ?? null;
}

/**
 * Plays a short, crisp acoustic warning earcon via Web Audio API so blind users
 * hear imminent danger in < 50ms before TTS begins speaking.
 */
export function playProximityAlertTone(
  priority: SpeechPriority,
  volume = 1.0,
): void {
  if (typeof window === 'undefined') return;
  if (priority !== 'danger' && priority !== 'close') return;

  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtx) {
      audioCtx = new AudioCtor();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }

    const now = audioCtx.currentTime;
    const gainLevel = Math.max(0.08, Math.min(0.45, volume * (priority === 'danger' ? 0.42 : 0.22)));

    const scheduleBeep = (startOffset: number, freq: number, duration: number) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = priority === 'danger' ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.linearRampToValueAtTime(gainLevel, now + startOffset + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.01);
    };

    if (priority === 'danger') {
      scheduleBeep(0, 880, 0.11);
      scheduleBeep(0.12, 1175, 0.14);
    } else {
      scheduleBeep(0, 620, 0.1);
    }
  } catch {
    // Web Audio unavailable — proceed smoothly with speech only
  }
}

/**
 * Plays a gentle, warm rising chime when "Hey Eye" wakes conversation mode.
 */
export function playWakeChime(volume = 0.7): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

    const now = audioCtx.currentTime;
    const peak = Math.max(0.05, Math.min(0.24, volume * 0.16));

    const playTone = (offset: number, freq: number, dur: number) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(peak, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    };

    playTone(0, 523.25, 0.14); // C5
    playTone(0.09, 659.25, 0.18); // E5
  } catch {
    // Silent fallback when Web Audio is unavailable
  }
}

/**
 * Plays a soft descending chime when the companion goes back to sleep.
 */
export function playSleepChime(volume = 0.6): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!audioCtx) audioCtx = new AudioCtor();
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

    const now = audioCtx.currentTime;
    const peak = Math.max(0.04, Math.min(0.18, volume * 0.12));

    const playTone = (offset: number, freq: number, dur: number) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(peak, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
    };

    playTone(0, 587.33, 0.13); // D5
    playTone(0.09, 440, 0.18); // A4
  } catch {
    // Silent fallback
  }
}

export function stopSpeaking(): void {
  if (interruptTimer !== null) {
    window.clearTimeout(interruptTimer);
    interruptTimer = null;
  }
  activePriority = 'normal';
  isCurrentlySpeaking = false;
  flushActiveCancelHandler();
  if (!isSpeechSupported()) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore browser cancellation quirks
  }
}

/**
 * Speaks with natural voice selection, priority-based volume/rate/pitch prosody,
 * and immediate preemption for close/danger alerts.
 */
export function speakText(text: string, options: SpeakOptions = {}): boolean {
  if (!isSpeechSupported() || !text.trim()) {
    options.onEnd?.();
    return false;
  }

  const priority: SpeechPriority = options.priority ?? 'normal';
  const incomingRank = PRIORITY_RANK[priority];
  const currentRank = PRIORITY_RANK[activePriority];

  // Never let lower-priority descriptions cut off active close/danger warnings
  if (isCurrentlySpeaking && incomingRank < currentRank && !options.interrupt) {
    return false;
  }

  const shouldInterrupt =
    Boolean(options.interrupt) || (isCurrentlySpeaking && incomingRank > currentRank);

  if (!shouldInterrupt && window.speechSynthesis.speaking && window.speechSynthesis.pending) {
    return false;
  }

  if (options.playAlertTone) {
    playProximityAlertTone(priority, options.volume ?? 1.0);
  }

  // Per-priority natural prosody: calm for far, louder and urgent for danger
  const baseRate = clampSpeechSpeed(options.rate ?? 0.96);
  const baseVol = clampSpeechVolume(options.volume ?? 1.0);

  let rate = baseRate;
  let pitch = 1.0;
  let volume = baseVol;

  switch (priority) {
    case 'danger':
      rate = Math.min(1.26, Math.max(1.02, baseRate * 1.05));
      pitch = 1.15;
      volume = 1.0; // Always noticeably louder for critical danger stop alerts
      break;
    case 'close':
      rate = Math.min(1.22, Math.max(0.98, baseRate * 1.02));
      pitch = 1.08;
      volume = Math.max(baseVol, 0.96);
      break;
    case 'medium':
      rate = Math.max(0.85, baseRate * 0.98);
      pitch = 1.02;
      volume = Math.min(1, baseVol * 0.92);
      break;
    case 'normal':
    default:
      rate = Math.max(0.82, baseRate * 0.94);
      pitch = 1.0;
      volume = Math.min(1, baseVol * 0.82);
      break;
  }

  const dispatchSpeak = () => {
    try {
      const utterance = new SpeechSynthesisUtterance(text.trim());
      utterance.rate = clampSpeechSpeed(rate);
      utterance.volume = clampSpeechVolume(volume);
      utterance.pitch = pitch;
      utterance.lang = options.lang ?? 'en-US';

      const bestVoice = selectBestVoice(utterance.lang, options.voiceURI);
      if (bestVoice) {
        utterance.voice = bestVoice;
      }

      activePriority = priority;
      isCurrentlySpeaking = true;
      activeCancelHandler = options.onCancel ?? null;

      utterance.onstart = () => {
        activePriority = priority;
        isCurrentlySpeaking = true;
        activeCancelHandler = options.onCancel ?? null;
        options.onStart?.();
      };
      utterance.onend = () => {
        if (activePriority === priority) {
          activePriority = 'normal';
          isCurrentlySpeaking = false;
          activeCancelHandler = null;
        }
        options.onEnd?.();
      };
      utterance.onerror = () => {
        if (activePriority === priority) {
          activePriority = 'normal';
          isCurrentlySpeaking = false;
          activeCancelHandler = null;
        }
        options.onEnd?.();
      };

      window.speechSynthesis.speak(utterance);
    } catch {
      isCurrentlySpeaking = false;
      activePriority = 'normal';
      activeCancelHandler = null;
      options.onEnd?.();
    }
  };

  try {
    if (shouldInterrupt) {
      if (interruptTimer !== null) {
        window.clearTimeout(interruptTimer);
        interruptTimer = null;
      }
      flushActiveCancelHandler();
      window.speechSynthesis.cancel();
      // Tiny async yield avoids Chrome silently dropping utterances right after cancel()
      interruptTimer = window.setTimeout(() => {
        interruptTimer = null;
        dispatchSpeak();
      }, 15);
      return true;
    }

    dispatchSpeak();
    return true;
  } catch {
    options.onEnd?.();
    return false;
  }
}
