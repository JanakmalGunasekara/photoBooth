import { createClient } from '@supabase/supabase-js';

const readEnv = (key) => (import.meta.env[key] || '').trim();

const supabaseUrl = readEnv('VITE_SUPABASE_URL');
const supabaseAnonKey = readEnv('VITE_SUPABASE_ANON_KEY');

const PLACEHOLDERS = new Set(['', 'undefined', 'null', 'changeme', 'your-project-url', 'your-anon-key']);

// Supabase v2 expects a bare origin. Trailing slashes make the client build
// malformed REST URLs, which surface as confusing "fetch failed" errors.
const normalizeUrl = (url) => url.replace(/\/+$/, '');

const getConfigError = () => {
  if (PLACEHOLDERS.has(supabaseUrl.toLowerCase())) {
    return 'Supabase is not configured: VITE_SUPABASE_URL is missing or still a placeholder. Add your project URL to frontend/.env and restart the dev server.';
  }
  if (!/^https?:\/\/.+/i.test(supabaseUrl)) {
    return `Supabase is not configured: VITE_SUPABASE_URL ("${supabaseUrl}") is not a valid URL. It must look like https://<project-ref>.supabase.co`;
  }
  if (PLACEHOLDERS.has(supabaseAnonKey.toLowerCase())) {
    return 'Supabase is not configured: VITE_SUPABASE_ANON_KEY is missing or still a placeholder. Add your publishable/anon key to frontend/.env and restart the dev server.';
  }
  return null;
};

export const supabaseConfigError = getConfigError();
export const isSupabaseConfigured = supabaseConfigError === null;

export const supabase = isSupabaseConfigured
  ? createClient(normalizeUrl(supabaseUrl), supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

if (!isSupabaseConfigured) {
  console.error(`[auth] ${supabaseConfigError}`);
}

/**
 * URL Supabase should send users back to after an email confirmation,
 * password recovery, or OAuth handshake.
 *
 * Returns undefined for opaque origins (the packaged Electron app loads over
 * `file://`, where `location.origin` is the string "null"). Callers must treat
 * undefined as "no usable redirect" instead of forwarding a broken value.
 */
export const getRedirectUrl = () => {
  const configured = readEnv('VITE_SUPABASE_REDIRECT_URL');
  if (configured) return configured;

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  if (!origin || origin === 'null') return undefined;
  return origin;
};
