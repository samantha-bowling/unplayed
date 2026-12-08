import { useEffect, useState } from 'react';
import type { StoreItem } from '../data/inventory';
import { coverSources } from '../engine/shelfArt';
import { formatPlaytime } from '../lib/checkout';
import { formatPrice, type Sale } from '../data/useStoreSales';
import { steamStorePage } from '../lib/visit';
import { isDemoItem } from '../data/demo';
import { REQUIREMENT_LINES, requirementsFor, UNLISTED, type MinRequirements, type RequirementsAnswer } from '../engine/requirements';
import { paperPrimary, paperSecondary } from './buttons';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Steam portrait art, then the header image (or the bundled local covers), then a procedural cover. */
export function CoverArt({ item, color, className = '' }: { item: StoreItem; color: number; className?: string }) {
  const sources = coverSources(item);
  const [idx, setIdx] = useState(0);
  useEffect(() => setIdx(0), [item.appId]);
  if (idx < sources.length) {
    return (
      <img
        src={sources[idx]}
        alt=""
        className={`object-cover [image-rendering:pixelated] ${className}`}
        onError={() => setIdx((i) => i + 1)}
      />
    );
  }
  return (
    <div className={`flex flex-col justify-end ${className}`} style={{ background: hex(color) }}>
      <div className="bg-black/90 p-2 font-vt text-lg uppercase leading-none text-[#f6f3ea]">{item.title}</div>
    </div>
  );
}

interface BoxBackProps {
  item: StoreItem;
  color: number;
  onCheckout: (item: StoreItem) => void;
  onClose: () => void;
  /** Shown when the game was found by search or the Picker rather than on the shelf. */
  onShowMe?: (item: StoreItem) => void;
  /** Set when this owned game is on sale on Steam right now. */
  sale?: Sale;
  currency?: string;
  /**
   * Someone else's store: their numbers only as their switches allow, STEAM PAGE and PUT BACK instead of
   * CHECK OUT, and (signed in) whether you own it too. `mine`: your minutes in it, null when you don't own
   * it, undefined when you're signed out.
   */
  guest?: { playtime: boolean; worth: boolean; mine: number | null | undefined };
}

// demo stock: invented games get the box a 1997 shareware disc would have printed
const DEMO_REQS: MinRequirements[] = [
  { os: 'Windows 95 / 98', cpu: 'Pentium 133 MHz', memory: '16 MB RAM', video: 'SVGA, 1 MB', storage: '40 MB' },
  { os: 'Windows 98 / ME', cpu: 'Pentium II 233 MHz', memory: '32 MB RAM', video: '3D accelerator, 8 MB', storage: '350 MB' },
  { os: 'Windows XP', cpu: '1.2 GHz', memory: '256 MB RAM', video: '64 MB, DirectX 8', storage: '1.5 GB' },
];

/** MINIMUM SYSTEM REQUIREMENTS, boxed like a 90s PC box printed it. Always shown; asks once per game. */
export function RequirementsPanel({ appId }: { appId: number }) {
  // undefined: still asking; null: couldn't find out; {}: Steam lists none; UNLISTED: not a game we keep
  const [reqs, setReqs] = useState<RequirementsAnswer | undefined>(() => (isDemoItem(appId) ? DEMO_REQS[appId % DEMO_REQS.length] : undefined));
  useEffect(() => {
    if (isDemoItem(appId)) return setReqs(DEMO_REQS[appId % DEMO_REQS.length]);
    let live = true;
    setReqs(undefined);
    void requirementsFor(appId).then((r) => live && setReqs(r));
    return () => {
      live = false;
    };
  }, [appId]);
  const lines = reqs && reqs !== UNLISTED ? REQUIREMENT_LINES.filter(([k]) => reqs[k]) : [];
  return (
    <div className="mt-2 border-2 border-black bg-white font-mono text-[11px] leading-tight">
      <div className="bg-black px-1.5 py-0.5 font-vt text-base uppercase leading-none tracking-wide text-[#f6f3ea]">Minimum system requirements</div>
      <div className="px-1.5 py-1">
        {reqs === undefined ? (
          <p className="opacity-50">Reading the back of the box…</p>
        ) : reqs === null ? (
          <p className="opacity-60">Not on file yet. Pick it up again in a bit.</p>
        ) : reqs === UNLISTED ? (
          <p className="opacity-60">Not on file. The Steam page lists them.</p>
        ) : lines.length ? (
          <dl className="grid grid-cols-[auto_1fr] gap-x-3">
            {lines.map(([k, label]) => (
              <div key={k} className="contents">
                <dt className="uppercase opacity-50">{label}</dt>
                <dd className="break-words">{reqs[k]}</dd>
              </div>
            ))}
          </dl>
        ) : reqs.text ? (
          <p>{reqs.text}</p>
        ) : (
          <p className="opacity-60">Steam doesn't list any.</p>
        )}
      </div>
    </div>
  );
}

/** The back of the box: what you see when you pick a game up. */
export function BoxBack({ item, color, onCheckout, onClose, onShowMe, sale, currency = 'USD', guest }: BoxBackProps) {
  const dustPct = Math.round(item.dust * 100);
  const hours = (m: number) => (m < 60 ? `${m} MIN` : `${Math.round(m / 60).toLocaleString()} H`);
  return (
    <div
      role="dialog"
      aria-label={`${item.title}, back of the box`}
      className="pointer-events-auto flex w-[min(92vw,420px)] gap-4 border-2 border-black bg-[#f6f3ea] p-3 text-[#1b1c22] shadow-[6px_6px_0_#000]"
    >
      <CoverArt item={item} color={color} className="h-[180px] w-[120px] shrink-0 border-2 border-black" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-vt text-2xl uppercase leading-none">{item.title}</h2>
          <button onClick={onClose} aria-label="Put it back" className="-mr-1 -mt-1 px-1 font-mono text-sm hover:text-unplayed-red">
            ✕
          </button>
        </div>
        <div className="mt-1 flex flex-wrap gap-1 font-mono text-[10px] uppercase">
          <span className="border border-black px-1" style={{ background: hex(color) }}>
            {item.genre}
          </span>
          {item.played ? (
            <span className="border border-black bg-unplayed-amber px-1">Played</span>
          ) : (
            <span className="border border-black bg-white px-1">Still sealed</span>
          )}
          {item.hidden && <span className="border border-black bg-black px-1 text-white">Stockroom</span>}
          {sale && <span className="border border-black bg-[#d7392f] px-1 font-bold text-unplayed-amber">-{sale.discountPercent}% on Steam</span>}
        </div>
        <dl className="mt-2 space-y-0.5 font-mono text-xs">
          {(!guest || guest.playtime) && (
            <div className="flex justify-between gap-2">
              <dt className="opacity-60">Playtime</dt>
              <dd>{guest && !item.playtimeMinutes ? 'Never checked out' : formatPlaytime(item.playtimeMinutes)}</dd>
            </div>
          )}
          {item.releaseDate && (
            <div className="flex justify-between gap-2">
              <dt className="opacity-60">Released</dt>
              <dd>{item.releaseDate}</dd>
            </div>
          )}
          {sale && (
            <div className="flex justify-between gap-2">
              <dt className="opacity-60">On sale now</dt>
              <dd>
                <s className="opacity-50">{formatPrice(sale.initialCents, currency)}</s> {formatPrice(sale.finalCents, currency)}
              </dd>
            </div>
          )}
          {guest?.worth && item.priceCents !== null && !sale && (
            <div className="flex justify-between gap-2">
              <dt className="opacity-60">Price today</dt>
              <dd>{item.priceCents ? formatPrice(item.priceCents, 'USD') : 'Free'}</dd>
            </div>
          )}
          <div className="flex justify-between gap-2">
            <dt className="opacity-60">Due back</dt>
            <dd>Whenever</dd>
          </div>
        </dl>
        {guest && guest.mine !== undefined && (
          <div className={`mt-2 self-start border-2 border-black px-1.5 py-0.5 font-pixel text-[8px] leading-relaxed ${guest.mine === null ? 'bg-white' : 'bg-unplayed-mint'}`}>
            {guest.mine === null ? 'NOT IN YOUR LIBRARY' : `YOU OWN THIS TOO · YOU: ${guest.mine ? hours(guest.mine) : 'SEALED'}`}
          </div>
        )}
        <RequirementsPanel appId={item.appId} />
        <div className="mt-2 font-mono text-[10px] uppercase opacity-60">Dust {dustPct}%</div>
        <div className="h-2 border border-black bg-white">
          <div className="h-full bg-[#8a8794]" style={{ width: `${Math.max(3, dustPct)}%` }} />
        </div>
        <div className="mt-auto flex gap-2 pt-3">
          {guest ? (
            <>
              <a href={steamStorePage(item.appId)} target="_blank" rel="noopener noreferrer" className={`flex-1 text-center ${paperPrimary}`}>
                Steam page
              </a>
              <button onClick={onClose} className={paperSecondary}>
                Put back
              </button>
            </>
          ) : (
            <button
              onClick={() => onCheckout(item)}
              className={`flex-1 ${paperPrimary}`}
            >
              Check out
            </button>
          )}
          {onShowMe && (
            <button
              onClick={() => onShowMe(item)}
              className={paperSecondary}
            >
              Show me
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
