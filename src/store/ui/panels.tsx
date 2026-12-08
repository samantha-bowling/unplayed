import { useEffect, useMemo, useRef, useState } from 'react';
import type { Inventory, StoreItem } from '../data/inventory';
import { pickForMe, searchStock } from '../lib/picker';
import { CoverArt } from './BoxBack';
import { lifetimeReceipt } from '../lib/receipt';
import { fitsMood, moodIds } from '../lib/picker';
import type { DustGrade } from '../lib/dustGrade';
import { sfx } from '../engine/sfx';
import { prefersReducedMotion } from '../engine/timeOfDay';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

const crtShell =
  'pointer-events-auto w-[min(92vw,440px)] border-2 border-black bg-[#0b1a12] p-4 font-vt text-xl leading-tight text-unplayed-mint shadow-[6px_6px_0_#000]';
const crtButton = 'border border-unplayed-mint px-2 py-0.5 uppercase hover:bg-unplayed-mint hover:text-[#0b1a12] focus-visible:bg-unplayed-mint focus-visible:text-[#0b1a12] focus-visible:outline-none';

/**
 * The counter computer: the Picker, plus quick checkout. "Check out now" launches the game
 * straight away; "Show me" has SAM take you to it.
 */
const CARD_W = 64;
const CARD_GAP = 8;
const STEP = CARD_W + CARD_GAP;
const DECK = 30;
const LAND = 24;
const SPIN_MS = 3200;
const GLYPHS = '#%&@$?!*+=<>/\\|';

/** A title that resolves out of noise, left to right. */
function useDecode(text: string, run: boolean, ms = 700) {
  const [shown, setShown] = useState(run ? '' : text);
  useEffect(() => {
    if (!run) {
      setShown(text);
      return;
    }
    const t0 = performance.now();
    let raf = 0;
    const frame = () => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      const fixed = Math.floor(k * text.length);
      setShown(
        text
          .split('')
          .map((ch, i) => (i < fixed || ch === ' ' ? ch : GLYPHS[Math.floor(Math.random() * GLYPHS.length)]))
          .join(''),
      );
      if (k < 1) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [text, run, ms]);
  return shown;
}

export function Terminal({
  inventory,
  onCheckout,
  onShowMe,
  onClose,
}: {
  inventory: Inventory;
  onCheckout: (item: StoreItem) => void;
  onShowMe: (item: StoreItem) => void;
  onClose: () => void;
}) {
  const [pick, setPick] = useState<StoreItem | null>(null);
  const [seen, setSeen] = useState<Set<number>>(new Set());
  const [mood, setMood] = useState<string | null>(null);
  const [moodMiss, setMoodMiss] = useState(false);
  const [deck, setDeck] = useState<StoreItem[]>([]);
  const [phase, setPhase] = useState<'idle' | 'spin' | 'landed'>('idle');
  const [scramble, setScramble] = useState('');
  const strip = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const raf = useRef(0);
  const unplayed = inventory.counted.filter((i) => !i.played).length;
  const colorOf = (item: StoreItem) => inventory.aisles.find((a) => a.genre === item.genre)?.color ?? 0x5d5a68;
  const title = useDecode(pick?.title.toUpperCase() ?? '', phase === 'landed' && !prefersReducedMotion());

  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  const roll = () => {
    const next = pickForMe(inventory, seen, Math.random, mood);
    if (!next) return;
    setMoodMiss(!!mood && !fitsMood(next, mood));
    setSeen((s) => new Set(s).add(next.appId));
    setPick(next);
    if (prefersReducedMotion()) {
      setPhase('landed');
      sfx.land();
      return;
    }
    // a deck of random stock with tonight's pick waiting at LAND
    const pool = inventory.shelved.filter((i) => !i.extra && i.appId !== next.appId);
    const cards: StoreItem[] = [];
    for (let i = 0; i < DECK; i++) cards.push(i === LAND ? next : pool[Math.floor(Math.random() * pool.length)] ?? next);
    setDeck(cards);
    setPhase('spin');
  };

  // the spin: fast, then a long slow crawl with a tick per card, the last few hanging before they drop
  useEffect(() => {
    if (phase !== 'spin' || !strip.current || !viewport.current) return;
    const center = viewport.current.clientWidth / 2 - CARD_W / 2;
    const at = (idx: number) => center - idx * STEP;
    const end = LAND + (Math.random() - 0.5) * 0.5; // overshoot by a hair, then settle
    const t0 = performance.now();
    let last = -1;
    const frame = () => {
      const k = Math.min(1, (performance.now() - t0) / SPIN_MS);
      const e = 1 - Math.pow(1 - k, 4);
      const idx = e * end;
      strip.current!.style.transform = `translateX(${at(idx)}px)`;
      const whole = Math.round(idx);
      if (whole !== last) {
        last = whole;
        sfx.tick(0.9 + Math.random() * 0.2);
        setScramble(
          Array.from({ length: 10 + Math.floor(Math.random() * 8) }, () => GLYPHS[Math.floor(Math.random() * GLYPHS.length)]).join(''),
        );
      }
      if (k < 1) raf.current = requestAnimationFrame(frame);
      else {
        strip.current!.style.transition = 'transform 260ms ease-out';
        strip.current!.style.transform = `translateX(${at(LAND)}px)`;
        window.setTimeout(() => {
          if (strip.current) strip.current.style.transition = '';
          sfx.land();
          setPhase('landed');
        }, 280);
      }
    };
    strip.current.style.transition = '';
    strip.current.style.transform = `translateX(${at(0)}px)`;
    raf.current = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf.current);
  }, [phase, deck]);

  return (
    <div role="dialog" aria-label="Counter computer" className={crtShell}>
      <div className="flex justify-between">
        <span>UNPLAYED OS v0.1</span>
        <button onClick={onClose} className="px-1 hover:text-white" aria-label="Close the computer">
          [X]
        </button>
      </div>
      <div className="mt-1 text-base opacity-70">
        {inventory.total.toLocaleString()} TITLES IN STOCK · {unplayed.toLocaleString()} NEVER RENTED
      </div>
      {phase === 'idle' && (
        <div className="mt-4">
          <p>&gt; WHAT ARE YOU IN THE MOOD FOR?</p>
          <div className="mt-2 flex flex-wrap gap-1.5" role="radiogroup" aria-label="Mood">
            {[{ id: null, name: 'ANYTHING' }, ...moodIds].map((m) => (
              <button
                key={m.name}
                role="radio"
                aria-checked={mood === m.id}
                onClick={() => {
                  setMood(m.id);
                  sfx.blip();
                }}
                className={`border px-1.5 text-base leading-tight ${mood === m.id ? 'border-unplayed-mint bg-unplayed-mint text-[#0b1a12]' : 'border-unplayed-mint/40 hover:border-unplayed-mint'}`}
              >
                {m.name}
              </button>
            ))}
          </div>
          <p className="mt-2 text-base opacity-70">&gt; {mood ? "FINE. I'LL LOOK." : "DOESN'T MATTER. I'LL PICK."}</p>
          <button autoFocus onClick={roll} className={`${crtButton} mt-3`} disabled={!inventory.shelved.length}>
            &gt; ROLL
          </button>
        </div>
      )}
      {phase !== 'idle' && (
        <div className="mt-3">
          <p className="text-base opacity-70" aria-live="polite">
            {phase === 'spin' ? `> SEARCHING THE SHELVES... ${scramble}` : moodMiss ? '> NOTHING FIT THAT MOOD. TRY THIS:' : '> TONIGHT YOU ARE RENTING:'}
          </p>
          {deck.length > 0 && (
            <div ref={viewport} className="relative mt-2 h-[112px] overflow-hidden border border-unplayed-mint/40 bg-black/40" aria-hidden="true">
              <div ref={strip} className="absolute left-0 top-[6px] flex will-change-transform" style={{ gap: CARD_GAP }}>
                {deck.map((item, i) => {
                  // Every card spins past as the same sealed case: no art, no colour, nothing to guess from.
                  // Only the one under the needle turns over when it lands.
                  const lit = phase === 'landed' && i === LAND;
                  return (
                    <div key={i} className="relative shrink-0 [perspective:400px]" style={{ width: CARD_W, height: 96 }}>
                      <div
                        className="absolute inset-0 transition-transform duration-500 [transform-style:preserve-3d]"
                        style={{ transform: lit ? 'rotateY(180deg) scale(1.08)' : 'none' }}
                      >
                        <div className="absolute inset-0 grid place-items-center border border-black bg-[#24212c] [backface-visibility:hidden]">
                          <div className="absolute inset-x-1 top-1 h-2 bg-[#3a3644]" />
                          <div className="absolute inset-x-1 bottom-1 h-2 bg-[#3a3644]" />
                          <span className="text-4xl text-unplayed-mint/70">?</span>
                        </div>
                        {lit && (
                          <div className="absolute inset-0 overflow-hidden border border-black [backface-visibility:hidden] [transform:rotateY(180deg)]" style={{ background: hex(colorOf(item)) }}>
                            <CoverArt item={item} color={colorOf(item)} className="h-full w-full" />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              {/* the needle */}
              <div className="pointer-events-none absolute inset-y-0 left-1/2 w-[76px] -translate-x-1/2 border-x-2 border-unplayed-mint/80" />
              <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(0,0,0,0.25)_0_1px,transparent_1px_3px)]" />
            </div>
          )}
          {phase === 'landed' && pick && (
            <>
              <p className="mt-2 min-h-[1.75rem] text-3xl uppercase leading-none text-white">{title}</p>
              <p className="mt-1 text-base opacity-70">
                {pick.genre.toUpperCase()} · {pick.played ? 'RENTED BEFORE' : 'NEVER OPENED'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button autoFocus onClick={() => onCheckout(pick)} className={crtButton}>
                  CHECK OUT NOW
                </button>
                <button onClick={() => onShowMe(pick)} className={crtButton}>
                  SHOW ME
                </button>
                <button onClick={roll} className={crtButton}>
                  REROLL
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Asking SAM where a game is: search is an in-store activity. */
export function AskSam({
  inventory,
  colorFor,
  onChoose,
  onClose,
}: {
  inventory: Inventory;
  colorFor: (genre: string) => number;
  onChoose: (item: StoreItem) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const results = useMemo(() => searchStock(inventory, q), [inventory, q]);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  return (
    <div role="dialog" aria-label="Ask SAM" className="pointer-events-auto w-[min(92vw,420px)] border-2 border-black bg-[#f6f3ea] p-3 text-[#1b1c22] shadow-[6px_6px_0_#000]">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (results[0]) onChoose(results[0]);
        }}
        className="flex gap-2"
      >
        <label className="sr-only" htmlFor="ask-sam">
          Which game are you looking for?
        </label>
        <input
          id="ask-sam"
          ref={input}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && onClose()}
          placeholder="Do you have…"
          autoComplete="off"
          className="min-w-0 flex-1 border-2 border-black bg-white px-2 py-1 font-mono text-sm outline-none focus:bg-unplayed-amber/20"
        />
        <button type="button" onClick={onClose} aria-label="Never mind" className="px-1 font-mono text-sm hover:text-unplayed-red">
          ✕
        </button>
      </form>
      {q && !results.length && <p className="mt-2 font-mono text-xs opacity-70">SAM: "Never heard of it."</p>}
      <ul className="mt-2 max-h-64 overflow-y-auto">
        {results.map((item) => (
          <li key={item.key}>
            <button
              onClick={() => onChoose(item)}
              className="flex w-full items-center gap-2 border-b border-black/20 py-1 text-left font-mono text-sm hover:bg-unplayed-amber/40 focus-visible:bg-unplayed-amber/40 focus-visible:outline-none"
            >
              <span className="h-3 w-3 shrink-0 border border-black" style={{ background: hex(colorFor(item.genre)) }} />
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              <span className="shrink-0 text-[10px] uppercase opacity-60">{item.hidden ? 'Stockroom' : item.genre}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A plain list of games (the stockroom). */
export function GameList({
  title,
  note,
  items,
  colorFor,
  onChoose,
  onClose,
  badgeFor,
}: {
  title: string;
  note?: string;
  items: StoreItem[];
  colorFor: (genre: string) => number;
  onChoose: (item: StoreItem) => void;
  onClose: () => void;
  /** Optional right-hand tag per row, e.g. a discount. */
  badgeFor?: (item: StoreItem) => string | undefined;
}) {
  return (
    <div role="dialog" aria-label={title} className="pointer-events-auto w-[min(92vw,420px)] border-2 border-black bg-[#f6f3ea] p-3 text-[#1b1c22] shadow-[6px_6px_0_#000]">
      <div className="flex items-start justify-between">
        <h2 className="font-vt text-2xl uppercase leading-none">{title}</h2>
        <button onClick={onClose} aria-label="Close" className="px-1 font-mono text-sm hover:text-unplayed-red">
          ✕
        </button>
      </div>
      {note && <p className="mt-1 font-mono text-xs opacity-70">{note}</p>}
      <ul className="mt-2 max-h-64 overflow-y-auto">
        {items.map((item) => (
          <li key={item.key}>
            <button onClick={() => onChoose(item)} className="flex w-full items-center gap-2 border-b border-black/20 py-1 text-left font-mono text-sm hover:bg-unplayed-amber/40">
              <span className="h-3 w-3 shrink-0 border border-black" style={{ background: hex(colorFor(item.genre)) }} />
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              {badgeFor?.(item) && <span className="shrink-0 border border-black bg-[#d7392f] px-1 text-[10px] font-bold text-unplayed-amber">{badgeFor(item)}</span>}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The register's lifetime receipt: your library, rung up. Prints a line at a time. */
export function Receipt({ inventory, onClose }: { inventory: Inventory; onClose: () => void }) {
  const lines = useMemo(() => lifetimeReceipt(inventory), [inventory]);
  const [shown, setShown] = useState(prefersReducedMotion() ? lines.length : 0);
  const stamp = useMemo(() => new Date().toLocaleString('en-US', { month: '2-digit', day: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }), []);
  useEffect(() => {
    if (shown >= lines.length) return;
    const t = window.setTimeout(() => setShown((n) => n + 1), 90);
    return () => window.clearTimeout(t);
  }, [shown, lines.length]);
  useEffect(() => {
    if (!prefersReducedMotion()) sfx.printer(Math.min(24, lines.length + 4));
  }, [lines.length]);
  const done = shown >= lines.length;
  return (
    <div
      role="dialog"
      aria-label="Lifetime receipt"
      className="pointer-events-auto relative max-h-[78vh] w-[min(92vw,330px)] overflow-y-auto bg-[#f4f1e8] px-4 pb-5 pt-4 font-mono text-[12px] leading-snug text-[#26232c] shadow-[6px_6px_0_#000] [clip-path:polygon(0_0,100%_0,100%_calc(100%-6px),95%_100%,90%_calc(100%-6px),85%_100%,80%_calc(100%-6px),75%_100%,70%_calc(100%-6px),65%_100%,60%_calc(100%-6px),55%_100%,50%_calc(100%-6px),45%_100%,40%_calc(100%-6px),35%_100%,30%_calc(100%-6px),25%_100%,20%_calc(100%-6px),15%_100%,10%_calc(100%-6px),5%_100%,0_calc(100%-6px))]"
    >
      <button onClick={onClose} className="absolute right-2 top-1 px-1 hover:text-unplayed-red" aria-label="Close the receipt">
        ✕
      </button>
      <div className="text-center">
        <div className="font-vt text-2xl leading-none">UNPLAYED VIDEO &amp; GAMES</div>
        <div className="opacity-70">STORE #{String(inventory.owned).padStart(4, '0')} · LIFETIME RECEIPT</div>
        <div className="opacity-70">{stamp}</div>
      </div>
      <div className="my-2 border-t border-dashed border-[#26232c]/60" />
      <ul aria-live="polite">
        {lines.slice(0, shown).map((l, i) =>
          l.note ? (
            <li key={i} className="text-[10px] opacity-70">
              {l.label}
            </li>
          ) : (
            <li key={i} className="flex justify-between gap-2 whitespace-pre">
              <span className="min-w-0 truncate">{l.label || ' '}</span>
              {l.value && <span className="shrink-0">{l.value}</span>}
            </li>
          ),
        )}
      </ul>
      {done && (
        <>
          <div className="my-2 border-t border-dashed border-[#26232c]/60" />
          <div className="text-center">THANK YOU. PLEASE PLAY SOMETHING.</div>
          <div className="mx-auto mt-2 h-8 w-48 bg-[repeating-linear-gradient(90deg,#26232c_0_2px,transparent_2px_3px,#26232c_3px_4px,transparent_4px_7px,#26232c_7px_10px,transparent_10px_11px)]" aria-hidden="true" />
        </>
      )}
    </div>
  );
}

const GRADE_INK: Record<DustGrade['grade'], string> = { A: '#1d4f9a', B: '#2a8f5a', C: '#c08a14', D: '#c0601a', F: '#b8263a' };

/** The inspection report behind the grade card: what it's cut from and the five dustiest titles. */
export function DustReport({ grade, onShowMe, onClose }: { grade: DustGrade; onShowMe: (item: StoreItem) => void; onClose: () => void }) {
  const worst = Math.max(1, ...grade.dustiest.map((i) => i.dustScore ?? 0));
  return (
    <div role="dialog" aria-label="Dust inspection report" className="pointer-events-auto relative w-[min(92vw,380px)] border-2 border-black bg-[#f4f0e2] p-4 font-mono text-[12px] text-[#1b1c22] shadow-[6px_6px_0_#000]">
      <button onClick={onClose} className="absolute right-2 top-1 px-1 hover:text-unplayed-red" aria-label="Close the report">
        ✕
      </button>
      <div className="flex items-center gap-3 border-b-2 border-black pb-2">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-4 font-vt text-5xl leading-none" style={{ borderColor: GRADE_INK[grade.grade], color: GRADE_INK[grade.grade] }}>
          {grade.grade}
        </div>
        <div>
          <div className="text-[10px] uppercase opacity-70">County of Unplayed · Dept. of Dust</div>
          <div className="font-vt text-2xl uppercase leading-none">Inspection report</div>
        </div>
      </div>
      <dl className="mt-2 grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5">
        <dt>Average dust per title</dt>
        <dd className="text-right">{Math.round(grade.average)}</dd>
        <dt>Total dust (your Dust Score)</dt>
        <dd className="text-right">{grade.total.toLocaleString()}</dd>
        <dt>Titles inspected</dt>
        <dd className="text-right">{grade.titles}</dd>
        <dt>Never opened</dt>
        <dd className="text-right">{grade.sealed}</dd>
      </dl>
      <div className="mt-1 text-[10px] opacity-70">Grades on the average: A ≤10 · B ≤20 · C ≤35 · D ≤50 · F above.</div>
      <div className="mt-3 text-[10px] font-bold uppercase">Violations: dustiest titles</div>
      <ul className="mt-1">
        {grade.dustiest.map((item) => (
          <li key={item.key}>
            <button onClick={() => onShowMe(item)} className="flex w-full items-center gap-2 py-0.5 text-left hover:bg-black/10">
              <span className="min-w-0 flex-1 truncate">{item.title}</span>
              <span className="h-2 w-20 shrink-0 bg-black/10">
                <span className="block h-full" style={{ width: `${((item.dustScore ?? 0) / worst) * 100}%`, background: GRADE_INK[grade.grade] }} />
              </span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-2 border-t border-dashed border-black/40 pt-2 text-[11px]">Play any of these to raise your grade. Click one and SAM shows you where it is.</div>
    </div>
  );
}
