import { useEffect, useMemo, useRef, useState } from 'react';
import type { Inventory, StoreItem } from '../data/inventory';
import { galaxy } from '../lib/libraryStats';
import { prefersReducedMotion } from '../engine/timeOfDay';

/**
 * The Backlog's coin-op viewer, looked into: the classic site's Genre Galaxy as a night sky. Every
 * game is a star, every genre a constellation in its aisle colour; played games shine by hours,
 * sealed ones are faint. Drag to look around, click a star to pick that game up. The coin runs out
 * after two minutes. There are always more coins.
 */
const SECONDS = 120;
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export function GalaxyView({ inventory, onPick, onClose }: { inventory: Inventory; onPick: (item: StoreItem) => void; onClose: () => void }) {
  const sky = useMemo(() => galaxy(inventory), [inventory]);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef({ x: 0, y: 0, drag: null as null | { x: number; y: number; moved: number } });
  const [hover, setHover] = useState<StoreItem | null>(null);
  const [left, setLeft] = useState(SECONDS);
  const hoverRef = useRef<StoreItem | null>(null);
  const reduce = useMemo(() => prefersReducedMotion(), []);

  // the coin
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  // where each star is on screen, for drawing and for picking
  const layout = (w: number, h: number) => {
    const s = Math.min(w, h) * 0.62;
    return sky.stars.map((st) => ({ st, x: w / 2 + (st.x - view.current.x) * s, y: h / 2 + (st.y - view.current.y) * s }));
  };

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    let raf = 0;
    const draw = (t: number) => {
      const w = (c.width = c.clientWidth);
      const h = (c.height = c.clientHeight);
      const g = c.getContext('2d')!;
      g.fillStyle = '#05040c';
      g.fillRect(0, 0, w, h);
      // far dust: a fixed field of tiny stars that pans slower
      for (let i = 0; i < 180; i++) {
        const x = (((i * 97.3) % 1) * w + i * 53 - view.current.x * 60) % w;
        const y = (((i * 61.7) % 1) * h + i * 37 - view.current.y * 60) % h;
        g.fillStyle = 'rgba(200,200,255,0.25)';
        g.fillRect((x + w) % w, (y + h) % h, 1, 1);
      }
      const pts = layout(w, h);
      const s = Math.min(w, h) * 0.62;
      // constellation lines: each genre's brightest few, joined
      sky.constellations.forEach((cn) => {
        const mine = pts.filter((p) => p.st.item.genre === cn.genre).sort((a, b) => b.st.bright - a.st.bright).slice(0, 6);
        if (mine.length < 2) return;
        g.strokeStyle = hex(cn.color) + '55';
        g.lineWidth = 1;
        g.beginPath();
        mine.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
        g.stroke();
        g.fillStyle = hex(cn.color);
        g.font = '12px "Press Start 2P", monospace';
        g.textAlign = 'center';
        g.fillText(cn.genre.toUpperCase(), w / 2 + (cn.x - view.current.x) * s, h / 2 + (cn.y - view.current.y) * s - s * 0.36);
      });
      pts.forEach((p, i) => {
        const tw = reduce ? 1 : 0.8 + 0.2 * Math.sin(t / 400 + i);
        const r = 1.6 + p.st.bright * 6;
        const col = hex(p.st.color);
        g.globalAlpha = Math.min(1, (0.25 + p.st.bright) * tw);
        g.fillStyle = col;
        g.shadowColor = col;
        g.shadowBlur = p.st.bright * 14;
        g.fillRect(Math.round(p.x - r / 2), Math.round(p.y - r / 2), Math.ceil(r), Math.ceil(r));
        if (hoverRef.current === p.st.item) {
          g.shadowBlur = 0;
          g.strokeStyle = '#ffd866';
          g.lineWidth = 2;
          g.strokeRect(p.x - r - 5, p.y - r - 5, r * 2 + 10, r * 2 + 10);
        }
      });
      g.globalAlpha = 1;
      g.shadowBlur = 0;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
    // layout reads the view ref each frame
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, reduce]);

  const starAt = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const c = canvasRef.current!;
    const b = c.getBoundingClientRect();
    const mx = e.clientX - b.left;
    const my = e.clientY - b.top;
    let best: { item: StoreItem; d: number } | null = null;
    for (const p of layout(c.clientWidth, c.clientHeight)) {
      const d = Math.hypot(p.x - mx, p.y - my);
      if (d < 14 && (!best || d < best.d)) best = { item: p.st.item, d };
    }
    return best?.item ?? null;
  };

  const out = left <= 0;
  const hours = hover ? Math.round(hover.playtimeMinutes / 60) : 0;
  return (
    <div role="dialog" aria-label="Coin-op viewer: your library as a night sky" className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-black">
      <div className="relative" style={{ width: 'min(86vh, 92vw)', height: 'min(86vh, 92vw)' }}>
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full rounded-full"
          style={{ cursor: hover ? 'pointer' : 'grab', filter: out ? 'brightness(0)' : undefined, transition: 'filter .6s' }}
          onPointerDown={(e) => {
            view.current.drag = { x: e.clientX, y: e.clientY, moved: 0 };
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = view.current.drag;
            const c = canvasRef.current!;
            if (d) {
              const s = Math.min(c.clientWidth, c.clientHeight) * 0.62;
              // drag right, look right (same as walking around the store)
              view.current.x = Math.max(-0.9, Math.min(0.9, view.current.x + (e.clientX - d.x) / s));
              view.current.y = Math.max(-0.9, Math.min(0.9, view.current.y + (e.clientY - d.y) / s));
              d.moved += Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y);
              d.x = e.clientX;
              d.y = e.clientY;
              return;
            }
            if (out) return;
            const it = starAt(e);
            hoverRef.current = it;
            setHover(it);
          }}
          onPointerUp={(e) => {
            const d = view.current.drag;
            view.current.drag = null;
            if (out || !d || d.moved > 6) return;
            const it = starAt(e);
            if (it) onPick(it);
          }}
        />
        {/* the eyepiece: a thick ring and the coin box's readout */}
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full" style={{ boxShadow: 'inset 0 0 0 14px #2e352f, inset 0 0 60px 30px rgba(0,0,0,.85)' }} />
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 bg-[#ffd866] px-2 py-1 font-['Press_Start_2P'] text-[10px] text-black" style={{ boxShadow: '3px 3px 0 #000' }}>
          {out ? 'TIME' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
        </div>
        {hover && !out && (
          <div className="pointer-events-none absolute bottom-10 left-1/2 -translate-x-1/2 border-2 border-black bg-[#f2eedd] px-3 py-1 font-vt text-2xl text-[#1b1c22]" style={{ boxShadow: '3px 3px 0 #000' }}>
            {hover.title.toUpperCase()} · {hover.played ? `${hours > 0 ? hours + ' H' : 'UNDER AN HOUR'}` : 'SEALED'}
          </div>
        )}
        {out && (
          <button
            type="button"
            onClick={() => setLeft(SECONDS)}
            className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 border-[3px] border-black bg-[#ef5dff] px-4 py-3 font-['Press_Start_2P'] text-xs text-black"
            style={{ boxShadow: '4px 4px 0 #000' }}
          >
            INSERT COIN
          </button>
        )}
      </div>
      <p className="pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 font-mono text-xs text-white/70">
        Every star is a game. Bright ones you've played. Drag to look around, click one to pick it up. Esc to step back.
      </p>
      <button type="button" onClick={onClose} className="absolute right-4 top-4 border-2 border-black bg-[#f2eedd] px-3 py-1 font-mono text-sm font-bold text-black" style={{ boxShadow: '3px 3px 0 #000' }}>
        STEP BACK
      </button>
    </div>
  );
}
