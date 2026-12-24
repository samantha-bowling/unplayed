import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useFullScreenMode } from '@/context/FullScreenModeContext';

/**
 * Classic v2's tabs: TODAY · LIBRARY · DUST REPORT · THE DAMAGE · LEADERBOARD · MEMBER, plus ZEN.
 * The old URLs stay (/, /library, /dust, /spend, /leaderboard, /u/:id). Signed out, only the pages
 * that work without an account show.
 */
export function useClassicTabs() {
  const { user } = useAuth();
  const tabs: Array<{ to: string; label: string; match: (path: string) => boolean }> = [
    { to: '/', label: 'Today', match: (p) => p === '/' },
  ];
  if (user) {
    tabs.push(
      { to: '/library', label: 'Library', match: (p) => p.startsWith('/library') },
      { to: '/dust', label: 'Dust Report', match: (p) => p.startsWith('/dust') },
      { to: '/spend', label: 'The Damage', match: (p) => p.startsWith('/spend') },
    );
  }
  tabs.push({ to: '/leaderboard', label: 'Leaderboard', match: (p) => p.startsWith('/leaderboard') });
  // signed out only: members' tabs are about their own library, and the footer links it for everyone
  if (!user) tabs.push({ to: '/most-unplayed-steam-games', label: 'Most unplayed', match: (p) => p === '/most-unplayed-steam-games' });
  if (user) tabs.push({ to: `/u/${user.id}`, label: 'Member', match: (p) => p === `/u/${user.id}` || p === `/profile/${user.id}` });
  return tabs;
}

export default function ClassicNav() {
  const { pathname } = useLocation();
  const tabs = useClassicTabs();
  const { user } = useAuth();
  const { enterFullScreenMode } = useFullScreenMode();
  const navigate = useNavigate();
  // zen lives on Today (the full-screen shelf of floating names): go there first
  const zen = () => {
    if (pathname !== '/') navigate('/');
    enterFullScreenMode('library');
  };
  return (
    <>
      {tabs.map((t) => {
        const on = t.match(pathname);
        return (
          <Link
            key={t.to}
            to={t.to}
            aria-current={on ? 'page' : undefined}
            className={`whitespace-nowrap font-pixel text-[11px] uppercase leading-none transition-colors ${on ? 'text-unplayed-amber' : 'text-[#A8B2A8] hover:text-unplayed-mint'}`}
          >
            {on ? '▶ ' : ''}
            {t.label}
          </Link>
        );
      })}
      {user && (
        <button
          onClick={zen}
          className="flex items-center gap-2 whitespace-nowrap font-pixel text-[11px] uppercase leading-none text-[#A8B2A8] transition-colors hover:text-unplayed-mint"
          title="Zen: just the shelf (Ctrl+Shift+Z)"
        >
          Zen
        </button>
      )}
    </>
  );
}
