
import { ChevronDown, LogIn, LayoutDashboard, User } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/hooks/use-profile';
import { useAuthPermission } from '@/hooks/use-auth-permission';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const UserDropdown = () => {
  const { user, signOut } = useAuth();
  const { profile } = useProfile();
  const { isAdmin } = useAuthPermission();
  const navigate = useNavigate();

  if (!user || !profile) {
    return (
      <button
        onClick={() => navigate('/auth')}
        className="flex min-h-[44px] items-center gap-2 border-[3px] border-black bg-unplayed-mint px-3.5 font-mono text-sm font-bold tracking-wide text-[#0B0C0B] shadow-[inset_-4px_-4px_0_rgba(0,0,0,0.35),inset_4px_4px_0_rgba(255,255,255,0.35),4px_4px_0_#000] active:translate-x-[2px] active:translate-y-[2px]"
      >
        <LogIn size={16} />
        <span>SIGN IN WITH STEAM</span>
      </button>
    );
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          aria-label={`Account menu for ${profile.steam_name || 'you'}`}
          className="flex min-h-[44px] items-center gap-1.5 font-mono text-[#9AA59C] hover:text-unplayed-mint"
        >
          <Avatar className="h-9 w-9 cursor-pointer rounded-none border-2 border-black shadow-[3px_3px_0_#000]">
            {profile.steam_avatar ? (
              <AvatarImage src={profile.steam_avatar} alt={profile.steam_name} />
            ) : (
              <AvatarFallback className="rounded-none bg-[#1C211D] text-unplayed-mint">
                {profile?.steam_name?.substring(0, 2) || 'UN'}
              </AvatarFallback>
            )}
          </Avatar>
          <ChevronDown className="h-4 w-4" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56 rounded-none border-[3px] border-black bg-[#0B0C0B] font-mono text-[#E8EEE9] shadow-[4px_4px_0_#000]">
        {isAdmin ? (
          <>
            <DropdownMenuLabel>
              <div className="flex flex-col">
                <span className="text-unplayed-mint">{profile.steam_name || 'Member'}</span>
                <span className="text-xs text-[#6B756D]">Admin</span>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-[#2E352F]" />
            
            <DropdownMenuGroup>
              <DropdownMenuItem 
                className="cursor-pointer rounded-none hover:bg-[#1C211D] focus:bg-[#1C211D]"
                onClick={() => navigate('/admin/dashboard')}
              >
                <LayoutDashboard className="mr-2 h-4 w-4 text-unplayed-mint" />
                <span>Admin Dashboard</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        ) : (
          <>
            <DropdownMenuLabel>
              <div className="flex flex-col">
                <span className="text-unplayed-mint">{profile.steam_name || 'Member'}</span>
                <span className="text-xs text-[#6B756D]">Member</span>
              </div>
            </DropdownMenuLabel>
          </>
        )}
        
        <DropdownMenuSeparator className="bg-[#2E352F]" />
        
        <DropdownMenuGroup>
          <DropdownMenuItem 
            className="cursor-pointer rounded-none hover:bg-[#1C211D] focus:bg-[#1C211D]"
            onClick={() => navigate(`/u/${user.id}`)}
          >
            <User className="mr-2 h-4 w-4 text-unplayed-mint" />
            <span>Member file</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
        
        <DropdownMenuSeparator className="bg-[#2E352F]" />
        
        <DropdownMenuItem 
          className="cursor-pointer rounded-none hover:bg-[#1C211D] focus:bg-[#1C211D]"
          onClick={signOut}
        >
          <LogIn className="mr-2 h-4 w-4 rotate-180" />
          <span>Log out</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default UserDropdown;
