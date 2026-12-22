import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { validateSignupForm } from '../utils/validation';

interface SignupProps {
  onNavigate: (path: string) => void;
}

function GoogleIcon() {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function Signup({ onNavigate }: SignupProps) {
  const { user, loading, signInWithGoogle, signUpWithEmail } = useAuth();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [googleSubmitting, setGoogleSubmitting] = useState(false);

  useEffect(() => {
    if (!loading && user) {
      onNavigate('/dashboard');
    }
  }, [loading, onNavigate, user]);

  const handleGoogleSignIn = async () => {
    setServerError(null);
    setSuccessMessage(null);
    setGoogleSubmitting(true);
    const { error } = await signInWithGoogle(true);
    setGoogleSubmitting(false);

    if (error) {
      setServerError(error);
      return;
    }

    onNavigate('/dashboard');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setServerError(null);
    setSuccessMessage(null);

    const validation = validateSignupForm(fullName, email, password, confirmPassword);
    setErrors(validation.errors);
    if (!validation.valid) return;

    setSubmitting(true);
    const { user: createdUser, error } = await signUpWithEmail(fullName, email, password);
    setSubmitting(false);

    if (error || !createdUser) {
      setServerError(error || 'Unable to create your account.');
      return;
    }

    // Dashboard shows the signed-in state plus the email verification banner & resend action
    onNavigate('/dashboard');
  };

  if (!loading && user) {
    return null;
  }

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-[75vh] max-w-md items-center px-4 py-14 sm:px-6"
    >
      <section className="surface-card w-full rounded-2xl p-7 sm:p-8">
        <h1 className="font-display text-2xl font-semibold text-white">
          Create your account
        </h1>
        <p className="mt-2 text-sm text-[#A1A1AA]">
          Save your speech speed, voice preferences, and accessibility theme securely with
          Firebase.
        </p>

        {serverError && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 py-3 text-sm text-white"
          >
            {serverError}
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-[var(--success)]/40 bg-[var(--success-bg)] px-4 py-3 text-sm text-white"
          >
            {successMessage}
          </div>
        )}

        <button
          type="button"
          onClick={handleGoogleSignIn}
          disabled={googleSubmitting || submitting}
          className="mt-6 flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-[var(--border-strong)] bg-white px-5 text-sm font-semibold text-[#0A0A10] transition-colors hover:bg-[#E4E4E7] disabled:opacity-60 cursor-pointer"
        >
          <GoogleIcon />
          {googleSubmitting ? 'Opening Google...' : 'Continue with Google'}
        </button>

        <div className="my-5 flex items-center gap-3" aria-hidden="true">
          <div className="h-px flex-1 bg-[var(--border-subtle)]" />
          <span className="text-xs text-[#A1A1AA]">or with email</span>
          <div className="h-px flex-1 bg-[var(--border-subtle)]" />
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="signup-name" className="block text-sm font-medium text-[#E4E4E7]">
              Full name
            </label>
            <input
              id="signup-name"
              type="text"
              autoComplete="name"
              maxLength={120}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              aria-invalid={Boolean(errors.fullName)}
              aria-describedby={errors.fullName ? 'signup-name-error' : undefined}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 text-sm text-white placeholder-[#71717A]"
              placeholder="Alex Rivera"
            />
            {errors.fullName && (
              <p id="signup-name-error" role="alert" className="mt-1.5 text-xs text-[var(--danger)]">
                {errors.fullName}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="signup-email" className="block text-sm font-medium text-[#E4E4E7]">
              Email address
            </label>
            <input
              id="signup-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              aria-invalid={Boolean(errors.email)}
              aria-describedby={errors.email ? 'signup-email-error' : undefined}
              className="mt-1.5 min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 text-sm text-white placeholder-[#71717A]"
              placeholder="you@example.com"
            />
            {errors.email && (
              <p id="signup-email-error" role="alert" className="mt-1.5 text-xs text-[var(--danger)]">
                {errors.email}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-password"
              className="block text-sm font-medium text-[#E4E4E7]"
            >
              Password
            </label>
            <div className="relative mt-1.5">
              <input
                id="signup-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-invalid={Boolean(errors.password)}
                aria-describedby={errors.password ? 'signup-password-error' : 'signup-password-hint'}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 pr-12 text-sm text-white placeholder-[#71717A]"
                placeholder="At least 8 characters"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {errors.password ? (
              <p
                id="signup-password-error"
                role="alert"
                className="mt-1.5 text-xs text-[var(--danger)]"
              >
                {errors.password}
              </p>
            ) : (
              <p id="signup-password-hint" className="mt-1.5 text-xs text-[#A1A1AA]">
                Use at least 8 characters with letters and numbers.
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="signup-confirm"
              className="block text-sm font-medium text-[#E4E4E7]"
            >
              Confirm password
            </label>
            <div className="relative mt-1.5">
              <input
                id="signup-confirm"
                type={showConfirm ? 'text' : 'password'}
                autoComplete="new-password"
                maxLength={128}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                aria-invalid={Boolean(errors.confirmPassword)}
                aria-describedby={errors.confirmPassword ? 'signup-confirm-error' : undefined}
                className="min-h-[46px] w-full rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 pr-12 text-sm text-white placeholder-[#71717A]"
                placeholder="Re-enter your password"
              />
              <button
                type="button"
                onClick={() => setShowConfirm((prev) => !prev)}
                aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#A1A1AA] hover:text-white cursor-pointer"
              >
                {showConfirm ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {errors.confirmPassword && (
              <p
                id="signup-confirm-error"
                role="alert"
                className="mt-1.5 text-xs text-[var(--danger)]"
              >
                {errors.confirmPassword}
              </p>
            )}
          </div>

          <button
            type="submit"
            disabled={submitting || googleSubmitting}
            className="min-h-[48px] w-full rounded-xl bg-[var(--accent-primary)] px-6 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
          >
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>

          <p className="text-center text-xs leading-relaxed text-[#A1A1AA]">
            Google Sign-In works immediately. Email/Password registration requires enabling
            Email/Password in Firebase Authentication and verifying your email.
          </p>
        </form>

        <p className="mt-6 text-center text-sm text-[#A1A1AA]">
          Already have an account?{' '}
          <a
            href="#/login"
            onClick={(e) => {
              e.preventDefault();
              onNavigate('/login');
            }}
            className="font-semibold text-[#22D3EE] hover:underline"
          >
            Sign in
          </a>
        </p>
      </section>
    </main>
  );
}
