export interface ValidationResult {
  valid: boolean;
  errors: Record<string, string>;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateEmail(email: string): string | null {
  const trimmed = email.trim();
  if (!trimmed) return 'Please enter your email address.';
  if (trimmed.length > 254) return 'Email address is too long.';
  if (!EMAIL_PATTERN.test(trimmed)) return 'Please enter a valid email address.';
  return null;
}

export function validateLoginForm(email: string, password: string): ValidationResult {
  const errors: Record<string, string> = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;

  if (!password) {
    errors.password = 'Please enter your password.';
  } else if (password.length < 6) {
    errors.password = 'Password must be at least 6 characters.';
  } else if (password.length > 128) {
    errors.password = 'Password must be 128 characters or fewer.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateSignupForm(
  fullName: string,
  email: string,
  password: string,
  confirmPassword: string,
): ValidationResult {
  const errors: Record<string, string> = {};
  const nameTrimmed = fullName.trim();

  if (!nameTrimmed) {
    errors.fullName = 'Please enter your full name.';
  } else if (nameTrimmed.length < 2) {
    errors.fullName = 'Full name must be at least 2 characters.';
  } else if (nameTrimmed.length > 120) {
    errors.fullName = 'Full name must be 120 characters or fewer.';
  }

  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;

  if (!password) {
    errors.password = 'Please create a password.';
  } else if (password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  } else if (password.length > 128) {
    errors.password = 'Password must be 128 characters or fewer.';
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.password = 'Password must include at least one letter and one number.';
  }

  if (!confirmPassword) {
    errors.confirmPassword = 'Please confirm your password.';
  } else if (confirmPassword !== password) {
    errors.confirmPassword = 'Passwords do not match.';
  }

  return { valid: Object.keys(errors).length === 0, errors };
}

export function validateForgotPasswordForm(email: string): ValidationResult {
  const errors: Record<string, string> = {};
  const emailError = validateEmail(email);
  if (emailError) errors.email = emailError;
  return { valid: Object.keys(errors).length === 0, errors };
}

export function clampSpeechSpeed(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  return Math.round(Math.max(0.5, Math.min(2.0, value)) * 10) / 10;
}

export function clampSpeechVolume(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  return Math.round(Math.max(0.0, Math.min(1.0, value)) * 100) / 100;
}

export function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
