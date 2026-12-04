import { useEffect, useRef, useState } from 'react';
import type { Membership } from '../lib/membership';
import { sfx } from '../engine/sfx';

/** A 90s rental-store membership card, drawn on a canvas so the same pixels are the share image. */
const W = 640;
const H = 404; // CR80 card proportions
const MINT = '#a3f7bf';
const PINK = '#ef5dff';
const AMBER = '#ffd866';
const INK = '#1b1430';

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
    s = (s * 1103515245 + 12345) >>> 0;
    const bw = 1 + (s % 3);
    if ((s >> 4) % 2) g.fillRect(cx, y, bw, h);
    cx += bw + 1;
  }
}

function drawCard(g: CanvasRenderingContext2D, m: Membership, side: 'front' | 'back') {
  g.clearRect(0, 0, W, H);
  g.save();
  roundRect(g, 0, 0, W, H, 22);
  g.clip();
  g.fillStyle = INK;
  g.fillRect(0, 0, W, H);
  // the swoosh: three diagonal bands, very 1994
  [MINT, PINK, AMBER].forEach((c, i) => {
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
    g.fillStyle = MINT;
    g.font = '52px VT323, monospace';
    g.fillText('UNPLAYED', 30, 60);
    g.fillStyle = '#f6f3ea';
    g.font = '12px "IBM Plex Mono", monospace';
    g.fillText('VIDEO · GAMES · NO LATE FEES', 32, 80);
    // MEMBER chip
    g.fillStyle = AMBER;
    roundRect(g, W - 150, 26, 120, 30, 6);
    g.fill();
    g.fillStyle = INK;
    g.font = '24px VT323, monospace';
    g.fillText('MEMBER', W - 128, 49);
    // the archetype, from Library DNA
    g.fillStyle = '#ffffff';
    g.font = '40px VT323, monospace';
    g.fillText(m.dna.archetype.toUpperCase(), 30, 132);
    g.fillStyle = '#c9c3d8';
    g.font = '13px "IBM Plex Mono", monospace';
    g.fillText(m.dna.archetypeDescription, 32, 154);
    // six DNA bars, two columns
    m.dna.dimensions.forEach((d, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 32 + col * 230;
      const y = 186 + row * 30;
      g.fillStyle = '#c9c3d8';
      g.font = '12px "IBM Plex Mono", monospace';
      g.fillText(d.label.toUpperCase(), x, y);
      g.fillStyle = 'rgba(255,255,255,0.12)';
      g.fillRect(x, y + 6, 190, 8);
      g.fillStyle = [MINT, PINK, AMBER][i % 3];
      g.fillRect(x, y + 6, (190 * d.score) / 100, 8);
    });
    // embossed name and number
    const emboss = (text: string, x: number, y: number, font: string) => {
      g.font = font;
      g.fillStyle = 'rgba(0,0,0,0.55)';
      g.fillText(text, x + 1.5, y + 1.5);
      g.fillStyle = '#e9e4f4';
      g.fillText(text, x, y);
    };
    emboss(m.name.toUpperCase().slice(0, 22), 30, H - 58, '34px VT323, monospace');
    emboss(m.number, 32, H - 30, '18px "IBM Plex Mono", monospace');
    g.fillStyle = '#c9c3d8';
    g.font = '11px "IBM Plex Mono", monospace';
    g.fillText([m.since ? `MEMBER SINCE ${m.since}` : null, `DUST GRADE ${m.grade.grade}`].filter(Boolean).join('  ·  '), 230, H - 33);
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
    g.font = 'italic 28px "Brush Script MT", "Segoe Script", cursive';
    g.fillText(m.name.slice(0, 24), 44, 142);
    g.fillStyle = '#c9c3d8';
    g.font = '11px "IBM Plex Mono", monospace';
    g.fillText('AUTHORIZED SIGNATURE', 30, 170);
    g.fillStyle = '#f6f3ea';
    g.font = '13px "IBM Plex Mono", monospace';
    const lines = [
      `${m.titles} TITLES  ·  ${m.hours.toLocaleString()} HOURS PLAYED`,
      m.topGenre ? `FAVORITE AISLE: ${m.topGenre.toUpperCase()}` : '',
      m.dna.surprisingStat,
    ].filter(Boolean);
    lines.forEach((l, i) => g.fillText(l.length > 64 ? l.slice(0, 63) + '…' : l, 30, 202 + i * 22));
    g.fillStyle = '#9a93ad';
    g.font = '10px "IBM Plex Mono", monospace';
    g.fillText('This card is the property of Unplayed Video. If found, please play something.', 30, H - 70);
    if (m.profileUrl) {
      g.fillStyle = MINT;
      g.font = '12px "IBM Plex Mono", monospace';
      g.fillText(m.profileUrl.replace(/^https?:\/\//, ''), 30, H - 48);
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

export function MembershipCard({ membership, onClose }: { membership: Membership; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [flipping, setFlipping] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = canvas.current;
      if (!c || !live) return;
      const g = c.getContext('2d')!;
      g.setTransform(2, 0, 0, 2, 0, 0); // drawn at 2x: crisp on screen and as a download
      drawCard(g, membership, side);
    };
    draw();
    // redraw once the store's fonts are in
    document.fonts?.ready.then(draw);
    return () => {
      live = false;
    };
  }, [membership, side]);

  const flip = () => {
    sfx.blip();
    setFlipping(true);
    window.setTimeout(() => {
      setSide((s) => (s === 'front' ? 'back' : 'front'));
      setFlipping(false);
    }, 160);
  };
  const download = () => {
    const c = canvas.current;
    if (!c) return;
    const a = document.createElement('a');
    a.download = `unplayed-membership-${side}.png`;
    a.href = c.toDataURL('image/png');
    a.click();
  };
  const copyLink = async () => {
    if (!membership.profileUrl) return;
    try {
      await navigator.clipboard.writeText(membership.profileUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked: the link is printed on the back of the card anyway */
    }
  };

  const btn = 'border-2 border-black bg-[#f6f3ea] px-2 py-0.5 font-vt text-lg uppercase leading-none text-black shadow-[3px_3px_0_#000] hover:bg-unplayed-amber';
  return (
    <div role="dialog" aria-label="Your membership card" className="pointer-events-auto relative w-[min(92vw,520px)]">
      <canvas
        ref={canvas}
        width={W * 2}
        height={H * 2}
        aria-label={`Unplayed membership card, ${side}. ${membership.dna.archetype}. ${membership.titles} titles, ${membership.hours} hours.`}
        className="block w-full rounded-[22px] shadow-[8px_8px_0_#000] transition-transform duration-150"
        style={{ transform: `perspective(900px) rotateY(${flipping ? 90 : 0}deg) rotateZ(-1.5deg)` }}
        onClick={flip}
      />
      <div className="mt-3 flex flex-wrap justify-end gap-2">
        <button onClick={flip} className={btn}>
          Flip
        </button>
        <button onClick={download} className={btn}>
          Save image
        </button>
        {membership.profileUrl && (
          <button onClick={copyLink} className={btn}>
            {copied ? 'Copied' : 'Copy profile link'}
          </button>
        )}
        <button onClick={onClose} className={btn} aria-label="Put the card away">
          ✕
        </button>
      </div>
      {!membership.profileUrl && <p className="mt-2 text-right font-mono text-[10px] text-white/70">Make your profile public to put a link on the back.</p>}
    </div>
  );
}
