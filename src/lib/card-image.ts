import { membershipFrom, type CardSnapshot } from '@/lib/card-snapshot';
import { CARD_IMAGE } from '@/lib/share-card';
import { drawCard, H, SIGNATURE_FONT, W } from '@/store/ui/cardArt';

/**
 * The member link preview picture (board MemberLinks, option A): the member's card, big, tilted on
 * the store's dark dotted floor, with the address in the corner. Drawn in the member's own browser
 * from their saved public card, so it is exactly the card visitors see on their page.
 */

const FONTS = ['10px "IBM Plex Mono"', 'bold 10px "IBM Plex Mono"', '10px VT323', '18px "Press Start 2P"', `30px ${SIGNATURE_FONT}`];

function loadPhoto(src: string | null): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // Steam's image servers allow it, so the canvas can still be saved
    const t = window.setTimeout(() => resolve(null), 4000);
    img.onload = () => {
      window.clearTimeout(t);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(t);
      resolve(null);
    };
    img.src = src;
  });
}

/** Paints the preview onto a 1200×630 canvas. Split out so it can be drawn without saving. */
export function paintShareImage(out: HTMLCanvasElement, card: HTMLCanvasElement) {
  out.width = CARD_IMAGE.width;
  out.height = CARD_IMAGE.height;
  const g = out.getContext('2d')!;
  g.fillStyle = '#0B0C0B';
  g.fillRect(0, 0, out.width, out.height);
  g.fillStyle = 'rgba(163,247,191,.10)';
  for (let y = 0; y < out.height; y += 24) for (let x = (y / 24) % 2 ? 12 : 0; x < out.width; x += 24) g.fillRect(x, y, 2, 2);
  const w = 820;
  const h = (w * H) / W;
  g.save();
  g.translate(190 + w / 2, 60 + h / 2);
  g.rotate(-0.025);
  g.fillStyle = '#000';
  g.fillRect(-w / 2 + 12, -h / 2 + 12, w, h);
  g.drawImage(card, -w / 2, -h / 2, w, h);
  g.restore();
  g.font = '18px "Press Start 2P", monospace';
  g.fillStyle = '#A3F7BF';
  g.fillText('UNPLAYED.WTF', 860, 600);
}

function loadLocal(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** "ROSA'S STORE", "JAMES' STORE" */
export const storeTitle = (name: string) => {
  const n = name.trim().toUpperCase() || 'THEIR';
  return `${n}${/S$/.test(n) ? "'" : "'S"} STORE`;
};

/**
 * The store link's picture (board MemberLinks, option C): the storefront at night, their name on a
 * banner top left, their card tilted bottom right, the address bottom left. The still is the front
 * page's (public/front/storefront-wide.jpg), same origin, so the canvas can still be saved.
 */
export function paintStoreImage(out: HTMLCanvasElement, card: HTMLCanvasElement, front: HTMLImageElement | null, name: string) {
  out.width = CARD_IMAGE.width;
  out.height = CARD_IMAGE.height;
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.fillStyle = '#0d0b1e';
  g.fillRect(0, 0, out.width, out.height);
  if (front) {
    // fill the width; keep the sign and the doors, crop the sky and the lot
    const s = out.width / front.width;
    g.drawImage(front, 0, -80, out.width, front.height * s);
    g.fillStyle = 'rgba(13,11,30,.28)';
    g.fillRect(0, 0, out.width, out.height);
  }
  // the card, tilted, bottom right
  const w = 450;
  const h = (w * H) / W;
  g.imageSmoothingEnabled = true;
  g.save();
  g.translate(920, 440);
  g.rotate(-0.05);
  g.fillStyle = '#000';
  g.fillRect(-w / 2 + 10, -h / 2 + 10, w, h);
  g.drawImage(card, -w / 2, -h / 2, w, h);
  g.restore();
  // the banner, top left, as big as fits
  const title = storeTitle(name);
  let size = 30;
  g.font = `${size}px "Press Start 2P", monospace`;
  while (size > 14 && g.measureText(title).width > 700) g.font = `${--size}px "Press Start 2P", monospace`;
  const tw = g.measureText(title).width;
  g.fillStyle = '#000';
  g.fillRect(46, 46, tw + 48, size + 40);
  g.fillStyle = '#FFD866';
  g.fillRect(40, 40, tw + 48, size + 40);
  g.fillStyle = '#0B0C0B';
  g.textBaseline = 'middle';
  g.fillText(title, 64, 40 + (size + 40) / 2 + 2);
  g.textBaseline = 'alphabetic';
  g.font = '18px "Press Start 2P", monospace';
  g.fillStyle = '#FFD866';
  g.fillText('UNPLAYED.WTF', 40, 600);
}

/** The card drawn at 2x, for either picture. */
async function cardCanvas(snapshot: CardSnapshot): Promise<HTMLCanvasElement> {
  await Promise.all(FONTS.map((f) => document.fonts?.load(f).catch(() => null)));
  const photo = await loadPhoto(snapshot.photoUrl);
  const card = document.createElement('canvas');
  card.width = W * 2;
  card.height = H * 2;
  const cg = card.getContext('2d')!;
  cg.scale(2, 2);
  drawCard(cg, membershipFrom(snapshot, null), 'front', photo);
  return card;
}

const toJpeg = (out: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('could not draw the card image'))), 'image/jpeg', 0.88));

/** The store link's picture for a saved card, as a JPEG. */
export async function drawStoreImage(snapshot: CardSnapshot): Promise<Blob> {
  const [card, front] = await Promise.all([cardCanvas(snapshot), loadLocal(`${import.meta.env.BASE_URL}front/storefront-wide.jpg`)]);
  const out = document.createElement('canvas');
  paintStoreImage(out, card, front, snapshot.name);
  return toJpeg(out);
}

/** The preview picture for a saved card, as a JPEG. */
export async function drawShareImage(snapshot: CardSnapshot): Promise<Blob> {
  await Promise.all(FONTS.map((f) => document.fonts?.load(f).catch(() => null)));
  const photo = await loadPhoto(snapshot.photoUrl);
  const card = document.createElement('canvas');
  card.width = W * 2;
  card.height = H * 2;
  const cg = card.getContext('2d')!;
  cg.scale(2, 2);
  drawCard(cg, membershipFrom(snapshot, null), 'front', photo);
  const out = document.createElement('canvas');
  paintShareImage(out, card);
  return new Promise((resolve, reject) => out.toBlob((b) => (b ? resolve(b) : reject(new Error('could not draw the card image'))), 'image/jpeg', 0.88));
}
