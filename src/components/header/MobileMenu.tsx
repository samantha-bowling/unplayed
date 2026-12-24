
import { Menu, LogIn } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/hooks/use-profile';
import { useAuthPermission } from '@/hooks/use-auth-permission';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';

interface MobileMenuProps {
  isOpen: boolean;
  onToggle: () => void;
}

const MobileMenu = ({ isOpen, onToggle }: MobileMenuProps) => {
  const { user, signOut, isLoading } = useAuth();
  const { profile } = useProfile();
  const { isAdmin } = useAuthPermission();
  const navigate = useNavigate();

  return (
    <>
      <button
        onClick={onToggle}
        aria-label={isOpen ? 'Close menu' : 'Open menu'}
        aria-expanded={isOpen}
        className="flex min-h-[44px] min-w-[44px] items-center justify-center border-[3px] border-black bg-[#1C211D] text-unplayed-mint shadow-[3px_3px_0_#000]"
      >
        <Menu />
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full z-50 border-b-[3px] border-[#2E352F] bg-[#0B0C0B] py-4 font-mono shadow-[0_6px_0_#000] md:hidden">
          <div className="flex flex-col gap-1 px-4">
            <NavLink href="/" label="Today" onClick={onToggle} />
            {user && (
              <>
                <NavLink href="/library" label="Library" onClick={onToggle} />
                <NavLink href="/dust" label="Dust Report" onClick={onToggle} />
                <NavLink href="/spend" label="The Damage" onClick={onToggle} />
              </>
            )}
            <NavLink href="/leaderboard" label="Leaderboard" onClick={onToggle} />
            {!user && <NavLink href="/most-unplayed-steam-games" label="Most unplayed" onClick={onToggle} />}
            {user && <NavLink href={`/u/${user.id}`} label="Member" onClick={onToggle} />}
            {user && isAdmin && (
              <div className="mt-2 flex flex-col gap-1 border-t-2 border-dashed border-[#2E352F] pt-2">
                <NavLink href="/auth-debug" label="Debug" onClick={onToggle} />
                <NavLink href="/admin/queue-manager" label="Queue Manager" onClick={onToggle} />
                <NavLink href="/admin/account-deletions" label="Account Deletions" onClick={onToggle} />
                <NavLink href="/admin/data-manager" label="Data Manager" onClick={onToggle} />
              </div>
            )}

            <div className="mt-3 border-t-2 border-dashed border-[#2E352F] pt-3">
              {isLoading ? (
                <div className="h-9 w-9 animate-pulse bg-[#2E352F]" />
              ) : user ? (
                <div className="flex items-center gap-3">
                  <Avatar className="h-9 w-9 rounded-none border-2 border-black">
                    {profile?.steam_avatar ? (
                      <AvatarImage src={profile.steam_avatar} alt={profile.steam_name} />
                    ) : (
                      <AvatarFallback className="rounded-none bg-[#1C211D] text-unplayed-mint">
                        {profile?.steam_name?.substring(0, 2) || 'UN'}
                      </AvatarFallback>
                    )}
                  </Avatar>
                  <div className="min-w-0 flex-1 truncate text-sm text-[#E8EEE9]">{profile?.steam_name || 'Member'}</div>
                  <button
                    onClick={signOut}
                    className="min-h-[44px] border-[3px] border-black bg-[#1C211D] px-3 text-xs font-bold tracking-wide text-[#9AA59C] shadow-[3px_3px_0_#000]"
                  >
                    SIGN OUT
                  </button>
                </div>
              ) : (
                <Button onClick={() => navigate('/auth')} className="w-full rounded-none">
                  <LogIn size={16} className="mr-2" />
                  JOIN
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};

const NavLink = ({ href, label, onClick }: { href: string; label: string; onClick?: () => void }) => (
  <Link 
    to={href} 
    onClick={onClick}
    className="flex min-h-[44px] items-center font-pixel text-[11px] uppercase text-[#9AA59C] hover:text-unplayed-amber"
  >
    {label}
  </Link>
);

export default MobileMenu;
