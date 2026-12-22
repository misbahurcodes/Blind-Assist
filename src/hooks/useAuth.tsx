import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  signInWithEmail as signInWithEmailService,
  signInWithGoogle as signInWithGoogleService,
  signOutUser,
  signUpWithEmail as signUpWithEmailService,
} from '../services/authService';
import {
  ensureUserProfile,
  fetchUserSettings,
  readLocalPreferences,
  saveUserSettings,
  writeLocalPreferences,
} from '../services/dataService';
import type { ThemePreference, UserProfile, UserSettings } from '../types';

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  settings: UserSettings;
  loading: boolean;
  isConfigured: boolean;
  signInWithGoogle: (rememberMe?: boolean) => Promise<{ error: string | null }>;
  signInWithEmail: (
    email: string,
    password: string,
    rememberMe?: boolean,
  ) => Promise<{ user: User | null; error: string | null }>;
  signUpWithEmail: (
    fullName: string,
    email: string,
    password: string,
  ) => Promise<{ user: User | null; needsVerification: boolean; error: string | null }>;
  refreshProfile: () => Promise<void>;
  updateSettings: (
    next: Partial<UserSettings>,
    persistToCloud?: boolean,
  ) => Promise<{ savedToCloud: boolean; error: string | null }>;
  setTheme: (theme: ThemePreference) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyThemeAttribute(theme: ThemePreference): void {
  if (typeof document === 'undefined') return;
  document.documentElement.setAttribute('data-theme', theme);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings>(() => readLocalPreferences());
  const [loading, setLoading] = useState<boolean>(true);

  useEffect(() => {
    applyThemeAttribute(settings.theme_preference);
  }, [settings.theme_preference]);

  const hydrateUserData = useCallback(async (activeUser: User | null) => {
    if (!activeUser) {
      setProfile(null);
      setSettings(readLocalPreferences());
      return;
    }

    if (!activeUser.emailVerified) {
      // Surface basic auth profile without triggering verified-only Firestore rules
      setProfile({
        id: activeUser.uid,
        full_name:
          activeUser.displayName ||
          activeUser.email?.split('@')[0] ||
          'Blind Assist User',
        email: activeUser.email ?? '',
        avatar_url: activeUser.photoURL ?? null,
        created_at: activeUser.metadata.creationTime || new Date().toISOString(),
      });
      setSettings(readLocalPreferences());
      return;
    }

    try {
      const ensuredProfile = await ensureUserProfile(activeUser);
      const loadedSettings = await fetchUserSettings(activeUser.uid);

      setProfile(
        ensuredProfile ?? {
          id: activeUser.uid,
          full_name:
            activeUser.displayName ||
            activeUser.email?.split('@')[0] ||
            'Blind Assist User',
          email: activeUser.email ?? '',
          avatar_url: activeUser.photoURL ?? null,
          created_at: activeUser.metadata.creationTime || new Date().toISOString(),
        },
      );
      setSettings(loadedSettings);
    } catch {
      // Preserve auth state and local preferences even if cloud hydration fails transiently
      setProfile({
        id: activeUser.uid,
        full_name:
          activeUser.displayName ||
          activeUser.email?.split('@')[0] ||
          'Blind Assist User',
        email: activeUser.email ?? '',
        avatar_url: activeUser.photoURL ?? null,
        created_at: activeUser.metadata.creationTime || new Date().toISOString(),
      });
    }
  }, []);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (!active) return;
      setUser(nextUser);
      await hydrateUserData(nextUser);
      if (active) setLoading(false);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [hydrateUserData]);

  const signInWithGoogle = useCallback(
    async (rememberMe = true) => {
      const res = await signInWithGoogleService(rememberMe);
      if (res.error || !res.data) {
        return { error: res.error || 'Google sign-in failed.' };
      }
      setUser(res.data.user);
      setLoading(false);
      void hydrateUserData(res.data.user);
      return { error: null };
    },
    [hydrateUserData],
  );

  const signInWithEmail = useCallback(
    async (email: string, password: string, rememberMe = true) => {
      const res = await signInWithEmailService(email, password, rememberMe);
      if (res.error || !res.data?.user) {
        return { user: null, error: res.error || 'Invalid email or password.' };
      }
      setUser(res.data.user);
      setLoading(false);
      void hydrateUserData(res.data.user);
      return { user: res.data.user, error: null };
    },
    [hydrateUserData],
  );

  const signUpWithEmail = useCallback(
    async (fullName: string, email: string, password: string) => {
      const res = await signUpWithEmailService(fullName, email, password);
      if (res.error || !res.data?.user) {
        return {
          user: null,
          needsVerification: false,
          error: res.error || 'Unable to create account.',
        };
      }
      setUser(res.data.user);
      setLoading(false);
      void hydrateUserData(res.data.user);
      return {
        user: res.data.user,
        needsVerification: res.data.needsVerification,
        error: null,
      };
    },
    [hydrateUserData],
  );

  const refreshProfile = useCallback(async () => {
    if (!user) return;
    await hydrateUserData(user);
  }, [user, hydrateUserData]);

  const updateSettings = useCallback(
    async (partial: Partial<UserSettings>, persistToCloud = true) => {
      const merged: UserSettings = { ...settings, ...partial };
      setSettings(merged);
      writeLocalPreferences(merged);
      if (!persistToCloud) {
        return { savedToCloud: false, error: null };
      }
      return saveUserSettings(
        user?.uid ?? null,
        Boolean(user?.emailVerified),
        merged,
      );
    },
    [settings, user],
  );

  const setTheme = useCallback(
    (theme: ThemePreference) => {
      const merged: UserSettings = { ...settings, theme_preference: theme };
      setSettings(merged);
      writeLocalPreferences(merged);
      applyThemeAttribute(theme);
    },
    [settings],
  );

  const signOut = useCallback(async () => {
    await signOutUser();
    setUser(null);
    setProfile(null);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      settings,
      loading,
      isConfigured: true,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      refreshProfile,
      updateSettings,
      setTheme,
      signOut,
    }),
    [
      user,
      profile,
      settings,
      loading,
      signInWithGoogle,
      signInWithEmail,
      signUpWithEmail,
      refreshProfile,
      updateSettings,
      setTheme,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
