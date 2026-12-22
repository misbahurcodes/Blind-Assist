import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  db,
  handleFirestoreError,
  isQuotaExceededError,
  OperationType,
} from '../lib/firebase';
import {
  DEFAULT_USER_SETTINGS,
  type ThemePreference,
  type UserActivity,
  type UserProfile,
  type UserSettings,
} from '../types';
import { clampSpeechSpeed, clampSpeechVolume } from '../utils/validation';

const LOCAL_PREFS_KEY = 'blind_assist_preferences_v1';
const ALLOWED_LANGUAGES = new Set([
  'en-US',
  'en-GB',
  'en-AU',
  'es-ES',
  'fr-FR',
  'de-DE',
]);

function sanitizeLanguage(lang: string | undefined): string {
  if (lang && ALLOWED_LANGUAGES.has(lang)) return lang;
  return DEFAULT_USER_SETTINGS.preferred_language;
}

function sanitizeActivityType(type: string): string {
  const cleaned = type.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return cleaned || 'session_event';
}

function sanitizeDescription(desc: string): string {
  const cleaned = desc.trim().slice(0, 280);
  return cleaned || 'Blind Assist activity recorded.';
}

function sanitizeDisplayName(name: string | null | undefined, fallbackEmail: string): string {
  const raw = (name ?? '').trim();
  if (raw.length >= 1) return raw.slice(0, 120);
  const fromEmail = fallbackEmail.split('@')[0] || 'Blind Assist User';
  return fromEmail.slice(0, 120);
}

function sanitizeAvatarUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('https://') && trimmed.length <= 500) {
    return trimmed;
  }
  return null;
}

function formatTimestampIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

export function readLocalPreferences(): UserSettings {
  try {
    const raw = localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return { ...DEFAULT_USER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<UserSettings>;
    const theme: ThemePreference =
      parsed.theme_preference === 'high-contrast' ? 'high-contrast' : 'obsidian';
    return {
      voice_enabled:
        typeof parsed.voice_enabled === 'boolean'
          ? parsed.voice_enabled
          : DEFAULT_USER_SETTINGS.voice_enabled,
      speech_speed: clampSpeechSpeed(parsed.speech_speed ?? DEFAULT_USER_SETTINGS.speech_speed),
      speech_volume: clampSpeechVolume(
        parsed.speech_volume ?? DEFAULT_USER_SETTINGS.speech_volume,
      ),
      preferred_language: sanitizeLanguage(parsed.preferred_language),
      preferred_voice_uri:
        typeof parsed.preferred_voice_uri === 'string'
          ? parsed.preferred_voice_uri.slice(0, 200)
          : DEFAULT_USER_SETTINGS.preferred_voice_uri,
      age_estimation_enabled:
        typeof parsed.age_estimation_enabled === 'boolean'
          ? parsed.age_estimation_enabled
          : DEFAULT_USER_SETTINGS.age_estimation_enabled,
      theme_preference: theme,
    };
  } catch {
    return { ...DEFAULT_USER_SETTINGS };
  }
}

export function writeLocalPreferences(settings: UserSettings): void {
  try {
    localStorage.setItem(
      LOCAL_PREFS_KEY,
      JSON.stringify({
        voice_enabled: Boolean(settings.voice_enabled),
        speech_speed: clampSpeechSpeed(settings.speech_speed),
        speech_volume: clampSpeechVolume(settings.speech_volume),
        preferred_language: sanitizeLanguage(settings.preferred_language),
        preferred_voice_uri:
          typeof settings.preferred_voice_uri === 'string'
            ? settings.preferred_voice_uri.slice(0, 200)
            : '',
        age_estimation_enabled:
          typeof settings.age_estimation_enabled === 'boolean'
            ? settings.age_estimation_enabled
            : true,
        theme_preference:
          settings.theme_preference === 'high-contrast' ? 'high-contrast' : 'obsidian',
      }),
    );
  } catch {
    // Storage unavailable in strict private mode; ignore gracefully
  }
}

/**
 * Ensures the signed-in user's parent profile document exists in Firestore
 * before any subcollection writes (required by the Master Gate rule).
 */
export async function ensureUserProfile(user: User): Promise<UserProfile | null> {
  if (!user.emailVerified || !user.email) return null;

  const path = `users/${user.uid}`;
  const docRef = doc(db, 'users', user.uid);

  try {
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data();
      return {
        id: user.uid,
        full_name: String(data.full_name ?? ''),
        email: String(data.email ?? user.email),
        avatar_url: typeof data.avatar_url === 'string' ? data.avatar_url : null,
        created_at: formatTimestampIso(data.created_at),
      };
    }

    const fullName = sanitizeDisplayName(user.displayName, user.email);
    const avatarUrl = sanitizeAvatarUrl(user.photoURL);
    await setDoc(docRef, {
      uid: user.uid,
      full_name: fullName,
      email: user.email.slice(0, 254),
      avatar_url: avatarUrl,
      created_at: serverTimestamp(),
      updated_at: serverTimestamp(),
    });

    // Seed initial default settings once on first account creation
    const settingsRef = doc(db, 'users', user.uid, 'settings', 'preferences');
    const localPrefs = readLocalPreferences();
    await setDoc(settingsRef, {
      user_id: user.uid,
      voice_enabled: Boolean(localPrefs.voice_enabled),
      speech_speed: clampSpeechSpeed(localPrefs.speech_speed),
      speech_volume: clampSpeechVolume(localPrefs.speech_volume),
      preferred_language: sanitizeLanguage(localPrefs.preferred_language),
      theme_preference:
        localPrefs.theme_preference === 'high-contrast' ? 'high-contrast' : 'obsidian',
      updated_at: serverTimestamp(),
    });

    return {
      id: user.uid,
      full_name: fullName,
      email: user.email,
      avatar_url: avatarUrl,
      created_at: new Date().toISOString(),
    };
  } catch (error) {
    if (isQuotaExceededError(error)) {
      console.error('Firestore daily quota exceeded.');
      return null;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchUserProfile(userId: string): Promise<UserProfile | null> {
  if (!userId) return null;
  const path = `users/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'users', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      id: userId,
      full_name: String(data.full_name ?? ''),
      email: String(data.email ?? ''),
      avatar_url: typeof data.avatar_url === 'string' ? data.avatar_url : null,
      created_at: formatTimestampIso(data.created_at),
    };
  } catch (error) {
    if (isQuotaExceededError(error)) return null;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserProfileName(
  userId: string,
  fullName: string,
): Promise<{ error: string | null }> {
  const trimmed = fullName.trim().slice(0, 120);
  if (trimmed.length < 2) {
    return { error: 'Full name must be at least 2 characters.' };
  }
  const path = `users/${userId}`;
  try {
    await updateDoc(doc(db, 'users', userId), {
      full_name: trimmed,
      updated_at: serverTimestamp(),
    });
    return { error: null };
  } catch (error) {
    if (isQuotaExceededError(error)) {
      return { error: 'Daily database quota exceeded. Please try again tomorrow.' };
    }
    return {
      error: 'Unable to update your profile name right now. Please try again.',
    };
  }
}

export async function fetchUserSettings(userId: string): Promise<UserSettings> {
  const localFallback = readLocalPreferences();
  if (!userId) return localFallback;

  const path = `users/${userId}/settings/preferences`;
  try {
    const snap = await getDoc(doc(db, 'users', userId, 'settings', 'preferences'));
    if (!snap.exists()) return localFallback;
    const data = snap.data();
    const merged: UserSettings = {
      id: snap.id,
      user_id: userId,
      voice_enabled: Boolean(data.voice_enabled),
      speech_speed: clampSpeechSpeed(Number(data.speech_speed)),
      speech_volume: clampSpeechVolume(Number(data.speech_volume)),
      preferred_language: sanitizeLanguage(
        typeof data.preferred_language === 'string' ? data.preferred_language : undefined,
      ),
      preferred_voice_uri: localFallback.preferred_voice_uri,
      age_estimation_enabled: localFallback.age_estimation_enabled,
      theme_preference:
        data.theme_preference === 'high-contrast' ? 'high-contrast' : 'obsidian',
      updated_at: formatTimestampIso(data.updated_at),
    };
    writeLocalPreferences(merged);
    return merged;
  } catch (error) {
    if (isQuotaExceededError(error)) return localFallback;
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveUserSettings(
  userId: string | null,
  emailVerified: boolean,
  settings: UserSettings,
): Promise<{ savedToCloud: boolean; error: string | null }> {
  const sanitized: UserSettings = {
    voice_enabled: Boolean(settings.voice_enabled),
    speech_speed: clampSpeechSpeed(settings.speech_speed),
    speech_volume: clampSpeechVolume(settings.speech_volume),
    preferred_language: sanitizeLanguage(settings.preferred_language),
    preferred_voice_uri:
      typeof settings.preferred_voice_uri === 'string'
        ? settings.preferred_voice_uri.slice(0, 200)
        : '',
    age_estimation_enabled:
      typeof settings.age_estimation_enabled === 'boolean'
        ? settings.age_estimation_enabled
        : true,
    theme_preference:
      settings.theme_preference === 'high-contrast' ? 'high-contrast' : 'obsidian',
  };

  // Keep local preferences synced immediately for instant theme/voice feedback
  writeLocalPreferences(sanitized);

  if (!userId || !emailVerified) {
    return { savedToCloud: false, error: null };
  }

  const path = `users/${userId}/settings/preferences`;
  const docRef = doc(db, 'users', userId, 'settings', 'preferences');
  const payload = {
    user_id: userId,
    voice_enabled: sanitized.voice_enabled,
    speech_speed: sanitized.speech_speed,
    speech_volume: sanitized.speech_volume,
    preferred_language: sanitized.preferred_language,
    theme_preference: sanitized.theme_preference,
    updated_at: serverTimestamp(),
  };

  try {
    const existing = await getDoc(docRef);
    if (existing.exists()) {
      await updateDoc(docRef, {
        voice_enabled: payload.voice_enabled,
        speech_speed: payload.speech_speed,
        speech_volume: payload.speech_volume,
        preferred_language: payload.preferred_language,
        theme_preference: payload.theme_preference,
        updated_at: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, payload);
    }
    return { savedToCloud: true, error: null };
  } catch (error) {
    if (isQuotaExceededError(error)) {
      return {
        savedToCloud: false,
        error: 'Daily database quota exceeded. Settings were saved locally in this browser.',
      };
    }
    return {
      savedToCloud: false,
      error: 'Unable to sync settings to your account right now. Changes are saved locally.',
    };
  }
}

export async function fetchUserActivity(
  userId: string,
  limitCount = 10,
): Promise<UserActivity[]> {
  if (!userId) return [];
  const path = `users/${userId}/activity`;
  const bounded = Math.max(1, Math.min(limitCount, 50));

  try {
    const q = query(
      collection(db, 'users', userId, 'activity'),
      where('user_id', '==', userId),
      orderBy('created_at', 'desc'),
      limit(bounded),
    );
    const snap = await getDocs(q);
    return snap.docs.map((docSnap) => {
      const data = docSnap.data();
      return {
        id: docSnap.id,
        user_id: String(data.user_id ?? userId),
        activity_type: String(data.activity_type ?? 'event'),
        description: String(data.description ?? ''),
        created_at: formatTimestampIso(data.created_at),
      };
    });
  } catch (error) {
    if (isQuotaExceededError(error)) return [];
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function logUserActivity(
  userId: string | null,
  emailVerified: boolean,
  activityType: string,
  description: string,
): Promise<void> {
  if (!userId || !emailVerified) return;
  try {
    await addDoc(collection(db, 'users', userId, 'activity'), {
      user_id: userId,
      activity_type: sanitizeActivityType(activityType),
      description: sanitizeDescription(description),
      created_at: serverTimestamp(),
    });
  } catch {
    // Activity logging should never interrupt real-time visual assistance
  }
}

export async function deleteUserActivity(
  userId: string,
  activityId: string,
): Promise<{ error: string | null }> {
  const path = `users/${userId}/activity/${activityId}`;
  try {
    await deleteDoc(doc(db, 'users', userId, 'activity', activityId));
    return { error: null };
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
