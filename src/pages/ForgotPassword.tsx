import { useState, type FormEvent } from 'react';
import { sendPasswordReset } from '../services/authService';
import { validateForgotPasswordForm } from '../utils/validation';

interface ForgotPasswordProps {
  onNavigate: (path: string) => void;
}

export function ForgotPassword({ onNavigate }: ForgotPasswordProps) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const validation = validateForgotPasswordForm(email);
    if (!validation.valid) {
      setError(validation.errors.email);
      return;
    }

    setSubmitting(true);
    const { error: apiError } = await sendPasswordReset(email);
    setSubmitting(false);

    if (apiError) {
      setError(apiError);
      return;
    }

    setSuccess(
      'If an account exists for that email address, a password reset link has been sent.',
    );
  };

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[75vh] max-w-md items-center px-4 py-14 sm:px-6"
    >
      <section className="surface-card w-full rounded-2xl p-7 sm:p-8">
        <h1 className="font-display text-2xl font-semibold text-white">
          Reset your password
        </h1>
        <p className="mt-2 text-sm text-[#A1A1AA]">
          Enter your email address and Firebase will send a secure link to reset your password.
          If you sign in with Google, manage your password in your Google account.
        </p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-4">
          {error && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 py-3 text-sm text-white"
            >
              {error}
            </div>
          )}

          {success && (
            <div
              role="status"
              className="rounded-xl border border-[var(--success)]/40 bg-[var(--success-bg)] px-4 py-3 text-sm text-white"
            >
              {success}
            </div>
          )}

          <div>
            <label htmlFor="reset-email" className="block text-sm font-medium text-[#E4E4E7]">
              Email address
            </label>
            <input
              id="reset-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 text-sm text-white placeholder-[#71717A]"
              placeholder="you@example.com"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[48px] w-full rounded-xl bg-[var(--accent-primary)] px-6 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Sending link...' : 'Send Reset Link'}
          </button>
        </form>

        <p className="mt-6 text-center text-sm text-[#A1A1AA]">
          Remembered your password?{' '}
          <a
            href="#/login"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/login');
            }}
            className="font-semibold text-[#22D3EE] hover:underline"
          >
            Return to Sign In
          </a>
        </p>
      </section>
    </main>
  );
}
