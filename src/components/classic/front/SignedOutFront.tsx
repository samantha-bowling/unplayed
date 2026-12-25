import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { buildInventory, type StoreItem } from '@/store/data/inventory';
import { demoLibrary } from '@/store/data/demo';
import { dealCases, pickPool, releaseYear, SHUFFLE_QUIPS } from '@/lib/today-picker';
import { floorFigures, tickAt, type FloorFigure } from '@/lib/floor-totals';
import Infomercial from './Infomercial';
import StorefrontHero from './StorefrontHero';
import TonightsPick, { type PickVisitor } from '../today/TonightsPick';
import { useFloorShelf, useFloorTotals } from '@/hooks/use-floor';
import { MIN_SHELF, ownersLine, shelfAsLibrary } from '@/lib/floor-shelf';

/**
 * The front page for everyone signed out (phones, computers, search engines and link previews): the
 * storefront as its hero (StorefrontHero, board SignedOutHero), then board SignedOutFront's sections. Nothing here pretends to be about the visitor: the floor numbers are every member's totals
 * (public.get_floor_totals), the picker runs on the store's made-up demo stock and says so, and the
 * leaderboard rows are the public leaderboard's.
 */

const SHUFFLE_MS = 1300;
const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Striped stand-in box art for the made-up games (they have no Steam images). */
const STRIPES = [
  ['#2A3A44', '#33454F'],
  ['#3B2433', '#452A3C'],
  ['#3A2E1C', '#463722'],
  ['#2E2440', '#382C4C'],
  ['#1E3236', '#263C40'],
  ['#3B3A2A', '#46452F'],
];
const stripes = (appId: number) => {
  const [a, b] = STRIPES[appId % STRIPES.length];
  return `repeating-linear-gradient(135deg, ${a} 0 10px, ${b} 10px 20px)`;
};

function Panel({ tab, color, children, className = '' }: { tab: string; color: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`classic-panel flex flex-col gap-3 px-3.5 pb-4 pt-7 md:px-6 md:pb-6 md:pt-9 ${className}`}>
      <h2 className={`classic-tab text-[10px] md:text-xs ${color}`}>{tab}</h2>
      {children}
    </section>
  );
}

function JoinButton({ label = "JOIN · IT'S FREE" }: { label?: string }) {
  const navigate = useNavigate();
  return (
    <div className="flex flex-col gap-2">
      <button onClick={() => navigate('/auth')} className="classic-btn w-full justify-center bg-unplayed-pink md:w-auto md:self-start">
        {label}
      </button>
      <p className="m-0 text-center text-xs text-[#A8B2A8] md:text-left">Sign in with Discord or Twitch, then link Steam.</p>
    </div>
  );
}

function Floor() {
  const { data } = useFloorTotals();
  const figures = data ? floorFigures(data) : null;
  // nothing to show yet (or the function isn't there): leave the band out rather than show zeros
  if (!figures) return null;
  return <FloorBand figures={figures} />;
}

const TICK_MS = 1400;

/**
 * LIVE FROM THE FLOOR, out of the box: a band of three big numbers that tick up from zero the first time
 * they scroll into view (straight to the real numbers with reduced motion), and a blinking LIVE light.
 * They hold the real numbers until the band reaches the screen, so a search engine that never scrolls
 * doesn't read "0 members".
 */
function FloorBand({ figures }: { figures: FloorFigure[] }) {
  const box = useRef<HTMLElement>(null);
  const [t, setT] = useState(TICK_MS);
  useEffect(() => {
    const el = box.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === 'undefined') return;
    let raf = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setT(0); // its edge is on screen: back to zero, ready to count
        if (e.intersectionRatio < 0.4) return;
        io.disconnect();
        const start = performance.now();
        const step = (now: number) => {
          const dt = now - start;
          setT(dt);
          if (dt < TICK_MS) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
      },
      { threshold: [0, 0.4] },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <section ref={box} aria-labelledby="floor-h" className="flex flex-col gap-5 border-y-2 border-dashed border-[#2E352F] py-8 md:gap-6 md:py-12">
      <h2 id="floor-h" className="m-0 flex items-center gap-2.5 font-pixel text-[10px] font-normal text-unplayed-amber md:text-xs">
        <span aria-hidden="true" className="h-2.5 w-2.5 animate-[cursor-blink_1.2s_step-end_infinite] bg-[#FF3C38] motion-reduce:animate-none" />
        LIVE FROM THE FLOOR
      </h2>
      {/* screen readers get the real numbers once, not every tick */}
      <p className="sr-only">{figures.map((f) => `${f.format(f.to)} ${f.label.toLowerCase()}`).join(', ')}.</p>
      <div aria-hidden="true" className="flex flex-col gap-3 md:grid md:grid-cols-3 md:gap-10">
        {figures.map((f) => (
          <div key={f.label} className="flex items-baseline gap-3 md:flex-col md:gap-2">
            <b className={`font-vt text-[56px] font-normal leading-[0.85] [text-shadow:4px_4px_0_#000] md:text-[104px] ${f.color}`}>{f.format(tickAt(f.to, t, TICK_MS))}</b>
            <span className="text-xs font-bold text-[#A8B2A8] md:text-sm">{f.label}</span>
          </div>
        ))}
      </div>
      <p className="m-0 text-xs text-[#A8B2A8] md:text-sm">Every member's shelf, added up. At today's prices.</p>
    </section>
  );
}

/**
 * The sample shelf (board FrontPicker, A): the store's made-up demo stock, labeled. The fallback for the
 * real picker when the floor's shelf isn't there (function missing, failed, or too few games). It plays one
 * shuffle on its own the first time it scrolls into view (not with reduced motion), then the visitor opens a case.
 */
function SamplePick() {
  const pool = useMemo(() => pickPool(buildInventory(demoLibrary()), { whole: false, mood: null }), []);
  const [phase, setPhase] = useState<'sealed' | 'shuffling' | 'choosing' | 'open'>('sealed');
  const [dealt, setDealt] = useState<StoreItem[]>([]);
  const [chosen, setChosen] = useState<number | null>(null);
  const pick = chosen === null ? null : (dealt[chosen] ?? null);
  const [quip, setQuip] = useState<string>(SHUFFLE_QUIPS[0]);
  const timer = useRef<number>();
  const box = useRef<HTMLElement>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const shuffle = useCallback(() => {
    const next = dealCases(pool, { noRepeats: false, recent: [], not: pick?.appId ?? null });
    if (!next.length) return;
    setQuip(SHUFFLE_QUIPS[Math.floor(Math.random() * SHUFFLE_QUIPS.length)]);
    setPhase('shuffling');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        setDealt(next);
        setChosen(null);
        setPhase('choosing');
      },
      reducedMotion() ? 0 : SHUFFLE_MS,
    );
  }, [pool, pick]);

  const openCase = (n: number) => {
    setChosen(n);
    setPhase('open');
  };

  // one shuffle on its own, the first time it's mostly on screen
  const shuffled = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el || reducedMotion() || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || shuffled.current) return;
        shuffled.current = true;
        io.disconnect();
        shuffle();
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [shuffle]);

  const open = phase === 'open' && pick;
  const shuffling = phase === 'shuffling' && !reducedMotion();
  const year = pick ? releaseYear(pick.releaseDate) : null;

  return (
    <section
      ref={box}
      aria-labelledby="sample-h"
      className="classic-panel flex flex-col gap-3 px-3.5 pb-4 pt-7 md:grid md:grid-cols-[auto_minmax(0,1fr)] md:items-center md:gap-x-10 md:gap-y-4 md:px-8 md:pb-7 md:pt-10"
    >
      <h2 id="sample-h" className="classic-tab bg-unplayed-mint text-[10px] md:text-xs">
        TRY TONIGHT'S PICK
      </h2>
      <span className="self-start bg-[#2E352F] px-2 py-1.5 font-pixel text-[8px] leading-none text-[#C9D1C9] md:col-span-2 md:justify-self-start">SAMPLE SHELF · MADE-UP GAMES</span>
      <div className="flex flex-col items-center gap-2">
        <div aria-live="polite" className="flex justify-center gap-[var(--case-gap)] py-2 [--case-gap:12px] md:[--case-gap:16px]">
          {[0, 1, 2].map((n) => {
            const winner = open && n === chosen;
            return (
              <div
                key={n}
                className={`classic-case ${phase === 'choosing' ? 'classic-case-ready' : ''} h-[110px] w-[78px] transition-opacity duration-300 md:h-[188px] md:w-[132px]`}
                style={{
                  opacity: open && !winner ? 0.35 : 1,
                  animation: shuffling ? `classic-shell-${n} ${SHUFFLE_MS}ms ease-in-out both` : undefined,
                  zIndex: winner || (!open && n === 1) ? 2 : 1,
                }}
              >
                <div className="classic-case-flip" style={{ transform: winner ? 'scale(1.1) rotateY(180deg)' : undefined }}>
                  <div className="classic-case-face flex flex-col items-center justify-center gap-2 bg-[repeating-linear-gradient(0deg,#1C1F1C_0_7px,#222622_7px_14px)]">
                    <span className="font-pixel text-2xl text-unplayed-pink [text-shadow:3px_3px_0_#000] md:text-4xl">?</span>
                    <span className="font-pixel text-[7px] text-[#A8B2A8] md:text-[8px]">SEALED</span>
                  </div>
                  <div className="classic-case-face overflow-hidden [transform:rotateY(180deg)]" style={{ background: pick ? stripes(pick.appId) : '#1C1F1C' }}>
                    {winner && (
                      <span className="absolute inset-x-0 bottom-0 bg-unplayed-mint px-1 py-1 text-center font-vt text-sm leading-none text-[#0B0C0B] md:text-lg">
                        {pick!.title.toUpperCase()}
                      </span>
                    )}
                  </div>
                </div>
                {phase === 'choosing' && <button onClick={() => openCase(n)} aria-label={`Open case ${n + 1}`} className="absolute inset-0 z-10 cursor-pointer bg-transparent" />}
              </div>
            );
          })}
        </div>
        <p aria-live="polite" className="m-0 min-h-[20px] text-center text-sm font-bold italic text-unplayed-amber">
          {phase === 'shuffling' ? quip : phase === 'choosing' ? 'Your move. Open one.' : ''}
        </p>
      </div>
      {open ? (
        <div className="flex flex-col gap-2.5 md:gap-3.5">
          <p className="m-0 font-vt text-[30px] leading-[0.95] text-white [text-shadow:3px_3px_0_#000] md:text-[52px]">{pick!.title}</p>
          <p className="m-0 text-sm text-[#C9D1C9] md:text-base">{year ? `Out since ${year} and still in the wrap. Tonight's the night.` : "Still in the wrap. Tonight's the night."}</p>
          <div className="grid grid-cols-[1fr_1.4fr] gap-2 pt-1 md:flex md:gap-3.5">
            <button onClick={shuffle} className="classic-btn justify-center bg-[#2E352F] px-2 text-sm !text-[#E8EDE8] md:px-5 md:text-[17px]">
              ↻ AGAIN
            </button>
            <Link to="/auth" className="classic-btn justify-center bg-unplayed-mint px-2 text-sm text-[#0B0C0B] md:px-5 md:text-[17px]">
              USE MY SHELF ▸
            </Link>
          </div>
          <p className="m-0 text-xs text-[#A8B2A8]">Join, and it picks from your own Steam library.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <p className="m-0 hidden font-vt text-[52px] leading-[0.9] text-white [text-shadow:4px_4px_0_#000] md:block">Three cases. One tonight.</p>
          <button onClick={shuffle} disabled={phase === 'shuffling' || phase === 'choosing'} className="classic-btn w-full justify-center bg-unplayed-pink text-base md:w-auto md:self-start">
            {phase === 'choosing' ? 'PICK A CASE' : 'SHUFFLE THE CASES'}
          </button>
        </div>
      )}
    </section>
  );
}

/**
 * Tonight's Pick on the front page (board FrontPicker, B): the members' picker, run on the floor's shelf,
 * the games members own most and have opened least (public.get_floor_shelf). The sample shelf stands in
 * while the function is missing or the shelf is thin.
 */
function FrontPick() {
  const { data, isPending } = useFloorShelf();
  const rows = useMemo(() => data ?? [], [data]);
  const byId = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const inv = useMemo(() => buildInventory(shelfAsLibrary(rows)), [rows]);
  const visitor = useMemo<PickVisitor>(
    () => ({
      tab: "TRY TONIGHT'S PICK",
      shelf: "THE FLOOR'S SHELF · REAL GAMES",
      line: (i) => {
        const y = releaseYear(i.releaseDate);
        return [ownersLine(byId.get(i.appId)), y ? `Out since ${y}.` : null].filter(Boolean).join(' ');
      },
      pulled: (n, inMood) =>
        `Pulled from the floor's shelf: ${n.toLocaleString()} ${n === 1 ? 'game' : 'games'}${inMood ? ' in the mood' : ''} members own and haven't played. The covers stay sealed until you open one.`,
      join: '/auth',
    }),
    [byId],
  );

  if (isPending) {
    return (
      <Panel tab="TRY TONIGHT'S PICK" color="bg-unplayed-mint" className="min-h-[300px] md:min-h-[400px]">
        <p className="m-0 text-sm text-[#A8B2A8]">Stocking the shelf…</p>
      </Panel>
    );
  }
  if (inv.counted.length < MIN_SHELF) return <SamplePick />;
  return (
    <div className="flex flex-col gap-3">
      <TonightsPick inv={inv} visitor={visitor} />
      <Link to="/most-unplayed-steam-games" className="flex min-h-[44px] items-center self-start text-sm font-bold text-unplayed-mint hover:text-unplayed-amber">
        THE MOST UNPLAYED STEAM GAMES ▸
      </Link>
    </div>
  );
}

const GETS: Array<[string, string]> = [
  ['TODAY', 'one pick a night, from your own Steam backlog'],
  ['DUST REPORT', "what's oldest and still unplayed, and your grade"],
  ['THE DAMAGE', "what your unplayed games are worth at today's prices"],
  ['THE STORE', 'the one up top, stocked with your own library (on a computer)'],
];

function WhatYouGet() {
  return (
    <Panel tab="WHAT YOU GET" color="bg-unplayed-pink">
      <dl className="m-0 flex flex-col">
        {GETS.map(([k, v]) => (
          <div key={k} className="flex min-h-[40px] items-center gap-3 border-b-2 border-dotted border-[#2E352F] py-1.5 last:border-0">
            <dt className="w-[110px] flex-none text-[13px] font-bold text-unplayed-amber">{k}</dt>
            <dd className="m-0 text-sm text-[#C9D1C9]">{v}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

type BoardRow = { id: string; username: string | null; is_anonymous: boolean; dust_score: number; ranking: number | null };

function DustiestShelves() {
  const { data } = useQuery({
    queryKey: ['front-leaderboard'],
    queryFn: async (): Promise<BoardRow[]> => {
      const latest = await supabase.from('leaderboard_entries').select('snapshot_date').order('snapshot_date', { ascending: false }).limit(1).maybeSingle();
      if (latest.error) throw latest.error;
      if (!latest.data?.snapshot_date) return [];
      const { data, error } = await supabase
        .from('leaderboard_entries')
        .select('id, username, is_anonymous, dust_score, ranking')
        .eq('snapshot_date', latest.data.snapshot_date)
        .order('ranking', { ascending: true })
        .limit(3);
      if (error) throw error;
      return (data ?? []) as BoardRow[];
    },
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
  if (!data?.length) return null;
  return (
    <Panel tab="DUSTIEST SHELVES" color="bg-[#FF3C38]">
      <ol className="m-0 flex list-none flex-col p-0">
        {data.map((r, i) => (
          <li key={r.id} className="flex min-h-[40px] items-center gap-3 border-b-2 border-dotted border-[#2E352F] text-[13px] font-bold">
            <span className="w-5 font-vt text-2xl text-[#A8B2A8]">{r.ranking ?? i + 1}</span>
            <span className="min-w-0 flex-1 truncate text-[#E8EDE8]">{r.is_anonymous || !r.username ? 'Anonymous' : r.username}</span>
            <span className={i === 0 ? 'text-[#FF3C38]' : 'text-unplayed-amber'}>{Math.round(r.dust_score).toLocaleString()} DUST</span>
          </li>
        ))}
      </ol>
      <Link to="/leaderboard" className="mt-auto flex min-h-[32px] items-center text-[13px] font-bold text-unplayed-mint hover:text-unplayed-amber">
        FULL LEADERBOARD ▸
      </Link>
    </Panel>
  );
}

export default function SignedOutFront() {
  return (
    <div className="classic-page flex-grow">
      <main id="main-content">
        <StorefrontHero />
        <div id="more" className="mx-auto flex max-w-[1240px] scroll-mt-6 flex-col gap-8 px-4 pb-16 pt-10 md:gap-11 md:px-8 md:pb-[72px] md:pt-12">
          <Infomercial />
          <FrontPick />
          <Floor />
          {/* two panels of about the same height, stretched to match */}
          <div className="grid grid-cols-1 gap-8 md:grid-cols-2 md:gap-10">
            <DustiestShelves />
            <WhatYouGet />
          </div>
          <div className="md:hidden">
            <JoinButton />
          </div>
        </div>
      </main>
    </div>
  );
}
