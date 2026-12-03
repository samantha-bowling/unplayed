import { useEffect, useMemo, useRef, useState } from 'react';
import type { Inventory, StoreItem } from '../data/inventory';
import { pickForMe, searchStock } from '../lib/picker';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

const crtShell =
  'pointer-events-auto w-[min(92vw,440px)] border-2 border-black bg-[#0b1a12] p-4 font-vt text-xl leading-tight text-unplayed-mint shadow-[6px_6px_0_#000]';
const crtButton = 'border border-unplayed-mint px-2 py-0.5 uppercase hover:bg-unplayed-mint hover:text-[#0b1a12] focus-visible:bg-unplayed-mint focus-visible:text-[#0b1a12] focus-visible:outline-none';

/**
 * The counter computer: the Picker, plus quick checkout. "Check out now" launches the game
 * straight away; "Show me" has SAM take you to it.
 */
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
  const unplayed = inventory.shelved.filter((i) => !i.played).length;

  const roll = () => {
    const next = pickForMe(inventory, seen);
    if (next) {
      setPick(next);
      setSeen((s) => new Set(s).add(next.appId));
    }
  };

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
      {!pick ? (
        <div className="mt-4">
          <p>&gt; WHAT ARE YOU IN THE MOOD FOR?</p>
          <p className="text-base opacity-70">&gt; DOESN'T MATTER. I'LL PICK.</p>
          <button autoFocus onClick={roll} className={`${crtButton} mt-3`} disabled={!inventory.shelved.length}>
            &gt; PICK FOR ME
          </button>
        </div>
      ) : (
        <div className="mt-4">
          <p className="text-base opacity-70">&gt; TONIGHT YOU ARE RENTING:</p>
          <p className="mt-1 text-3xl uppercase leading-none text-white">{pick.title}</p>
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
