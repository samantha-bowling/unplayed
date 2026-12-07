import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useFullScreenMode } from '@/context/FullScreenModeContext';
import { useProfile } from '@/hooks/use-profile';

/**
 * Classic v2's phone tabs (boards PhoneToday / PhonePile / PhoneLibrary / PhoneMe): TODAY · PILE ·
 * LIBRARY · ME, fixed to the bottom of the screen on phones, signed in. Desktop keeps the header tabs.
 * The page gets bottom padding while they show (76px, index.css), so nothing hides behind them;
 * anything pinned above them (the Pile's tonight bar) sits at bottom 76px.
 */

const ICONS: Record<string, JSX.Element> = {
  today: (
    <>
      <path fill="currentColor" d="M1 0h4v1h1v4h-1v1h-4v-1h-1v-4h1z" />
      <path fill="#070807" d="M2 2h2v2h-2z" />
    </>
  ),
  pile: (
    <>
      <path fill="currentColor" d="M1 0h4v1h-4zM0 2h6v4h-6z" />
      <path fill="#070807" d="M1 3h4v2h-4z" />
    </>
  ),
  library: <path fill="currentColor" d="M0 0h1v6h-1zM2 0h1v6h-1zM4 1h1v5h-1zM5 0h1v6h-1z" />,
  me: (
    <>
      <path fill="currentColor" d="M0 1h6v4h-6z" />
      <path fill="#070807" d="M1 2h2v2h-2zM4 2h1v1h-1z" />
    </>
  ),
};

export default function PhoneTabs() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const { isFullScreenMode } = useFullScreenMode();
  const show = !!user && !isFullScreenMode;

  useEffect(() => {
    if (!show) return;
    document.body.classList.add('has-phone-tabs');
    return () => document.body.classList.remove('has-phone-tabs');
  }, [show]);

  if (!show) return null;
  const own = `/u/${user.id}`;
  const tabs = [
    { id: 'today', label: 'TODAY', to: '/', on: pathname === '/' },
    { id: 'pile', label: 'PILE', to: '/pile', on: pathname.startsWith('/pile') },
    { id: 'library', label: 'LIBRARY', to: '/library', on: pathname.startsWith('/library') },
    { id: 'me', label: 'ME', to: '/me', on: pathname === '/me' || pathname === own },
  ];
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t-[3px] border-[#2E352F] bg-[#070807] px-1 pt-1.5 md:hidden"
      style={{ paddingBottom: 'max(10px, env(safe-area-inset-bottom))' }}
    >
      {tabs.map((t) => (
        <Link
          key={t.id}
          to={t.to}
          aria-current={t.on ? 'page' : undefined}
          className={`flex min-h-[52px] flex-col items-center justify-center gap-1.5 font-pixel text-[8px] ${t.on ? 'text-unplayed-amber' : 'text-[#A8B2A8]'}`}
        >
          <svg aria-hidden="true" width="18" height="18" viewBox="0 0 6 6" shapeRendering="crispEdges">
            {ICONS[t.id]}
          </svg>
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

/**
 * The top-right corner of the phone header, signed in (board PhoneToday): ZEN (the full-screen shelf,
 * on Today) and your avatar to Me. The hamburger menu is gone for members; the tabs and Me cover it.
 */
export function PhoneCorner() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { enterFullScreenMode } = useFullScreenMode();
  const { profile } = useProfile();
  const name = (profile?.steam_name || profile?.profile_username || 'ME').trim();
  const zen = () => {
    if (pathname !== '/') navigate('/');
    enterFullScreenMode('library');
  };
  return (
    <>
      <button onClick={zen} aria-label="Zen: just the shelf" className="grid h-11 place-items-center border-[3px] border-[#2E352F] bg-[#0B0C0B] px-2.5 font-pixel text-[9px] text-[#A8B2A8] hover:text-unplayed-mint">
        ZEN
      </button>
      <Link to="/me" aria-label="Me: your card and account" className="block h-11 w-11 overflow-hidden border-[3px] border-black bg-[#2E352F] shadow-[2px_2px_0_#000]">
        {profile?.steam_avatar ? (
          <img src={profile.steam_avatar} alt="" className="h-full w-full object-cover [image-rendering:pixelated]" />
        ) : (
          <span className="grid h-full w-full place-items-center font-pixel text-[9px] text-unplayed-amber">{name.slice(0, 2).toUpperCase()}</span>
        )}
      </Link>
    </>
  );
}
