import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';

export interface AuthResult<T = unknown> {
  data: T | null;
  error: string | null;
}

function formatFirebaseAuthError(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: unknown }).code ?? '')
      : '';

  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Sign-in popup was closed before completing authentication.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in request was cancelled. Please try again.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Please choose a stronger password.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/Password sign-in is not enabled in the Firebase Console yet. Please use Continue with Google, or enable Email/Password under Authentication → Sign-in method.';
    case 'auth/network-request-failed':
      return 'Network error while reaching Firebase Authentication. Check your connection and retry.';
    default:
      return 'Unable to complete authentication right now. Please try again.';
  }
}

export async function signInWithGoogle(
  rememberMe = true,
): Promise<AuthResult<{ user: User }>> {
  try {
    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence,
    );
    const credential = await signInWithPopup(auth, googleProvider);
    return { data: { user: credential.user }, error: null };
  } catch (err) {
    return { data: null, error: formatFirebaseAuthError(err) };
  }
}

export async function signUpWithEmail(
  fullName: string,
  email: string,
  password: string,
): Promise<AuthResult<{ user: User; needsVerification: boolean }>> {
  try {
    const credential = await createUserWithEmailAndPassword(
      auth,
      email.trim(),
      password,
    );
    await updateProfile(credential.user, { displayName: fullName.trim() });
    await sendEmailVerification(credential.user);
    return {
      data: { user: credential.user, needsVerification: !credential.user.emailVerified },
      error: null,
    };
  } catch (err) {
    return { data: null, error: formatFirebaseAuthError(err) };
  }
}

export async function signInWithEmail(
  email: string,
  password: string,
  rememberMe = true,
): Promise<AuthResult<{ user: User }>> {
  try {
    await setPersistence(
      auth,
      rememberMe ? browserLocalPersistence : browserSessionPersistence,
    );
    const credential = await signInWithEmailAndPassword(
      auth,
      email.trim(),
      password,
    );
    return { data: { user: credential.user }, error: null };
  } catch (err) {
    return { data: null, error: formatFirebaseAuthError(err) };
  }
}

export async function sendPasswordReset(email: string): Promise<AuthResult<boolean>> {
  try {
    await sendPasswordResetEmail(auth, email.trim());
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatFirebaseAuthError(err) };
  }
}

export async function resendVerificationEmail(): Promise<AuthResult<boolean>> {
  const user = auth.currentUser;
  if (!user) return { data: null, error: 'You must be signed in to resend verification.' };
  try {
    await sendEmailVerification(user);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatFirebaseAuthError(err) };
  }
}

export async function signOutUser(): Promise<AuthResult<boolean>> {
  try {
    await signOut(auth);
    return { data: true, error: null };
  } catch (err) {
    return { data: null, error: formatFirebaseAuthError(err) };
  }
}
