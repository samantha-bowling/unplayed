import { useEffect, useState } from 'react';
import type { StoreItem } from '../data/inventory';
import { isDemoItem } from '../data/demo';
import { formatPlaytime } from '../lib/checkout';
import { formatPrice, type Sale } from '../data/useStoreSales';

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

/** Steam portrait art, then the header image, then a procedural cover. */
export function CoverArt({ item, color, className = '' }: { item: StoreItem; color: number; className?: string }) {
  const sources = isDemoItem(item.appId) ? [] : ([item.capsuleUrl, item.coverUrl, item.headerUrl].filter(Boolean) as string[]);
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
}

/** The back of the box: what you see when you pick a game up. */
export function BoxBack({ item, color, onCheckout, onClose, onShowMe, sale, currency = 'USD' }: BoxBackProps) {
  const dustPct = Math.round(item.dust * 100);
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
          <div className="flex justify-between gap-2">
            <dt className="opacity-60">Playtime</dt>
            <dd>{formatPlaytime(item.playtimeMinutes)}</dd>
          </div>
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
          <div className="flex justify-between gap-2">
            <dt className="opacity-60">Due back</dt>
            <dd>Whenever</dd>
          </div>
        </dl>
        <div className="mt-2 font-mono text-[10px] uppercase opacity-60">Dust {dustPct}%</div>
        <div className="h-2 border border-black bg-white">
          <div className="h-full bg-[#8a8794]" style={{ width: `${Math.max(3, dustPct)}%` }} />
        </div>
        <div className="mt-auto flex gap-2 pt-3">
          <button
            onClick={() => onCheckout(item)}
            className="flex-1 border-2 border-black bg-unplayed-mint px-2 py-1 font-vt text-xl uppercase leading-none hover:bg-unplayed-amber"
          >
            Check out
          </button>
          {onShowMe && (
            <button
              onClick={() => onShowMe(item)}
              className="border-2 border-black bg-white px-2 py-1 font-vt text-xl uppercase leading-none hover:bg-unplayed-pink"
            >
              Show me
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
