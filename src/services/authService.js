// ----------------------------------------------------------------------------
// Auth service: Google OAuth + email magic link via Supabase Auth.
// Guest-first: every function no-ops safely when Supabase isn't configured.
// ----------------------------------------------------------------------------

import { getSupabase } from './supabaseClient';
import { clearLibraryCache } from './libraryService';
import { removePushSubscription } from './notificationService';

const AUTH_ERROR_CODES = new Set([
  'invalid_grant',
  'invalid_token',
  'refresh_token_already_used',
  'refresh_token_not_found',
  'session_not_found',
  'user_not_found',
  'PGRST301',
]);

export function isAuthError(error) {
  return error?.status === 401
    || AUTH_ERROR_CODES.has(error?.code)
    || error?.name === 'AuthSessionMissingError';
}

function getAuthCallbackUrl(redirectTo = '/') {
  const callback = new URL('/auth/callback', window.location.origin);
  if (
    typeof redirectTo === 'string'
    && redirectTo.startsWith('/')
    && !redirectTo.startsWith('//')
    && redirectTo !== '/'
  ) {
    callback.searchParams.set('returnTo', redirectTo);
  }
  return callback.toString();
}

export async function signInWithGoogle(redirectTo) {
  const sb = getSupabase();
  if (!sb) throw new Error('Accounts are not configured yet.');
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: getAuthCallbackUrl(redirectTo) },
  });
  if (error) throw error;
}

export async function signInWithEmail(email, redirectTo) {
  const sb = getSupabase();
  if (!sb) throw new Error('Accounts are not configured yet.');
  const { error } = await sb.auth.signInWithOtp({
    email: email.trim(),
    options: { emailRedirectTo: getAuthCallbackUrl(redirectTo) },
  });
  if (error) throw error;
}

export async function signOut() {
  const sb = getSupabase();
  if (sb) {
    try {
      const { data } = await sb.auth.getSession();
      const userId = data.session?.user?.id;
      if (userId) await removePushSubscription(userId);
    } catch (cleanupError) {
      console.warn('[auth] could not clean up push subscription during sign-out', cleanupError);
    }

    const { error } = await sb.auth.signOut();
    if (error) throw error;
  }
  clearLibraryCache();
}

export async function deleteAccount() {
  const sb = getSupabase();
  if (!sb) throw new Error('Accounts are not configured yet.');
  const { data, error: sessionError } = await sb.auth.getSession();
  if (sessionError) throw sessionError;
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error('Sign in again to delete your account.');

  const response = await fetch('/api/delete-account', {
    method: 'POST',
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Account deletion failed.');

  const { error: signOutError } = await sb.auth.signOut({ scope: 'local' });
  if (signOutError) throw signOutError;
}

export async function getSession() {
  const sb = getSupabase();
  if (!sb) return null;
  const { data } = await sb.auth.getSession();
  return data.session ?? null;
}
