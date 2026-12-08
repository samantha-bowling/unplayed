import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Inventory, StoreItem } from '@/store/data/inventory';
import { hiddenGems } from '@/store/lib/picker';
import { getHomeView, setHomeView } from '@/store';
import { releaseYear } from '@/lib/today-picker';
import { isPlayersPick, ratingView, ratingWord } from '@/lib/steam-rating';

const steamPage = (appId: number) => `https://store.steampowered.com/app/${appId}`;

/** Oldest unopened, by release date (Steam doesn't say when you bought a game). */
export function overdue(inv: Inventory, n = 3): StoreItem[] {
  return inv.counted
    .filter((i) => !i.played && i.releaseDate)
    .sort((a, b) => Date.parse(a.releaseDate!) - Date.parse(b.releaseDate!))
    .slice(0, n);
}

export function Overdue({ inv }: { inv: Inventory }) {
  const list = useMemo(() => overdue(inv, 5), [inv]);
  const sealed = inv.counted.filter((i) => !i.played).length;
  const now = new Date().getFullYear();
  return (
    <section aria-labelledby="od-h" className="classic-panel flex flex-col gap-2 px-3 pb-4 pt-[26px] md:px-[22px] md:pb-[22px] md:pt-9">
      <h2 id="od-h" className="classic-tab bg-[#FF3C38] text-[10px] md:text-xs">
        OVERDUE
      </h2>
      <p className="m-0 mb-1 text-[13px] text-[#A8B2A8]">Oldest unplayed, by release date.</p>
      {list.length ? (
        list.map((i) => {
          const yrs = now - (releaseYear(i.releaseDate) ?? now);
          return (
            <a
              key={i.key}
              href={steamPage(i.appId)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[44px] items-center gap-3 border-b-2 border-dotted border-[#2E352F] py-1 font-bold text-[#E8EDE8] hover:text-unplayed-amber"
            >
              <span aria-hidden="true" className="block h-[30px] w-16 flex-none overflow-hidden border-2 border-black bg-[#1C211D]">
                <Art item={i} wide className="h-full w-full object-cover" />
              </span>
              <span className="min-w-0 flex-1 truncate">{i.title.toUpperCase()}</span>
              <span className={`flex-none ${yrs >= 18 ? 'text-[#FF3C38]' : 'text-unplayed-amber'}`}>{yrs < 1 ? 'NEW' : `${yrs} YR${yrs === 1 ? '' : 'S'}`}</span>
            </a>
          );
        })
      ) : (
        <p className="m-0 text-sm">Nothing overdue. The shelf is clean.</p>
      )}
      {sealed > 0 && (
        <Link to="/library" className="pt-1.5 text-sm font-bold text-unplayed-mint hover:text-unplayed-amber">
          ALL {sealed.toLocaleString()} UNPLAYED ▸
        </Link>
      )}
    </section>
  );
}

/** A game's art: tall (capsule, then cover, then header) or wide (header first). Hides when Steam has none. */
export function Art({ item, wide = false, className }: { item: Pick<StoreItem, 'capsuleUrl' | 'coverUrl' | 'headerUrl'>; wide?: boolean; className?: string }) {
  const urls = (wide ? [item.headerUrl, item.capsuleUrl, item.coverUrl] : [item.capsuleUrl, item.coverUrl, item.headerUrl]).filter((u): u is string => !!u);
  const [k, setK] = useState(0);
  if (k >= urls.length) return null;
  return <img src={urls[k]} alt="" loading="lazy" className={className} onError={() => setK((n) => n + 1)} />;
}

/** Staff Picks: unopened games players rated best on Steam, best first (the store's endcap uses the same list). */
export function StaffPicks({ inv }: { inv: Inventory }) {
  const picks = useMemo(() => hiddenGems(inv, 6), [inv]);
  if (!picks.length) return null;
  const tile = (i: StoreItem, k: number) => (
    <a
      key={i.key}
      href={steamPage(i.appId)}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex min-w-0 flex-col gap-1.5 text-[#E8EDE8] hover:text-unplayed-amber ${k >= 5 ? 'md:hidden' : ''} max-md:w-[88px] max-md:flex-none`}
    >
      <span className="relative block aspect-[2/3] overflow-hidden border-[3px] border-black bg-[repeating-linear-gradient(135deg,#3B2433_0_10px,#452A3C_10px_20px)] shadow-[4px_4px_0_#000]">
        <Art item={i} className="h-full w-full object-cover" />
        {isPlayersPick(i.steamRating) ? (
          <span className="absolute bottom-1.5 left-1.5 bg-[#7FD0FF] px-1.5 py-0.5 text-xs font-bold text-[#0B0C0B]" title={ratingView(i.steamRating)?.label}>
            {i.steamRating.percent}%
          </span>
        ) : null}
      </span>
      <span className="text-[11px] font-bold leading-tight md:text-xs">{i.title.toUpperCase()}</span>
    </a>
  );
  return (
    <section aria-labelledby="sp-h" className="classic-panel flex flex-col gap-3 px-3 pb-3 pt-[26px] md:px-[22px] md:pb-[22px] md:pt-9">
      <h2 id="sp-h" className="classic-tab bg-unplayed-pink text-[10px] md:text-xs">
        STAFF PICKS
      </h2>
      <p className="m-0 hidden text-[13px] text-[#A8B2A8] md:block">Players loved these. Still sealed.</p>
      <div className="classic-swipe flex gap-2.5 pb-2 pl-0.5 pr-1 pt-0.5 md:grid md:grid-cols-5 md:gap-3 md:overflow-visible md:p-0">{picks.map(tile)}</div>
    </section>
  );
}

/** The little storefront drawing: neon sign, two lit windows, the door, OPEN. */
export function StoreFront({ className = 'h-[190px]' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`relative overflow-hidden bg-[linear-gradient(#16112C,#24183D_72%,#1A1A1A_72%)] ${className}`}>
      <div className="absolute left-1/2 top-[42px] h-[108px] w-[280px] -translate-x-1/2 border-[3px] border-black bg-[#2B2433]" />
      <div className="absolute left-1/2 top-[26px] -translate-x-1/2 border-[3px] border-unplayed-pink bg-[#0B0C0B] px-3.5 py-1.5 font-pixel text-xs text-unplayed-pink shadow-[0_0_16px_rgba(239,93,255,0.7)]">
        UNPLAYED
      </div>
      <div className="absolute left-[calc(50%-126px)] top-[72px] h-16 w-[92px] border-[3px] border-black bg-unplayed-amber opacity-85" />
      <div className="absolute left-[calc(50%-24px)] top-[66px] h-[84px] w-12 border-[3px] border-black bg-[#3A2E4A]" />
      <div className="absolute left-[calc(50%+34px)] top-[72px] h-16 w-[92px] border-[3px] border-black bg-unplayed-amber opacity-85" />
      <div className="absolute left-[calc(50%+48px)] top-20 bg-[#FF3C38] px-1.5 py-[3px] font-pixel text-[7px] text-[#0B0C0B]">OPEN</div>
    </div>
  );
}

/**
 * The storefront panel: WALK IN and the store's "open in the store next time" switch. Not on Today any more
 * (Sam, 2026-12-06: the picker stands alone); kept for the first-store-visit nudges (board V2FirstVisit).
 */
export function StorePanel() {
  const navigate = useNavigate();
  const [nextTime, setNextTime] = useState(() => getHomeView() === 'store');
  return (
    <aside aria-labelledby="store-h" className="classic-panel flex flex-[1_1_300px] flex-col overflow-hidden !bg-[#0E0B1A] p-0">
      <StoreFront />
      <div className="flex flex-1 flex-col gap-2.5 px-5 pb-[22px] pt-[18px]">
        <h2 id="store-h" className="m-0 font-pixel text-xs leading-normal text-unplayed-amber">
          THE STORE
        </h2>
        <p className="m-0 text-sm">Your library on the shelves. SAM's at the counter. This view is the shortcut.</p>
        <button onClick={() => navigate('/store')} className="classic-btn mt-auto self-start bg-unplayed-pink text-[15px]">
          WALK IN ▸
        </button>
        <label className="flex min-h-[44px] items-center gap-2.5 text-[13px] text-[#C9D1C9]">
          <input
            type="checkbox"
            checked={nextTime}
            onChange={(e) => {
              setNextTime(e.target.checked);
              setHomeView(e.target.checked ? 'store' : 'classic', { nextTime: true });
            }}
            className="h-5 w-5 accent-unplayed-mint"
          />
          Open in the store next time
        </label>
      </div>
    </aside>
  );
}

/** One line from SAM, the clerk, the same all day (a new one tomorrow). True to the library. */
export function samLine(inv: Inventory, now = new Date()): string | null {
  const sealed = inv.counted.filter((i) => !i.played);
  if (!inv.counted.length) return null;
  const oldest = overdue(inv, 1)[0];
  // the most-reviewed of the players' picks: the biggest crowd saying "you should play this"
  const gem = [...sealed].filter((i) => isPlayersPick(i.steamRating)).sort((a, b) => b.steamRating!.count - a.steamRating!.count)[0];
  const top = [...inv.counted].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
  const lines = [
    sealed.length ? `${sealed.length.toLocaleString()} sealed. I'm not judging. I'm counting.` : `Every game opened. I don't know what to do with myself.`,
    oldest ? `${oldest.title} has been out since ${releaseYear(oldest.releaseDate)}. It's not getting any younger.` : null,
    gem ? `${gem.steamRating!.count.toLocaleString('en-US')} people rated ${gem.title} ${ratingWord(gem.steamRating)}. You own it. Still in the wrap.` : null,
    top && top.playtimeMinutes >= 600 ? `${Math.round(top.playtimeMinutes / 60)} hours in ${top.title}. Ever think about seeing other games?` : null,
  ].filter((l): l is string => !!l);
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000);
  return lines[day % lines.length];
}

export function SamLine({ inv }: { inv: Inventory }) {
  const line = useMemo(() => samLine(inv), [inv]);
  if (!line) return null;
  return (
    <p className="m-0 flex items-start gap-3 text-sm text-[#C9D1C9]">
      <span className="flex-none bg-unplayed-mint px-1.5 py-1 font-pixel text-[8px] leading-none text-[#0B0C0B] shadow-[2px_2px_0_#000]">SAM</span>
      <span>“{line}”</span>
    </p>
  );
}
