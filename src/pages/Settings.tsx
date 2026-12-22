import { useEffect, useState, type FormEvent } from 'react';
import { Check, Volume2 } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { sendPasswordReset } from '../services/authService';
import { updateUserProfileName } from '../services/dataService';
import { speakText } from '../services/voiceService';
import type { ThemePreference } from '../types';

interface SettingsProps {
  onNavigate: (path: string) => void;
}

const LANGUAGE_OPTIONS = [
  { code: 'en-US', label: 'English (US)' },
  { code: 'en-GB', label: 'English (UK)' },
  { code: 'en-AU', label: 'English (Australia)' },
  { code: 'es-ES', label: 'Spanish' },
  { code: 'fr-FR', label: 'French' },
  { code: 'de-DE', label: 'German' },
];

export function Settings({ onNavigate }: SettingsProps) {
  const { user, profile, settings, updateSettings, setTheme, refreshProfile } = useAuth();
  const [fullName, setFullName] = useState(profile?.full_name || '');

  useEffect(() => {
    if (profile?.full_name) {
      setFullName(profile.full_name);
    }
  }, [profile?.full_name]);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetFeedback, setResetFeedback] = useState<string | null>(null);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);

    if (user && fullName.trim() && fullName.trim() !== profile?.full_name) {
      if (!user.emailVerified) {
        setErrorMsg('Please verify your email address before updating your cloud profile.');
        setSaving(false);
        return;
      }
      const nameRes = await updateUserProfileName(user.uid, fullName);
      if (nameRes.error) {
        setErrorMsg(nameRes.error);
        setSaving(false);
        return;
      }
      await refreshProfile();
    }

    const result = await updateSettings(settings);
    setSaving(false);

    if (result.error) {
      setErrorMsg(result.error);
      return;
    }

    setFeedback(
      result.savedToCloud
        ? 'Settings saved to your Firebase account.'
        : 'Settings saved locally in this browser.',
    );
  };

  const handlePasswordReset = async () => {
    const targetEmail = profile?.email || user?.email;
    if (!targetEmail) return;
    setResetFeedback(null);
    const { error } = await sendPasswordReset(targetEmail);
    setResetFeedback(
      error || `Password reset link sent to ${targetEmail}. Please check your inbox.`,
    );
  };

  const handleThemeChange = (nextTheme: ThemePreference) => {
    setTheme(nextTheme);
  };

  const handleTestVoice = () => {
    speakText('Blind Assist audio preview at your selected speed and volume.', {
      rate: settings.speech_speed,
      volume: settings.speech_volume,
      lang: settings.preferred_language,
      voiceURI: settings.preferred_voice_uri,
      interrupt: true,
    });
  };

  return (
    <main id="main-content" className="mx-auto max-w-4xl px-4 py-12 sm:px-6 lg:px-8">
      <div className="border-b border-[var(--border-subtle)] pb-6">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-white">
          Settings
        </h1>
        <p className="mt-1.5 text-sm text-[#A1A1AA]">
          Customize voice guidance, accessibility contrast, language, and account security.
        </p>
      </div>

      <form onSubmit={handleSave} className="mt-8 space-y-6">
        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--danger)]/40 bg-[var(--danger-bg)] px-4 py-3 text-sm text-white"
          >
            {errorMsg}
          </div>
        )}

        {feedback && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-[var(--success)]/40 bg-[var(--success-bg)] px-4 py-3 text-sm text-white"
          >
            <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
            {feedback}
          </div>
        )}

        {/* Voice Preferences */}
        <section className="surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold text-white">
            Voice Assistance
          </h2>

          <div className="mt-5 flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] pb-5">
            <div>
              <p className="text-sm font-medium text-white">Enable voice feedback</p>
              <p className="text-xs text-[#A1A1AA]">
                Speak priority objects and direction cues automatically.
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={settings.voice_enabled}
              onClick={() => updateSettings({ voice_enabled: !settings.voice_enabled })}
              className={`min-h-[40px] rounded-lg px-4 text-sm font-semibold transition-colors cursor-pointer ${
                settings.voice_enabled
                  ? 'bg-[var(--accent-primary)] text-[var(--accent-contrast-text)]'
                  : 'border border-[var(--border-strong)] bg-transparent text-white'
              }`}
            >
              {settings.voice_enabled ? 'On' : 'Off'}
            </button>
          </div>

          <div className="mt-5 grid gap-6 sm:grid-cols-2">
            <div>
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="settings-speed" className="font-medium text-white">
                  Speech Speed
                </label>
                <span className="font-mono tabular-nums text-[#22D3EE]">
                  {settings.speech_speed.toFixed(1)}x
                </span>
              </div>
              <input
                id="settings-speed"
                type="range"
                min={0.5}
                max={2.0}
                step={0.1}
                value={settings.speech_speed}
                onChange={(e) =>
                  updateSettings({ speech_speed: Number.parseFloat(e.target.value) })
                }
                className="mt-3 h-2 w-full cursor-pointer"
              />
            </div>

            <div>
              <div className="flex items-center justify-between text-sm">
                <label htmlFor="settings-volume" className="font-medium text-white">
                  Speech Volume
                </label>
                <span className="font-mono tabular-nums text-[#22D3EE]">
                  {Math.round(settings.speech_volume * 100)}%
                </span>
              </div>
              <input
                id="settings-volume"
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={settings.speech_volume}
                onChange={(e) =>
                  updateSettings({ speech_volume: Number.parseFloat(e.target.value) })
                }
                className="mt-3 h-2 w-full cursor-pointer"
              />
            </div>
          </div>

          <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
            <div className="w-full sm:w-72">
              <label
                htmlFor="settings-language"
                className="block text-sm font-medium text-white"
              >
                Preferred Language
              </label>
              <select
                id="settings-language"
                value={settings.preferred_language}
                onChange={(e) =>
                  updateSettings({ preferred_language: e.target.value })
                }
                className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-3 text-sm text-white"
              >
                {LANGUAGE_OPTIONS.map((lang) => (
                  <option key={lang.code} value={lang.code}>
                    {lang.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleTestVoice}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-strong)] px-5 text-sm font-medium text-white transition-colors hover:bg-white/10 cursor-pointer"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              Preview Voice
            </button>
          </div>
        </section>

        {/* Display Theme */}
        <section className="surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold text-white">
            Display & Contrast Theme
          </h2>
          <p className="mt-1 text-sm text-[#A1A1AA]">
            Choose high-contrast mode for stronger borders and yellow/black focal buttons.
          </p>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              aria-pressed={settings.theme_preference === 'obsidian'}
              onClick={() => handleThemeChange('obsidian')}
              className={`min-h-[56px] rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
                settings.theme_preference === 'obsidian'
                  ? 'border-[#8B5CF6] bg-[#8B5CF6]/15 text-white'
                  : 'border-[var(--border-subtle)] text-[#D4D4D8] hover:border-white/25'
              }`}
            >
              <p className="text-sm font-semibold">Obsidian Dark</p>
              <p className="text-xs text-[#A1A1AA]">Deep black with violet and cyan accents</p>
            </button>

            <button
              type="button"
              aria-pressed={settings.theme_preference === 'high-contrast'}
              onClick={() => handleThemeChange('high-contrast')}
              className={`min-h-[56px] rounded-xl border px-4 py-3 text-left transition-colors cursor-pointer ${
                settings.theme_preference === 'high-contrast'
                  ? 'border-[#FACC15] bg-[#FACC15]/15 text-white'
                  : 'border-[var(--border-subtle)] text-[#D4D4D8] hover:border-white/25'
              }`}
            >
              <p className="text-sm font-semibold">High Contrast Accessibility</p>
              <p className="text-xs text-[#A1A1AA]">Pure black canvas with bold yellow focus</p>
            </button>
          </div>
        </section>

        {/* Account Information */}
        {user && (
          <section className="surface-card rounded-2xl p-6">
            <h2 className="font-display text-lg font-semibold text-white">Account</h2>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="settings-name"
                  className="block text-sm font-medium text-white"
                >
                  Full name
                </label>
                <input
                  id="settings-name"
                  type="text"
                  maxLength={120}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 text-sm text-white"
                />
              </div>

              <div>
                <p className="text-sm font-medium text-white">Email address</p>
                <p className="mt-1.5 flex min-h-[44px] items-center rounded-xl border border-[var(--border-subtle)] bg-[#08080e] px-4 text-sm text-[#A1A1AA]">
                  {profile?.email || user.email}
                </p>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handlePasswordReset}
                className="min-h-[42px] rounded-xl border border-[var(--border-strong)] px-4 text-sm font-medium text-white hover:bg-white/10 cursor-pointer"
              >
                Send Password Reset Email
              </button>
              {resetFeedback && (
                <p role="status" className="text-xs text-[#22D3EE]">
                  {resetFeedback}
                </p>
              )}
            </div>
          </section>
        )}

        {/* Privacy Notice */}
        <section className="surface-card rounded-2xl p-6">
          <h2 className="font-display text-lg font-semibold text-white">
            Privacy & Safety
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-[#A1A1AA]">
            Fast object detection and approximate age-group estimates run strictly inside
            your browser. When you are signed in and Deep Scan is enabled, periodic single
            snapshots are sent over HTTPS to the app&apos;s authenticated server route (never
            saved) to recognize small and soft everyday items like pens, pillows, and
            blankets. &ldquo;Hey Eye&rdquo; voice conversations stay strictly in memory
            for your current session and are never recorded or saved. Only your profile,
            voice settings, and optional session logs are stored in your private Firestore
            documents.
          </p>
        </section>

        <div className="flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate(user ? '/dashboard' : '/assistance')}
            className="min-h-[46px] rounded-xl border border-[var(--border-subtle)] px-6 text-sm font-medium text-[#D4D4D8] hover:text-white cursor-pointer"
          >
            Back
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[46px] rounded-xl bg-[var(--accent-primary)] px-8 text-sm font-semibold text-[var(--accent-contrast-text)] transition-colors hover:bg-[var(--accent-primary-hover)] disabled:opacity-60 cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </div>
      </form>
    </main>
  );
}
