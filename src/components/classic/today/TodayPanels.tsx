import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import type { Inventory, StoreItem } from '@/store/data/inventory';
import { hiddenGems } from '@/store/lib/picker';
import type { Membership } from '@/store/lib/membership';
import { drawCard, H, W } from '@/store/ui/cardArt';
import { getHomeView, setHomeView } from '@/store';
import { gamesToNextGrade } from '@/lib/today-picker';

const steamPage = (appId: number) => `https://store.steampowered.com/app/${appId}`;
const cover = (i: StoreItem) => i.capsuleUrl ?? i.coverUrl;

/** Oldest unopened, by release date (Steam doesn't say when you bought a game). */
export function overdue(inv: Inventory, n = 3): StoreItem[] {
  return inv.counted
    .filter((i) => !i.played && i.releaseDate)
    .sort((a, b) => Date.parse(a.releaseDate!) - Date.parse(b.releaseDate!))
    .slice(0, n);
}

export function Overdue({ inv }: { inv: Inventory }) {
  const list = useMemo(() => overdue(inv), [inv]);
  const sealed = inv.counted.filter((i) => !i.played).length;
  const now = new Date().getFullYear();
  return (
    <section aria-labelledby="od-h" className="classic-panel flex flex-col gap-2 px-3 pb-4 pt-[26px] md:px-[22px] md:pb-[22px] md:pt-9">
      <h2 id="od-h" className="classic-tab bg-[#FF3C38] text-[10px] md:text-xs">
        OVERDUE
      </h2>
      <p className="m-0 mb-1 text-[13px] text-[#A8B2A8]">Oldest unopened, by release date.</p>
      {list.length ? (
        list.map((i) => {
          const yrs = now - new Date(i.releaseDate!).getFullYear();
          return (
            <a
              key={i.key}
              href={steamPage(i.appId)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-[40px] items-center justify-between gap-3 border-b-2 border-dotted border-[#2E352F] font-bold text-[#E8EDE8] hover:text-unplayed-amber"
            >
              <span className="min-w-0 truncate">{i.title.toUpperCase()}</span>
              <span className={`flex-none ${yrs >= 18 ? 'text-[#FF3C38]' : 'text-unplayed-amber'}`}>{yrs < 1 ? 'NEW' : `${yrs} YR${yrs === 1 ? '' : 'S'}`}</span>
            </a>
          );
        })
      ) : (
        <p className="m-0 text-sm">Nothing overdue. The shelf is clean.</p>
      )}
      {sealed > 0 && (
        <Link to="/library" className="pt-1.5 text-sm font-bold text-unplayed-mint hover:text-unplayed-amber">
          ALL {sealed.toLocaleString()} UNOPENED ▸
        </Link>
      )}
    </section>
  );
}

/** Staff Picks: unopened games the critics scored 70+, best first (the store's endcap uses the same list). */
export function StaffPicks({ inv }: { inv: Inventory }) {
  const picks = useMemo(() => hiddenGems(inv, 6), [inv]);
  if (!picks.length) return null;
  const tile = (i: StoreItem, k: number) => (
    <a
      key={i.key}
      href={steamPage(i.appId)}
      target="_blank"
      rel="noopener noreferrer"
      className={`flex min-w-0 flex-col gap-1.5 text-[#E8EDE8] hover:text-unplayed-amber ${k >= 3 ? 'md:hidden' : ''} max-md:w-[88px] max-md:flex-none`}
    >
      <span className="relative block aspect-[2/3] overflow-hidden border-[3px] border-black bg-[repeating-linear-gradient(135deg,#3B2433_0_10px,#452A3C_10px_20px)] shadow-[4px_4px_0_#000]">
        <img
          src={cover(i)}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          onError={(e) => {
            const img = e.currentTarget;
            if (i.headerUrl && img.src !== i.headerUrl) img.src = i.headerUrl;
            else img.style.display = 'none';
          }}
        />
        {i.metacritic ? <span className="absolute bottom-1.5 left-1.5 bg-unplayed-amber px-1.5 py-0.5 text-xs font-bold text-[#0B0C0B]">{i.metacritic}</span> : null}
      </span>
      <span className="text-[11px] font-bold leading-tight md:text-xs">{i.title.toUpperCase()}</span>
    </a>
  );
  return (
    <section aria-labelledby="sp-h" className="classic-panel flex flex-col gap-3 px-3 pb-3 pt-[26px] md:px-[22px] md:pb-[22px] md:pt-9">
      <h2 id="sp-h" className="classic-tab bg-unplayed-pink text-[10px] md:text-xs">
        STAFF PICKS
      </h2>
      <p className="m-0 hidden text-[13px] text-[#A8B2A8] md:block">Critics loved these. You didn't open 'em.</p>
      <div className="classic-swipe flex gap-2.5 pb-2 pl-0.5 pr-1 pt-0.5 md:grid md:grid-cols-3 md:gap-3 md:overflow-visible md:p-0">{picks.map(tile)}</div>
    </section>
  );
}

const GRADE_INK: Record<string, string> = { A: '#2E7D4F', B: '#2E7D4F', C: '#C2321E', D: '#C2321E', F: '#C2321E' };

/** The membership card, drawn by the store's own card art (one drawing everywhere). */
function MiniCard({ m }: { m: Membership }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!m.photoUrl) return setPhoto(null);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => setPhoto(img);
    img.src = m.photoUrl;
  }, [m.photoUrl]);
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (g) drawCard(g, m, 'front', photo);
  }, [m, photo]);
  return <canvas ref={ref} width={W} height={H} aria-hidden="true" className="block h-auto w-full rounded-[10px] shadow-[4px_4px_0_#000]" />;
}

/** MEMBER: the dust grade stamp, your card, and how far the next grade is. */
export function MemberPanel({ inv, membership, userId }: { inv: Inventory; membership: Membership | null; userId: string }) {
  const next = useMemo(() => gamesToNextGrade(inv), [inv]);
  if (!membership) return null;
  const grade = membership.grade.grade;
  return (
    <section aria-labelledby="mem-h" className="classic-panel hidden flex-col gap-4 px-[22px] pb-[22px] pt-9 md:flex">
      <h2 id="mem-h" className="classic-tab bg-unplayed-amber">
        MEMBER
      </h2>
      <div className="flex items-center gap-[18px]">
        <Link
          to="/dust"
          aria-label={`Dust grade ${grade}. Open your Dust Report`}
          className="flex flex-[0_0_104px] -rotate-3 flex-col items-center gap-0.5 border-[3px] border-black bg-[#F2EEDD] px-2 pb-2.5 pt-2 text-[#1A1A1A] shadow-[4px_4px_0_#000]"
        >
          <span className="text-center font-pixel text-[6px] leading-snug">DEPT. OF SHELF HEALTH</span>
          <span className="font-vt text-[70px] leading-[0.8]" style={{ color: GRADE_INK[grade] }}>
            {grade}
          </span>
        </Link>
        <Link to={`/u/${userId}`} aria-label="Your membership card. Open your Member file" className="min-w-0 flex-1">
          <MiniCard m={membership} />
        </Link>
      </div>
      <p className="m-0 text-[13px] text-[#A8B2A8]">
        {next
          ? `Open ${next.n === 1 ? 'your dustiest sealed game' : `your ${next.n} dustiest sealed games`} to reach a${next.grade === 'A' ? 'n' : ''} ${next.grade}.`
          : grade === 'A'
            ? 'Grade A. The shelves are spotless.'
            : `Average dust ${Math.round(membership.grade.average)} per title.`}
      </p>
    </section>
  );
}

/** Phone: shelf health (the grade) and your sealed games by tag; tapping a tag isn't wired to the picker yet. */
export function ShelfHealth({ inv, membership }: { inv: Inventory; membership: Membership | null }) {
  const next = useMemo(() => gamesToNextGrade(inv), [inv]);
  const bars = useMemo(() => {
    const counts = new Map<string, number>();
    inv.counted.filter((i) => !i.played).forEach((i) => i.tags.slice(0, 8).forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1)));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [inv]);
  if (!membership) return null;
  const grade = membership.grade.grade;
  const max = bars[0]?.[1] ?? 1;
  return (
    <details className="classic-panel md:hidden">
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center justify-between gap-2.5 px-3 [&::-webkit-details-marker]:hidden">
        <span className="flex items-center gap-3">
          <span aria-hidden="true" className="-rotate-[4deg] border-2 border-black bg-[#F2EEDD] px-2 font-vt text-[30px] leading-none" style={{ color: GRADE_INK[grade] }}>
            {grade}
          </span>
          <span className="flex flex-col leading-tight">
            <span className="font-bold">Shelf health: {grade}</span>
            <span className="text-xs text-[#A8B2A8]">
              Avg dust {Math.round(membership.grade.average)}.{next ? ` Open ${next.n} to reach a${next.grade === 'A' ? 'n' : ''} ${next.grade}.` : ''}
            </span>
          </span>
        </span>
        <span aria-hidden="true" className="font-bold text-unplayed-mint">
          ▾
        </span>
      </summary>
      <div className="flex flex-col gap-1.5 px-3 pb-3.5 pt-1">
        <span className="text-xs text-[#A8B2A8]">Your sealed games, by tag.</span>
        {bars.map(([tag, n]) => (
          <div key={tag} className="grid min-h-[30px] grid-cols-[96px_1fr_28px] items-center gap-2">
            <span className="truncate text-[11px] font-bold">{tag.toUpperCase()}</span>
            <span className="h-2.5 border-2 border-[#2E352F] bg-black">
              <span className="block h-full bg-unplayed-mint" style={{ width: `${Math.round((n / max) * 100)}%` }} />
            </span>
            <span className="text-right text-[11px] font-bold text-unplayed-amber">{n}</span>
          </div>
        ))}
      </div>
    </details>
  );
}

/** Desktop, store on: the storefront, WALK IN, and the store's "open in the store next time" switch. */
export function StorePanel() {
  const navigate = useNavigate();
  const [nextTime, setNextTime] = useState(() => getHomeView() === 'store');
  return (
    <aside aria-labelledby="store-h" className="classic-panel flex flex-[1_1_300px] flex-col overflow-hidden !bg-[#0E0B1A] p-0">
      <div aria-hidden="true" className="relative h-[190px] overflow-hidden bg-[linear-gradient(#16112C,#24183D_72%,#1A1A1A_72%)]">
        <div className="absolute left-1/2 top-[42px] h-[108px] w-[280px] -translate-x-1/2 border-[3px] border-black bg-[#2B2433]" />
        <div className="absolute left-1/2 top-[26px] -translate-x-1/2 border-[3px] border-unplayed-pink bg-[#0B0C0B] px-3.5 py-1.5 font-pixel text-xs text-unplayed-pink shadow-[0_0_16px_rgba(239,93,255,0.7)]">
          UNPLAYED
        </div>
        <div className="absolute left-[calc(50%-126px)] top-[72px] h-16 w-[92px] border-[3px] border-black bg-unplayed-amber opacity-85" />
        <div className="absolute left-[calc(50%-24px)] top-[66px] h-[84px] w-12 border-[3px] border-black bg-[#3A2E4A]" />
        <div className="absolute left-[calc(50%+34px)] top-[72px] h-16 w-[92px] border-[3px] border-black bg-unplayed-amber opacity-85" />
        <div className="absolute left-[calc(50%+48px)] top-20 bg-[#FF3C38] px-1.5 py-[3px] font-pixel text-[7px] text-[#0B0C0B]">OPEN</div>
      </div>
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

/** Phone, store on: a pointer to the desktop store. */
export function StoreTeaser() {
  return (
    <div className="classic-panel flex items-center gap-3 !bg-[#0E0B1A] p-3 md:hidden">
      <span aria-hidden="true" className="flex-none border-2 border-unplayed-pink bg-[#0B0C0B] px-1.5 py-1 font-pixel text-[7px] text-unplayed-pink shadow-[0_0_10px_rgba(239,93,255,0.6)]">
        UNPLAYED
      </span>
      <span className="flex-1 text-xs leading-snug">
        <span className="font-bold text-unplayed-amber">The store is open on desktop.</span> SAM's at the counter. Someone's in the back.
      </span>
    </div>
  );
}

/** One line from SAM, the clerk, the same all day (a new one tomorrow). True to the library. */
export function samLine(inv: Inventory, now = new Date()): string | null {
  const sealed = inv.counted.filter((i) => !i.played);
  if (!inv.counted.length) return null;
  const oldest = overdue(inv, 1)[0];
  const gem = [...sealed].filter((i) => (i.metacritic ?? 0) >= 80).sort((a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0))[0];
  const top = [...inv.counted].sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
  const lines = [
    sealed.length ? `${sealed.length.toLocaleString()} sealed. I'm not judging. I'm counting.` : `Every game opened. I don't know what to do with myself.`,
    oldest ? `${oldest.title} has been out since ${new Date(oldest.releaseDate!).getFullYear()}. It's not getting any younger.` : null,
    gem ? `${gem.title} scored ${gem.metacritic}. Still in the wrap. Just saying.` : null,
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
