// src/pages/SteamAuthHandler.tsx
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AuthStatus, useAuth } from '@/context/AuthContext';
import SteamLoader from '@/components/SteamLoader';
import { toast } from 'sonner';
import AuthErrorHandler from '@/components/AuthErrorHandler';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { getHomeView, isDesktop, isStoreEnabled } from '@/store';

/**
 * Steam sends the browser back here after the Steam sign-in, with its reply in the
 * URL (openid.* plus our signed state). This page hands that reply to the
 * steam-auth function, which checks it with Steam and saves the link. Nothing in
 * the URL is trusted or written by the browser.
 *
 * Also handles ?status=error&reason=<code> (old links to steam-auth redirect here).
 */
const STEAM_LINK_ERRORS: Record<string, string> = {
  cancelled: 'Steam sign-in was cancelled. Your account was not changed.',
  expired: 'The Steam link took too long or was opened from an old page. Please try again.',
  session_mismatch:
    'This Steam link was started from a different Unplayed account. Sign in with that account, or start the link again from this one.',
  signed_out: 'You need to be signed in to Unplayed to link Steam. Sign in, then try again.',
  not_verified: "Steam couldn't confirm the sign-in. Please try again.",
  profile_private:
    'Your Steam profile and game details need to be public so Unplayed can read your library. Change this in Steam (Profile > Edit Profile > Privacy Settings), then try again.',
  profile_not_found: "We couldn't find that Steam profile. Please try again.",
  already_linked:
    'That Steam account is already linked to a different Unplayed account. Sign in with that account instead, or unlink it there first.',
  refresh: 'This page was out of date. Please refresh and link your Steam account again.',
  server_error: 'Something went wrong on our side while linking Steam. Please try again in a few minutes.',
};

const errorFor = (reason: string) => ({
  code: `steam_${reason}`,
  reason,
  message: STEAM_LINK_ERRORS[reason] ?? 'Linking your Steam account failed. Please try again.',
});

const SteamAuthHandler = () => {
  const { user, status: authStatus, signInWithProvider } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const handled = useRef(false);
  const [error, setError] = useState<ReturnType<typeof errorFor> | null>(null);

  useEffect(() => {
    if (handled.current) return;

    const onLinked = () => {
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      // where the store is home, the import is a delivery waiting inside the door
      const storeHome = isStoreEnabled() && isDesktop() && getHomeView() === 'store';
      toast.success('Steam account linked successfully!', {
        // the import starts on its own now (LibraryAutoImport)
        description: storeHome ? "Your delivery's on its way. Head inside." : 'Importing your library now. Your numbers fill in as it lands.',
      });
      // Home shows the import as it lands (the classic progress bar, or the store's delivery pallet).
      navigate('/', { replace: true });
    };

    // A result passed in the URL (old steam-auth links redirect here).
    const status = searchParams.get('status');
    if (status) {
      handled.current = true;
      if (status === 'linked') onLinked();
      else setError(errorFor(searchParams.get('reason') ?? 'unknown'));
      return;
    }

    const mode = searchParams.get('openid.mode');
    if (!mode) {
      handled.current = true;
      setError(errorFor('unknown'));
      return;
    }
    if (mode === 'cancel') {
      handled.current = true;
      setError(errorFor('cancelled'));
      return;
    }

    // Steam's reply: wait for the session, then let the server verify it.
    if (authStatus === AuthStatus.LOADING) return;
    handled.current = true;
    if (!user) {
      setError(errorFor('signed_out'));
      return;
    }

    const params: Record<string, string> = {};
    searchParams.forEach((value, key) => {
      if (key === 'state' || key.startsWith('openid.')) params[key] = value;
    });

    (async () => {
      const { data, error: fnError } = await supabase.functions.invoke('steam-auth', {
        body: { action: 'finish', params },
      });
      if (fnError || !data?.status) {
        console.error('[SteamAuth] finish failed:', fnError);
        // 401: the Unplayed session expired while the user was on Steam.
        const httpStatus = (fnError as { context?: { status?: number } } | null)?.context?.status;
        setError(errorFor(httpStatus === 401 ? 'signed_out' : 'server_error'));
      } else if (data.status === 'linked') {
        onLinked();
      } else {
        setError(errorFor(String(data.reason ?? 'unknown')));
      }
    })();
  }, [searchParams, authStatus, user, navigate, queryClient]);

  if (error) {
    const canRetry = !!user && !['already_linked', 'session_mismatch', 'signed_out'].includes(error.reason);
    return (
      <div className="flex flex-col items-center justify-center min-h-screen p-4">
        <AuthErrorHandler
          errorCode={error.code}
          errorMessage={error.message}
          onRetry={canRetry ? () => signInWithProvider('steam') : () => navigate('/')}
          showHomeButton={true}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen p-4">
      <SteamLoader message="Linking your Steam account..." size="md" variant="secondary" />
    </div>
  );
};

export default SteamAuthHandler;
