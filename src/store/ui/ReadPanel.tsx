import { useEffect, useRef } from 'react';
import type { Readable } from '../engine/readable';

/** How many times the scene's texture size the paper is redrawn at: fonts stay sharp, nothing is scaled up. */
const SCALE = 8;

/**
 * Something picked up to read (the cleaning log, the corkboard): the scene's own drawing, redrawn large in
 * the middle of the screen. Click outside it, ✕ or Esc puts it back.
 */
export function ReadPanel({ read, onClose }: { read: Readable; onClose: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.width = read.w * SCALE;
    c.height = read.h * SCALE;
    const g = c.getContext('2d');
    if (!g) return;
    g.imageSmoothingEnabled = false;
    g.save();
    g.scale(SCALE, SCALE);
    read.draw(g, read.w, read.h);
    g.restore();
  }, [read]);
  const aspect = read.w / read.h;
  return (
    <div className="pointer-events-auto fixed inset-0 z-20 grid place-items-center bg-black/45 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-label={read.title}
        className="border-2 border-black bg-[#f6f3ea] p-2 shadow-[6px_6px_0_#000]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-1.5 flex items-center justify-between gap-3">
          <h2 className="font-vt text-xl uppercase leading-none text-black">{read.title}</h2>
          <button onClick={onClose} aria-label="Put it back" className="px-1 font-mono text-sm text-black hover:text-unplayed-red">
            ✕
          </button>
        </div>
        <canvas
          ref={ref}
          className="block h-auto border border-black/40"
          style={{ width: `min(86vw, calc(74vh * ${aspect}), 760px)`, background: read.backing ?? '#f2eedd' }}
        />
        <p className="mt-1 font-mono text-[10px] uppercase text-black/50">Esc or click outside to put it back</p>
      </div>
    </div>
  );
}
