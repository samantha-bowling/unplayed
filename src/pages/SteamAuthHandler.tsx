// src/pages/SteamAuthHandler.tsx
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import SteamLoader from '@/components/SteamLoader';
import { toast } from 'sonner';
import AuthErrorHandler from '@/components/AuthErrorHandler';
import { useQueryClient } from '@tanstack/react-query';

/**
 * Landing page after linking a Steam account.
 *
 * The steam-auth edge function has already verified the Steam login with Steam and
 * saved the link before the browser gets here. This page only reads the outcome
 * (?status=linked, or ?status=error&reason=<code>), refreshes the profile and moves on.
 * Nothing in this URL is trusted or written anywhere.
 */
const STEAM_LINK_ERRORS: Record<string, string> = {
  cancelled: 'Steam sign-in was cancelled. Your account was not changed.',
  expired: 'The Steam link took too long or was opened from an old page. Please try again.',
  not_verified: "Steam couldn't confirm the sign-in. Please try again.",
  profile_private:
    'Your Steam profile and game details need to be public so Unplayed can read your library. Change this in Steam (Profile > Edit Profile > Privacy Settings), then try again.',
  profile_not_found: "We couldn't find that Steam profile. Please try again.",
  already_linked:
    'That Steam account is already linked to a different Unplayed account. Sign in with that account instead, or unlink it there first.',
  refresh: 'This page was out of date. Please refresh and link your Steam account again.',
  server_error: 'Something went wrong on our side while linking Steam. Please try again in a few minutes.',
};

const SteamAuthHandler = () => {
  const { user, signInWithProvider } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const handled = useRef(false);

  const status = searchParams.get('status');
  const reason = searchParams.get('reason') ?? 'unknown';
  const [error, setError] = useState<{ code: string; message: string } | null>(null);

  useEffect(() => {
    if (handled.current) return;

    if (status === 'linked') {
      handled.current = true;
      queryClient.invalidateQueries({ queryKey: ['profile'] });
      toast.success('Steam account linked successfully!');
      navigate('/library', { replace: true });
      return;
    }

    handled.current = true;
    if (status === 'error') {
      setError({
        code: `steam_${reason}`,
        message: STEAM_LINK_ERRORS[reason] ?? 'Linking your Steam account failed. Please try again.',
      });
    } else {
      setError({
        code: 'steam_missing_status',
        message: 'This Steam link page was opened without a result. Please link your Steam account again.',
      });
    }
  }, [status, reason, navigate, queryClient]);

  if (error) {
    const canRetry = !!user && reason !== 'already_linked';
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
