import { useMemo, useState } from 'react';
import { aisleCount, type Inventory, type StoreItem } from '../data/inventory';
import { phaseFor } from '../engine/timeOfDay';
import { pickForMe, searchStock } from '../lib/picker';
import type { StoreSales } from '../data/useStoreSales';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

const GREETING: Record<ReturnType<typeof phaseFor>, string> = {
  dawn: "We're barely open. What do you want.",
  day: 'Welcome to Unplayed. Browse or whatever.',
  dusk: "Evening rush. By which I mean you.",
  night: "We're open. Don't ask me why.",
};

/**
 * The lite store for phones and low-power devices: same stock, same SAM, no 3D.
 * Like the GAME/HTML toggle on samantha-bowling.com.
 */
export function StoreLite({
  inventory,
  sales,
  onHold,
}: {
  inventory: Inventory;
  sales: StoreSales;
  onHold: (item: StoreItem, via: 'shelf' | 'search' | 'pick') => void;
}) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(inventory.aisles[0]?.genre ?? null);
  const results = useMemo(() => searchStock(inventory, q, 12), [inventory, q]);

  const row = (item: StoreItem, via: 'shelf' | 'search') => (
    <li key={item.key}>
      <button
        onClick={() => onHold(item, via)}
        className="flex w-full items-center gap-2 border-b border-white/10 px-1 py-2 text-left font-mono text-sm hover:bg-white/5"
      >
        <span className="min-w-0 flex-1 truncate" style={{ opacity: 1 - item.dust * 0.45 }}>
          {item.title}
        </span>
        {sales.byAppId.get(item.appId) && (
          <span className="shrink-0 bg-[#d7392f] px-1 text-[10px] font-bold text-unplayed-amber">-{sales.byAppId.get(item.appId)!.discountPercent}%</span>
        )}
        {item.played && <span className="shrink-0 bg-unplayed-amber px-1 text-[10px] uppercase text-black">Played</span>}
      </button>
    </li>
  );

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pb-28 pt-20 text-[#f6f3ea]">
      <header>
        <h1 className="font-vt text-5xl leading-none text-unplayed-pink [text-shadow:0_0_12px_#ef5dff]">UNPLAYED</h1>
        <p className="mt-1 font-mono text-xs uppercase opacity-70">
          {inventory.total.toLocaleString()} titles · {inventory.playedCount.toLocaleString()} rented · due back whenever
        </p>
        <p className="mt-3 font-mono text-sm">
          <span className="mr-2 bg-unplayed-pink px-1 font-vt text-lg text-black">SAM</span>
          {GREETING[phaseFor()]}
        </p>
      </header>

      <div className="flex gap-2">
        <button
          onClick={() => {
            const p = pickForMe(inventory);
            if (p) onHold(p, 'pick');
          }}
          disabled={!inventory.shelved.length}
          className="border-2 border-black bg-unplayed-mint px-3 py-2 font-vt text-xl uppercase leading-none text-black shadow-[3px_3px_0_#000] disabled:opacity-50"
        >
          Pick for me
        </button>
        <label className="sr-only" htmlFor="lite-search">
          Search the store
        </label>
        <input
          id="lite-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Do you have…"
          autoComplete="off"
          className="min-w-0 flex-1 border-2 border-black bg-[#f6f3ea] px-2 font-mono text-sm text-black outline-none"
        />
      </div>

      {q ? (
        <section>
          <h2 className="font-vt text-2xl uppercase">Search</h2>
          {results.length ? <ul>{results.map((i) => row(i, 'search'))}</ul> : <p className="font-mono text-sm opacity-70">SAM: "Never heard of it."</p>}
        </section>
      ) : (
        <nav aria-label="Aisles" className="flex flex-col gap-2">
          {sales.items.length > 0 && (
            <section className="border-2 border-black bg-[#1b1c22]">
              <button
                onClick={() => setOpen(open === '__bargains' ? null : '__bargains')}
                aria-expanded={open === '__bargains'}
                className="flex w-full items-center justify-between bg-[#d7392f] px-3 py-2 font-vt text-2xl uppercase leading-none text-unplayed-amber"
              >
                <span>Bargain bin</span>
                <span className="font-mono text-xs">{sales.items.length} you own, on sale</span>
              </button>
              {open === '__bargains' && <ul className="max-h-[50vh] overflow-y-auto px-2">{sales.items.map((d) => row(d.item, 'shelf'))}</ul>}
            </section>
          )}
          {inventory.aisles.map((a) => {
            const isOpen = open === a.genre;
            return (
              <section key={a.genre} className="border-2 border-black bg-[#1b1c22]">
                <button
                  onClick={() => setOpen(isOpen ? null : a.genre)}
                  aria-expanded={isOpen}
                  className="flex w-full items-center justify-between px-3 py-2 font-vt text-2xl uppercase leading-none text-black"
                  style={{ background: hex(a.color) }}
                >
                  <span>{a.genre}</span>
                  <span className="font-mono text-xs">{aisleCount(a)}</span>
                </button>
                {isOpen && <ul className="max-h-[50vh] overflow-y-auto px-2">{a.items.map((i) => row(i, 'shelf'))}</ul>}
              </section>
            );
          })}
          {inventory.stockroom.length > 0 && (
            <section className="border-2 border-dashed border-white/30">
              <button
                onClick={() => setOpen(open === '__stockroom' ? null : '__stockroom')}
                aria-expanded={open === '__stockroom'}
                className="flex w-full items-center justify-between px-3 py-2 font-vt text-2xl uppercase leading-none"
              >
                <span>Employees only</span>
                <span className="font-mono text-xs">{inventory.stockroom.length}</span>
              </button>
              {open === '__stockroom' && <ul className="px-2">{inventory.stockroom.map((i) => row(i, 'shelf'))}</ul>}
            </section>
          )}
        </nav>
      )}
    </div>
  );
}
