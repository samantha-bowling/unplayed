import type { Membership } from '../lib/membership';
import { cardTheme } from '@/lib/card-themes';

/**
 * The membership card's drawing (the photo-ID card): one function for every place the card shows,
 * the card view in the store and the saved image, and the classic site's Me and Member file next.
 */
export const W = 640;
export const H = 404; // CR80 card proportions
const INK = '#1b1430';
export const SIGNATURE_FONT = '"Cedarville Cursive"';

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function barcode(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: string) {
  let s = 0;
  for (const ch of seed) s = (s * 31 + ch.charCodeAt(0)) >>> 0;
  let cx = x;
  while (cx < x + w) {
    s = (Math.imul(s, 1103515245) + 12345) >>> 0; // imul: a plain multiply loses the low bits, and the bars came out blank
    const bw = 1 + (s % 3);
    if ((s >> 4) % 2) g.fillRect(cx, y, bw, h);
    cx += bw + 1;
  }
}

/** Fit one line into maxW, shrinking from size (a long Steam name gets smaller, not cut off). */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, maxW: number, size: number, family: string) {
  let s = size;
  g.font = `${s}px ${family}`;
  while (s > size * 0.55 && g.measureText(text).width > maxW) {
    s -= 1;
    g.font = `${s}px ${family}`;
  }
  let t = text;
  while (t.length > 1 && g.measureText(t).width > maxW) t = t.slice(0, -2) + '…';
  g.fillText(t, x, y);
}

/** The ID photo: a white mount, the avatar cropped to fill, a laminate glint. No photo: NO PHOTO ON FILE. */
function drawPhoto(g: CanvasRenderingContext2D, photo: HTMLImageElement | null, x: number, y: number, w: number, h: number, mount = 4) {
  g.save();
  g.fillStyle = 'rgba(0,0,0,0.6)';
  g.fillRect(x + 3, y + 3, w, h);
  g.fillStyle = '#f4f0e2';
  g.fillRect(x, y, w, h);
  const ix = x + mount;
  const iy = y + mount;
  const iw = w - mount * 2;
  const ih = h - mount * 2;
  g.fillStyle = '#2b2545';
  g.fillRect(ix, iy, iw, ih);
  if (photo) {
    // cover: the square avatar fills the portrait frame, cropped at the sides
    const s = Math.max(iw / photo.naturalWidth, ih / photo.naturalHeight);
    const sw = iw / s;
    const sh = ih / s;
    g.save();
    g.beginPath();
    g.rect(ix, iy, iw, ih);
    g.clip();
    g.drawImage(photo, (photo.naturalWidth - sw) / 2, (photo.naturalHeight - sh) / 2, sw, sh, ix, iy, iw, ih);
    g.restore();
  } else if (iw > 60) {
    g.fillStyle = '#c9c3d8';
    g.font = '10px "IBM Plex Mono", monospace';
    g.textAlign = 'center';
    g.fillText('NO PHOTO', ix + iw / 2, iy + ih / 2 - 2);
    g.fillText('ON FILE', ix + iw / 2, iy + ih / 2 + 12);
    g.textAlign = 'left';
  }
  // laminate glint
  const glint = g.createLinearGradient(ix, iy, ix + iw, iy + ih);
  glint.addColorStop(0.3, 'rgba(255,255,255,0)');
  glint.addColorStop(0.42, 'rgba(255,255,255,0.22)');
  glint.addColorStop(0.55, 'rgba(255,255,255,0)');
  g.fillStyle = glint;
  g.fillRect(ix, iy, iw, ih);
  g.restore();
}

/** The silver foil sticker with the dust grade. */
function foil(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, grade: string) {
  g.save();
  g.beginPath();
  g.arc(cx + 2, cy + 2, r, 0, Math.PI * 2);
  g.fillStyle = '#000';
  g.fill();
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  const silver = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  silver.addColorStop(0, '#e9ecf0');
  silver.addColorStop(0.45, '#a9afb8');
  silver.addColorStop(0.6, '#f4f6f8');
  silver.addColorStop(1, '#9ba1aa');
  g.fillStyle = silver;
  g.fill();
  g.clip();
  const shine = g.createLinearGradient(cx - r, cy - r * 0.6, cx + r, cy + r * 0.6);
  shine.addColorStop(0.3, 'rgba(255,255,255,0)');
  shine.addColorStop(0.47, 'rgba(255,255,255,0.65)');
  shine.addColorStop(0.58, 'rgba(200,206,214,0.3)');
  shine.addColorStop(0.72, 'rgba(255,255,255,0)');
  g.fillStyle = shine;
  g.fillRect(cx - r, cy - r, r * 2, r * 2);
  g.restore();
  g.strokeStyle = '#8e939c';
  g.lineWidth = 2;
  g.beginPath();
  g.arc(cx, cy, r - 1, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 1;
  g.fillStyle = '#2a2d33';
  g.textAlign = 'center';
  g.font = 'bold 8px "IBM Plex Mono", monospace';
  g.fillText('DUST GRADE', cx, cy - 14);
  g.font = '52px VT323, monospace';
  g.fillText(grade, cx, cy + 24);
  g.textAlign = 'left';
}

/** The membership card, front or back: the same drawing everywhere the card shows (and the saved image). */
export function drawCard(g: CanvasRenderingContext2D, m: Membership, side: 'front' | 'back', photo: HTMLImageElement | null = null) {
  g.clearRect(0, 0, W, H);
  g.save();
  roundRect(g, 0, 0, W, H, 22);
  g.clip();
  // the member's card theme (HOUSE, the default, is the original mint / pink / amber on ink)
  const t = cardTheme(m.theme);
  g.fillStyle = t.ink;
  g.fillRect(0, 0, W, H);
  // the swoosh: three diagonal bands, very 1994
  t.bands.forEach((c, i) => {
    g.fillStyle = c;
    g.globalAlpha = side === 'front' ? 0.9 : 0.35;
    g.beginPath();
    g.moveTo(W - 250 + i * 46, H);
    g.lineTo(W - 120 + i * 46, H);
    g.lineTo(W + 40 + i * 46, 0);
    g.lineTo(W - 90 + i * 46, 0);
    g.fill();
  });
  g.globalAlpha = 1;
  // speckle, so it reads as plastic
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(255,255,255,${0.02 + ((i * 37) % 5) * 0.01})`;
    g.fillRect((i * 97) % W, (i * 53) % H, 2, 2);
  }

  if (side === 'front') {
    g.fillStyle = t.title;
    g.font = '52px VT323, monospace';
    g.fillText('UNPLAYED', 30, 60);
    g.fillStyle = '#f6f3ea';
    g.font = '12px "IBM Plex Mono", monospace';
    g.fillText('VIDEO · GAMES · NO LATE FEES', 32, 80);
    // MEMBER chip
    g.fillStyle = t.chip;
    roundRect(g, W - 150, 26, 120, 30, 6);
    g.fill();
    g.fillStyle = INK;
    g.font = '24px VT323, monospace';
    g.fillText('MEMBER', W - 128, 49);
    // the photo, in a white mount
    drawPhoto(g, photo, 30, 100, 112, 140);
    // beside it: the name first, the archetype under it
    g.fillStyle = '#9a93ad';
    g.font = 'bold 9px "IBM Plex Mono", monospace';
    g.fillText('NAME', 162, 112);
    g.fillStyle = '#ffffff';
    fitText(g, m.name.toUpperCase(), 160, 150, 300, 42, 'VT323, monospace');
    g.fillStyle = t.title;
    fitText(g, m.dna.archetype.toUpperCase(), 162, 176, 280, 24, 'VT323, monospace');
    g.fillStyle = '#c9c3d8';
    fitText(g, m.dna.archetypeDescription, 162, 196, 290, 11, '"IBM Plex Mono", monospace');
    g.fillText([m.since ? `SINCE ${m.since}` : null, `${m.titles} TITLES`, m.hours === null ? null : `${m.hours.toLocaleString()} HRS`].filter(Boolean).join(' · '), 162, 226);
    // six DNA bars, three columns
    m.dna.dimensions.forEach((d, i) => {
      const x = 32 + (i % 3) * 142;
      const y = 266 + Math.floor(i / 3) * 30;
      g.fillStyle = '#c9c3d8';
      g.font = '11px "IBM Plex Mono", monospace';
      g.fillText(d.label.toUpperCase().replace(' HUNTER', '').replace(' GAMER', ''), x, y);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(x, y + 5, 120, 7);
      g.fillStyle = t.bands[i % 3];
      g.fillRect(x, y + 5, (120 * d.score) / 100, 7);
    });
    // the member number, embossed
    g.fillStyle = '#9a93ad';
    g.font = 'bold 9px "IBM Plex Mono", monospace';
    g.fillText('MEMBER NO.', 32, H - 52);
    g.font = '22px "IBM Plex Mono", monospace';
    g.fillStyle = 'rgba(0,0,0,0.55)';
    g.fillText(m.number, 33.5, H - 24.5);
    g.fillStyle = '#e9e4f4';
    g.fillText(m.number, 32, H - 26);
    // the silver foil sticker: the dust grade
    foil(g, W - 79, H - 73, 43, m.grade.grade);
  } else {
    g.fillStyle = '#0b0910';
    g.fillRect(0, 30, W, 54); // magnetic stripe
    // signature strip
    g.fillStyle = '#f4f0e2';
    g.fillRect(30, 108, 380, 46);
    g.strokeStyle = 'rgba(29,79,154,0.18)';
    for (let x = 30; x < 410; x += 8) {
      g.beginPath();
      g.moveTo(x, 108);
      g.lineTo(x + 20, 154);
      g.stroke();
    }
    g.fillStyle = '#1d3f8a';
    // signed in ballpoint (Cedarville Cursive, loaded with the page's fonts; the card view waits for it)
    fitText(g, m.name, 44, 142, 352, 30, `${SIGNATURE_FONT}, "Segoe Script", "Brush Script MT", cursive`);
    g.fillStyle = '#c9c3d8';
    g.font = '11px "IBM Plex Mono", monospace';
    g.fillText('AUTHORIZED SIGNATURE', 30, 170);
    // the photo again, stamp-sized, the way old IDs repeat it
    drawPhoto(g, photo, 430, 104, 44, 54, 3);
    g.fillStyle = '#f6f3ea';
    g.font = '13px "IBM Plex Mono", monospace';
    const lines = [
      m.tagline ? `"${m.tagline}"` : '',
      m.hours === null ? `${m.titles} TITLES` : `${m.titles} TITLES  ·  ${m.hours.toLocaleString()} HOURS PLAYED`,
      [m.topGenre ? `FAVORITE AISLE: ${m.topGenre.toUpperCase()}` : null, 'LATE FEES OWED: $0.00'].filter(Boolean).join('  ·  '),
      m.dna.surprisingStat,
    ].filter(Boolean);
    lines.slice(0, 4).forEach((l, i) => g.fillText(l.length > 64 ? l.slice(0, 63) + '…' : l, 30, 198 + i * 22));
    g.fillStyle = '#9a93ad';
    g.font = '10px "IBM Plex Mono", monospace';
    g.fillText('This card is the property of Unplayed Video & Games.', 30, H - 92);
    g.fillText('If found, please play something.', 30, H - 78);
    if (m.profileUrl) {
      g.fillStyle = t.title;
      // shrinks to stay clear of the barcode (W - 230): a /u/<id> link is long
      fitText(g, m.profileUrl.replace(/^https?:\/\//, ''), 30, H - 48, W - 280, 12, '"IBM Plex Mono", monospace');
    }
    g.fillStyle = '#f4f0e2';
    g.fillRect(W - 230, H - 82, 200, 56);
    g.fillStyle = '#111';
    barcode(g, W - 220, H - 76, 180, 34, m.number);
    g.font = '10px "IBM Plex Mono", monospace';
    g.fillText(m.number, W - 196, H - 32);
  }
  g.restore();
  // a hairline edge
  g.strokeStyle = 'rgba(255,255,255,0.25)';
  roundRect(g, 0.5, 0.5, W - 1, H - 1, 22);
  g.stroke();
}

