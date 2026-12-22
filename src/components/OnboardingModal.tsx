import { useEffect, useRef } from 'react';
import { Mic, ShieldCheck, Volume2, X } from 'lucide-react';

interface OnboardingModalProps {
  open: boolean;
  onSignIn: () => void;
  onContinueGuest: (enableVoiceMic: boolean) => void;
  onReadAloud: () => void;
}

export function OnboardingModal({
  open,
  onSignIn,
  onContinueGuest,
  onReadAloud,
}: OnboardingModalProps) {
  const titleRef = useRef<HTMLHeadingElement | null>(null);
  const onDismissRef = useRef(onContinueGuest);
  onDismissRef.current = onContinueGuest;

  useEffect(() => {
    if (!open) return;
    const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    titleRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismissRef.current(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      prevFocus?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 px-4 py-6"
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="onboarding-title"
        aria-describedby="onboarding-desc"
        className="surface-card relative w-full max-w-lg rounded-2xl border border-[#22D3EE]/35 p-6 shadow-2xl sm:p-8"
      >
        <button
          type="button"
          onClick={() => onContinueGuest(false)}
          aria-label="Close welcome dialog and continue as guest"
          className="absolute right-4 top-4 flex h-10 w-10 items-center justify-center rounded-lg text-[#A1A1AA] transition-colors hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="pr-10">
          <h2
            ref={titleRef}
            id="onboarding-title"
            tabIndex={-1}
            className="font-display text-2xl font-semibold tracking-tight text-white focus:outline-none"
          >
            Welcome to Blind Assist
          </h2>
          <p id="onboarding-desc" className="mt-2 text-sm leading-relaxed text-[#D4D4D8]">
            I&apos;m <strong className="text-white">Eye</strong>, your personal vision
            companion. Say <strong className="text-[#22D3EE]">&ldquo;Hey Eye&rdquo;</strong>{' '}
            after enabling the microphone to talk naturally and ask about what&apos;s around
            you.
          </p>
        </div>

        <ul className="mt-5 space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[#08080e] p-4 text-xs leading-relaxed text-[#D4D4D8]">
          <li className="flex items-start gap-3">
            <Mic className="mt-0.5 h-4 w-4 shrink-0 text-[#22D3EE]" aria-hidden="true" />
            <span>
              <strong className="text-white">Microphone:</strong> Requested only when you
              turn on voice assistant mode. Turn it off anytime. Conversations stay in
              memory and are never recorded or stored.
            </span>
          </li>
          <li className="flex items-start gap-3">
            <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#A78BFA]" aria-hidden="true" />
            <span>
              <strong className="text-white">Camera &amp; Password Safety:</strong> Camera
              access starts only when you press Start Assistance. Never speak passwords
              aloud — always use the secure sign-in form.
            </span>
          </li>
        </ul>

        <div className="mt-5">
          <button
            type="button"
            onClick={onReadAloud}
            className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] px-4 text-sm font-medium text-[#22D3EE] transition-colors hover:bg-[#22D3EE]/10 cursor-pointer"
          >
            <Volume2 className="h-4 w-4" aria-hidden="true" />
            Read Welcome Message Aloud
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[48px] rounded-xl bg-[var(--accent-primary)] px-5 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => onContinueGuest(false)}
            className="min-h-[48px] rounded-xl border border-[var(--border-strong)] px-5 text-sm font-semibold text-white transition-colors hover:bg-white/10 cursor-pointer"
          >
            Continue as Guest
          </button>
        </div>

        <button
          type="button"
          onClick={() => onContinueGuest(true)}
          className="mt-3 inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-[#22D3EE]/50 bg-[#22D3EE]/10 px-5 text-sm font-semibold text-white transition-colors hover:bg-[#22D3EE]/20 cursor-pointer"
        >
          <Mic className="h-4 w-4 text-[#22D3EE]" aria-hidden="true" />
          Enable &ldquo;Hey Eye&rdquo; Voice Assistant
        </button>
      </div>
    </div>
  );
}
