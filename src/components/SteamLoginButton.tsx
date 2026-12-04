
// src/components/SteamLoginButton.tsx
import { useAuth } from '@/context/AuthContext';
import { useState } from 'react';
import { useProfile } from '@/hooks/use-profile';
import { toast } from 'sonner';
import { devLog } from '../lib/dev-log';

interface SteamLoginButtonProps {
  className?: string;
  redirectPath?: string;
  fullWidth?: boolean;
  centered?: boolean;
  disabled?: boolean;
  showInHeader?: boolean;
}

/**
 * Button component for linking a Steam account to an already authenticated user.
 * This is NOT for authentication - users must be logged in via Email, Discord, or Twitch first.
 */
const SteamLoginButton = ({
  className = '',
  redirectPath = '/',
  fullWidth = false,
  centered = true,
  disabled = false,
  showInHeader = true,
}: SteamLoginButtonProps) => {
  // Hooks first: React requires the same hooks on every render, so the early
  // returns below come after them.
  const { user, signInWithProvider } = useAuth();
  const { profile } = useProfile();
  const [buttonLoading, setButtonLoading] = useState(false);

  const handleSteamLink = () => {
    if (!user) {
      console.error('[Steam Auth] Cannot link Steam account: User not authenticated');
      toast.error("You need to be logged in to link your Steam account");
      return;
    }
    
    setButtonLoading(true);
    devLog('[Steam Auth] Starting Steam account linking process for user', user.id);
    
    // Log the redirect URL we're using
    const redirectUrl = `${window.location.origin}/auth/steam-callback`;
    devLog('[Steam Auth] Using redirect URL:', redirectUrl);
    
    // Add additional debug info before initiating Steam auth
    devLog('[Steam Auth] Current user state:', { 
      userId: user.id, 
      userEmail: user.email, 
      hasProfile: !!profile, 
      hasSteamId: profile?.steam_id ? true : false
    });
    
    // Use the centralized signInWithProvider method with steam provider
    signInWithProvider('steam', { redirectTo: redirectUrl })
      .catch((error) => {
        console.error('[Steam Auth] Error initiating Steam auth:', error);
        toast.error("Failed to start Steam authentication. Please try again.");
      })
      // On success the browser leaves for Steam; on failure signInWithProvider has
      // already shown an error, so the button just needs to be usable again.
      .finally(() => setButtonLoading(false));
  };

  // If this is being rendered in the header and we don't want to show it there
  if (showInHeader === false) {
    return null;
  }

  // Don't show button if user already has Steam linked
  if (profile?.steam_id) {
    return null;
  }

  return (
    <div className={`${centered ? 'mx-auto' : ''} group w-full max-w-xs`}>
      <button
        onClick={handleSteamLink}
        className={`
          ${fullWidth ? 'w-full' : ''}
          ${centered ? 'mx-auto' : ''}
          relative flex items-center justify-center transition-all
          hover:opacity-90
          ${className}
          ${(buttonLoading || disabled) ? 'opacity-50 cursor-not-allowed' : ''}
          group-hover:shadow-lg group-hover:shadow-unplayed-mint/20
        `}
        disabled={buttonLoading || !user || disabled}
        aria-label="Link your Steam account"
      >
        <div className="absolute inset-0 bg-gradient-to-r from-unplayed-mint/10 to-unplayed-pink/10 opacity-0 group-hover:opacity-100 rounded transition-opacity"></div>
        <img
          src="/v1/lovable-uploads/0b70a4e5-f3cb-44e0-bb0b-bf29ee038fa3.png"
          alt="Link your Steam account (not affiliated with Valve Corp.)"
          className={`${fullWidth ? 'max-w-[200px]' : 'max-w-[160px]'} h-auto relative z-10`}
        />
      </button>
    </div>
  );
};

export default SteamLoginButton;
