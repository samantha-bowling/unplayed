
// src/context/AuthContext.tsx
import React, {
  createContext,
  useState,
  useEffect,
  useContext,
  useCallback,
  useRef,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Session, User, Provider } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { AuthState, AuthStorage, endSession, forceSignOut } from '@/utils/auth-service';

// The application uses a simplified auth state model with just three core states
export enum AuthStatus {
  LOADING = 'LOADING',
  AUTHENTICATED = 'AUTHENTICATED',
  UNAUTHENTICATED = 'UNAUTHENTICATED',
}

export type AuthError = {
  code: string;
  message: string;
};

type AuthContextType = {
  status: AuthStatus;
  session: Session | null;
  user: User | null;
  error: AuthError | null;
  signInWithProvider: (provider: Provider | 'steam', options?: { redirectTo?: string }) => Promise<void>;
  signOut: () => Promise<void>;
  clearError: () => void;
  isLoading: boolean;
};

export const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider = ({ children }: { children: React.ReactNode }) => {
  const [status, setStatus] = useState<AuthStatus>(AuthStatus.LOADING);
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [error, setError] = useState<AuthError | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const clearError = useCallback(() => setError(null), []);

  // Cached data belongs to one account: drop it when that account signs out (here
  // or in another tab) or a different account signs in, so the next person on a
  // shared browser never sees the previous player's library, even briefly.
  const queryClient = useQueryClient();
  const lastUserId = useRef<string | null>(null);
  const forgetCachedData = useCallback((nextUserId: string | null) => {
    if (lastUserId.current && lastUserId.current !== nextUserId) queryClient.clear();
    lastUserId.current = nextUserId;
  }, [queryClient]);

  // Consolidated signInWithProvider function that includes the logic from src/utils/auth/signInWithProvider.ts
  const signInWithProvider = useCallback(async (
    provider: Provider | 'steam',
    options?: { redirectTo?: string }
  ) => {
    if (provider === 'steam') {
      // Steam is linked to an account that is already signed in (Discord or Twitch),
      // so a failure here must not touch the sign-in state.
      // steam-auth checks the session and returns the Steam login URL. Steam sends the
      // browser back to this site's /auth/steam-callback, which hands Steam's reply to
      // steam-auth to verify with Steam and save (see SteamAuthHandler).
      try {
        setIsLoading(true);
        clearError();
        if (!user?.id) {
          throw new Error('Sign in first, then link Steam.');
        }
        const { data, error: fnError } = await supabase.functions.invoke('steam-auth', {
          body: { action: 'start', origin: window.location.origin },
        });
        if (fnError || typeof data?.url !== 'string') {
          throw new Error("Couldn't start the Steam link. Try again.");
        }
        window.location.href = data.url;
      } catch (err: any) {
        console.error('[Auth] Steam link error:', err);
        toast.error(err?.message || "Couldn't start the Steam link. Try again.");
        setIsLoading(false);
      }
      return;
    }

    try {
      setIsLoading(true);
      clearError();
      setStatus(AuthStatus.LOADING);

      // Update auth state
      AuthStorage.setAuthState(AuthState.LOADING);

      // Set safety flag with expiration
      AuthStorage.setAuthFlag('AUTH_IN_PROGRESS', 'true', 5 * 60 * 1000); // 5 minutes max

      // For non-Steam providers, use Supabase OAuth
      const normalizedRedirectTo = options?.redirectTo || `${window.location.origin}/auth/callback`;
      
      const { error: err, data } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo: normalizedRedirectTo,
          scopes: provider === 'discord' ? 'identify email' : undefined,
        }
      });
      
      if (err) {
        console.error(`[Auth] ${provider} sign in error:`, err);
        // Update auth state
        AuthStorage.setAuthState(AuthState.UNAUTHENTICATED);
        // Clear auth flags
        AuthStorage.removeAuthFlag('AUTH_IN_PROGRESS');
        throw err;
      }
      
      
      
    } catch (err: any) {
      console.error('[Auth] sign-in error:', err);
      toast.error(`Couldn't sign you in with ${provider === 'twitch' ? 'Twitch' : 'Discord'}. Try again.`);
      setError({
        code: 'oauth_error',
        message: err.message,
      });
      setStatus(AuthStatus.UNAUTHENTICATED);
      // Update auth state in storage
      AuthStorage.setAuthState(AuthState.UNAUTHENTICATED);
      // Clear auth flags
      AuthStorage.removeAuthFlag('AUTH_IN_PROGRESS');
    } finally {
      setIsLoading(false);
    }
  }, [clearError, user?.id]);

  // Sign out
  const signOut = useCallback(async () => {
    try {
      setIsLoading(true);
      const everywhere = await endSession();
      forgetCachedData(null);
      
      // Clear auth state and data
      setStatus(AuthStatus.UNAUTHENTICATED);
      setSession(null);
      setUser(null);
      
      // Clear auth state in storage
      AuthStorage.clearAuthData();
      
      if (everywhere) toast.info('Signed out. The shelves will wait.');
      else toast.info('Signed out on this browser.', { description: "Couldn't reach the server, so you may still be signed in on other devices." });
    } catch (err: any) {
      console.error('[Auth] sign-out error:', err);
      toast.error("Couldn't sign you out. Try again.");
      setError({
        code: 'sign_out_error',
        message: err.message,
      });
    } finally {
      setIsLoading(false);
    }
  }, [forgetCachedData]);

  // Authentication state management using the simplified three-state system
  useEffect(() => {
    // Set up the auth state change listener first
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, currentSession) => {
        forgetCachedData(currentSession?.user.id ?? null);

        if (currentSession) {
          setStatus(AuthStatus.AUTHENTICATED);
          setSession(currentSession);
          setUser(currentSession.user);
          // Update auth state in storage
          AuthStorage.setAuthState(AuthState.AUTHENTICATED);
        } else {
          setStatus(AuthStatus.UNAUTHENTICATED);
          setSession(null);
          setUser(null);
          // Update auth state in storage
          AuthStorage.setAuthState(AuthState.UNAUTHENTICATED);
        }
      }
    );

    // Then load the session
    const loadSession = async () => {
      setIsLoading(true);
      try {
        const { data, error: err } = await supabase.auth.getSession();
        
        if (err) {
          console.error('Error loading session:', err.message);
          setError({
            code: 'session_load_error',
            message: err.message,
          });
          setStatus(AuthStatus.UNAUTHENTICATED);
          // Update auth state in storage
          AuthStorage.setAuthState(AuthState.UNAUTHENTICATED);
        } else if (!data.session) {
          setStatus(AuthStatus.UNAUTHENTICATED);
          // Update auth state in storage
          AuthStorage.setAuthState(AuthState.UNAUTHENTICATED);
        } else {
          lastUserId.current = data.session.user.id;
          setStatus(AuthStatus.AUTHENTICATED);
          setSession(data.session);
          setUser(data.session.user);
          // Update auth state in storage
          AuthStorage.setAuthState(AuthState.AUTHENTICATED);
        }
      } catch (err: any) {
        console.error('Critical error:', err.message);
        setError({
          code: 'auth_error',
          message: err.message,
        });
        setStatus(AuthStatus.UNAUTHENTICATED);
        // Update auth state in storage
        AuthStorage.setAuthState(AuthState.UNAUTHENTICATED);
      } finally {
        setIsLoading(false);
      }
    };

    loadSession();

    return () => {
      subscription.unsubscribe();
    };
  }, [forgetCachedData]);

  const contextValue = {
    status,
    session,
    user,
    error,
    signInWithProvider,
    signOut,
    clearError,
    isLoading,
  };

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  
  if (!context) {
    console.error('[Auth] useAuth() called outside of AuthProvider context');
    throw new Error('useAuth must be used within an AuthProvider');
  }
  
  return context;
};
