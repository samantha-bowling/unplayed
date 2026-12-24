import { useEffect, useMemo, useRef, useState } from 'react';
import { aisleCount, type Inventory, type StoreItem } from '../data/inventory';
import { searchStock } from '../lib/picker';
import { sfx } from '../engine/sfx';
import { prefersReducedMotion } from '../engine/timeOfDay';
import { CoverArt } from './BoxBack';
import { ratingView } from '@/lib/steam-rating';
import { releaseYear } from '@/utils/date-only';

/**
 * The customer kiosk, full screen: you lean in and the store falls away. A 1994 library catalog,
 * driven like one (arrow keys, Enter, Esc, or the mouse): search, browse an aisle, the never-rented
 * list, the most-rented list, the stockroom, and a catalog card per game with checkout and
 * "show me on the shelf". Reads the same inventory as the store; it writes nothing (yet).
 */
type Source =
  | { kind: 'search' }
  | { kind: 'aisles' }
  | { kind: 'aisle'; genre: string }
  | { kind: 'never' }
  | { kind: 'most' }
  | { kind: 'stockroom' };
type Screen = { view: 'boot' } | { view: 'menu' } | { view: 'list'; source: Source } | { view: 'record'; item: StoreItem; from: Source };

const MENU: Array<[string, Source | 'off']> = [
  ['SEARCH THE CATALOG', { kind: 'search' }],
  ['BROWSE BY AISLE', { kind: 'aisles' }],
  ['NEVER CHECKED OUT', { kind: 'never' }],
  ['MOST CHECKED OUT', { kind: 'most' }],
  ['STOCKROOM (STAFF)', { kind: 'stockroom' }],
  ['LOG OFF', 'off'],
];

const hrs = (m: number) => (m < 60 ? `${m}M` : `${(m / 60).toFixed(m < 600 ? 1 : 0)}H`);

export function Catalog({
  inventory,
  onCheckout,
  onShowMe,
  onClose,
  checkoutLabel = 'CHECK OUT NOW',
}: {
  inventory: Inventory;
  /** Someone else's store: STEAM PAGE (their games aren't yours to check out). */
  checkoutLabel?: string;
  onCheckout: (item: StoreItem) => void;
  onShowMe: (item: StoreItem) => void;
  onClose: () => void;
}) {
  const reduce = prefersReducedMotion();
  const [screen, setScreen] = useState<Screen>({ view: reduce ? 'menu' : 'boot' });
  const [sel, setSel] = useState(0);
  const [query, setQuery] = useState('');
  const [bootLines, setBootLines] = useState(0);
  const [clock, setClock] = useState(() => new Date());
  const listRef = useRef<HTMLOListElement>(null);

  const aisleIndex = useMemo(() => new Map(inventory.aisles.map((a, i) => [a.genre, i])), [inventory]);
  const callNo = (item: StoreItem) =>
    item.hidden ? `ST-${String(item.appId).slice(-4)}` : `${String.fromCharCode(65 + (aisleIndex.get(item.genre) ?? 25))}${(aisleIndex.get(item.genre) ?? 0) + 1}-${String(item.appId).slice(-4).padStart(4, '0')}`;

  const BOOT = useMemo(
    () => ['UNPLAYED PUBLIC CATALOG  v2.1', '(C) 1994 UNPLAYED VIDEO & GAMES', `INDEXING ${inventory.total} TITLES ........ OK`, `${inventory.aisles.length} AISLES · ${inventory.stockroom.length} IN STOCKROOM`, 'READY.'],
    [inventory],
  );
  useEffect(() => {
    if (screen.view !== 'boot') return;
    if (bootLines >= BOOT.length) {
      const t = window.setTimeout(() => setScreen({ view: 'menu' }), 350);
      return () => window.clearTimeout(t);
    }
    const t = window.setTimeout(() => {
      setBootLines((n) => n + 1);
      sfx.tick(0.7);
    }, 170);
    return () => window.clearTimeout(t);
  }, [screen, bootLines, BOOT.length]);
  useEffect(() => {
    const t = window.setInterval(() => setClock(new Date()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  const rows: StoreItem[] = useMemo(() => {
    if (screen.view !== 'list') return [];
    const s = screen.source;
    const shelved = inventory.shelved;
    if (s.kind === 'search') return query.trim() ? searchStock(inventory, query, 40) : [];
    if (s.kind === 'aisle') return inventory.aisles.find((a) => a.genre === s.genre)?.items ?? [];
    if (s.kind === 'never') return shelved.filter((i) => !i.played && !i.extra).sort((a, b) => b.dust - a.dust);
    if (s.kind === 'most') return shelved.filter((i) => i.played).sort((a, b) => b.playtimeMinutes - a.playtimeMinutes);
    if (s.kind === 'stockroom') return inventory.stockroom;
    return [];
  }, [screen, inventory, query]);

  const options: Array<{ label: string; go: () => void }> = useMemo(() => {
    if (screen.view === 'menu')
      return MENU.map(([label, target]) => ({
        label,
        go: () => {
          if (target === 'off') return onClose();
          setQuery('');
          setScreen({ view: 'list', source: target });
        },
      }));
    if (screen.view === 'list' && screen.source.kind === 'aisles')
      return inventory.aisles.map((a, i) => ({
        label: `${String.fromCharCode(65 + i)}${i + 1}  ${a.genre.toUpperCase()}  (${aisleCount(a)})`,
        go: () => setScreen({ view: 'list', source: { kind: 'aisle', genre: a.genre } }),
      }));
    if (screen.view === 'list') return rows.map((item) => ({ label: item.title, go: () => setScreen({ view: 'record', item, from: screen.source }) }));
    if (screen.view === 'record') {
      const { item } = screen;
      return [
        { label: checkoutLabel, go: () => onCheckout(item) },
        ...(item.hidden ? [] : [{ label: 'SHOW ME ON THE SHELF', go: () => onShowMe(item) }]),
        { label: 'BACK TO THE LIST', go: () => setScreen({ view: 'list', source: screen.from }) },
      ];
    }
    return [];
  }, [screen, rows, inventory, onClose, onCheckout, onShowMe, checkoutLabel]);

  useEffect(() => setSel(0), [screen, query]);
  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-row="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  const back = () => {
    sfx.blip();
    if (screen.view === 'record') setScreen({ view: 'list', source: screen.from });
    else if (screen.view === 'list' && screen.source.kind === 'aisle') setScreen({ view: 'list', source: { kind: 'aisles' } });
    else if (screen.view === 'list') setScreen({ view: 'menu' });
    else onClose();
  };

  // the keyboard drives it, like the real thing; typing goes to the search line
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (screen.view === 'boot') {
        setScreen({ view: 'menu' });
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        back();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!options.length) return;
        setSel((s) => (s + (e.key === 'ArrowDown' ? 1 : options.length - 1)) % options.length);
        sfx.tick(1.3);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        options[sel]?.go();
        sfx.blip();
      } else if (screen.view === 'menu' && /^[1-6]$/.test(e.key)) {
        options[Number(e.key) - 1]?.go();
        sfx.blip();
      } else if (screen.view === 'list' && screen.source.kind === 'search') {
        if (e.key === 'Backspace') setQuery((q) => q.slice(0, -1));
        else if (e.key.length === 1 && !e.metaKey && !e.ctrlKey) setQuery((q) => (q + e.key).slice(0, 32));
        else return;
        e.preventDefault();
        sfx.tick(1.6);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const title =
    screen.view === 'menu'
      ? 'MAIN MENU'
      : screen.view === 'record'
        ? 'CATALOG CARD'
        : screen.view === 'list'
          ? { search: 'SEARCH', aisles: 'BROWSE BY AISLE', aisle: 'AISLE', never: 'NEVER CHECKED OUT', most: 'MOST CHECKED OUT', stockroom: 'STOCKROOM' }[screen.source.kind] +
            (screen.source.kind === 'aisle' ? ` · ${screen.source.genre.toUpperCase()}` : '')
          : '';

  const row = (i: number, content: React.ReactNode, go: () => void) => (
    <li key={i} data-row={i}>
      <button
        onMouseEnter={() => setSel(i)}
        onClick={() => {
          setSel(i);
          go();
          sfx.blip();
        }}
        className={`flex w-full gap-3 px-2 text-left ${sel === i ? 'bg-unplayed-mint text-[#041008]' : 'hover:bg-unplayed-mint/15'}`}
      >
        {content}
      </button>
    </li>
  );

  const reviews = screen.view === 'record' ? ratingView(screen.item.steamRating) : null;
  return (
    <div
      role="dialog"
      aria-label="Customer catalog kiosk"
      className="pointer-events-auto fixed inset-0 z-50 animate-[kiosk-on_380ms_ease-out] overflow-hidden bg-[#020805] p-[3vmin]"
    >
      <style>{`@keyframes kiosk-on{0%{transform:scaleY(.01);filter:brightness(3)}60%{transform:scaleY(1);filter:brightness(1.6)}100%{filter:none}}`}</style>
      <div className="relative flex h-full flex-col overflow-hidden rounded-[2.5vmin] bg-[#041008] px-[4vmin] py-[3vmin] font-vt text-[clamp(18px,2.6vmin,30px)] leading-tight text-unplayed-mint shadow-[inset_0_0_8vmin_rgba(0,0,0,0.85)] [text-shadow:0_0_6px_rgba(163,247,191,0.55)]">
        {/* header */}
        <div className="flex justify-between border-b border-unplayed-mint/40 pb-1">
          <span>UNPLAYED PUBLIC CATALOG · TERMINAL 2</span>
          <span>{clock.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' })}</span>
        </div>
        <div className="mt-2 text-[1.3em]">{screen.view === 'boot' ? '' : `> ${title}`}</div>

        <div className="mt-2 min-h-0 flex-1">
          {screen.view === 'boot' && (
            <div aria-live="polite">
              {BOOT.slice(0, bootLines).map((l) => (
                <div key={l}>{l}</div>
              ))}
              <span className="animate-pulse">█</span>
            </div>
          )}

          {screen.view === 'menu' && (
            <ol ref={listRef}>
              {options.map((o, i) => row(i, <span>{`${i + 1}. ${o.label}`}</span>, o.go))}
            </ol>
          )}

          {screen.view === 'list' && (
            <div className="flex h-full flex-col">
              {screen.source.kind === 'search' && (
                <div className="mb-2">
                  TITLE: <span className="bg-unplayed-mint/15 px-1">{query}</span>
                  <span className="animate-pulse">█</span>
                  {query && !rows.length && <div className="opacity-70">NO MATCHING TITLES.</div>}
                </div>
              )}
              {screen.source.kind !== 'aisles' && rows.length > 0 && (
                <div className="flex gap-3 px-2 opacity-60">
                  <span className="w-[6.5em] shrink-0">CALL NO.</span>
                  <span className="min-w-0 flex-1">TITLE</span>
                  <span className="w-[4.5em] shrink-0 text-right">PLAYED</span>
                  <span className="hidden w-[9em] shrink-0 sm:block">STATUS</span>
                </div>
              )}
              <ol ref={listRef} className="min-h-0 flex-1 overflow-y-auto">
                {screen.source.kind === 'aisles'
                  ? options.map((o, i) => row(i, <span>{o.label}</span>, o.go))
                  : rows.map((item, i) =>
                      row(
                        i,
                        <>
                          <span className="w-[6.5em] shrink-0">{callNo(item)}</span>
                          <span className="min-w-0 flex-1 truncate">{item.title.toUpperCase()}</span>
                          <span className="w-[4.5em] shrink-0 text-right">{item.played ? hrs(item.playtimeMinutes) : '—'}</span>
                          <span className="hidden w-[9em] shrink-0 sm:block">{item.hidden ? 'STOCKROOM' : item.played ? 'RETURNED' : 'NEVER OUT'}</span>
                        </>,
                        options[i].go,
                      ),
                    )}
              </ol>
            </div>
          )}

          {screen.view === 'record' && (
            <div className="flex h-full gap-[4vmin]">
              <div className="relative hidden aspect-[2/3] h-[60%] shrink-0 border-2 border-unplayed-mint/60 sm:block">
                <CoverArt item={screen.item} color={inventory.aisles.find((a) => a.genre === screen.item.genre)?.color ?? 0x2a8f86} className="h-full w-full [filter:contrast(1.1)_saturate(0.8)]" />
                <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(2,8,5,0.35)_0_1px,transparent_1px_3px)]" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[1.6em] uppercase leading-none text-white">{screen.item.title}</div>
                <dl className="mt-3 grid grid-cols-[9em_1fr] gap-x-3">
                  <dt className="opacity-60">CALL NO.</dt>
                  <dd>{callNo(screen.item)}</dd>
                  <dt className="opacity-60">SHELVED</dt>
                  <dd>{screen.item.hidden ? 'STOCKROOM (STAFF ONLY)' : `AISLE ${(aisleIndex.get(screen.item.genre) ?? 0) + 1} · ${screen.item.genre.toUpperCase()}`}</dd>
                  <dt className="opacity-60">RELEASED</dt>
                  <dd>{releaseYear(screen.item.releaseDate) ?? 'UNKNOWN'}</dd>
                  <dt className="opacity-60">PLAYED</dt>
                  <dd>{screen.item.played ? hrs(screen.item.playtimeMinutes) : 'NEVER CHECKED OUT'}</dd>
                  <dt className="opacity-60">LAST OUT</dt>
                  <dd>{screen.item.lastPlayed ? new Date(screen.item.lastPlayed).toLocaleDateString('en-US', { month: 'short', year: 'numeric' }).toUpperCase() : '—'}</dd>
                  <dt className="opacity-60">DUST</dt>
                  <dd>
                    {'█'.repeat(Math.round(screen.item.dust * 10))}
                    <span className="opacity-25">{'█'.repeat(10 - Math.round(screen.item.dust * 10))}</span>
                  </dd>
                  {reviews && (
                    <>
                      <dt className="opacity-60">STEAM REVIEWS</dt>
                      <dd aria-label={reviews.label}>{reviews.tone === 'few' ? `TOO FEW TO RATE (${reviews.big})` : reviews.short}</dd>
                    </>
                  )}
                </dl>
                <ol ref={listRef} className="mt-4">
                  {options.map((o, i) => row(i, <span>{`[ ${o.label} ]`}</span>, o.go))}
                </ol>
              </div>
            </div>
          )}
        </div>

        {/* key hints */}
        <div className="mt-2 flex justify-between border-t border-unplayed-mint/40 pt-1 text-[0.85em] opacity-70">
          <span>↑↓ MOVE · ENTER SELECT · ESC {screen.view === 'menu' ? 'LOG OFF' : 'BACK'}</span>
          <button onClick={onClose} className="hover:text-white">
            [ LOG OFF ]
          </button>
        </div>
        {/* glass: scanlines and a curved-tube vignette */}
        <div className="pointer-events-none absolute inset-0 bg-[repeating-linear-gradient(0deg,rgba(0,0,0,0.22)_0_1px,transparent_1px_3px)]" />
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_55%,rgba(0,0,0,0.55)_100%)]" />
      </div>
    </div>
  );
}
