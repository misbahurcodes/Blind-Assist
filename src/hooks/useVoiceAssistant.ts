import { useCallback, useEffect, useRef, useState } from 'react';
import { askAssistantServer } from '../services/assistantService';
import {
  playSleepChime,
  playWakeChime,
  speakText,
  stopSpeaking,
} from '../services/voiceService';
import type {
  AssistantMode,
  ConversationMessage,
  EnrichedDetection,
  UserSettings,
} from '../types';
import {
  answerLocallyFromContext,
  buildOfflineFallbackReply,
  buildSceneContextSummary,
  buildWakeGreeting,
  describeSurroundings,
  detectWakeWord,
  getHelpText,
  matchVoiceCommand,
  stripLeadingWakeWord,
} from '../utils/assistantBrain';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

interface UseVoiceAssistantOptions {
  settings: UserSettings;
  isSignedIn: boolean;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onNavigate: (path: string) => void;
  onSignOut: () => void;
  getLiveScene: () => { detections: EnrichedDetection[]; cameraActive: boolean };
}

const CONVERSATION_IDLE_MS = 22_000;
const GREETING_COOLDOWN_MS = 5 * 60_000;

export function useVoiceAssistant({
  settings,
  isSignedIn,
  onUpdateSettings,
  onNavigate,
  onSignOut,
  getLiveScene,
}: UseVoiceAssistantOptions) {
  const speechRecognitionSupported = getSpeechRecognitionCtor() !== null;
  const [micEnabled, setMicEnabled] = useState(false);
  const [mode, setMode] = useState<AssistantMode>('off');
  const [micError, setMicError] = useState<string | null>(null);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [messages, setMessages] = useState<ConversationMessage[]>([]);

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const restartTimerRef = useRef<number | null>(null);
  const sleepTimerRef = useRef<number | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const micEnabledRef = useRef(false);
  const modeRef = useRef<AssistantMode>('off');
  const isSpeakingRef = useRef(false);
  const lastSpokenRef = useRef('');
  const lastGreetedAtRef = useRef(0);
  const pushToTalkActiveRef = useRef(false);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const isSignedInRef = useRef(isSignedIn);
  isSignedInRef.current = isSignedIn;
  const messagesRef = useRef(messages);
  messagesRef.current = messages;
  const getLiveSceneRef = useRef(getLiveScene);
  getLiveSceneRef.current = getLiveScene;
  const onUpdateSettingsRef = useRef(onUpdateSettings);
  onUpdateSettingsRef.current = onUpdateSettings;
  const onNavigateRef = useRef(onNavigate);
  onNavigateRef.current = onNavigate;
  const onSignOutRef = useRef(onSignOut);
  onSignOutRef.current = onSignOut;

  const setAssistantMode = useCallback((next: AssistantMode) => {
    modeRef.current = next;
    setMode(next);
  }, []);

  const clearSleepTimer = useCallback(() => {
    if (sleepTimerRef.current !== null) {
      window.clearTimeout(sleepTimerRef.current);
      sleepTimerRef.current = null;
    }
  }, []);

  const scheduleSleep = useCallback(() => {
    clearSleepTimer();
    sleepTimerRef.current = window.setTimeout(() => {
      if (modeRef.current === 'conversation') {
        playSleepChime(settingsRef.current.speech_volume);
        setAssistantMode(micEnabledRef.current ? 'wake-listening' : 'off');
      }
    }, CONVERSATION_IDLE_MS);
  }, [clearSleepTimer, setAssistantMode]);

  const appendMessage = useCallback((role: 'user' | 'assistant', text: string) => {
    const cleaned = text.trim();
    if (!cleaned) return;
    setMessages((prev) => [
      ...prev.slice(-24),
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        role,
        text: cleaned,
        timestamp: Date.now(),
      },
    ]);
  }, []);

  const speakAssistantReply = useCallback(
    (text: string, options: { resumeConversation?: boolean } = {}) => {
      const { resumeConversation = true } = options;
      const cleaned = text.trim();
      if (!cleaned) return;
      lastSpokenRef.current = cleaned;
      isSpeakingRef.current = true;
      setAssistantMode('speaking');

      const spoke = speakText(cleaned, {
        rate: settingsRef.current.speech_speed,
        volume: settingsRef.current.speech_volume,
        lang: settingsRef.current.preferred_language,
        voiceURI: settingsRef.current.preferred_voice_uri,
        priority: 'medium',
        interrupt: true,
        onEnd: () => {
          isSpeakingRef.current = false;
          if (pushToTalkActiveRef.current) {
            pushToTalkActiveRef.current = false;
            setAssistantMode(micEnabledRef.current ? 'wake-listening' : 'off');
            return;
          }
          if (resumeConversation && micEnabledRef.current) {
            setAssistantMode('conversation');
            scheduleSleep();
          } else if (micEnabledRef.current) {
            setAssistantMode('wake-listening');
          } else {
            setAssistantMode('off');
          }
        },
        onCancel: () => {
          isSpeakingRef.current = false;
          pushToTalkActiveRef.current = false;
          abortControllerRef.current?.abort();
          setAssistantMode(micEnabledRef.current ? 'wake-listening' : 'off');
        },
      });

      if (!spoke) {
        isSpeakingRef.current = false;
        setAssistantMode(
          resumeConversation && micEnabledRef.current
            ? 'conversation'
            : micEnabledRef.current
              ? 'wake-listening'
              : 'off',
        );
      }
    },
    [scheduleSleep, setAssistantMode],
  );

  const stopAllSpeaking = useCallback(() => {
    abortControllerRef.current?.abort();
    stopSpeaking();
    isSpeakingRef.current = false;
    setAssistantMode(micEnabledRef.current ? 'conversation' : 'off');
    if (micEnabledRef.current) scheduleSleep();
  }, [scheduleSleep, setAssistantMode]);

  const handleUtterance = useCallback(
    async (rawUtterance: string, fromWake = false) => {
      const cleaned = stripLeadingWakeWord(rawUtterance).trim();
      if (!cleaned) {
        if (fromWake) {
          const recentlyGreeted = Date.now() - lastGreetedAtRef.current < GREETING_COOLDOWN_MS;
          lastGreetedAtRef.current = Date.now();
          const greeting = buildWakeGreeting(recentlyGreeted);
          appendMessage('assistant', greeting);
          speakAssistantReply(greeting, { resumeConversation: true });
        }
        return;
      }

      appendMessage('user', cleaned);
      clearSleepTimer();

      const command = matchVoiceCommand(cleaned);
      if (command === 'stop') {
        stopAllSpeaking();
        return;
      }
      if (command === 'sleep') {
        playSleepChime(settingsRef.current.speech_volume);
        const bye = "Going back to sleep. Say 'Hey Eye' whenever you need me.";
        appendMessage('assistant', bye);
        speakAssistantReply(bye, { resumeConversation: false });
        return;
      }
      if (command === 'repeat') {
        const last = lastSpokenRef.current || 'Nothing has been spoken yet in this session.';
        appendMessage('assistant', last);
        speakAssistantReply(last, { resumeConversation: true });
        return;
      }
      if (command === 'louder') {
        const nextVol = Math.min(1.0, Math.round((settingsRef.current.speech_volume + 0.15) * 100) / 100);
        onUpdateSettingsRef.current({ speech_volume: nextVol });
        const msg = `Volume increased to ${Math.round(nextVol * 100)} percent.`;
        appendMessage('assistant', msg);
        speakAssistantReply(msg, { resumeConversation: true });
        return;
      }
      if (command === 'slower') {
        const nextRate = Math.max(0.6, Math.round((settingsRef.current.speech_speed - 0.15) * 100) / 100);
        onUpdateSettingsRef.current({ speech_speed: nextRate });
        const msg = `Okay, I'll speak slower now.`;
        appendMessage('assistant', msg);
        speakAssistantReply(msg, { resumeConversation: true });
        return;
      }
      if (command === 'help') {
        const help = getHelpText();
        appendMessage('assistant', help);
        speakAssistantReply(help, { resumeConversation: true });
        return;
      }
      if (command === 'sign-in') {
        const msg = 'Great! Opening the accessible sign-in screen. For your privacy, please type your password there.';
        appendMessage('assistant', msg);
        onNavigateRef.current('/login');
        speakAssistantReply(msg, { resumeConversation: false });
        return;
      }
      if (command === 'guest') {
        const msg = "No problem! You can continue as a guest. Say 'start assistance' or ask me what's around you anytime.";
        appendMessage('assistant', msg);
        speakAssistantReply(msg, { resumeConversation: true });
        return;
      }
      if (command === 'sign-out') {
        onSignOutRef.current();
        const msg = 'You have been signed out. Let me know if you want to turn off the microphone too.';
        appendMessage('assistant', msg);
        speakAssistantReply(msg, { resumeConversation: false });
        return;
      }
      if (command === 'open-assistance') {
        onNavigateRef.current('/assistance');
        const msg = 'Opening live visual assistance. Press Start Assistance to activate your camera.';
        appendMessage('assistant', msg);
        speakAssistantReply(msg, { resumeConversation: true });
        return;
      }

      const { detections, cameraActive } = getLiveSceneRef.current();
      if (command === 'describe') {
        const summary = describeSurroundings(detections, cameraActive);
        appendMessage('assistant', summary);
        speakAssistantReply(summary, { resumeConversation: true });
        return;
      }

      // Grounded instant local answer for common environmental/greeting/weather/password questions
      const localReply = answerLocallyFromContext(cleaned, detections, cameraActive, messagesRef.current);
      if (localReply) {
        appendMessage('assistant', localReply);
        speakAssistantReply(localReply, { resumeConversation: true });
        return;
      }

      // Open-ended conversational question → call authenticated server-side Gemini endpoint when signed in
      if (isSignedInRef.current) {
        setAssistantMode('thinking');
        abortControllerRef.current?.abort();
        const controller = new AbortController();
        abortControllerRef.current = controller;
        const sceneSummary = buildSceneContextSummary(detections, cameraActive);
        const { reply, error } = await askAssistantServer(
          cleaned,
          messagesRef.current,
          sceneSummary,
          controller.signal,
        );
        if (controller.signal.aborted) return;

        if (reply) {
          appendMessage('assistant', reply);
          speakAssistantReply(reply, { resumeConversation: true });
          return;
        }

        const fallback = error || buildOfflineFallbackReply(detections, cameraActive);
        appendMessage('assistant', fallback);
        speakAssistantReply(fallback, { resumeConversation: true });
        return;
      }

      const guestFallback = buildOfflineFallbackReply(detections, cameraActive);
      appendMessage('assistant', guestFallback);
      speakAssistantReply(guestFallback, { resumeConversation: true });
    },
    [appendMessage, clearSleepTimer, setAssistantMode, speakAssistantReply, stopAllSpeaking],
  );

  const stopRecognitionEngine = useCallback(() => {
    if (restartTimerRef.current !== null) {
      window.clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    const rec = recognitionRef.current;
    recognitionRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        rec.abort();
      } catch {
        // Ignore already-stopped errors
      }
    }
  }, []);

  const startRecognitionSession = useCallback(
    (singleShot = false) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        setMicError('Speech recognition is unavailable in this browser. Use the text box below instead.');
        setAssistantMode('error');
        return;
      }

      stopRecognitionEngine();
      const rec = new Ctor();
      rec.continuous = !singleShot;
      rec.interimResults = true;
      rec.lang = settingsRef.current.preferred_language || 'en-US';

      rec.onresult = (event) => {
        // Ignore mic echoes while Eye is actively speaking unless the user explicitly interrupts
        let interim = '';
        let finalText = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalText += ` ${text}`;
          } else {
            interim += ` ${text}`;
          }
        }

        const preview = (finalText || interim).trim();
        if (preview) {
          setLiveTranscript(preview);
        }

        if (!finalText.trim()) return;
        const spoken = finalText.trim();
        setLiveTranscript('');

        // Allow interrupting speech anytime with "stop talking" or "Hey Eye"
        const quickCmd = matchVoiceCommand(spoken);
        if (isSpeakingRef.current) {
          if (quickCmd === 'stop') {
            stopAllSpeaking();
          } else if (detectWakeWord(spoken).matched) {
            stopSpeaking();
            isSpeakingRef.current = false;
            playWakeChime(settingsRef.current.speech_volume);
            void handleUtterance(detectWakeWord(spoken).remainder, true);
          }
          return;
        }

        if (singleShot) {
          pushToTalkActiveRef.current = true;
          stopRecognitionEngine();
          void handleUtterance(spoken, false);
          return;
        }

        const wake = detectWakeWord(spoken);
        if (wake.matched) {
          playWakeChime(settingsRef.current.speech_volume);
          setAssistantMode('conversation');
          scheduleSleep();
          void handleUtterance(wake.remainder, true);
          return;
        }

        if (modeRef.current === 'conversation') {
          void handleUtterance(spoken, false);
        }
      };

      rec.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          micEnabledRef.current = false;
          setMicEnabled(false);
          setMicError(
            'Microphone permission was denied. Enable microphone access in your browser settings to use Hey Eye.',
          );
          setAssistantMode('error');
          stopRecognitionEngine();
          return;
        }
        if (event.error === 'no-speech' || event.error === 'aborted') {
          return;
        }
        setMicError('Voice recognition paused briefly. Press Enable Mic or Push to Talk to retry.');
      };

      rec.onend = () => {
        if (singleShot) {
          if (!isSpeakingRef.current) {
            setAssistantMode(micEnabledRef.current ? 'wake-listening' : 'off');
          }
          return;
        }
        if (micEnabledRef.current) {
          restartTimerRef.current = window.setTimeout(() => {
            if (micEnabledRef.current) {
              startRecognitionSession(false);
            }
          }, 350);
        }
      };

      recognitionRef.current = rec;
      try {
        rec.start();
      } catch {
        // Ignore rapid restart race
      }
    },
    [handleUtterance, scheduleSleep, setAssistantMode, stopAllSpeaking, stopRecognitionEngine],
  );

  const requestMicPermissionAndStart = useCallback(async (): Promise<boolean> => {
    setMicError(null);
    if (!getSpeechRecognitionCtor()) {
      setMicError('Hands-free speech recognition is not supported in this browser. Type your question below instead.');
      setAssistantMode('error');
      return false;
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        setMicError('Microphone permission is required for Hey Eye. Please allow microphone access and try again.');
        setAssistantMode('error');
        return false;
      }
    }

    micEnabledRef.current = true;
    setMicEnabled(true);
    setAssistantMode('wake-listening');
    playWakeChime(settingsRef.current.speech_volume);
    startRecognitionSession(false);
    return true;
  }, [setAssistantMode, startRecognitionSession]);

  const disableMic = useCallback(() => {
    micEnabledRef.current = false;
    clearSleepTimer();
    stopRecognitionEngine();
    abortControllerRef.current?.abort();
    setLiveTranscript('');
    setMicEnabled(false);
    setMicError(null);
    setAssistantMode('off');
  }, [clearSleepTimer, setAssistantMode, stopRecognitionEngine]);

  const toggleMic = useCallback(() => {
    if (micEnabledRef.current) {
      disableMic();
    } else {
      void requestMicPermissionAndStart();
    }
  }, [disableMic, requestMicPermissionAndStart]);

  const triggerPushToTalk = useCallback(async () => {
    setMicError(null);
    if (!getSpeechRecognitionCtor()) {
      setMicError('Voice input is not supported in this browser. Use the text box below instead.');
      setAssistantMode('error');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      } catch {
        setMicError('Please allow microphone access to use Push to Talk.');
        setAssistantMode('error');
        return;
      }
    }

    stopSpeaking();
    isSpeakingRef.current = false;
    playWakeChime(settingsRef.current.speech_volume);
    setAssistantMode('conversation');
    startRecognitionSession(true);
  }, [setAssistantMode, startRecognitionSession]);

  const sendTypedMessage = useCallback(
    (text: string) => {
      const wake = detectWakeWord(text);
      if (wake.matched) {
        playWakeChime(settingsRef.current.speech_volume);
        if (micEnabledRef.current) {
          setAssistantMode('conversation');
          scheduleSleep();
        }
        if (!wake.remainder.trim()) {
          appendMessage('user', text.trim());
        }
        void handleUtterance(wake.remainder, true);
        return;
      }
      void handleUtterance(text, false);
    },
    [appendMessage, handleUtterance, scheduleSleep, setAssistantMode],
  );

  const clearHistory = useCallback(() => {
    setMessages([]);
    lastGreetedAtRef.current = 0;
  }, []);

  useEffect(() => {
    return () => {
      micEnabledRef.current = false;
      clearSleepTimer();
      stopRecognitionEngine();
      abortControllerRef.current?.abort();
    };
  }, [clearSleepTimer, stopRecognitionEngine]);

  return {
    mode,
    micEnabled,
    speechRecognitionSupported,
    micError,
    liveTranscript,
    messages,
    toggleMic,
    enableMic: requestMicPermissionAndStart,
    disableMic,
    triggerPushToTalk,
    sendTypedMessage,
    stopAllSpeaking,
    clearHistory,
  };
}
