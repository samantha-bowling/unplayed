import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Inventory, StoreItem } from '../data/inventory';
import { SKY, telescopeSky, type Constellation, type SkyStar } from '../lib/telescope';
import { prefersReducedMotion } from '../engine/timeOfDay';
import { PAD, type PadFrame } from '../engine/gamepad';
import { takePad } from '../engine/padTarget';
import { sfx } from '../engine/sfx';
import { loadFound, saveFound } from '../lib/foundStars';

/**
 * The Backlog's coin-op viewer, looked into: your library as a night sky, and you have to find the
 * constellations yourself. Every game is a star, every genre a constellation drawn as a figure (GLADIUS the
 * Sword, ALEA the Die…) hanging somewhere in a sky bigger than the eyepiece, among ordinary stars. Zoom in and
 * hold one in the crosshair: its lines draw in, its stars take the genre's colour and it goes on your star
 * chart. Click (or A) a star to pick that game up. The coin runs out after two minutes; there are always more.
 *
 * Mouse: drag to look, wheel / pinch / the knob to zoom, double-click to zoom in there. Keys: arrows look,
 * + and - zoom, Esc steps back. Controller: left stick or d-pad looks, right stick or the triggers zoom, A picks
 * up the star in the crosshair, B steps back, LB / RB swing between constellations you've found.
 */
const SECONDS = 120;
const BASE = 0.44; // the eyepiece's scale at 1x, as a fraction of its size
const ZMIN = 0.8;
const ZMAX = 6;
const ZSTART = 1.5;
const FIND_Z = 1.4; // to find a constellation: zoomed in at least this far,
const FIND_R = 0.2; // its middle this close to the crosshair (a fraction of the eyepiece's radius),
const FIND_T = 0.9; // held for this long (seconds)
const DRAW_IN = 1.4; // seconds for a found constellation's lines to draw themselves

/** Constellations found, by genre, per sky: they stay found (and this browser remembers them for next time). */
const foundBySky = new Map<string, Set<string>>();
const foundIn = (sky: string) => {
  let set = foundBySky.get(sky);
  if (!set) foundBySky.set(sky, (set = loadFound(sky)));
  return set;
};

const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');
const mix = (c: number, w: number, f: number) => {
  const ch = (v: number, s: number) => (v >> s) & 255;
  const m = (s: number) => Math.round(ch(c, s) + (ch(w, s) - ch(c, s)) * f);
  return (m(16) << 16) | (m(8) << 8) | m(0);
};
const starLine = (st: SkyStar) => {
  const hrs = Math.round(st.item.playtimeMinutes / 60);
  return `${st.item.title.toUpperCase()} · ${st.item.played ? (hrs > 0 ? `${hrs} H` : 'UNDER AN HOUR') : 'SEALED'}`;
};

// glow sprites, one per colour, drawn once
const sprites = new Map<string, HTMLCanvasElement>();
function glow(color: string) {
  let c = sprites.get(color);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.08, color);
  grd.addColorStop(0.3, color + '55');
  grd.addColorStop(1, color + '00');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  sprites.set(color, c);
  return c;
}

interface Seen {
  found: boolean;
  dwell: number;
  /** performance.now() when found; -Infinity for one found on an earlier look. */
  at: number;
}

export function GalaxyView({
  inventory,
  skyKey,
  onPick,
  onClose,
}: {
  inventory: Inventory;
  /** Whose sky this is, for remembering what's been found: 'own', or one per store you visit. */
  skyKey: string;
  onPick: (item: StoreItem) => void;
  onClose: () => void;
}) {
  const sky = useMemo(() => telescopeSky(inventory), [inventory]);
  const found = useMemo(() => foundIn(skyKey), [skyKey]);
  const reduce = useMemo(() => prefersReducedMotion(), []);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const view = useRef({ x: 0, y: 0, z: ZSTART, tx: 0, ty: 0, tz: ZSTART });
  const seen = useMemo(() => new Map<Constellation, Seen>(sky.cons.map((c) => [c, { found: found.has(c.genre), dwell: 0, at: -Infinity }])), [sky, found]);
  const hoverRef = useRef<SkyStar | null>(null);
  const [hover, setHover] = useState<SkyStar | null>(null);
  const [left, setLeft] = useState(SECONDS);
  const [chartOpen, setChartOpen] = useState(false);
  const [, setFoundCount] = useState(0);
  const [plaque, setPlaque] = useState<{ c: Constellation; fresh: boolean } | null>(null);
  const [padOn, setPadOn] = useState(false);
  const padOnRef = useRef(false);
  const out = left <= 0;
  const outRef = useRef(out);
  outRef.current = out;

  // ---- the view
  const size = () => {
    const c = canvasRef.current;
    return c ? { w: c.clientWidth, h: c.clientHeight } : { w: 1, h: 1 };
  };
  const scale = (z = view.current.z) => {
    const { w, h } = size();
    return Math.min(w, h) * BASE * z;
  };
  const toScreen = (x: number, y: number) => {
    const { w, h } = size();
    const s = scale();
    return [w / 2 + (x - view.current.x) * s, h / 2 + (y - view.current.y) * s] as const;
  };
  const clamp = () => {
    const v = view.current;
    v.tx = Math.max(-SKY.x, Math.min(SKY.x, v.tx));
    v.ty = Math.max(-SKY.y, Math.min(SKY.y, v.ty));
  };
  /** Zoom by f about a screen point (the cursor, a pinch's middle, the crosshair). */
  const zoomAt = (f: number, sx?: number, sy?: number) => {
    const v = view.current;
    const { w, h } = size();
    const px = sx ?? w / 2;
    const py = sy ?? h / 2;
    const nz = Math.max(ZMIN, Math.min(ZMAX, v.tz * f));
    const s = scale(v.z);
    const wx = v.x + (px - w / 2) / s;
    const wy = v.y + (py - h / 2) / s;
    const s1 = scale(nz);
    v.tx = wx - (px - w / 2) / s1;
    v.ty = wy - (py - h / 2) / s1;
    v.tz = nz;
    clamp();
  };
  const slewTo = (c: Constellation) => {
    const v = view.current;
    v.tx = c.x;
    v.ty = c.y;
    v.tz = Math.max(v.tz, 2.2);
  };
  const starAt = (sx: number, sy: number, within = 14) => {
    let best: { st: SkyStar; d: number } | null = null;
    for (const st of sky.stars) {
      const [x, y] = toScreen(st.x, st.y);
      const d = Math.hypot(x - sx, y - sy);
      if (d < within && (!best || d < best.d)) best = { st, d };
    }
    return best?.st ?? null;
  };
  const setHovered = (st: SkyStar | null) => {
    if (hoverRef.current === st) return;
    hoverRef.current = st;
    setHover(st);
  };
  const pick = useCallback(
    (st: SkyStar | null) => {
      if (st && !outRef.current) onPick(st.item);
    },
    [onPick],
  );

  // the coin
  useEffect(() => {
    if (left <= 0) return;
    const id = window.setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [left]);
  // a "you found" plaque fades after a few seconds
  useEffect(() => {
    if (!plaque) return;
    const id = window.setTimeout(() => setPlaque(null), plaque.fresh ? 4200 : 2500);
    return () => window.clearTimeout(id);
  }, [plaque]);

  // ---- drawing, and finding
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    let raf = 0;
    let last = performance.now();
    const draw = (t: number) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      const v = view.current;
      const k = reduce ? 1 : 0.16;
      v.z += (v.tz - v.z) * k;
      v.x += (v.tx - v.x) * k;
      v.y += (v.ty - v.y) * k;
      const w = c.clientWidth;
      const h = c.clientHeight;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
        c.width = Math.round(w * dpr);
        c.height = Math.round(h * dpr);
      }
      const g = c.getContext('2d')!;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.7);
      bg.addColorStop(0, '#0b0a1c');
      bg.addColorStop(1, '#030209');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      const s = scale();
      const zs = Math.sqrt(v.z);
      const on = (x: number, y: number, m: number) => x > -m && y > -m && x < w + m && y < h + m;
      g.globalCompositeOperation = 'lighter';
      // the Milky Way, a little further off
      const par = 0.7;
      for (const d of sky.dust) {
        const x = w / 2 + (d.x - v.x * par) * s * par;
        const y = h / 2 + (d.y - v.y * par) * s * par;
        if (!on(x, y, 4)) continue;
        g.fillStyle = `rgba(190,200,255,${d.a})`;
        g.fillRect(x, y, d.big ? 1.4 : 0.8, d.big ? 1.4 : 0.8);
      }
      // ordinary stars
      for (const st of sky.field) {
        const [x, y] = toScreen(st.x, st.y);
        if (!on(x, y, 30)) continue;
        const tw = reduce ? 1 : 0.8 + 0.2 * Math.sin(t / 600 + st.tw);
        const r = (2.4 + st.bright * 12) * zs * tw;
        g.globalAlpha = Math.min(1, 0.2 + st.bright);
        g.drawImage(glow(hex(st.color)), x - r, y - r, r * 2, r * 2);
      }
      // finding: zoomed in, a constellation held in the crosshair draws itself in
      const eyeR = Math.min(w, h) / 2;
      let holding = 0;
      if (!outRef.current) {
        for (const con of sky.cons) {
          const sn = seen.get(con)!;
          if (sn.found) continue;
          const [x, y] = toScreen(con.x, con.y);
          const near = v.z >= FIND_Z && Math.hypot(x - w / 2, y - h / 2) < eyeR * FIND_R;
          sn.dwell = near ? sn.dwell + dt : Math.max(0, sn.dwell - dt * 2);
          holding = Math.max(holding, sn.dwell);
          if (sn.dwell >= FIND_T) {
            sn.found = true;
            sn.at = t;
            found.add(con.genre);
            saveFound(skyKey, con.genre);
            sfx.twinkle();
            setFoundCount(found.size);
            setPlaque({ c: con, fresh: true });
          }
        }
      }
      // the lines: found ones drawn in an edge at a time; one you're holding starts to show
      for (const con of sky.cons) {
        const sn = seen.get(con)!;
        let prog = sn.found ? (reduce ? 1 : Math.min(1, (t - sn.at) / (DRAW_IN * 1000))) : 0;
        if (!sn.found && sn.dwell > 0.15) prog = (sn.dwell / FIND_T) * 0.12;
        if (prog <= 0) continue;
        const col = hex(con.color);
        const n = con.fig.e.length;
        for (const [lw, a] of [
          [5, '22'],
          [1.4, 'aa'],
        ] as const) {
          g.strokeStyle = col + a;
          g.globalAlpha = sn.found ? 0.9 : 0.6;
          g.lineWidth = lw;
          g.lineCap = 'round';
          g.beginPath();
          con.fig.e.forEach(([i, j], ei) => {
            const f = Math.max(0, Math.min(1, prog * n - ei));
            if (f <= 0) return;
            const [ax, ay] = toScreen(con.verts[i].x, con.verts[i].y);
            const [bx0, by0] = toScreen(con.verts[j].x, con.verts[j].y);
            const bx = ax + (bx0 - ax) * f;
            const by = ay + (by0 - ay) * f;
            const L = Math.hypot(bx - ax, by - ay) || 1;
            const ux = (bx - ax) / L;
            const uy = (by - ay) / L;
            // stop short of the stars, like a star chart
            const cut = Math.min(L * 0.3, 6);
            g.moveTo(ax + ux * cut, ay + uy * cut);
            g.lineTo(bx - (f === 1 ? ux * cut : 0), by - (f === 1 ? uy * cut : 0));
          });
          g.stroke();
        }
        if (sn.found && prog >= 1) {
          // a point with no game on it yet: a faint marker, so the figure still reads
          g.globalAlpha = 0.35;
          g.fillStyle = col;
          for (const vt of con.verts) {
            if (vt.star) continue;
            const [x, y] = toScreen(vt.x, vt.y);
            g.fillRect(x - 1, y - 1, 2, 2);
          }
        }
      }
      // the games: near-white until their constellation's found, then its colour
      for (const st of sky.stars) {
        const [x, y] = toScreen(st.x, st.y);
        if (!on(x, y, 40)) continue;
        const sn = seen.get(st.con)!;
        const tw = reduce ? 1 : 0.82 + 0.18 * Math.sin(t / 520 + st.tw);
        const r = (2.6 + st.bright * 14) * zs * tw;
        const pale = sn.found ? (reduce ? 0 : Math.max(0, 1 - (t - sn.at) / (DRAW_IN * 1000)) * 0.85) : 0.85;
        const col = hex(mix(st.con.color, 0xeef0ff, pale));
        g.globalAlpha = Math.min(1, 0.22 + st.bright);
        g.drawImage(glow(col), x - r, y - r, r * 2, r * 2);
        if (st.bright > 0.72) {
          g.strokeStyle = col + '55';
          g.lineWidth = 1;
          const L = r * 1.5;
          g.beginPath();
          g.moveTo(x - L, y);
          g.lineTo(x + L, y);
          g.moveTo(x, y - L);
          g.lineTo(x, y + L);
          g.stroke();
        }
      }
      g.globalAlpha = 1;
      g.globalCompositeOperation = 'source-over';
      // found constellations' names, under them
      g.textAlign = 'center';
      for (const con of sky.cons) {
        const sn = seen.get(con)!;
        if (!sn.found) continue;
        const a = reduce ? 1 : Math.min(1, (t - sn.at - 900) / 600);
        if (a <= 0) continue;
        const [x, y] = toScreen(con.x, con.y + con.size * 1.35);
        g.globalAlpha = a * (v.z < 3 ? 1 : Math.max(0, 1 - (v.z - 3)));
        g.fillStyle = hex(con.color);
        g.font = '10px "Press Start 2P", monospace';
        g.fillText(con.fig.name, x, y);
        g.font = '15px VT323, monospace';
        g.fillStyle = '#cfd3ff';
        g.fillText(`${con.fig.nick} · ${con.genre}`, x, y + 15);
      }
      g.globalAlpha = 1;
      // zoomed in: played games get their names, further in every game; a name that would land on another waits
      if (v.z > 2.3) {
        const all = v.z > 3.8;
        g.font = '15px VT323, monospace';
        g.textAlign = 'left';
        const taken: Array<[number, number, number, number]> = [];
        const named = [...sky.stars].sort((a, b) => b.bright - a.bright);
        for (const st of named) {
          if (!all && st.bright < 0.5) continue;
          const [x, y] = toScreen(st.x, st.y);
          if (x < 0 || y < 0 || x > w - 40 || y > h) continue;
          const label = st.item.title.length > 26 ? st.item.title.slice(0, 25) + '…' : st.item.title;
          const lx = x + 8 + st.bright * 6;
          const box: [number, number, number, number] = [lx - 2, y - 9, lx + g.measureText(label).width + 2, y + 7];
          if (taken.some((r) => box[0] < r[2] && box[2] > r[0] && box[1] < r[3] && box[3] > r[1])) continue;
          taken.push(box);
          g.globalAlpha = Math.min(1, (v.z - 2.3) * 1.5) * (st.item.played ? 0.9 : 0.5);
          g.fillStyle = st.item.played ? '#f2eedd' : '#8f93b8';
          g.fillText(label, lx, y + 4);
        }
        g.globalAlpha = 1;
      }
      // the crosshair, and a ring that fills while you hold something in it
      const R = eyeR * FIND_R;
      g.strokeStyle = 'rgba(163,247,191,0.28)';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(w / 2, h / 2, R, 0, Math.PI * 2);
      for (const [ux, uy] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        g.moveTo(w / 2 + ux * R * 0.35, h / 2 + uy * R * 0.35);
        g.lineTo(w / 2 + ux * R * 0.75, h / 2 + uy * R * 0.75);
      }
      g.stroke();
      if (holding > 0.1) {
        g.strokeStyle = 'rgba(255,216,102,0.85)';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(w / 2, h / 2, R, -Math.PI / 2, -Math.PI / 2 + (holding / FIND_T) * Math.PI * 2);
        g.stroke();
      }
      // the controller aims with the crosshair: the star nearest its middle is the one A picks up
      if (padOnRef.current) setHovered(outRef.current ? null : starAt(w / 2, h / 2, R));
      const hv = hoverRef.current;
      if (hv) {
        const [x, y] = toScreen(hv.x, hv.y);
        const r = (2.6 + hv.bright * 14) * zs + 6;
        g.strokeStyle = '#ffd866';
        g.lineWidth = 2;
        g.strokeRect(x - r, y - r, r * 2, r * 2);
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
    // the view and what's been seen live in refs, read each frame
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sky, seen, reduce]);

  // ---- keys: Esc steps back, arrows look, + and - zoom
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const v = view.current;
      const step = 0.12 / v.z;
      if (e.key === 'Escape') return onClose();
      if (e.key === '+' || e.key === '=') zoomAt(1.6);
      else if (e.key === '-' || e.key === '_') zoomAt(1 / 1.6);
      else if (e.key === 'ArrowLeft') v.tx -= step;
      else if (e.key === 'ArrowRight') v.tx += step;
      else if (e.key === 'ArrowUp') v.ty -= step;
      else if (e.key === 'ArrowDown') v.ty += step;
      else return;
      e.preventDefault();
      clamp();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose]);

  // ---- the wheel (a native listener: React's is passive, and the page mustn't scroll)
  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const b = c.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX - b.left, e.clientY - b.top);
    };
    c.addEventListener('wheel', wheel, { passive: false });
    return () => c.removeEventListener('wheel', wheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---- the controller: this panel takes it while it's open
  useEffect(() => {
    let prevFound = -1;
    return takePad((f: PadFrame, dt: number) => {
      if (f.active && !padOnRef.current) {
        padOnRef.current = true;
        setPadOn(true);
      }
      const v = view.current;
      const dx = f.move.x + (f.held(PAD.RIGHT) ? 1 : 0) - (f.held(PAD.LEFT) ? 1 : 0);
      const dy = f.move.y + (f.held(PAD.DOWN) ? 1 : 0) - (f.held(PAD.UP) ? 1 : 0);
      if (dx || dy) {
        // slower the further in you are, like a real eyepiece
        const sp = 0.75 / v.z;
        v.tx += dx * sp * dt;
        v.ty += dy * sp * dt;
        clamp();
      }
      const zin = f.rt - f.lt - f.look.y;
      if (zin) v.tz = Math.max(ZMIN, Math.min(ZMAX, v.tz * Math.exp(zin * dt)));
      if (f.pressed(PAD.B)) return onClose();
      if (f.pressed(PAD.A)) {
        if (outRef.current) setLeft(SECONDS);
        else pick(hoverRef.current);
      }
      if (f.pressed(PAD.LB) || f.pressed(PAD.RB)) {
        const found = sky.cons.filter((c) => seen.get(c)!.found);
        if (found.length) {
          prevFound = (prevFound + (f.pressed(PAD.RB) ? 1 : -1) + found.length) % found.length;
          slewTo(found[prevFound]);
          setPlaque({ c: found[prevFound], fresh: false });
        }
      }
    });
  }, [sky, seen, onClose, pick]);

  // ---- pointer: drag to look, pinch to zoom, click a star
  const pts = useRef(new Map<number, [number, number]>());
  const drag = useRef<{ x: number; y: number; moved: number } | null>(null);
  const pinch = useRef<number | null>(null);
  const local = (e: React.PointerEvent | React.MouseEvent) => {
    const b = canvasRef.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top] as const;
  };

  const foundList = sky.cons.filter((c) => seen.get(c)!.found);
  const hint = padOn
    ? 'Left stick looks · right stick or triggers zoom · hold a constellation in the crosshair to find it · Ⓐ pick up · Ⓑ step back · LB / RB: found ones'
    : 'Drag to look · scroll or pinch to zoom · hold a constellation in the crosshair to find it · click a star to pick it up · Esc to step back';
  return (
    <div role="dialog" aria-label="Coin-op viewer: your library as a night sky" className="pointer-events-auto fixed inset-0 z-40 grid place-items-center bg-black">
      <div className="relative" style={{ width: 'min(84vh, 92vw)', height: 'min(84vh, 92vw)' }}>
        <canvas
          ref={canvasRef}
          className="absolute inset-0 h-full w-full touch-none rounded-full"
          style={{ cursor: hover ? 'pointer' : 'grab', filter: out ? 'brightness(0)' : undefined, transition: 'filter .6s' }}
          onPointerDown={(e) => {
            (e.target as HTMLElement).setPointerCapture(e.pointerId);
            pts.current.set(e.pointerId, local(e) as [number, number]);
            if (pts.current.size === 2) {
              const [a, b] = [...pts.current.values()];
              pinch.current = Math.hypot(a[0] - b[0], a[1] - b[1]);
              drag.current = null;
            } else {
              const [x, y] = local(e);
              drag.current = { x, y, moved: 0 };
            }
          }}
          onPointerMove={(e) => {
            const [x, y] = local(e);
            if (pts.current.has(e.pointerId)) pts.current.set(e.pointerId, [x, y]);
            if (pinch.current && pts.current.size === 2) {
              const [a, b] = [...pts.current.values()];
              const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
              zoomAt(d / pinch.current, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
              pinch.current = d;
              return;
            }
            const d = drag.current;
            if (d) {
              const v = view.current;
              const s = scale();
              // drag the sky: it moves with your hand
              v.tx -= (x - d.x) / s;
              v.ty -= (y - d.y) / s;
              v.x = v.tx;
              v.y = v.ty;
              clamp();
              d.moved += Math.abs(x - d.x) + Math.abs(y - d.y);
              d.x = x;
              d.y = y;
              return;
            }
            if (padOnRef.current) {
              padOnRef.current = false;
              setPadOn(false);
            }
            setHovered(out ? null : starAt(x, y));
          }}
          onPointerUp={(e) => {
            pts.current.delete(e.pointerId);
            if (pts.current.size < 2) pinch.current = null;
            const d = drag.current;
            drag.current = null;
            if (!d || d.moved > 6) return;
            const [x, y] = local(e);
            pick(starAt(x, y));
          }}
          onPointerCancel={(e) => {
            pts.current.delete(e.pointerId);
            pinch.current = null;
            drag.current = null;
          }}
          onDoubleClick={(e) => {
            const [x, y] = local(e);
            zoomAt(e.shiftKey ? 0.5 : 2, x, y);
          }}
        />
        {/* the eyepiece: a thick ring, the coin box's readout, the zoom knob */}
        <div aria-hidden className="pointer-events-none absolute inset-0 rounded-full" style={{ boxShadow: 'inset 0 0 0 14px #2e352f, inset 0 0 0 16px #1a1f1b, inset 0 0 70px 34px rgba(0,0,0,.85)' }} />
        <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 bg-[#ffd866] px-2 py-1 font-['Press_Start_2P'] text-[10px] text-black" style={{ boxShadow: '3px 3px 0 #000' }}>
          {out ? 'TIME' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}
        </div>
        {plaque && !out && (
          <div
            className="pointer-events-none absolute left-1/2 top-11 flex -translate-x-1/2 flex-col items-center gap-0.5 border-2 border-[#b89b5e] bg-[#0a0918]/90 px-4 py-1.5 font-vt text-lg leading-none text-[#cfd3ff]"
            style={{ boxShadow: '0 0 18px rgba(184,155,94,.35)' }}
          >
            {plaque.fresh && <span className="font-['Press_Start_2P'] text-[8px] text-[#ffd866]">YOU FOUND</span>}
            <b className="font-['Press_Start_2P'] text-[11px] font-normal tracking-wider" style={{ color: hex(plaque.c.color) }}>
              {plaque.c.fig.name}
            </b>
            <span>
              {plaque.c.fig.nick} · {plaque.c.genre}
            </span>
            <span>
              {plaque.c.count} {plaque.c.count === 1 ? 'star' : 'stars'} · {plaque.c.lit} lit
            </span>
          </div>
        )}
        <div className="absolute -right-1 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1.5 sm:-right-3">
          <button type="button" aria-label="Zoom in" onClick={() => zoomAt(1.6)} className="h-10 w-10 border-2 border-black bg-[#f2eedd] font-['Press_Start_2P'] text-sm text-black" style={{ boxShadow: '3px 3px 0 #000' }}>
            +
          </button>
          <button type="button" aria-label="Zoom out" onClick={() => zoomAt(1 / 1.6)} className="h-10 w-10 border-2 border-black bg-[#f2eedd] font-['Press_Start_2P'] text-sm text-black" style={{ boxShadow: '3px 3px 0 #000' }}>
            −
          </button>
        </div>
        {hover && !out && (
          <div className="pointer-events-none absolute bottom-10 left-1/2 max-w-[90%] -translate-x-1/2 truncate border-2 border-black bg-[#f2eedd] px-3 py-1 font-vt text-2xl text-[#1b1c22]" style={{ boxShadow: '3px 3px 0 #000' }}>
            {starLine(hover)}
            {padOn ? ' · Ⓐ PICK UP' : ''}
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
      {/* the star chart: what you've found, and where (click to swing back to one) */}
      <div className="absolute left-3 top-3 w-[190px] border-2 border-[#b89b5e] bg-[#0a0918]/90 px-2.5 py-2 sm:left-4 sm:top-4 sm:w-[210px]" style={{ boxShadow: '0 0 14px rgba(184,155,94,.25)' }}>
        <button type="button" onClick={() => setChartOpen((o) => !o)} className="flex w-full items-baseline justify-between font-['Press_Start_2P'] text-[9px] text-[#ffd866] sm:pointer-events-none" aria-expanded={chartOpen}>
          <span>STAR CHART</span>
          <span className="text-[#cfd3ff]">
            {foundList.length} / {sky.cons.length}
          </span>
        </button>
        <div className={`${chartOpen ? 'block' : 'hidden'} mt-1.5 sm:block`}>
          {sky.cons.map((c) =>
            seen.get(c)!.found ? (
              <button key={c.genre} type="button" onClick={() => slewTo(c)} className="mb-1 block w-full text-left">
                <span className="block font-['Press_Start_2P'] text-[9px]" style={{ color: hex(c.color) }}>
                  {c.fig.name}
                </span>
                <span className="block font-vt text-[15px] leading-tight text-[#cfd3ff]">
                  {c.fig.nick} · {c.genre}
                </span>
              </button>
            ) : (
              <p key={c.genre} className="mb-1 font-['Press_Start_2P'] text-[9px] text-[#4a4870]">
                · · · · ·<span className="block font-vt text-[15px] leading-tight text-[#6d7099]">not found yet</span>
              </p>
            ),
          )}
          {!sky.cons.length && <p className="font-vt text-[15px] text-[#8f93b8]">No stars yet. Your library's still arriving.</p>}
        </div>
      </div>
      <p className="pointer-events-none absolute bottom-3 left-1/2 hidden w-max max-w-[95vw] -translate-x-1/2 text-center font-mono text-xs text-white/70 sm:block">{hint}</p>
      <button type="button" onClick={onClose} className="absolute right-4 top-4 border-2 border-black bg-[#f2eedd] px-3 py-1 font-mono text-sm font-bold text-black" style={{ boxShadow: '3px 3px 0 #000' }}>
        STEP BACK
      </button>
    </div>
  );
}
