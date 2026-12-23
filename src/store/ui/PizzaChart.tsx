import { useEffect, useMemo, useState } from 'react';
import type { Inventory } from '../data/inventory';
import { gamesPerTopping, pizzaSlices, toppingFor } from '../lib/libraryStats';

type Anchors = { center: [number, number]; rim: [number, number]; slices: Array<[number, number]> };

interface Props {
  inventory: Inventory;
  /** Where the pie is on screen right now (NDC), or null until you've finished leaning over it. */
  anchors: () => Anchors | null;
  /** A slice's label was pressed (by its place in pizzaSlices): it lifts out of the box. */
  onSlice: (slice: number) => void;
  /** The label being pointed at, or null: its slice rises a little. */
  onPoint: (slice: number | null) => void;
  onClose: () => void;
}

/** Where the order ticket ends, in pixels from the top. */
const TICKET_BOTTOM = 236;

const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;

/**
 * The break room pizza, read as a pie chart: you're leaning over the open box, each slice has a
 * label on a leader line (genre, sealed, eaten), and the order ticket in the corner has the totals.
 * The labels are buttons, so a click (or the d-pad and A) picks that slice up, same as clicking the slice.
 */
export function PizzaChart({ inventory, anchors, onSlice, onPoint, onClose }: Props) {
  const slices = useMemo(() => pizzaSlices(inventory), [inventory]);
  const left = slices.reduce((t, s) => t + s.sealed, 0);
  const per = gamesPerTopping(slices);
  const total = slices.reduce((t, s) => t + s.sealed + s.played, 0);
  const [at, setAt] = useState<{ a: Anchors; w: number; h: number } | null>(null);

  // follow the pie on screen (it settles as the camera does, and moves if the window resizes)
  useEffect(() => {
    let raf = 0;
    let last = '';
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const a = anchors();
      const key = a ? `${a.center.map((v) => v.toFixed(3))}|${a.rim.map((v) => v.toFixed(3))}|${innerWidth}x${innerHeight}` : '';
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
    const [cx, cy] = px(a.center);
    const [rx, ry] = px(a.rim);
    const r = Math.hypot(rx - cx, ry - cy);
    const gap = 42;
    // two columns either side of the box, each label as near its slice's height as the others allow. The left one
    // fits between the order ticket and whoever's talking; the right one starts under the buttons
    const room = { l: [TICKET_BOTTOM + 24, h - 128], r: [104, h - 34] };
    type Label = { i: number; dot: [number, number]; y: number };
    const cols: Record<'l' | 'r', Label[]> = { l: [], r: [] };
    a.slices.forEach((p, i) => {
      const dot = px(p);
      const ang = Math.atan2(dot[1] - cy, dot[0] - cx);
      cols[dot[0] >= cx ? 'r' : 'l'].push({ i, dot, y: cy + r * 1.2 * Math.sin(ang) });
    });
    // too many on one side: the ones nearest the middle go over to the other
    const holds = (side: 'l' | 'r') => Math.max(1, Math.floor((room[side][1] - room[side][0]) / gap) + 1);
    const spill = (from: 'l' | 'r', to: 'l' | 'r') => {
      while (cols[from].length > holds(from) && cols[to].length < holds(to)) {
        const c = cols[from].reduce((m, q) => (Math.abs(q.dot[0] - cx) < Math.abs(m.dot[0] - cx) ? q : m));
        cols[from].splice(cols[from].indexOf(c), 1);
        cols[to].push(c);
      }
    };
    spill('l', 'r');
    spill('r', 'l');
    const placed: Array<Label & { right: boolean }> = [];
    (['l', 'r'] as const).forEach((side) => {
      const [top, bottom] = room[side];
      const col = cols[side].sort((p, q) => p.y - q.y);
      col.forEach((c, k) => (c.y = Math.max(c.y, k ? col[k - 1].y + gap : top)));
      for (let k = col.length - 1; k >= 0; k--) col[k].y = Math.min(col[k].y, k === col.length - 1 ? bottom : col[k + 1].y - gap);
      col.forEach((c) => placed.push({ ...c, right: side === 'r' }));
    });
    return { cx, cy, r, w, elbow: Math.max(r * 1.05, Math.min(r * 1.42, w / 2 - 210)), placed };
  }, [at]);

  return (
    <div className="pointer-events-none fixed inset-0 z-10" role="dialog" aria-label="The Unplayed Pizza, as a pie chart">
      {/* the order ticket: it comes in with the labels, once you're leaning over the box */}
      <div className={`pointer-events-auto ${layout ? '' : 'invisible'} absolute left-3 top-16 w-56 -rotate-2 border-2 border-black bg-[#f6f3ea] p-3 font-mono text-[#1b1c22] shadow-[4px_4px_0_#000]`}>
        <p className="text-sm font-bold">ORDER #{left}</p>
        <p className="text-xs">FROM NEXT DOOR · 2019</p>
        <div className="my-2 border-t-2 border-dashed border-[#1b1c22]" />
        <p className="text-sm font-bold">
          {left} OF {total} LEFT · {total ? Math.round((left / total) * 100) : 0}%
        </p>
        <p className="text-xs">{!left ? 'NOTHING LEFT ON IT' : per === 1 ? '1 TOPPING = 1 SEALED GAME' : `1 TOPPING = ${per} SEALED GAMES`}</p>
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
                onClick={() => onSlice(i)}
                onPointerEnter={() => onPoint(i)}
                onPointerLeave={() => onPoint(null)}
                onFocus={() => onPoint(i)}
                onBlur={() => onPoint(null)}
                className="pointer-events-auto absolute whitespace-nowrap border-2 border-black bg-[#1b1c22] px-2 py-0.5 text-left font-mono shadow-[3px_3px_0_#000] hover:bg-black"
                style={{ top: y, left: right ? x : undefined, right: right ? undefined : layout.w - x, transform: 'translateY(-50%)' }}
              >
                <span className="block text-xs font-bold uppercase" style={{ color: hex(s.color) }}>
                  {s.genre}
                  <span className="font-normal lowercase text-[#b9b4a6]"> · {toppingFor(s.genre).name}</span>
                </span>
                <span className="block text-[11px] text-[#f6f3ea]">
                  {s.sealed} sealed · {s.played ? `${s.played} eaten` : 'not one bite'}
                </span>
              </button>
            );
          })}
          <p
            className="absolute -translate-x-1/2 border-2 border-black bg-[#1b1c22] px-2 py-0.5 font-mono text-[10px] uppercase text-[#f6f3ea]"
            style={{ left: layout.cx, bottom: 12 }}
          >
            Pick up a slice · Esc or B to stand up
          </p>
        </>
      )}
    </div>
  );
}
