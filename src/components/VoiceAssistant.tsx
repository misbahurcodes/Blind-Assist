import { useEffect, useState } from 'react';
import { Volume2, VolumeX, Square } from 'lucide-react';
import { getAvailableVoices, isSpeechSupported } from '../services/voiceService';
import type { UserSettings } from '../types';

interface VoiceAssistantProps {
  settings: UserSettings;
  isSpeaking: boolean;
  lastSpokenMessage: string;
  onUpdateSettings: (partial: Partial<UserSettings>) => void;
  onStopSpeech: () => void;
  onTestVoice: () => void;
}

export function VoiceAssistant({
  settings,
  isSpeaking,
  lastSpokenMessage,
  onUpdateSettings,
  onStopSpeech,
  onTestVoice,
}: VoiceAssistantProps) {
  const supported = isSpeechSupported();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  useEffect(() => {
    if (!supported) return;

    const refreshVoices = () => {
      setVoices(getAvailableVoices(settings.preferred_language));
    };

    refreshVoices();
    const synth = window.speechSynthesis;
    synth.addEventListener?.('voiceschanged', refreshVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', refreshVoices);
    };
  }, [settings.preferred_language, supported]);

  return (
    <section
      aria-label="Voice guidance controls"
      className="surface-card rounded-2xl p-5"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              settings.voice_enabled
                ? 'border-[#22D3EE]/40 bg-[#22D3EE]/10 text-[#22D3EE]'
                : 'border-[var(--border-subtle)] bg-white/5 text-[#A1A1AA]'
            }`}
          >
            {settings.voice_enabled ? (
              <Volume2 className="h-5 w-5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-5 w-5" aria-hidden="true" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-white">
              Voice Guidance
            </h2>
            <p className="truncate text-xs text-[#A1A1AA]">
              {!supported
                ? 'Speech not supported'
                : isSpeaking
                  ? 'Speaking now'
                  : settings.voice_enabled
                    ? 'Natural voice · danger alerts'
                    : 'Muted'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onUpdateSettings({ voice_enabled: !settings.voice_enabled })}
          aria-pressed={settings.voice_enabled}
          className={`min-h-[42px] rounded-lg px-4 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            settings.voice_enabled
              ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast-text)] hover:bg-[var(--accent-primary-hover)]'
              : 'border border-[var(--border-strong)] bg-transparent text-white hover:bg-white/10'
          }`}
        >
          {settings.voice_enabled ? 'Voice On' : 'Voice Off'}
        </button>
      </div>

      {lastSpokenMessage && (
        <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 py-3">
          <p className="text-xs text-[#A1A1AA]">Latest announcement</p>
          <p className="mt-1 text-sm font-medium text-white">{lastSpokenMessage}</p>
        </div>
      )}

      {supported && (
        <div className="mt-4">
          <label htmlFor="assist-voice-select" className="block text-xs font-medium text-[#D4D4D8]">
            Voice Selection
          </label>
          <select
            id="assist-voice-select"
            value={settings.preferred_voice_uri ?? ''}
            onChange={(e) => onUpdateSettings({ preferred_voice_uri: e.target.value })}
            className="mt-1.5 w-full rounded-lg border border-[var(--border-subtle)] bg-[#08080e] px-3 py-2.5 text-sm text-white focus:border-[#22D3EE] focus:outline-none"
          >
            <option value="">Auto (Best natural voice)</option>
            {voices.map((voice) => (
              <option key={voice.voiceURI} value={voice.voiceURI}>
                {voice.name} ({voice.lang})
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="assist-speed" className="font-medium text-[#D4D4D8]">
              Speech Speed
            </label>
            <span className="font-mono tabular-nums text-[#A1A1AA]">
              {settings.speech_speed.toFixed(2)}x
            </span>
          </div>
          <input
            id="assist-speed"
            type="range"
            min={0.6}
            max={1.6}
            step={0.05}
            value={settings.speech_speed}
            onChange={(e) =>
              onUpdateSettings({ speech_speed: Number.parseFloat(e.target.value) })
            }
            className="mt-2 h-2 w-full cursor-pointer"
          />
        </div>

        <div>
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="assist-volume" className="font-medium text-[#D4D4D8]">
              Volume
            </label>
            <span className="font-mono tabular-nums text-[#A1A1AA]">
              {Math.round(settings.speech_volume * 100)}%
            </span>
          </div>
          <input
            id="assist-volume"
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={settings.speech_volume}
            onChange={(e) =>
              onUpdateSettings({ speech_volume: Number.parseFloat(e.target.value) })
            }
            className="mt-2 h-2 w-full cursor-pointer"
          />
        </div>
      </div>

      <div className="mt-5 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={onStopSpeech}
          disabled={!supported}
          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] px-4 text-sm font-medium text-white transition-colors hover:bg-white/10 disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          <Square className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
          Stop Speech
        </button>
        <button
          type="button"
          onClick={onTestVoice}
          disabled={!supported || !settings.voice_enabled}
          className="inline-flex min-h-[42px] flex-1 items-center justify-center gap-2 rounded-lg border border-[var(--border-subtle)] px-4 text-sm font-medium text-[#22D3EE] transition-colors hover:bg-[#22D3EE]/10 disabled:opacity-50 whitespace-nowrap cursor-pointer"
        >
          Test Voice
        </button>
      </div>
    </section>
  );
}
