const FRIENDLY_MESSAGES = {
  invalid_credentials: 'Incorrect email or password. Please try again.',
  email_not_confirmed: 'Please confirm your email address first. Check your inbox for the verification link.',
  user_already_exists: 'An account with this email already exists. Try signing in instead.',
  email_exists: 'An account with this email already exists. Try signing in instead.',
  weak_password: 'Please choose a stronger password (at least 6 characters).',
  over_request_rate_limit: 'Too many attempts. Please wait a moment and try again.',
  over_email_send_rate_limit: 'Too many emails requested. Please wait a few minutes before trying again.',
  signup_disabled: 'Sign up is currently disabled. Please contact an administrator.',
  email_provider_disabled: 'Email sign in is temporarily unavailable. Please contact an administrator.',
  validation_failed: 'Please check the details you entered and try again.',
  bad_json: 'Something went wrong sending your request. Please try again.',
};

const NETWORK_HINTS = [
  'Failed to fetch',
  'NetworkError',
  'Network request failed',
  'fetch failed',
];

/**
 * Turns a Supabase AuthApiError (or a thrown network error) into a message a
 * guest-facing kiosk user can act on, instead of raw SDK strings.
 */
export const getAuthErrorMessage = (error) => {
  if (!error) return 'Something went wrong. Please try again.';

  const code = error.code || '';
  if (code && FRIENDLY_MESSAGES[code]) return FRIENDLY_MESSAGES[code];

  const rawMessage = String(error.message || error.error_description || '');

  if (NETWORK_HINTS.some((hint) => rawMessage.includes(hint))) {
    return 'Could not reach the authentication server. Check your internet connection and try again.';
  }

  if (error.status === 429) {
    return 'Too many attempts. Please wait a moment and try again.';
  }

  return rawMessage || 'Something went wrong. Please try again.';
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const validateEmail = (email) => {
  const value = (email || '').trim();
  if (!value) return 'Please enter your email address.';
  if (!EMAIL_PATTERN.test(value)) return 'Please enter a valid email address.';
  return null;
};

export const MIN_PASSWORD_LENGTH = 6;

export const validatePassword = (password) => {
  const value = password || '';
  if (!value) return 'Please enter a password.';
  if (value.length < MIN_PASSWORD_LENGTH) {
    return `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  return null;
};
