/**
 * Fixed messages for sign-in errors, looked up by code. Pages never show error
 * text taken from the URL: anyone can craft a link to unplayed.wtf with their own
 * "message" in it ("your account is suspended, call…"), and it would appear on our
 * domain. Unknown or malformed codes get the generic message.
 */
export const AUTH_ERROR_MESSAGES: Record<string, string> = {
  unknown_error: 'Something went wrong while signing you in. Please try again.',
  access_denied: 'Sign-in was cancelled or not allowed. Please try again.',
  server_error: 'The sign-in service had a problem. Please try again in a few minutes.',
  temporarily_unavailable: 'Sign-in is temporarily unavailable. Please try again in a few minutes.',
  bad_oauth_state: 'The sign-in took too long or was opened from an old page. Please try again.',
  bad_oauth_callback: 'The sign-in reply was incomplete. Please try again.',
  bad_code_verifier: 'The sign-in was finished in a different browser or tab than it started. Please try again here.',
  flow_state_expired: 'The sign-in took too long. Please try again.',
  flow_state_not_found: 'The sign-in was opened from an old page. Please try again.',
  session_expired: 'Your session expired. Please sign in again.',
  token_generation_error: 'We could not create your session. Please try again.',
  provider_email_needs_verification: 'Your Discord or Twitch email address needs to be verified first. Verify it there, then try again.',
  email_address_not_authorized: 'That account can’t be used to sign in here.',
  signup_disabled: 'New sign-ups are turned off right now.',
  user_banned: 'This account can’t sign in.',
  auth_callback_timeout: 'Signing in took too long. Please try again.',
};

/** A safe code (letters, digits, underscores) or 'unknown_error'. */
export function cleanAuthErrorCode(raw: string | null | undefined): string {
  return raw && /^[a-z0-9_]{1,64}$/i.test(raw) ? raw.toLowerCase() : 'unknown_error';
}

export function authErrorMessage(code: string | null | undefined): string {
  return AUTH_ERROR_MESSAGES[cleanAuthErrorCode(code)] ?? AUTH_ERROR_MESSAGES.unknown_error;
}

/**
 * Error details Supabase puts on the callback URL, from the query string or the
 * #fragment (the implicit flow returns errors in the fragment).
 */
export function readAuthErrorFromUrl(location: { search: string; hash: string }): string | null {
  const query = new URLSearchParams(location.search);
  const fragment = new URLSearchParams(location.hash.replace(/^#/, ''));
  const code =
    query.get('error_code') ?? fragment.get('error_code') ?? query.get('error') ?? fragment.get('error');
  return code ? cleanAuthErrorCode(code) : null;
}
