// src/pages/AuthCallbackHandler.tsx
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AuthStatus, useAuth } from '@/context/AuthContext';
import SteamLoader from '@/components/SteamLoader';
import { AuthStorage, sanitizeRedirectUrl } from '@/utils/auth-service';
import AuthErrorHandler from '@/components/AuthErrorHandler';
import { useQueryClient } from '@tanstack/react-query';
import { devLog } from '../lib/dev-log';
import { authErrorMessage, readAuthErrorFromUrl } from '@/lib/auth-errors';
import { supabase } from '@/integrations/supabase/client';
import { getHomeView, isDesktop, isStoreEnabled } from '@/store';

/** How long to wait for the session before calling the sign-in failed. */
const SESSION_WAIT_MS = 15_000;

/**
 * Where Discord and Twitch sign-in comes back to. Supabase's client reads the
 * session from this URL by itself (detectSessionInUrl); this page waits for that
 * to finish, then sends the player on. (Steam linking has its own page,
 * SteamAuthHandler.)
 *
 * Waiting matters: the session isn't known on the first render, and deciding then
 * used to bounce every sign-in through /auth. Errors can arrive in the query string
 * or the #fragment; they're shown as fixed messages by code, never as URL text.
 */
const AuthCallbackHandler = () => {
  const { user, status } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [errorCode, setErrorCode] = useState<string | null>(() => readAuthErrorFromUrl(window.location));
  const done = useRef(false);

  // Give up if no session arrives in time (a stuck or replayed callback).
  useEffect(() => {
    if (errorCode) return;
    const timer = setTimeout(() => {
      if (!done.current) setErrorCode('auth_callback_timeout');
    }, SESSION_WAIT_MS);
    return () => clearTimeout(timer);
  }, [errorCode]);

  useEffect(() => {
    if (done.current || errorCode) return;
    AuthStorage.markFromAuthCallback();

    // Still reading the session from the URL.
    if (status === AuthStatus.LOADING) return;

    if (status !== AuthStatus.AUTHENTICATED || !user) {
      // Loaded with no session: Supabase may still be exchanging the code, so wait
      // for the auth event (or the timeout above) unless there's nothing to exchange.
      const url = new URL(window.location.href);
      const hasSessionData = url.searchParams.has('code') || url.hash.includes('access_token');
      if (!hasSessionData) {
        done.current = true;
        navigate('/auth', { replace: true });
      }
      return;
    }

    done.current = true;
    devLog('[AuthCallback] signed in, id:', user.id);
    AuthStorage.markJustLoggedIn();

    // (Saved by ProtectedRoute before sign-in; only same-site paths are used.)
    const redirectTo = sanitizeRedirectUrl(AuthStorage.getRedirectPath());

    (async () => {
      if (redirectTo !== '/') {
        navigate(redirectTo, { replace: true });
        return;
      }
      // Steam linked already: straight to the library; otherwise home, where linking starts. Where the
      // store is home (desktop), always home: the store picks up wherever you are (the counter, the
      // delivery, or your shelves).
      const { data } = await supabase.from('users').select('steam_id').eq('id', user.id).maybeSingle();
      queryClient.invalidateQueries({ queryKey: ['profile', user.id] });
      const storeHome = isStoreEnabled() && isDesktop() && getHomeView() === 'store';
      navigate(data?.steam_id && !storeHome ? '/library' : '/', { replace: true });
    })();
  }, [status, user, errorCode, navigate, queryClient]);

  if (errorCode) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4">
        <AuthErrorHandler
          errorCode={errorCode}
          errorMessage={authErrorMessage(errorCode)}
          onRetry={() => navigate('/auth', { replace: true })}
          showHomeButton={true}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4">
      <SteamLoader message="Signing you in..." size="md" variant="secondary" />
    </div>
  );
};

export default AuthCallbackHandler;
