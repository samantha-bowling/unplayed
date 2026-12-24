import * as THREE from 'three';
import type { StoreItem } from '../data/inventory';
import { isDemoItem } from '../data/demo';
import { loadCover } from './shelfArt';

export type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

/** A tiny canvas texture with nearest filtering: the pixel look comes from low resolution, not shaders. */
export function canvasTexture(w: number, h: number, draw: Draw): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  return pixelTexture(c);
}

/** The same for a big one, painted a step at a time (engine/steps.ts). */
export function* canvasTextureSteps(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => Generator<void>): Generator<void, THREE.CanvasTexture> {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  yield* draw(c.getContext('2d')!, w, h);
  return pixelTexture(c);
}

function pixelTexture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.minFilter = THREE.NearestFilter;
  t.generateMipmaps = false;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const px = (g: CanvasRenderingContext2D, c: string, x: number, y: number, w: number, h: number) => {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
};

/** One line of sign text on a solid background. */
export function labelTexture(text: string, size: number, bg: string, fg: string): THREE.CanvasTexture {
  const w = Math.round(size * text.length * 0.62 + 16);
  return canvasTexture(w, size + 10, (g, W, H) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    g.fillStyle = fg;
    g.font = `bold ${size}px monospace`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, W / 2, H / 2 + 1);
  });
}

/** Sign text on a fixed-size canvas, shrinking the font to fit, so long words don't get squashed. */
export function fittedLabelTexture(text: string, w: number, h: number, bg: string, fg: string, maxSize: number): THREE.CanvasTexture {
  return canvasTexture(w, h, (g) => {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    let size = maxSize;
    g.font = `bold ${size}px monospace`;
    while (size > 8 && g.measureText(text).width > w - 8) {
      size -= 1;
      g.font = `bold ${size}px monospace`;
    }
    g.fillStyle = fg;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, w / 2, h / 2 + 1);
  });
}

export const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

function wrapTitle(g: CanvasRenderingContext2D, title: string, maxW: number, maxLines: number): string[] {
  const words = title.toUpperCase().split(/\s+/);
  const lines: string[] = [];
  let cur = '';
  words.forEach((w) => {
    const next = cur ? `${cur} ${w}` : w;
    if (g.measureText(next).width > maxW && cur) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  });
  if (cur) lines.push(cur);
  return lines.slice(0, maxLines);
}

/** Procedural box art: genre color, a stripe, the title. Used until (or instead of) the Steam art. */
function drawPlaceholder(g: CanvasRenderingContext2D, w: number, h: number, item: StoreItem, color: number) {
  const base = new THREE.Color(color);
  g.fillStyle = hex(base.getHex());
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(0,0,0,.28)';
  for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
  px(g, '#0b0c0b', 0, Math.round(h * 0.62), w, Math.round(h * 0.38));
  g.fillStyle = '#f6f3ea';
  g.font = `bold ${Math.max(5, Math.round(w / 7))}px monospace`;
  g.textAlign = 'center';
  const lines = wrapTitle(g, item.title, w - 4, 3);
  lines.forEach((l, i) => g.fillText(l, w / 2, Math.round(h * 0.62) + 9 + i * Math.round(w / 6.5)));
}

const coverCache = new Map<string, THREE.CanvasTexture>();

/**
 * Box art for one game, drawn into a small canvas (so it reads as pixel art and stays cheap).
 * Starts as procedural art and swaps in the Steam portrait cover when it loads (header image as
 * a fallback, cropped to fit). Steam's CDN sends CORS headers, so the canvas stays untainted.
 */
export function coverTexture(item: StoreItem, color: number, w = 40, h = 60): THREE.CanvasTexture {
  const key = `${item.appId}:${w}x${h}`;
  const cached = coverCache.get(key);
  if (cached) return cached;
  const tex = canvasTexture(w, h, (g) => drawPlaceholder(g, w, h, item, color));
  coverCache.set(key, tex);
  if (isDemoItem(item.appId)) return tex;

  loadCover(item, w, h).then((img) => {
    if (!img) return;
    const g = (tex.image as HTMLCanvasElement).getContext('2d')!;
    g.drawImage(img, 0, 0, w, h);
    if ('close' in img) (img as ImageBitmap).close();
    tex.needsUpdate = true;
  });
  return tex;
}

export function clearCoverCache() {
  coverCache.forEach((t) => t.dispose());
  coverCache.clear();
}
