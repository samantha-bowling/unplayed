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
