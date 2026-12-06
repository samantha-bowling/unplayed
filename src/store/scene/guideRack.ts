import * as THREE from 'three';
import type { StoreItem } from '../data/inventory';
import { loadCover } from '../engine/shelfArt';
import { hex } from '../engine/textures';

/**
 * The spinner rack by New Arrivals (Sam's model): strategy guides for the games you quit inside an
 * hour. Sam's own invented covers fill whatever pockets your library doesn't.
 *
 * The model's magazine texture is an atlas: 4 columns (one per face of the carousel) by 3 rows, and
 * the image's top row is the bottom pocket (glTF UVs run top-down). Each pocket is its own quad in
 * the magazine mesh, 4 vertices apiece, in atlas order (quad q = column q / 3, row q % 3).
 */
const COLS = 4;
const ROWS = 3;
const SIZE = 1024;
/** One pocket's UV rect in the atlas: a 0.005 margin round each 0.25 x 0.333 cell. */
const cell = (c: number, r: number) => {
  const x = (c / COLS + 0.005) * SIZE;
  const y = (r / ROWS + 0.005) * SIZE;
  return { x, y, w: (1 / COLS - 0.01) * SIZE, h: (1 / ROWS - 0.01) * SIZE };
};
/**
 * Which pockets get your guides first: the top ones (nearest eye level), then down. Columns in the
 * order they face you from the front of the store, once the rack's turned to face the room.
 */
const ORDER: Array<[number, number]> = [2, 1, 0].flatMap((r) => [0, 3, 1, 2].map((c) => [c, r] as [number, number]));
const BANDS = ['#a3f7bf', '#ef5dff', '#ffd866', '#ff3c38'];

function burst(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, fill: string) {
  const pts = (k: number) => {
    g.beginPath();
    for (let i = 0; i < 32; i++) {
      const a = (Math.PI * i) / 16;
      const rr = (i % 2 ? r * 0.78 : r) * k;
      g[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    g.closePath();
  };
  pts(1);
  g.fillStyle = '#0b0c0b';
  g.fill();
  pts(0.9);
  g.fillStyle = fill;
  g.fill();
}

/** A guide: the game's art under an OFFICIAL STRATEGY GUIDE masthead, and when you gave up on it. */
function drawGuide(g: CanvasRenderingContext2D, c: number, r: number, item: StoreItem, color: number, art: CanvasImageSource | null, k: number) {
  const { x, y, w, h } = cell(c, r);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  if (art) g.drawImage(art, x, y, w, h);
  else {
    // no art (yet): the genre colour and the title, like the box art on the shelves
    g.fillStyle = hex(color);
    g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(0,0,0,.25)';
    for (let yy = y; yy < y + h; yy += 6) g.fillRect(x, yy, w, 2);
    g.fillStyle = '#f6f3ea';
    g.font = `bold ${Math.round(w / 9)}px monospace`;
    g.textAlign = 'center';
    const words = item.title.toUpperCase().split(/\s+/);
    const lines: string[] = [];
    let cur = '';
    words.forEach((wd) => {
      const next = cur ? `${cur} ${wd}` : wd;
      if (g.measureText(next).width > w - 16 && cur) {
        lines.push(cur);
        cur = wd;
      } else cur = next;
    });
    if (cur) lines.push(cur);
    lines.slice(0, 4).forEach((l, i) => g.fillText(l, x + w / 2, y + h * 0.42 + i * (w / 8)));
  }
  // the masthead
  const band = BANDS[k % BANDS.length];
  const bh = h * 0.17;
  g.fillStyle = '#0b0c0b';
  g.fillRect(x, y, w, bh + 4);
  g.fillStyle = band;
  g.fillRect(x, y, w, bh);
  g.fillStyle = '#0b0c0b';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${Math.round(bh * 0.26)}px monospace`;
  g.fillText('OFFICIAL', x + w / 2, y + bh * 0.25);
  g.font = `900 ${Math.round(bh * 0.5)}px Impact, "Arial Narrow", "Arial Black", sans-serif`;
  g.fillText('STRATEGY GUIDE', x + w / 2, y + bh * 0.66, w - 10);
  // when you gave up
  const r0 = w * 0.23;
  const bx = x + w - r0 * 0.95;
  const by = y + h - r0 * 1.7; // above the pocket's front wire
  burst(g, bx, by, r0, '#ffd866');
  g.fillStyle = '#c2321e';
  g.font = `bold ${Math.round(r0 * 0.3)}px monospace`;
  g.fillText('QUIT AT', bx, by - r0 * 0.2);
  g.font = `900 ${Math.round(r0 * 0.42)}px Impact, "Arial Black", sans-serif`;
  g.fillText(`${Math.max(1, Math.round(item.playtimeMinutes))} MIN`, bx, by + r0 * 0.24, r0 * 1.4);
  g.restore();
}

export interface GuideRack {
  /** Clickable pockets, each a quad hugging its magazine, with the guide's game (or none: one of Sam's). */
  pockets: Array<{ obj: THREE.Mesh; item: StoreItem | null }>;
  /** The part that turns. */
  carousel: THREE.Object3D | null;
  dispose(): void;
}

/**
 * Put your guides on a landed rack model: repaint its magazine atlas (Sam's covers stay underneath)
 * and lay an invisible click quad over each pocket. Covers load in as they arrive.
 */
export function dressGuideRack(model: THREE.Object3D, guides: StoreItem[], colorFor: (item: StoreItem) => number): GuideRack {
  const carousel = model.getObjectByName('SpinnerCarousel') ?? null;
  let mags: THREE.Mesh | null = null;
  model.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && (m.material as THREE.Material).name === 'Mat_MagazineCovers') mags = m;
  });
  const rack: GuideRack = { pockets: [], carousel, dispose: () => undefined };
  const mesh = mags as THREE.Mesh | null;
  if (!mesh) return rack;
  const mat = mesh.material as THREE.MeshLambertMaterial;
  const base = mat.map;
  const picks = guides.slice(0, COLS * ROWS);
  const itemAt = new Map<number, StoreItem>();
  picks.forEach((it, i) => itemAt.set(ORDER[i][0] * ROWS + ORDER[i][1], it));

  let alive = true;
  if (picks.length && base?.image) {
    const canvas = document.createElement('canvas');
    canvas.width = SIZE;
    canvas.height = SIZE;
    const g = canvas.getContext('2d')!;
    g.imageSmoothingQuality = 'high';
    g.drawImage(base.image as CanvasImageSource, 0, 0, SIZE, SIZE);
    base.dispose();
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = base.flipY;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    picks.forEach((it, i) => {
      const [c, r] = ORDER[i];
      drawGuide(g, c, r, it, colorFor(it), null, i);
      const { w, h } = cell(c, r);
      void loadCover(it, Math.round(w / 2), Math.round(h / 2)).then((art) => {
        if (!alive || !art) return;
        drawGuide(g, c, r, it, colorFor(it), art, i);
        if ('close' in art) (art as ImageBitmap).close();
        tex.needsUpdate = true;
      });
    });
    mat.map = tex;
    mat.needsUpdate = true;
    rack.dispose = () => {
      alive = false;
      tex.dispose();
    };
  }

  // a click quad over each pocket, nudged out off the cover so it's what the pointer hits first
  const geo = mesh.geometry;
  const pos = geo.getAttribute('position');
  const idx = geo.index;
  const hidden = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c3 = new THREE.Vector3();
  const n = new THREE.Vector3();
  const quads = Math.floor((idx ? idx.count : pos.count) / 6);
  for (let q = 0; q < quads && q < COLS * ROWS; q++) {
    const vs: number[] = [];
    for (let k = 0; k < 6; k++) {
      const vi = idx ? idx.getX(q * 6 + k) : q * 6 + k;
      vs.push(pos.getX(vi), pos.getY(vi), pos.getZ(vi));
    }
    a.fromArray(vs, 0);
    b.fromArray(vs, 3);
    c3.fromArray(vs, 6);
    n.subVectors(b, a).cross(c3.clone().sub(a)).normalize();
    // face it the same way as the quad's own normal, whichever way the winding runs
    const vn = geo.getAttribute('normal');
    if (vn) {
      const vi = idx ? idx.getX(q * 6) : q * 6;
      if (n.dot(new THREE.Vector3(vn.getX(vi), vn.getY(vi), vn.getZ(vi))) < 0) n.negate();
    }
    for (let k = 0; k < 6; k++) {
      vs[k * 3] += n.x * 0.006;
      vs[k * 3 + 1] += n.y * 0.006;
      vs[k * 3 + 2] += n.z * 0.006;
    }
    const pg = new THREE.BufferGeometry();
    pg.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3));
    const proxy = new THREE.Mesh(pg, hidden);
    proxy.visible = false; // never drawn; the raycaster still finds it
    mesh.add(proxy);
    rack.pockets.push({ obj: proxy, item: itemAt.get(q) ?? null });
  }
  return rack;
}
