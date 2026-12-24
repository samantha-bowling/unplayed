import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useFullScreenMode } from '@/context/FullScreenModeContext';
import { isDesktop, isStoreEnabled } from '@/store';
import FullScreenModeToggle from './FullScreenModeToggle';
import UserDropdown from './header/UserDropdown';
import MobileMenu from './header/MobileMenu';
import HeaderActions from './header/HeaderActions';
import ClassicNav from './classic/ClassicNav';
import HeaderStats from './classic/HeaderStats';
import SyncStatus from './classic/SyncStatus';
import Ticker from './classic/Ticker';
import HeaderSearch from './classic/HeaderSearch';
import PhoneTabs, { PhoneCorner } from './classic/PhoneTabs';

/**
 * Classic v2's header, on every classic page: the logo, your three numbers, ENTER THE STORE (desktop)
 * and your avatar menu; then the six tabs + ZEN with the sync status at the end; then the ticker.
 * In the page's flow (not fixed), so it never covers content. On phones, signed in, the tabs
 * (PhoneTabs) sit at the bottom; tab pages pass phoneBare to drop the top bar there.
 */
const Header = ({ phoneBare = false, overlay = false }: { phoneBare?: boolean; overlay?: boolean } = {}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { isLoading, user } = useAuth();
  const { isFullScreenMode } = useFullScreenMode();
  const navigate = useNavigate();
  const storeOn = isStoreEnabled() && isDesktop();

  // Hide header in full screen mode if it's fully activated
  if (isFullScreenMode) {
    return (
      <div className="fixed left-0 top-0 z-50 flex w-full justify-end px-4 py-2 opacity-0 transition-opacity duration-300 hover:opacity-100">
        <FullScreenModeToggle />
      </div>
    );
  }

  return (
    <>
    {/* phoneBare: on phones, tab pages (the Pile…) have their own title bar and the tabs (boards PhonePile, PhoneMe) */}
    {/* overlay: over the signed-out front page's storefront (its parent is relative), see-through at the top */}
    <header
      className={`z-40 w-full font-mono ${overlay ? 'absolute inset-x-0 top-0 bg-gradient-to-b from-[#070807]/90 via-[#070807]/50 to-transparent' : 'relative border-b-[3px] border-[#2E352F] bg-[#070807]'} ${phoneBare ? 'hidden md:block' : ''}`}
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[60] focus:bg-unplayed-mint focus:px-4 focus:py-2 focus:font-medium focus:text-black"
      >
        Skip to content
      </a>
      <div className="relative mx-auto flex max-w-[1240px] flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 md:px-8">
        <Link to="/" className="font-pixel text-sm text-unplayed-mint [text-shadow:3px_3px_0_#000] md:text-base">
          unplayed<span className="text-unplayed-pink">.wtf</span>
        </Link>
        <div className="hidden min-w-0 flex-1 md:block">
          <HeaderStats />
        </div>
        <div className="ml-auto hidden items-center gap-4 md:flex">
          {storeOn && (
            <button
              onClick={() => navigate('/store')}
              className="flex min-h-[44px] items-center border-[3px] border-black bg-unplayed-pink px-3.5 font-mono text-sm font-bold tracking-wide text-[#0B0C0B] shadow-[inset_-4px_-4px_0_rgba(0,0,0,0.35),inset_4px_4px_0_rgba(255,255,255,0.35),4px_4px_0_#000] active:translate-x-[2px] active:translate-y-[2px]"
            >
              ▶ ENTER THE STORE
            </button>
          )}
          <HeaderActions />
          {isLoading ? <div className="h-9 w-9 animate-pulse bg-[#2E352F]" /> : <UserDropdown />}
        </div>
        <div className="ml-auto flex items-center gap-2 md:hidden">
          {/* signed in, the bottom tabs replace the menu (board PhoneToday): Zen and your card up here */}
          {user ? <PhoneCorner /> : <MobileMenu isOpen={mobileMenuOpen} onToggle={() => setMobileMenuOpen(!mobileMenuOpen)} />}
        </div>
        <div className="w-full md:hidden">
          <HeaderStats compact />
        </div>
      </div>
      {/* one line from lg up: the search box takes the space the tabs and the sync status leave */}
      <nav aria-label="Main" className="mx-auto hidden max-w-[1240px] flex-wrap items-center gap-x-4 gap-y-3 px-8 pb-3 md:flex lg:flex-nowrap xl:gap-x-7">
        <ClassicNav />
        <div className="ml-auto flex min-w-0 items-center justify-end gap-5 lg:flex-1">
          {user && (
            <div className="hidden min-w-0 max-w-[250px] flex-1 lg:block">
              <HeaderSearch />
            </div>
          )}
          <SyncStatus />
        </div>
      </nav>
      <Ticker />
    </header>
    <PhoneTabs />
    </>
  );
};

export default Header;
