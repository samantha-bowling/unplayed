import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import { stampSheetTex } from '../mailroomArt';

/**
 * What the mail room's painted with (Sam, 2026-12-22: the softer playhouse). Three colors, pink, butter and mint, on
 * cream, with brown paper for the parcels: everything in the room is picked from here, so nothing competes.
 */
export const MAIL = {
  pink: 0xe86a8a,
  rose: 0xf49ab8,
  butter: 0xf0c850,
  mint: 0x5ac0a8,
  foam: 0x9ae4d0,
  cream: 0xfaf0dc,
  kraft: 0xc0925a,
  tape: 0xe0cfa4,
  plum: 0x4a3440,
  steel: 0xb8b0b4,
  rubber: 0x5a4a56,
};
/** The three, for anything that takes turns. */
export const TRIO = [MAIL.pink, MAIL.butter, MAIL.mint];
export const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');

type G = CanvasRenderingContext2D;
type R = () => number;
const painted = (w: number, h: number, seed: number, draw: (g: G, W: number, H: number, r: R) => void) => {
  const r = seeded(seed);
  const t = canvasTexture(w, h, (g, W, H) => draw(g, W, H, r));
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
const speck = (g: G, W: number, H: number, r: R, n: number, cs: string[]) => {
  for (let i = 0; i < n; i++) px(g, cs[Math.floor(r() * cs.length)], Math.floor(r() * W), Math.floor(r() * H), 1 + Math.floor(r() * 3), 1);
};

/** The sheet of stamps on the walls, faded back so it's wallpaper and not the loudest thing in the room. */
export function mailWallTex() {
  const t = stampSheetTex('#f4c4d0');
  const c = t.image as HTMLCanvasElement;
  const g = c.getContext('2d')!;
  g.fillStyle = 'rgba(250,232,226,0.52)';
  g.fillRect(0, 0, c.width, c.height);
  t.needsUpdate = true;
  return t;
}

/** Big linoleum squares, cream and pink, flecked and a little scuffed. */
export function mailFloorTex() {
  const t = painted(256, 256, 9, (g, W, H, r) => {
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        px(g, (i + j) % 2 ? '#f6ecd4' : '#f0b8c4', i * 64, j * 64, 64, 64);
        px(g, 'rgba(120,70,70,0.14)', i * 64, j * 64, 64, 1);
        px(g, 'rgba(120,70,70,0.14)', i * 64, j * 64, 1, 64);
      }
    speck(g, W, H, r, 1500, ['rgba(255,255,255,0.4)', 'rgba(150,90,90,0.18)', 'rgba(90,192,168,0.45)']);
    for (let i = 0; i < 20; i++) px(g, 'rgba(70,40,40,0.1)', r() * W, r() * H, 6 + r() * 18, 1);
  });
  t.repeat.set(1 / 3.6, 1 / 3.6);
  return t;
}

export function mailCeilTex() {
  const t = painted(256, 256, 10, (g, W, H, r) => {
    px(g, '#faf0e0', 0, 0, W, H);
    speck(g, W, H, r, 1400, ['#f0e4d0', '#fff8ec']);
  });
  t.repeat.set(1 / 4, 1 / 4);
  return t;
}

/** The belt's ribs and its joins; u runs along it. */
export function beltTex() {
  const c = new THREE.Color(MAIL.rubber);
  const at = (k: number) => '#' + c.clone().multiplyScalar(k).getHexString();
  return painted(64, 32, 11, (g, W, H, r) => {
    px(g, at(1), 0, 0, W, H);
    for (let i = 0; i < 64; i += 8) {
      px(g, at(0.72), i, 0, 2, H);
      px(g, at(1.35), i + 2, 0, 1, H);
    }
    speck(g, W, H, r, 60, [at(0.8), at(1.25)]);
  });
}

/** One of the back wall's post-office boxes: a frame, a little window with post in it, a keyhole. */
export function poWallTex() {
  return painted(48, 36, 12, (g, W, H) => {
    const edge = '#c09a30';
    px(g, edge, 0, 0, W, H);
    px(g, css(MAIL.butter), 2, 2, W - 4, H - 4);
    px(g, 'rgba(255,255,255,0.35)', 2, 2, W - 4, 1);
    px(g, 'rgba(0,0,0,0.25)', 2, H - 3, W - 4, 1);
    px(g, edge, 9, 6, 30, 13);
    px(g, '#3a2830', 10, 7, 28, 11);
    px(g, 'rgba(255,250,230,0.75)', 13, 11, 17, 7);
    px(g, edge, 22, 23, 5, 5);
    px(g, '#1c1614', 24, 24, 1, 3);
    px(g, 'rgba(255,255,255,0.5)', 10, 25, 8, 2);
  });
}

/** Plain brown card, with its corrugations just showing. */
export const cardTex = () =>
  painted(64, 48, 14, (g, W, H, r) => {
    px(g, css(MAIL.kraft), 0, 0, W, H);
    for (let i = 0; i < W; i += 3) px(g, 'rgba(90,55,20,0.1)', i, 0, 1, H);
    speck(g, W, H, r, 60, ['#b08048', '#cda26c']);
  });

/** The address on the big parcel. */
export const addressTex = () =>
  canvasTexture(96, 64, (g) => {
    px(g, '#f6f0e0', 0, 0, 96, 64);
    for (let i = 0; i < 12; i++) [0, 60].forEach((y) => px(g, css(i % 2 ? MAIL.pink : MAIL.mint), i * 8, y, 6, 4));
    g.fillStyle = css(MAIL.plum);
    g.font = 'bold 12px monospace';
    g.fillText('TO: YOU', 8, 22);
    px(g, '#8a7480', 8, 30, 44, 2);
    px(g, '#8a7480', 8, 37, 36, 2);
    px(g, css(MAIL.pink), 68, 10, 20, 24);
    px(g, '#fff0d8', 71, 13, 14, 16);
    for (let i = 0; i < 18; i++) px(g, css(MAIL.plum), 8 + i * 3, 46, 1 + (i % 3 === 0 ? 1 : 0), 10);
  });

/** Sam's drop box comes in dark navy: each one's texture is repainted in its color, keeping the shading. */
export const repaint = (wrap: THREE.Object3D, hex: number) =>
  wrap.traverse((o) => {
    const mesh = o as THREE.Mesh;
    const src = mesh.isMesh ? (mesh.material as THREE.MeshLambertMaterial) : null;
    const img = src?.map?.image as CanvasImageSource & { width: number; height: number } | undefined;
    if (!src || !img) return;
    const cv = document.createElement('canvas');
    cv.width = img.width;
    cv.height = img.height;
    const g = cv.getContext('2d')!;
    g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, cv.width, cv.height);
    let mean = 0;
    for (let i = 0; i < d.data.length; i += 4) mean += d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11;
    mean = Math.max(1, mean / (d.data.length / 4));
    // the swatch in sRGB, as the texture is (THREE.Color would hand back linear values)
    const c = { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 };
    for (let i = 0; i < d.data.length; i += 4) {
      const lum = (d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11) / mean;
      const k = Math.min(1.2, Math.max(0.45, 0.95 + 0.3 * (lum - 1)));
      d.data[i] = Math.min(255, c.r * 255 * k);
      d.data[i + 1] = Math.min(255, c.g * 255 * k);
      d.data[i + 2] = Math.min(255, c.b * 255 * k);
    }
    g.putImageData(d, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = src.map!.flipY;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = src.map!.magFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    const m = src.clone();
    m.map = tex;
    mesh.material = m;
  });
