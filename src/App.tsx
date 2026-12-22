import { useCallback, useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Footer } from './components/Footer';
import { GlobalMicBar } from './components/GlobalMicBar';
import { IntroLoader } from './components/IntroLoader';
import { Navbar } from './components/Navbar';
import { OnboardingModal } from './components/OnboardingModal';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { useVoiceAssistant } from './hooks/useVoiceAssistant';
import { Assistance } from './pages/Assistance';
import { Dashboard } from './pages/Dashboard';
import { ForgotPassword } from './pages/ForgotPassword';
import { Home } from './pages/Home';
import { Login } from './pages/Login';
import { Settings } from './pages/Settings';
import { Signup } from './pages/Signup';
import { speakText } from './services/voiceService';
import type { EnrichedDetection } from './types';

const ONBOARDING_KEY = 'blind_assist_onboarding_seen_v1';

function parseHashRoute(): string {
  const hash = window.location.hash.replace(/^#/, '');
  if (!hash || hash === '/') return '/';
  const routeOnly = hash.split('?')[0];
  return routeOnly.startsWith('/') ? routeOnly : `/${routeOnly}`;
}

function shouldShowOnboardingInitially(): boolean {
  if (typeof window === 'undefined') return false;
  if (new URLSearchParams(window.location.search).get('autostart') === '1') {
    return false;
  }
  try {
    return localStorage.getItem(ONBOARDING_KEY) !== 'true';
  } catch {
    return false;
  }
}

function AppContent() {
  const { user, settings, updateSettings, signOut } = useAuth();
  const [currentPath, setCurrentPath] = useState<string>(() => parseHashRoute());
  const [loaderDone, setLoaderDone] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState<boolean>(() =>
    shouldShowOnboardingInitially(),
  );

  // Live scene snapshot bridge updated by Assistance page (ref keeps zero extra re-renders)
  const liveSceneRef = useRef<{ detections: EnrichedDetection[]; cameraActive: boolean }>({
    detections: [],
    cameraActive: false,
  });

  const handleLiveSceneChange = useCallback(
    (detections: EnrichedDetection[], cameraActive: boolean) => {
      liveSceneRef.current = { detections, cameraActive };
    },
    [],
  );

  useEffect(() => {
    const onHashChange = () => {
      setCurrentPath(parseHashRoute());
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((path: string, sectionId?: string) => {
    const normalized = path.startsWith('/') ? path : `/${path}`;
    window.location.hash = normalized === '/' ? '#/' : `#${normalized}`;
    setCurrentPath(normalized);

    if (sectionId) {
      window.setTimeout(() => {
        if (sectionId === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          const el = document.getElementById(sectionId);
          el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }, 60);
    } else {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const handleUpdateSettings = useCallback(
    (partial: Partial<typeof settings>) => {
      void updateSettings(partial);
    },
    [updateSettings],
  );

  const companion = useVoiceAssistant({
    settings,
    isSignedIn: Boolean(user),
    onUpdateSettings: handleUpdateSettings,
    onNavigate: navigate,
    onSignOut: () => {
      void signOut();
    },
    getLiveScene: () => liveSceneRef.current,
  });

  const markOnboardingSeen = useCallback(() => {
    try {
      localStorage.setItem(ONBOARDING_KEY, 'true');
    } catch {
      // Ignore storage errors
    }
    setOnboardingOpen(false);
  }, []);

  const handleOnboardingSignIn = useCallback(() => {
    markOnboardingSeen();
    navigate('/login');
  }, [markOnboardingSeen, navigate]);

  const handleOnboardingGuest = useCallback(
    (enableVoiceMic: boolean) => {
      markOnboardingSeen();
      if (enableVoiceMic) {
        void companion.enableMic();
        navigate('/assistance');
      }
    },
    [companion, markOnboardingSeen, navigate],
  );

  const handleReadWelcome = useCallback(() => {
    speakText(
      "Welcome to Blind Assist! I'm Eye, your personal vision companion. You can sign in, continue as a guest, or enable the microphone to wake me anytime by saying Hey Eye. For your privacy, never speak your password aloud — always type it securely on the sign-in screen.",
      {
        rate: settings.speech_speed,
        volume: settings.speech_volume,
        lang: settings.preferred_language,
        voiceURI: settings.preferred_voice_uri,
        interrupt: true,
        priority: 'medium',
      },
    );
  }, [settings.preferred_language, settings.preferred_voice_uri, settings.speech_speed, settings.speech_volume]);

  // Don't pop onboarding over auth screens or signed-in users
  const showWelcomeModal =
    loaderDone &&
    onboardingOpen &&
    !user &&
    currentPath !== '/login' &&
    currentPath !== '/signup' &&
    currentPath !== '/forgot-password';

  const renderPage = () => {
    switch (currentPath) {
      case '/login':
        return <Login onNavigate={navigate} />;
      case '/signup':
        return <Signup onNavigate={navigate} />;
      case '/forgot-password':
        return <ForgotPassword onNavigate={navigate} />;
      case '/dashboard':
        return (
          <ProtectedRoute onRedirectLogin={() => navigate('/login')}>
            <Dashboard onNavigate={navigate} />
          </ProtectedRoute>
        );
      case '/settings':
        return <Settings onNavigate={navigate} />;
      case '/assistance':
        return (
          <Assistance
            onNavigate={navigate}
            onLiveSceneChange={handleLiveSceneChange}
            companion={{
              mode: companion.mode,
              micEnabled: companion.micEnabled,
              speechRecognitionSupported: companion.speechRecognitionSupported,
              micError: companion.micError,
              liveTranscript: companion.liveTranscript,
              messages: companion.messages,
              onToggleMic: companion.toggleMic,
              onPushToTalk: () => {
                void companion.triggerPushToTalk();
              },
              onSendMessage: companion.sendTypedMessage,
              onStopSpeaking: companion.stopAllSpeaking,
              onClearHistory: companion.clearHistory,
            }}
          />
        );
      case '/':
      default:
        return <Home onNavigate={navigate} />;
    }
  };

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-primary)] text-[var(--text-primary)]">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <IntroLoader onComplete={() => setLoaderDone(true)} />

      <Navbar currentPath={currentPath} onNavigate={navigate} />

      <div className="flex-1">{renderPage()}</div>

      <Footer onNavigate={navigate} />

      <OnboardingModal
        open={showWelcomeModal}
        onSignIn={handleOnboardingSignIn}
        onContinueGuest={handleOnboardingGuest}
        onReadAloud={handleReadWelcome}
      />

      {currentPath !== '/assistance' && (
        <GlobalMicBar
          mode={companion.mode}
          micEnabled={companion.micEnabled}
          onToggleMic={companion.toggleMic}
          onOpenAssistance={() => navigate('/assistance')}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ErrorBoundary>
  );
}
