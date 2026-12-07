import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { buildInventory, type StoreItem } from '@/store/data/inventory';
import { demoLibrary } from '@/store/data/demo';
import { pickPool, pickTonight, releaseYear, SHUFFLE_QUIPS } from '@/lib/today-picker';
import { floorLine, type FloorTotals } from '@/lib/floor-totals';

/**
 * The front page for signed-out visitors who aren't in the store: phones (the store is desktop only),
 * search engines and link previews, and desktop visitors who chose the classic site. Board: SignedOutFront,
 * direction 1. Nothing here pretends to be about the visitor: the floor numbers are every member's totals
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
  const { data } = useQuery({
    queryKey: ['floor-totals'],
    queryFn: async (): Promise<FloorTotals | null> => {
      const { data, error } = await supabase.rpc('get_floor_totals');
      if (error) throw error;
      const row = Array.isArray(data) ? data[0] : data;
      return row ? { members: Number(row.members), sealed: Number(row.sealed), valueCents: Number(row.value_cents) } : null;
    },
    staleTime: 10 * 60 * 1000,
    retry: 1,
  });
  const line = data ? floorLine(data) : null;
  // nothing to show yet (or the function isn't there): leave the panel out rather than show zeros
  if (!line) return null;
  return (
    <Panel tab="LIVE FROM THE FLOOR" color="bg-unplayed-amber">
      <div className="grid grid-cols-3 gap-3">
        {line.map(([value, label, color]) => (
          <div key={label} className="flex flex-col gap-1">
            <b className={`font-vt text-[30px] font-normal leading-none md:text-[44px] ${color}`}>{value}</b>
            <span className="text-[10px] font-bold leading-tight text-[#A8B2A8] md:text-xs">{label}</span>
          </div>
        ))}
      </div>
      <p className="m-0 text-xs text-[#A8B2A8]">Every member's shelf, added up. At today's prices.</p>
    </Panel>
  );
}

function SamplePick() {
  const pool = useMemo(() => pickPool(buildInventory(demoLibrary()), { whole: false, mood: null }), []);
  const [phase, setPhase] = useState<'sealed' | 'shuffling' | 'open'>('sealed');
  const [pick, setPick] = useState<StoreItem | null>(null);
  const [quip, setQuip] = useState<string>(SHUFFLE_QUIPS[0]);
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const shuffle = useCallback(() => {
    const next = pickTonight(pool, { noRepeats: false, recent: [], not: pick?.appId ?? null });
    if (!next) return;
    setQuip(SHUFFLE_QUIPS[Math.floor(Math.random() * SHUFFLE_QUIPS.length)]);
    setPhase('shuffling');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(
      () => {
        setPick(next);
        setPhase('open');
      },
      reducedMotion() ? 0 : SHUFFLE_MS,
    );
  }, [pool, pick]);

  const open = phase === 'open' && pick;
  const shuffling = phase === 'shuffling' && !reducedMotion();
  const year = pick ? releaseYear(pick.releaseDate) : null;

  return (
    <Panel tab="TRY TONIGHT'S PICK" color="bg-unplayed-mint">
      <span className="self-start bg-[#2E352F] px-2 py-1.5 font-pixel text-[8px] leading-none text-[#C9D1C9]">SAMPLE SHELF · MADE-UP GAMES</span>
      <div aria-live="polite" className="flex justify-center gap-[var(--case-gap)] py-2 [--case-gap:12px] md:[--case-gap:14px]">
        {[0, 1, 2].map((n) => {
          const winner = open && n === 1;
          return (
            <div
              key={n}
              className="classic-case h-[110px] w-[78px] transition-opacity duration-300 md:h-[160px] md:w-[112px]"
              style={{
                opacity: open && !winner ? 0.35 : 1,
                animation: shuffling ? `classic-shell-${n} ${SHUFFLE_MS}ms ease-in-out both` : undefined,
                zIndex: n === 1 ? 2 : 1,
              }}
            >
              <div className="classic-case-flip" style={{ transform: winner ? 'scale(1.1) rotateY(180deg)' : 'none' }}>
                <div className="classic-case-face flex flex-col items-center justify-center gap-2 bg-[repeating-linear-gradient(0deg,#1C1F1C_0_7px,#222622_7px_14px)]">
                  <span className="font-pixel text-2xl text-unplayed-pink [text-shadow:3px_3px_0_#000] md:text-3xl">?</span>
                  <span className="font-pixel text-[7px] text-[#A8B2A8]">SEALED</span>
                </div>
                <div className="classic-case-face overflow-hidden [transform:rotateY(180deg)]" style={{ background: pick ? stripes(pick.appId) : '#1C1F1C' }}>
                  {winner && (
                    <span className="absolute inset-x-0 bottom-0 bg-unplayed-mint px-1 py-1 text-center font-vt text-sm leading-none text-[#0B0C0B] md:text-base">
                      {pick!.title.toUpperCase()}
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p aria-live="polite" className="m-0 min-h-[20px] text-center text-sm font-bold italic text-unplayed-amber">
        {phase === 'shuffling' ? quip : ''}
      </p>
      {open ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 font-vt text-[30px] leading-[0.95] text-white [text-shadow:3px_3px_0_#000] md:text-[40px]">{pick!.title}</p>
          <p className="m-0 text-sm text-[#C9D1C9]">{year ? `Out since ${year} and still in the wrap. Tonight's the night.` : "Still in the wrap. Tonight's the night."}</p>
          <div className="grid grid-cols-[1fr_1.4fr] gap-2 pt-1">
            <button onClick={shuffle} className="classic-btn justify-center bg-[#2E352F] px-2 text-sm !text-[#E8EDE8]">
              ↻ AGAIN
            </button>
            <Link to="/auth" className="classic-btn justify-center bg-unplayed-mint px-2 text-sm text-[#0B0C0B]">
              USE MY SHELF ▸
            </Link>
          </div>
        </div>
      ) : (
        <button onClick={shuffle} disabled={phase === 'shuffling'} className="classic-btn w-full justify-center bg-unplayed-pink text-base">
          SHUFFLE &amp; OPEN ONE
        </button>
      )}
    </Panel>
  );
}

const GETS: Array<[string, string]> = [
  ['TODAY', 'one pick a night, from your own Steam backlog'],
  ['DUST REPORT', "what's oldest and still unplayed, and your grade"],
  ['THE DAMAGE', "what your unplayed games are worth at today's prices"],
  ['THE STORE', 'your library as a 90s game shop (desktop)'],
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
      <Link to="/leaderboard" className="flex min-h-[32px] items-center text-[13px] font-bold text-unplayed-mint hover:text-unplayed-amber">
        FULL LEADERBOARD ▸
      </Link>
    </Panel>
  );
}

export default function SignedOutFront() {
  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex max-w-[1100px] flex-col gap-8 px-4 pb-16 pt-8 md:gap-11 md:px-8 md:pb-[72px] md:pt-12">
        <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-10">
          <div className="flex flex-col gap-4">
            <h1 className="m-0 font-vt text-[44px] font-normal leading-[0.92] text-white [text-shadow:3px_3px_0_#000] md:text-[72px]">Your PC games are gathering dust.</h1>
            <p className="m-0 max-w-[48ch] text-[#C9D1C9] md:text-lg">
              We count the Steam games you own and haven't played yet, how long they've been sitting there, and what they're worth at today's prices. Then we pick one for tonight.
            </p>
            <JoinButton />
          </div>
          <div className="flex flex-col gap-8">
            <Floor />
          </div>
        </div>
        <div className="grid grid-cols-1 items-start gap-8 md:grid-cols-2 md:gap-10">
          <SamplePick />
          <div className="flex flex-col gap-8">
            <WhatYouGet />
            <DustiestShelves />
          </div>
        </div>
        <div className="md:hidden">
          <JoinButton />
        </div>
      </main>
    </div>
  );
}
