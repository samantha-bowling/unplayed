import { useEffect, useMemo, useState } from 'react';
import type { Inventory } from '../data/inventory';
import { pizzaSliceLines, pizzaSlices } from '../lib/libraryStats';

type Anchors = { centre: [number, number]; rim: [number, number]; slices: Array<[number, number]> };

interface Props {
  inventory: Inventory;
  /** Where the pie is on screen right now (NDC), or null until you've finished leaning over it. */
  anchors: () => Anchors | null;
  /** A slice's label was pressed: SAM's lines about it. */
  onSlice: (lines: string[]) => void;
  onClose: () => void;
}

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/**
 * The break room pizza, read as a pie chart: you're leaning over the open box, each slice has a
 * label on a leader line (genre, sealed, eaten), and the order ticket in the corner has the totals.
 * The labels are buttons, so a click (or the d-pad and A) gets SAM's line about that slice.
 */
export function PizzaChart({ inventory, anchors, onSlice, onClose }: Props) {
  const slices = useMemo(() => pizzaSlices(inventory), [inventory]);
  const left = slices.reduce((t, s) => t + s.sealed, 0);
  const total = slices.reduce((t, s) => t + s.sealed + s.played, 0);
  const [at, setAt] = useState<{ a: Anchors; w: number; h: number } | null>(null);

  // follow the pie on screen (it settles as the camera does, and moves if the window resizes)
  useEffect(() => {
    let raf = 0;
    let last = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const a = anchors();
      const key = a ? `${a.centre.map((v) => v.toFixed(3))}|${a.rim.map((v) => v.toFixed(3))}|${innerWidth}x${innerHeight}` : '';
      if (key === last) return;
      last = key;
      setAt(a ? { a, w: innerWidth, h: innerHeight } : null);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [anchors]);

  const layout = useMemo(() => {
    if (!at) return null;
    const { a, w, h } = at;
    const px = ([x, y]: [number, number]): [number, number] => [((x + 1) / 2) * w, ((1 - y) / 2) * h];
    const [cx, cy] = px(a.centre);
    const [rx, ry] = px(a.rim);
    const r = Math.hypot(rx - cx, ry - cy);
    const gap = 40;
    // two columns either side of the box, each label as near its slice's height as the others allow
    const cols: Record<'l' | 'r', Array<{ i: number; dot: [number, number]; y: number }>> = { l: [], r: [] };
    a.slices.forEach((p, i) => {
      const dot = px(p);
      const ang = Math.atan2(dot[1] - cy, dot[0] - cx);
      cols[dot[0] >= cx ? 'r' : 'l'].push({ i, dot, y: cy + r * 1.3 * Math.sin(ang) });
    });
    const placed: Array<{ i: number; dot: [number, number]; y: number; right: boolean }> = [];
    (['l', 'r'] as const).forEach((side) => {
      const col = cols[side].sort((p, q) => p.y - q.y);
      for (let k = 1; k < col.length; k++) col[k].y = Math.max(col[k].y, col[k - 1].y + gap);
      const over = col.length ? col[col.length - 1].y - (cy + r * 1.45) : 0;
      if (over > 0) col.forEach((c) => (c.y -= over));
      col.forEach((c) => placed.push({ ...c, right: side === 'r' }));
    });
    return { cx, cy, r, w, elbow: r * 1.42, placed };
  }, [at]);

  return (
    <div className="pointer-events-none fixed inset-0 z-10" role="dialog" aria-label="The Unplayed Pizza, as a pie chart">
      {/* the order ticket: it comes in with the labels, once you're leaning over the box */}
      <div className={`pointer-events-auto ${layout ? '' : 'invisible'} absolute left-3 top-16 w-56 -rotate-2 border-2 border-black bg-[#f6f3ea] p-3 font-mono text-[#1b1c22] shadow-[4px_4px_0_#000]`}>
        <p className="text-sm font-bold">ORDER #{left}</p>
        <p className="text-xs">DELIVERED 2019</p>
        <div className="my-2 border-t-2 border-dashed border-[#1b1c22]" />
        <p className="text-sm font-bold">
          {left} OF {total} LEFT · {total ? Math.round((left / total) * 100) : 0}%
        </p>
        <p className="mt-1 text-xs text-[#8a6a1c]">BOB&apos;S. DO NOT EAT.</p>
        <button onClick={onClose} className="mt-2 border-2 border-black bg-unplayed-amber px-2 py-0.5 font-vt text-lg uppercase leading-none shadow-[2px_2px_0_#000]">
          ▲ Stand up
        </button>
      </div>

      {layout && (
        <>
          <svg className="absolute inset-0 h-full w-full" aria-hidden>
            {layout.placed.map(({ i, dot, y, right }) => {
              const ex = layout.cx + (right ? layout.elbow : -layout.elbow);
              return (
                <g key={i}>
                  {/* a dark edge under a light line, so it reads on the table and the floor */}
                  <polyline points={`${dot[0]},${dot[1]} ${ex},${y} ${ex + (right ? 14 : -14)},${y}`} fill="none" stroke="#000" strokeWidth={4} />
                  <polyline points={`${dot[0]},${dot[1]} ${ex},${y} ${ex + (right ? 14 : -14)},${y}`} fill="none" stroke="#f6f3ea" strokeWidth={2} />
                  <rect x={dot[0] - 4} y={dot[1] - 4} width={8} height={8} fill="#f6f3ea" stroke="#000" strokeWidth={1.5} />
                </g>
              );
            })}
          </svg>
          {layout.placed.map(({ i, y, right }) => {
            const s = slices[i];
            const x = layout.cx + (right ? layout.elbow + 16 : -layout.elbow - 16);
            return (
              <button
                key={i}
                onClick={() => onSlice(pizzaSliceLines(s))}
                className="pointer-events-auto absolute border-2 border-black bg-[#1b1c22] px-2 py-0.5 text-left font-mono shadow-[3px_3px_0_#000] hover:bg-black"
                style={{ top: y, left: right ? x : undefined, right: right ? undefined : layout.w - x, transform: 'translateY(-50%)' }}
              >
                <span className="block text-xs font-bold uppercase" style={{ color: hex(s.color) }}>
                  {s.genre}
                </span>
                <span className="block text-[11px] text-[#f6f3ea]">
                  {s.sealed} sealed · {s.played ? `${s.played} eaten` : 'not one bite'}
                </span>
              </button>
            );
          })}
          <p
            className="absolute -translate-x-1/2 border-2 border-black bg-[#1b1c22] px-2 py-0.5 font-mono text-[10px] uppercase text-[#f6f3ea]"
            style={{ left: layout.cx, top: layout.cy + layout.r * 1.55 }}
          >
            Click a slice · Esc or B to stand up
          </p>
        </>
      )}
    </div>
  );
}
