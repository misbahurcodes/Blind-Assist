import { useEffect, useState } from 'react';
import { ArrowRight, LogOut, MailCheck, Settings as SettingsIcon, Video } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { resendVerificationEmail } from '../services/authService';
import { fetchUserActivity } from '../services/dataService';
import type { UserActivity } from '../types';

interface DashboardProps {
  onNavigate: (path: string) => void;
}

export function Dashboard({ onNavigate }: DashboardProps) {
  const { user, profile, settings, signOut } = useAuth();
  const [activities, setActivities] = useState<UserActivity[]>([]);
  const [loadingActivity, setLoadingActivity] = useState(true);
  const [verificationStatus, setVerificationStatus] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    let active = true;
    if (!user || !user.emailVerified) {
      setActivities([]);
      setLoadingActivity(false);
      return;
    }

    fetchUserActivity(user.uid, 10)
      .then((rows) => {
        if (!active) return;
        setActivities(rows);
        setLoadingActivity(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadingActivity(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  const handleLogout = async () => {
    await signOut();
    onNavigate('/');
  };

  const handleResendVerification = async () => {
    setResending(true);
    setVerificationStatus(null);
    const { error } = await resendVerificationEmail();
    setResending(false);
    setVerificationStatus(
      error || 'Verification email sent. Please check your inbox and then refresh this page.',
    );
  };

  const displayName =
    profile?.full_name ||
    user?.displayName ||
    user?.email?.split('@')[0] ||
    'Member';

  const memberSince = profile?.created_at || user?.metadata?.creationTime || '';

  return (
    <main id="main-content" className="mx-auto max-w-6xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-subtle)] pb-8">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight text-white">
            Welcome, {displayName}
          </h1>
          <p className="mt-1.5 text-sm text-[#A1A1AA]">{profile?.email || user?.email}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/settings')}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-4 text-sm font-medium text-white transition-colors hover:bg-white/10 whitespace-nowrap cursor-pointer"
          >
            <SettingsIcon className="h-4 w-4" aria-hidden="true" />
            Settings
          </button>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-subtle)] px-4 text-sm font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-bg)] whitespace-nowrap cursor-pointer"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Log Out
          </button>
        </div>
      </div>

      {user && !user.emailVerified && (
        <div
          role="status"
          className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-amber-500/35 bg-amber-950/25 px-5 py-4"
        >
          <div className="flex items-start gap-3">
            <MailCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" aria-hidden="true" />
            <div>
              <p className="text-sm font-semibold text-white">
                Verify your email to enable cloud sync
              </p>
              <p className="mt-0.5 text-xs text-[#D4D4D8]">
                {verificationStatus ||
                  'Your voice settings stay saved locally in this browser until your email address is verified.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={resending}
            onClick={handleResendVerification}
            className="min-h-[40px] rounded-lg border border-amber-400/50 px-4 text-xs font-semibold text-white transition-colors hover:bg-amber-400/15 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {resending ? 'Sending...' : 'Resend verification email'}
          </button>
        </div>
      )}

      {/* Primary Action Strip */}
      <section className="mt-8 grid gap-5 lg:grid-cols-12">
        <div className="surface-card rounded-2xl p-7 lg:col-span-8">
          <h2 className="font-display text-2xl font-semibold text-white">
            Visual Assistance Studio
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#A1A1AA]">
            Open your device camera to detect surrounding objects with TensorFlow.js
            COCO-SSD and receive directional audio feedback. Camera video is processed
            strictly on-device.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/assistance')}
            className="mt-6 inline-flex min-h-[52px] items-center justify-center gap-2.5 rounded-xl bg-[var(--accent-primary)] px-8 text-base font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] cursor-pointer"
          >
            <Video className="h-5 w-5" aria-hidden="true" />
            Start Assistance
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="surface-card rounded-2xl p-6 lg:col-span-4">
          <h2 className="font-display text-lg font-semibold text-white">
            Active Preferences
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <dt className="text-[#A1A1AA]">Voice guidance</dt>
              <dd className="font-medium text-white">
                {settings.voice_enabled ? 'Enabled' : 'Muted'}
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <dt className="text-[#A1A1AA]">Speech speed</dt>
              <dd className="font-mono tabular-nums text-white">
                {settings.speech_speed.toFixed(1)}x
              </dd>
            </div>
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-2.5">
              <dt className="text-[#A1A1AA]">Volume</dt>
              <dd className="font-mono tabular-nums text-white">
                {Math.round(settings.speech_volume * 100)}%
              </dd>
            </div>
            <div className="flex items-center justify-between">
              <dt className="text-[#A1A1AA]">Theme</dt>
              <dd className="font-medium text-white">
                {settings.theme_preference === 'high-contrast'
                  ? 'High Contrast'
                  : 'Obsidian Dark'}
              </dd>
            </div>
          </dl>
        </div>
      </section>

      {/* Recent Activity */}
      <section className="surface-card mt-6 rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-white">Recent Activity</h2>
        {loadingActivity ? (
          <p className="mt-4 text-sm text-[#A1A1AA]">Loading recent activity...</p>
        ) : activities.length === 0 ? (
          <p className="mt-4 text-sm text-[#A1A1AA]">
            No activity recorded yet. Start an assistance session to see your recent log
            here.
          </p>
        ) : (
          <ul className="mt-4 divide-y divide-[var(--border-subtle)]">
            {activities.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <div>
                  <p className="font-medium text-white">{item.description}</p>
                  <p className="text-xs text-[#A1A1AA]">{item.activity_type}</p>
                </div>
                <time
                  dateTime={item.created_at}
                  className="font-mono text-xs tabular-nums text-[#A1A1AA]"
                >
                  {new Date(item.created_at).toLocaleString()}
                </time>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Profile Info */}
      <section className="surface-card mt-6 rounded-2xl p-6">
        <h2 className="font-display text-lg font-semibold text-white">
          Profile Information
        </h2>
        <div className="mt-4 grid gap-4 text-sm sm:grid-cols-3">
          <div>
            <p className="text-xs text-[#A1A1AA]">Full name</p>
            <p className="mt-1 font-medium text-white">{displayName}</p>
          </div>
          <div>
            <p className="text-xs text-[#A1A1AA]">Email</p>
            <p className="mt-1 font-medium text-white">{profile?.email || user?.email}</p>
          </div>
          <div>
            <p className="text-xs text-[#A1A1AA]">Member since</p>
            <p className="mt-1 font-mono tabular-nums text-white">
              {memberSince ? new Date(memberSince).toLocaleDateString() : '—'}
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
