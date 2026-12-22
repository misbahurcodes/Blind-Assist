import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Play, RefreshCw, ScanSearch, Square, Users, Zap } from 'lucide-react';
import { CameraView } from '../components/CameraView';
import { HeyEyePanel } from '../components/HeyEyePanel';
import { ThreeDEye } from '../components/ThreeDEye';
import { VoiceAssistant } from '../components/VoiceAssistant';
import { useAuth } from '../hooks/useAuth';
import { useCamera } from '../hooks/useCamera';
import { useObjectDetection } from '../hooks/useObjectDetection';
import { logUserActivity } from '../services/dataService';
import { speakText, stopSpeaking, type SpeakOptions } from '../services/voiceService';
import type {
  AssistanceStatus,
  AssistantMode,
  ConversationMessage,
  DetectionMode,
  EnrichedDetection,
  ProximityLevel,
  SpeechPriority,
  UserSettings,
} from '../types';
import { SpeechCooldownTracker } from '../utils/speechQueue';

export interface CompanionPanelBridge {
  mode: AssistantMode;
  micEnabled: boolean;
  speechRecognitionSupported: boolean;
  micError: string | null;
  liveTranscript: string;
  messages: ConversationMessage[];
  onToggleMic: () => void;
  onPushToTalk: () => void;
  onSendMessage: (text: string) => void;
  onStopSpeaking: () => void;
  onClearHistory: () => void;
}

interface AssistanceProps {
  onNavigate: (path: string) => void;
  onLiveSceneChange?: (detections: EnrichedDetection[], cameraActive: boolean) => void;
  companion?: CompanionPanelBridge;
}

const GUIDANCE_CARD_STYLE: Record<ProximityLevel, string> = {
  danger: 'border-red-500 bg-red-950/75 shadow-[0_0_28px_rgba(239,68,68,0.28)]',
  close: 'border-amber-400/80 bg-amber-950/45',
  medium: 'border-[#22D3EE]/60 bg-[#07151c]',
  far: 'border-[var(--border-subtle)] bg-[var(--bg-surface)]',
};

const LEVEL_BADGE_STYLE: Record<ProximityLevel, string> = {
  danger: 'text-red-300',
  close: 'text-amber-300',
  medium: 'text-[#22D3EE]',
  far: 'text-[#A1A1AA]',
};

const LEVEL_LABEL: Record<ProximityLevel, string> = {
  danger: 'Danger — Stop',
  close: 'Very Close Warning',
  medium: 'Approaching / Nearby',
  far: 'Clear / Far',
};

export function Assistance({ onNavigate, onLiveSceneChange, companion }: AssistanceProps) {
  const { user, settings, updateSettings } = useAuth();
  const [assistanceStatus, setAssistanceStatus] = useState<AssistanceStatus>('idle');
  const [detectionMode, setDetectionMode] = useState<DetectionMode>('accurate');
  const [enhancedScanEnabled, setEnhancedScanEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('blind_assist_enhanced_scan_v1');
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [announcement, setAnnouncement] = useState(
    'Assistance is idle. Press Start Assistance to open your camera and begin object detection.',
  );
  const [lastSpokenMessage, setLastSpokenMessage] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);

  const toggleEnhancedScan = useCallback(() => {
    setEnhancedScanEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('blind_assist_enhanced_scan_v1', String(next));
      } catch {
        // Ignore storage restrictions
      }
      return next;
    });
  }, []);

  const trackerRef = useRef(new SpeechCooldownTracker(4200, 1700, 2400));
  const settingsRef = useRef<UserSettings>(settings);
  settingsRef.current = settings;

  const ageEstimationEnabled = settings.age_estimation_enabled ?? true;

  const speakFeedback = useCallback(
    (
      message: string,
      options: {
        interrupt?: boolean;
        priority?: SpeechPriority;
        playAlertTone?: boolean;
        forceSpeakError?: boolean;
      } = {},
    ) => {
      const {
        interrupt = false,
        priority = 'normal',
        playAlertTone = false,
        forceSpeakError = false,
      } = options;
      setAnnouncement(message);
      if (!forceSpeakError && !settingsRef.current.voice_enabled) return;

      const speakOpts: SpeakOptions = {
        rate: settingsRef.current.speech_speed,
        volume: settingsRef.current.speech_volume,
        lang: settingsRef.current.preferred_language,
        voiceURI: settingsRef.current.preferred_voice_uri,
        priority,
        interrupt,
        playAlertTone,
        onStart: () => {
          setIsSpeaking(true);
          setLastSpokenMessage(message);
        },
        onEnd: () => {
          setIsSpeaking(false);
        },
      };

      const spoke = speakText(message, speakOpts);
      if (spoke) {
        setLastSpokenMessage(message);
      }
    },
    [],
  );

  const handleTopDetection = useCallback(
    (top: EnrichedDetection | null, all: EnrichedDetection[]) => {
      const hasDanger = all.some((d) => d.proximityLevel === 'danger');
      if (!hasDanger) {
        trackerRef.current.notifyNoDangerInFrame();
      }
      if (!top) return;

      const decision = trackerRef.current.evaluate(top, Date.now());
      if (decision.shouldSpeak) {
        speakFeedback(decision.message, {
          interrupt: decision.interrupt,
          priority: decision.priority,
          playAlertTone: decision.playAlertTone,
        });
      }
    },
    [speakFeedback],
  );

  const {
    videoRef,
    status: cameraStatus,
    errorMessage: cameraError,
    facingMode,
    startCamera,
    stopCamera,
    toggleFacingMode,
  } = useCamera();

  const {
    modelStatus,
    modelError,
    enhancedStatus,
    enhancedError,
    detections,
    frameSize,
    isDetecting,
    startDetection,
    stopDetection,
    triggerEnhancedScan,
  } = useObjectDetection({
    videoRef,
    intervalMs: 180,
    minConfidence: 0.46,
    mirrored: facingMode === 'user',
    mode: detectionMode,
    ageEstimationEnabled,
    enhancedScanEnabled,
    isSignedIn: Boolean(user),
    onTopDetection: handleTopDetection,
  });

  const handleScanNow = useCallback(async () => {
    const { detections: found, error } = await triggerEnhancedScan();
    if (error) {
      speakFeedback(error, { interrupt: true, priority: 'close', forceSpeakError: true });
      return;
    }
    if (found.length > 0) {
      const summary = found
        .slice(0, 4)
        .map((d) => `${d.spokenName} ${d.direction}`)
        .join(', ');
      speakFeedback(`I see ${summary}.`, { interrupt: true, priority: 'medium' });
    } else {
      speakFeedback('No additional everyday objects spotted in this frame.', {
        interrupt: true,
        priority: 'normal',
      });
    }
  }, [speakFeedback, triggerEnhancedScan]);

  const stopAll = useCallback(() => {
    setAssistanceStatus('stopping');
    stopDetection();
    stopCamera();
    stopSpeaking();
    trackerRef.current.reset();
    setIsSpeaking(false);
    setAssistanceStatus('idle');
    setAnnouncement('Assistance stopped. Camera and voice feedback are off.');
    if (user) {
      logUserActivity(
        user.uid,
        Boolean(user.emailVerified),
        'assistance_stop',
        'Stopped live visual assistance session.',
      );
    }
  }, [stopCamera, stopDetection, user]);

  const startAll = useCallback(async () => {
    setAssistanceStatus('initializing');
    trackerRef.current.reset();
    setAnnouncement('Requesting camera permission and loading AI object detection model.');

    const camError = await startCamera(facingMode);
    if (camError) {
      setAssistanceStatus('error');
      speakFeedback(camError.message, { interrupt: true, priority: 'close', forceSpeakError: true });
      return;
    }

    const started = await startDetection();
    if (!started) {
      stopCamera();
      setAssistanceStatus('error');
      speakFeedback('Unable to load the AI detection model.', {
        interrupt: true,
        priority: 'close',
        forceSpeakError: true,
      });
      return;
    }

    setAssistanceStatus('active');
    speakFeedback('Visual assistance started. Scanning your surroundings.', {
      interrupt: true,
      priority: 'medium',
    });
    if (user) {
      logUserActivity(
        user.uid,
        Boolean(user.emailVerified),
        'assistance_start',
        'Started live visual assistance session.',
      );
    }
  }, [facingMode, speakFeedback, startCamera, startDetection, stopCamera, user]);

  const handleStopSpeech = useCallback(() => {
    stopSpeaking();
    setIsSpeaking(false);
    setAnnouncement('Voice playback stopped.');
  }, []);

  const handleTestVoice = useCallback(() => {
    speakFeedback('Blind Assist voice guidance is ready. Normal alerts sound calm and clear.', {
      interrupt: true,
      priority: 'normal',
    });
  }, [speakFeedback]);

  const handleUpdateSettings = useCallback(
    (partial: Partial<UserSettings>) => {
      updateSettings(partial);
    },
    [updateSettings],
  );

  useEffect(() => {
    onLiveSceneChange?.(detections, cameraStatus === 'active');
  }, [cameraStatus, detections, onLiveSceneChange]);

  useEffect(() => {
    return () => {
      onLiveSceneChange?.([], false);
      stopDetection();
      stopCamera();
      stopSpeaking();
    };
  }, [onLiveSceneChange, stopCamera, stopDetection]);

  const topDetection = detections[0] ?? null;
  const activeLevel: ProximityLevel = topDetection?.proximityLevel ?? 'far';
  const hasUrgentObject = activeLevel === 'danger' || activeLevel === 'close';

  return (
    <main id="main-content" className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8 lg:py-10">
      {/* Screen-reader live region (assertive when dangerously close) */}
      <div
        role="status"
        aria-live={activeLevel === 'danger' ? 'assertive' : 'polite'}
        aria-atomic="true"
        className="sr-only-live"
      >
        {announcement}
      </div>

      {/* Header row */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-6">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-3xl">
            Live Visual Assistance
          </h1>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Real-time on-device vision · Approximate proximity alerts · Privacy-first age groups
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-[#D4D4D8]">
          <span>
            Camera:{' '}
            <strong className="font-medium text-white">
              {cameraStatus === 'active'
                ? 'Active'
                : cameraStatus === 'requesting'
                  ? 'Requesting'
                  : cameraStatus === 'permission-denied'
                    ? 'Denied'
                    : cameraStatus === 'unavailable'
                      ? 'Unavailable'
                      : 'Idle'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            AI Model:{' '}
            <strong className="font-medium text-white">
              {modelStatus === 'ready'
                ? detectionMode === 'fast'
                  ? 'Ready (Fast)'
                  : 'Ready (Accurate)'
                : modelStatus === 'loading'
                  ? 'Loading'
                  : modelStatus === 'error'
                    ? 'Error'
                    : 'Idle'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            Voice:{' '}
            <strong className="font-medium text-white">
              {isSpeaking ? 'Speaking' : settings.voice_enabled ? 'On' : 'Muted'}
            </strong>
          </span>
        </div>
      </div>

      {/* Main grid */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        {/* Camera + Primary Controls */}
        <div className="space-y-5 lg:col-span-8">
          <CameraView
            videoRef={videoRef}
            status={cameraStatus}
            errorMessage={cameraError}
            detections={detections}
            frameSize={frameSize}
            facingMode={facingMode}
          />

          {(cameraError || modelError || enhancedError) && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 py-3 text-sm text-white"
            >
              {cameraError || modelError || enhancedError}
            </div>
          )}

          {/* High-contrast accessible primary actions */}
          <div className="flex flex-col gap-3 sm:flex-row">
            {assistanceStatus === 'active' || assistanceStatus === 'initializing' ? (
              <button
                type="button"
                onClick={stopAll}
                className="inline-flex min-h-[58px] flex-1 items-center justify-center gap-2.5 rounded-xl bg-rose-600 px-6 text-base font-semibold text-white transition-colors hover:bg-rose-500 cursor-pointer"
              >
                <Square className="h-5 w-5 fill-current" aria-hidden="true" />
                Stop Assistance
              </button>
            ) : (
              <button
                type="button"
                onClick={startAll}
                className="inline-flex min-h-[58px] flex-1 items-center justify-center gap-2.5 rounded-xl bg-[var(--accent-primary)] px-6 text-base font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
              >
                <Play className="h-5 w-5 fill-current" aria-hidden="true" />
                Start Assistance
              </button>
            )}

            <button
              type="button"
              onClick={toggleFacingMode}
              className="inline-flex min-h-[58px] items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] px-6 text-sm font-semibold text-white transition-colors hover:bg-white/10 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              {facingMode === 'environment' ? 'Use Front Camera' : 'Use Back Camera'}
            </button>
          </div>

          {/* Detection Speed / Accuracy & Age Group Controls */}
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 py-3">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
              <span className="text-xs font-medium text-[#D4D4D8]">Detection mode:</span>
              <div className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-black/40 p-0.5">
                <button
                  type="button"
                  onClick={() => setDetectionMode('accurate')}
                  aria-pressed={detectionMode === 'accurate'}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    detectionMode === 'accurate'
                      ? 'bg-[#22D3EE] text-black'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  Accurate
                </button>
                <button
                  type="button"
                  onClick={() => setDetectionMode('fast')}
                  aria-pressed={detectionMode === 'fast'}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    detectionMode === 'fast'
                      ? 'bg-[#22D3EE] text-black'
                      : 'text-[#A1A1AA] hover:text-white'
                  }`}
                >
                  Fast
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
              <button
                type="button"
                onClick={toggleEnhancedScan}
                aria-pressed={enhancedScanEnabled}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  enhancedScanEnabled
                    ? 'border-[#22D3EE]/60 bg-[#22D3EE]/15 text-white'
                    : 'border-[var(--border-subtle)] bg-transparent text-[#A1A1AA] hover:text-white'
                }`}
              >
                <ScanSearch className="h-3.5 w-3.5 text-[#22D3EE]" aria-hidden="true" />
                Deep Scan: {enhancedScanEnabled ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={handleScanNow}
                disabled={assistanceStatus !== 'active' || enhancedStatus === 'scanning'}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-white/5 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-45 cursor-pointer"
              >
                {enhancedStatus === 'scanning' ? 'Scanning…' : 'Scan Now'}
              </button>

              <button
                type="button"
                onClick={() =>
                  handleUpdateSettings({ age_estimation_enabled: !ageEstimationEnabled })
                }
                aria-pressed={ageEstimationEnabled}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  ageEstimationEnabled
                    ? 'border-[#A78BFA]/60 bg-[#A78BFA]/15 text-white'
                    : 'border-[var(--border-subtle)] bg-transparent text-[#A1A1AA] hover:text-white'
                }`}
              >
                <Users className="h-3.5 w-3.5 text-[#A78BFA]" aria-hidden="true" />
                Age: {ageEstimationEnabled ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          {/* Live Status Announcement Banner — styled by proximity level */}
          <div
            className={`rounded-2xl border p-5 transition-colors ${GUIDANCE_CARD_STYLE[activeLevel]}`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-medium text-[#D4D4D8]">
                {activeLevel === 'danger' && (
                  <AlertTriangle className="h-4 w-4 text-red-400" aria-hidden="true" />
                )}
                Current guidance
              </p>
              {topDetection && (
                <span className={`text-xs font-semibold ${LEVEL_BADGE_STYLE[activeLevel]}`}>
                  {LEVEL_LABEL[activeLevel]}
                </span>
              )}
            </div>
            <p
              className={`mt-1.5 font-display font-semibold text-white ${
                activeLevel === 'danger' ? 'text-2xl tracking-tight text-red-100' : 'text-xl'
              }`}
            >
              {topDetection ? topDetection.description : announcement}
            </p>
            {topDetection && (
              <p className="mt-1.5 text-xs text-[#D4D4D8]">
                {topDetection.label}
                {topDetection.spokenName === 'person' && topDetection.ageEstimate
                  ? ` · Est. age group: ${topDetection.ageEstimate.label}`
                  : ''}{' '}
                · {topDetection.confidencePercent}% confidence · {topDetection.direction} ·{' '}
                {topDetection.proximityPhrase}
              </p>
            )}
          </div>
        </div>

        {/* Right rail: 3D Acoustic Eye + Voice Controls + Detections List */}
        <aside className="space-y-5 lg:col-span-4">
          <ThreeDEye
            isActive={assistanceStatus === 'active'}
            isDetecting={detections.length > 0}
            isSpeaking={isSpeaking}
            hasUrgentObject={hasUrgentObject}
            pauseWhileCameraHeavy={isDetecting}
          />

          {companion && <HeyEyePanel {...companion} />}

          <VoiceAssistant
            settings={settings}
            isSpeaking={isSpeaking}
            lastSpokenMessage={lastSpokenMessage}
            onUpdateSettings={handleUpdateSettings}
            onStopSpeech={handleStopSpeech}
            onTestVoice={handleTestVoice}
          />

          <section aria-label="Detected objects" className="surface-card rounded-2xl p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-white">
                Detected Objects
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#A1A1AA]">
                {detections.length}
              </span>
            </div>

            {detections.length === 0 ? (
              <p className="mt-3 text-sm text-[#A1A1AA]">
                {assistanceStatus === 'active'
                  ? 'No objects above confidence threshold in view right now.'
                  : 'Detections will appear here once camera assistance is active.'}
              </p>
            ) : (
              <ul className="mt-3 divide-y divide-[var(--border-subtle)]">
                {detections.map((det) => (
                  <li
                    key={det.id}
                    className={`flex items-center justify-between gap-3 py-2.5 text-sm ${
                      det.proximityLevel === 'danger'
                        ? 'rounded-lg bg-red-950/50 px-2.5'
                        : det.proximityLevel === 'close'
                          ? 'rounded-lg bg-amber-950/30 px-2.5'
                          : ''
                    }`}
                  >
                    <div>
                      <p className="font-medium capitalize text-white">
                        {det.label}
                        {det.spokenName === 'person' && det.ageEstimate && (
                          <span className="ml-1.5 text-xs font-normal text-[#A78BFA]">
                            (~{det.ageEstimate.label})
                          </span>
                        )}
                      </p>
                      <p className={`text-xs ${LEVEL_BADGE_STYLE[det.proximityLevel]}`}>
                        {det.direction} · {det.proximityPhrase}
                        {det.isApproaching ? ' · approaching' : ''}
                      </p>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-[#22D3EE]">
                      {det.confidencePercent}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>

      {/* Mandatory safety & AI estimate honesty disclaimer */}
      <div className="mt-8 rounded-2xl border border-[var(--border-subtle)] bg-[#08080e] px-5 py-4">
        <p className="text-xs leading-relaxed text-[#A1A1AA]">
          <strong className="text-[#D4D4D8]">Important safety &amp; estimate notice:</strong>{' '}
          Proximity levels (far, medium, close, danger) and person age groups are approximate
          AI estimates — never exact distance measurements or exact ages. Fast hazard detection
          and age groups run on-device. When you are signed in and{' '}
          <strong className="text-[#D4D4D8]">Deep Scan</strong> is turned On, periodic single
          snapshots are analyzed via the app&apos;s authenticated server-side vision model (not
          saved) so small and soft everyday items like pens, pillows, blankets, keys, and stairs
          can be recognized. Turn Deep Scan Off anytime to stay strictly on-device. Blind Assist
          does not perform facial recognition and does not replace a white cane, guide dog, or
          professional mobility assistance.
        </p>
        <div className="mt-2 flex flex-wrap gap-4 text-xs">
          <button
            type="button"
            onClick={() => onNavigate('/settings')}
            className="font-medium text-[#22D3EE] hover:underline cursor-pointer"
          >
            Open full settings
          </button>
          {user && (
            <button
              type="button"
              onClick={() => onNavigate('/dashboard')}
              className="font-medium text-[#A1A1AA] hover:text-white hover:underline cursor-pointer"
            >
              Return to dashboard
            </button>
          )}
        </div>
      </div>
    </main>
  );
}
