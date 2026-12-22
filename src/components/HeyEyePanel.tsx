import { useEffect, useRef, useState, type FormEvent } from 'react';
import { HelpCircle, Mic, MicOff, Send, Square, Trash2, Volume2 } from 'lucide-react';
import type { AssistantMode, ConversationMessage } from '../types';

interface HeyEyePanelProps {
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

const MODE_LABELS: Record<AssistantMode, string> = {
  off: 'Microphone off',
  'wake-listening': 'Listening for "Hey Eye"',
  conversation: 'Listening — speak now',
  thinking: 'Thinking...',
  speaking: 'Eye is speaking',
  error: 'Microphone issue',
};

const QUICK_PROMPTS = [
  'What is in front of me?',
  'Is anyone nearby?',
  'Describe surroundings',
  'Are there any obstacles?',
];

export function HeyEyePanel({
  mode,
  micEnabled,
  speechRecognitionSupported,
  micError,
  liveTranscript,
  messages,
  onToggleMic,
  onPushToTalk,
  onSendMessage,
  onStopSpeaking,
  onClearHistory,
}: HeyEyePanelProps) {
  const [typedInput, setTypedInput] = useState('');
  const [showHelp, setShowHelp] = useState(false);
  const logRef = useRef<HTMLDivElement | null>(null);

  const isListening = mode === 'wake-listening' || mode === 'conversation';
  const isBusy = mode === 'thinking';

  useEffect(() => {
    const el = logRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages.length, isBusy]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = typedInput.trim();
    if (!cleaned) return;
    setTypedInput('');
    onSendMessage(cleaned);
  };

  return (
    <section
      aria-label="Hey Eye voice conversation assistant"
      className={`surface-card rounded-2xl p-5 transition-colors ${
        mode === 'conversation'
          ? 'border-[#22D3EE]/70 shadow-[0_0_24px_rgba(34,211,238,0.16)]'
          : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
              mode === 'conversation'
                ? 'border-[#22D3EE] bg-[#22D3EE]/20 text-[#22D3EE]'
                : mode === 'wake-listening'
                  ? 'border-[#8B5CF6]/60 bg-[#8B5CF6]/15 text-[#A78BFA]'
                  : 'border-[var(--border-subtle)] bg-white/5 text-[#A1A1AA]'
            }`}
          >
            {micEnabled ? (
              <Mic className="h-5 w-5" aria-hidden="true" />
            ) : (
              <MicOff className="h-5 w-5" aria-hidden="true" />
            )}
            {isListening && (
              <span
                aria-hidden="true"
                className={`absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full ${
                  mode === 'conversation' ? 'bg-[#22D3EE]' : 'bg-[#A78BFA]'
                }`}
              />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-base font-semibold text-white">
              &ldquo;Hey Eye&rdquo; Assistant
            </h2>
            <p
              role="status"
              aria-live="polite"
              className={`truncate text-xs ${
                mode === 'conversation'
                  ? 'text-[#22D3EE]'
                  : mode === 'error'
                    ? 'text-rose-300'
                    : 'text-[#A1A1AA]'
              }`}
            >
              {MODE_LABELS[mode]}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onToggleMic}
          aria-pressed={micEnabled}
          aria-label={micEnabled ? 'Turn microphone off' : 'Enable Hey Eye microphone listening'}
          className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
            micEnabled
              ? 'bg-rose-600 text-white hover:bg-rose-500'
              : 'bg-[var(--accent-primary)] text-[var(--accent-contrast-text)] hover:bg-[var(--accent-primary-hover)]'
          }`}
        >
          {micEnabled ? (
            <>
              <MicOff className="h-4 w-4" aria-hidden="true" />
              Mic Off
            </>
          ) : (
            <>
              <Mic className="h-4 w-4" aria-hidden="true" />
              Enable Mic
            </>
          )}
        </button>
      </div>

      {/* Explicit browser support notice & push-to-talk / help controls */}
      {!speechRecognitionSupported && (
        <p className="mt-3 rounded-xl border border-amber-500/35 bg-amber-950/25 px-3 py-2 text-xs text-amber-100">
          Continuous wake-word listening isn&apos;t supported in this browser. You can type
          your question below or use a Chromium-based browser for hands-free &ldquo;Hey
          Eye&rdquo;.
        </p>
      )}

      {micError && (
        <p
          role="alert"
          className="mt-3 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-3 py-2 text-xs text-white"
        >
          {micError}
        </p>
      )}

      <div className="mt-4 flex flex-nowrap items-center gap-1.5">
        <button
          type="button"
          onClick={onPushToTalk}
          disabled={!speechRecognitionSupported}
          aria-label="Push to talk"
          className="inline-flex min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#22D3EE]/50 bg-[#22D3EE]/10 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#22D3EE]/20 disabled:opacity-45 whitespace-nowrap cursor-pointer"
        >
          <Volume2 className="h-3.5 w-3.5 shrink-0 text-[#22D3EE]" aria-hidden="true" />
          Push to Talk
        </button>
        <button
          type="button"
          onClick={onStopSpeaking}
          aria-label="Stop talking"
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[#D4D4D8] transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap cursor-pointer"
        >
          <Square className="h-3 w-3 shrink-0 fill-current" aria-hidden="true" />
          Stop
        </button>
        <button
          type="button"
          onClick={() => setShowHelp((prev) => !prev)}
          aria-expanded={showHelp}
          className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-subtle)] px-2.5 text-xs font-medium text-[#D4D4D8] transition-colors hover:bg-white/10 hover:text-white whitespace-nowrap cursor-pointer"
        >
          <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          Commands
        </button>
      </div>

      {showHelp && (
        <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[#08080e] p-3 text-xs text-[#D4D4D8]">
          <p className="font-semibold text-white">Voice commands you can say:</p>
          <ul className="mt-1.5 grid gap-1 sm:grid-cols-2">
            <li>&ldquo;Hey Eye&rdquo; — Wake assistant</li>
            <li>&ldquo;Go to sleep&rdquo; — Pause conversation</li>
            <li>&ldquo;Describe surroundings&rdquo;</li>
            <li>&ldquo;Repeat that&rdquo;</li>
            <li>&ldquo;Speak louder&rdquo;</li>
            <li>&ldquo;Speak slower&rdquo;</li>
            <li>&ldquo;Stop talking&rdquo;</li>
            <li>&ldquo;Help me&rdquo;</li>
          </ul>
        </div>
      )}

      {/* Live transcript preview while speaking */}
      {liveTranscript && (
        <div className="mt-3 rounded-lg border border-[#22D3EE]/40 bg-[#07151c] px-3 py-2 text-xs text-[#E4E4E7]">
          <span className="font-medium text-[#22D3EE]">Heard: </span>
          {liveTranscript}
        </div>
      )}

      {/* Quick ask chips */}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            onClick={() => onSendMessage(prompt)}
            className="rounded-lg border border-[var(--border-subtle)] bg-[#08080e] px-2.5 py-1.5 text-xs text-[#D4D4D8] transition-colors hover:border-[#22D3EE]/50 hover:text-white cursor-pointer"
          >
            {prompt}
          </button>
        ))}
      </div>

      {/* In-memory conversation transcript */}
      <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[#08080e] p-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
          <span className="text-xs font-medium text-[#A1A1AA]">
            Session conversation (not saved)
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#A1A1AA] hover:text-white cursor-pointer"
            >
              <Trash2 className="h-3 w-3" aria-hidden="true" />
              Clear
            </button>
          )}
        </div>

        <div
          ref={logRef}
          aria-live="polite"
          aria-relevant="additions"
          className="mt-2 max-h-52 space-y-2 overflow-y-auto pr-1 text-xs"
        >
          {messages.length === 0 ? (
            <p className="py-2 text-[#A1A1AA]">
              Say &ldquo;Hey Eye&rdquo;, press Push to Talk, or ask a question below.
            </p>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`rounded-lg px-3 py-2 ${
                  msg.role === 'user'
                    ? 'ml-6 bg-[#8B5CF6]/20 text-white'
                    : 'mr-6 bg-white/5 text-[#E4E4E7]'
                }`}
              >
                <span className="font-semibold text-[#22D3EE]">
                  {msg.role === 'user' ? 'You: ' : 'Eye: '}
                </span>
                {msg.text}
              </div>
            ))
          )}
          {isBusy && (
            <p className="px-2 py-1 text-[#A1A1AA]">Eye is thinking...</p>
          )}
        </div>
      </div>

      {/* Accessible text input fallback */}
      <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
        <label htmlFor="hey-eye-input" className="sr-only">
          Ask Eye a question
        </label>
        <input
          id="hey-eye-input"
          type="text"
          maxLength={320}
          value={typedInput}
          onChange={(e) => setTypedInput(e.target.value)}
          placeholder="Type a question for Eye..."
          className="min-h-[42px] flex-1 rounded-lg border border-[var(--border-subtle)] bg-[#08080e] px-3 text-xs text-white placeholder-[#71717A] focus:border-[#22D3EE] focus:outline-none"
        />
        <button
          type="submit"
          aria-label="Send message to Eye"
          disabled={!typedInput.trim() || isBusy}
          className="inline-flex min-h-[42px] w-11 shrink-0 items-center justify-center rounded-lg bg-[var(--accent-primary)] text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-45 cursor-pointer"
        >
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
