import type { ReactNode } from 'react';
import { useAuth } from '../hooks/useAuth';
import { auth } from '../lib/firebase';

interface ProtectedRouteProps {
  children: ReactNode;
  onRedirectLogin: () => void;
}

export function ProtectedRoute({ children, onRedirectLogin }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const activeUser = user ?? auth.currentUser;

  if (loading) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-2xl items-center justify-center px-4 py-16">
        <div role="status" aria-live="polite" className="text-center">
          <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-[var(--border-subtle)] border-t-[#22D3EE]" />
          <p className="mt-4 text-sm text-[#A1A1AA]">Checking your session...</p>
        </div>
      </main>
    );
  }

  if (!activeUser) {
    return (
      <main className="mx-auto flex min-h-[60vh] max-w-xl items-center justify-center px-4 py-16">
        <section className="surface-card w-full rounded-2xl p-8 text-center">
          <h1 className="font-display text-2xl font-semibold text-white">
            Sign in required
          </h1>
          <p className="mt-3 text-sm text-[#A1A1AA]">
            This page is protected. Please sign in with your Blind Assist account to
            continue.
          </p>
          <button
            type="button"
            onClick={onRedirectLogin}
            className="mt-6 min-h-[44px] w-full rounded-lg bg-[var(--accent-primary)] px-6 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            Go to Sign In
          </button>
        </section>
      </main>
    );
  }

  return <>{children}</>;
}
