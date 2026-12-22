import { Mic, MicOff, Volume2 } from 'lucide-react';
import type { AssistantMode } from '../types';

interface GlobalMicBarProps {
  mode: AssistantMode;
  micEnabled: boolean;
  onToggleMic: () => void;
  onOpenAssistance: () => void;
}

export function GlobalMicBar({
  mode,
  micEnabled,
  onToggleMic,
  onOpenAssistance,
}: GlobalMicBarProps) {
  if (!micEnabled && mode === 'off') return null;

  const statusText =
    mode === 'conversation'
      ? 'Eye is listening — speak now'
      : mode === 'thinking'
        ? 'Eye is thinking...'
        : mode === 'speaking'
          ? 'Eye is speaking'
          : mode === 'error'
            ? 'Mic issue'
            : 'Listening for "Hey Eye"';

  return (
    <div
      role="region"
      aria-label="Active microphone indicator"
      className="fixed bottom-4 right-4 z-[80] flex items-center gap-2.5 rounded-2xl border border-[#22D3EE]/50 bg-[#0A0A12]/95 px-3.5 py-2.5 shadow-2xl"
    >
      <div className="flex items-center gap-2 text-xs text-white">
        {mode === 'speaking' ? (
          <Volume2 className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
        ) : micEnabled ? (
          <Mic className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
        ) : (
          <MicOff className="h-4 w-4 text-rose-300" aria-hidden="true" />
        )}
        <span className="font-medium whitespace-nowrap">{statusText}</span>
      </div>
      <button
        type="button"
        onClick={onOpenAssistance}
        className="rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-xs font-medium text-[#D4D4D8] hover:text-white cursor-pointer whitespace-nowrap"
      >
        Open
      </button>
      <button
        type="button"
        onClick={onToggleMic}
        aria-label="Turn microphone off"
        className="inline-flex h-8 items-center gap-1 rounded-lg bg-rose-600 px-2.5 text-xs font-semibold text-white hover:bg-rose-500 cursor-pointer whitespace-nowrap"
      >
        <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
        Off
      </button>
    </div>
  );
}
