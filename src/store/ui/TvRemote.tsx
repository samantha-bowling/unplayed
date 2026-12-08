import { useEffect, useState } from 'react';
import type { StoreItem } from '../data/inventory';

/**
 * Leaned in at the TV cart: what's on, flip back and forth through the trailers (your unopened games that
 * have one, oldest first), or go find the one on screen on its shelf. ← and → flip too.
 */
export function TvRemote({
  now,
  onFlip,
  onFind,
  onClose,
}: {
  /** What the TV has on (asked again a few times a second: the loop moves on by itself). */
  now: () => StoreItem | null;
  onFlip: (dir: 1 | -1) => void;
  onFind: (item: StoreItem) => void;
  onClose: () => void;
}) {
  const [item, setItem] = useState<StoreItem | null>(() => now());
  useEffect(() => {
    const id = window.setInterval(() => setItem(now()), 300);
    return () => window.clearInterval(id);
  }, [now]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      onFlip(e.key === 'ArrowRight' ? 1 : -1);
      window.setTimeout(() => setItem(now()), 50);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [now, onFlip]);
  const flip = (dir: 1 | -1) => {
    onFlip(dir);
    window.setTimeout(() => setItem(now()), 50);
  };
  const btn = 'border-[3px] border-black px-3 py-2 text-sm font-bold shadow-[3px_3px_0_#000]';
  return (
    <div className="pointer-events-auto w-full max-w-sm border-[3px] border-black bg-[#f2eedd] p-4 font-mono text-[#1b1c22] shadow-[6px_6px_0_#000]">
      <p className="text-[10px] font-bold tracking-widest text-[#c0262b]">● NOW SHOWING</p>
      <p className="mt-1 truncate text-sm font-bold uppercase">{item?.title ?? 'Nothing on'}</p>
      <p className="text-xs text-[#6a6878]">{item ? (item.releaseDate ? `Sealed since ${item.releaseDate.slice(0, 4)}` : 'Still sealed') : ' '}</p>
      <div className="mt-3 flex gap-2">
        <button className={`${btn} bg-[#f6f3ea]`} aria-label="Previous trailer" onClick={() => flip(-1)}>
          ◀
        </button>
        <button className={`${btn} bg-[#f6f3ea]`} aria-label="Next trailer" onClick={() => flip(1)}>
          ▶
        </button>
        <button className={`${btn} flex-1 bg-[#a3f7bf]`} disabled={!item} onClick={() => item && onFind(item)}>
          Find it on the shelf
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[10px] text-[#6a6878]">← → to flip</span>
        <button className="border-[3px] border-black px-3 py-1 text-sm font-bold" onClick={onClose}>
          Back
        </button>
      </div>
    </div>
  );
}
