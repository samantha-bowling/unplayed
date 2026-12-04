import * as THREE from 'three';

/**
 * Real-neon signs, after the BOWLING sign on samantha-bowling.com: each tube is stroked three
 * times (soft halo, coloured glass, bright core) on a transparent canvas, so the sign reads as
 * bent glass with gas in it rather than lettering on a black panel. Unlit, the same paths draw as
 * dull grey glass, which is what the flickering letters drop to.
 *
 * These textures filter linearly with mipmaps (unlike the rest of the store) so thin tubes
 * survive the low-res pass; the pixel look still comes from the upscale.
 */

export const NEON_FONT = '700 {size}px "Arial Rounded MT Bold", "Helvetica Rounded", "Nunito", "Helvetica Neue", Arial, sans-serif';

export interface TubeStyle {
  color: string;
  core: string;
  /** Tube width in canvas px; the halo and core scale from it. */
  width: number;
}

/** Stroke `path` as a neon tube (lit) or as dark glass (unlit). */
export function tube(g: CanvasRenderingContext2D, path: () => void, s: TubeStyle, lit: boolean) {
  g.lineJoin = 'round';
  g.lineCap = 'round';
  g.shadowColor = s.color;
  g.shadowBlur = lit ? s.width * 1.6 : 0;
  g.strokeStyle = lit ? s.color : 'rgba(110,100,118,0.55)';
  g.lineWidth = s.width;
  path();
  g.shadowBlur = lit ? s.width * 0.6 : 0;
  path();
  g.shadowBlur = 0;
  g.strokeStyle = lit ? s.core : 'rgba(160,150,166,0.6)';
  g.lineWidth = Math.max(1, s.width * 0.35);
  path();
}

function neonCanvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  return t;
}

/** A word in neon script on a transparent canvas, fitted to the width. */
export function neonWordTexture(text: string, s: TubeStyle, opts: { w?: number; h?: number; lit?: boolean } = {}) {
  const w = opts.w ?? 640;
  const h = opts.h ?? 160;
  return neonCanvasTexture(w, h, (g) => {
    const pad = s.width * 2.2;
    let size = Math.round(h * 0.7);
    g.font = NEON_FONT.replace('{size}', String(size));
    while (size > 10 && g.measureText(text).width > w - pad * 2) {
      size -= 2;
      g.font = NEON_FONT.replace('{size}', String(size));
    }
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    tube(g, () => g.strokeText(text, w / 2, h / 2 + size * 0.04), s, opts.lit ?? true);
  });
}

/** The window OPEN sign: red word inside a blue rounded border, as two separate tubes. */
export function neonOpenTexture(lit = true) {
  return neonCanvasTexture(256, 112, (g) => {
    const blue: TubeStyle = { color: 'rgba(90,200,250,0.95)', core: '#e6f7ff', width: 7 };
    const red: TubeStyle = { color: 'rgba(255,60,56,0.95)', core: '#ffd8d4', width: 9 };
    tube(
      g,
      () => {
        g.beginPath();
        g.roundRect(18, 16, 220, 80, 22);
        g.stroke();
      },
      blue,
      lit,
    );
    g.font = NEON_FONT.replace('{size}', '54');
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    tube(g, () => g.strokeText('OPEN', 128, 58), red, lit);
  });
}

/** Small dark standoffs from the wall (local z = 0) out to the glass (z = depth). */
export function standoffs(parent: THREE.Object3D, xs: number[], y: number, depth: number, material: THREE.Material) {
  xs.forEach((x) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, depth), material);
    m.position.set(x, y, depth / 2);
    parent.add(m);
  });
}
