import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { H, W } from '@/store/ui/cardArt';
import { isDesktop } from '@/store';

/**
 * The temporary card (board V2FirstVisit, nudge 1): before your first store visit, the Member file, Me and
 * your public page show only your name and member number, stamped TEMPORARY CARD. No type, no labels:
 * SAM prints the real one at the counter, and that's where you find out what you are (Sam, 2026-12-07).
 */

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function drawTempCard(g: CanvasRenderingContext2D, name: string, number: string) {
  g.clearRect(0, 0, W, H);
  g.save();
  roundRect(g, 0, 0, W, H, 22);
  g.clip();
  g.fillStyle = '#1B1430';
  g.fillRect(0, 0, W, H);
  // the stripes, same 1994 swoosh as the real card
  ['#A3F7BF', '#EF5DFF', '#FFD866'].forEach((c, i) => {
    g.fillStyle = c;
    g.globalAlpha = 0.9;
    g.beginPath();
    g.moveTo(W - 250 + i * 46, H);
    g.lineTo(W - 120 + i * 46, H);
    g.lineTo(W + 40 + i * 46, 0);
    g.lineTo(W - 90 + i * 46, 0);
    g.fill();
  });
  g.globalAlpha = 1;
  g.fillStyle = '#A3F7BF';
  g.font = '52px VT323, monospace';
  g.fillText('UNPLAYED', 30, 60);
  g.fillStyle = '#C9D1C9';
  g.font = '12px "IBM Plex Mono", monospace';
  g.fillText('VIDEO · GAMES · NO LATE FEES', 32, 80);
  g.fillStyle = '#FFD866';
  roundRect(g, W - 300, 26, 120, 30, 6);
  g.fill();
  g.fillStyle = '#0B0C0B';
  g.font = '24px VT323, monospace';
  g.fillText('MEMBER', W - 278, 49);
  // name and number, bottom left
  g.fillStyle = '#F6F3EA';
  let size = 40;
  g.font = `${size}px VT323, monospace`;
  while (g.measureText(name.toUpperCase()).width > 400 && size > 22) g.font = `${--size}px VT323, monospace`;
  g.fillText(name.toUpperCase(), 30, H - 56);
  g.fillStyle = '#C9D1C9';
  g.font = '18px "IBM Plex Mono", monospace';
  g.fillText(number, 30, H - 28);
  // the stamp
  g.translate(W / 2, H * 0.5);
  g.rotate((-12 * Math.PI) / 180);
  g.font = '26px "Press Start 2P", monospace';
  const tw = g.measureText('TEMPORARY CARD').width;
  g.fillStyle = 'rgba(27,20,48,0.6)';
  g.fillRect(-tw / 2 - 20, -30, tw + 40, 56);
  g.strokeStyle = '#FF3C38';
  g.lineWidth = 7;
  g.strokeRect(-tw / 2 - 20, -30, tw + 40, 56);
  g.fillStyle = '#FF3C38';
  g.textAlign = 'center';
  g.fillText('TEMPORARY CARD', 0, 11);
  g.restore();
}

export default function TempCard({ name, number, visitor = false }: { name: string; number: string; visitor?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const navigate = useNavigate();
  const desktop = isDesktop();

  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = canvas.current;
      if (!c || !live) return;
      const g = c.getContext('2d')!;
      g.setTransform(2, 0, 0, 2, 0, 0);
      drawTempCard(g, name, number);
    };
    draw();
    document.fonts?.ready.then(draw);
    document.fonts?.load('26px "Press Start 2P"').then(draw, () => undefined);
    return () => {
      live = false;
    };
  }, [name, number]);

  const save = () => {
    const c = canvas.current;
    if (!c) return;
    const a = document.createElement('a');
    a.download = 'unplayed-temporary-card.png';
    a.href = c.toDataURL('image/png');
    a.click();
  };

  return (
    <>
      <canvas
        ref={canvas}
        width={W * 2}
        height={H * 2}
        aria-label={`${visitor ? `${name}'s` : 'Your'} temporary Unplayed membership card: ${name}, member number ${number}. The real one is printed at the store counter.`}
        className="block w-full rounded-[19px] border-[3px] border-black shadow-[6px_6px_0_#000]"
      />
      {visitor ? (
        <p className="m-0 text-[13px] text-[#A8B2A8]">A temporary card. The laminated one is waiting at the store counter.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 border-2 border-dashed border-[#2E352F] bg-[#0B0C0B] px-3.5 py-3">
            <span className="text-sm font-bold">Your laminated one is at the counter.</span>
            {desktop ? (
              <button onClick={() => navigate('/store')} className="classic-btn min-h-[44px] bg-unplayed-pink px-3.5 text-sm">
                WALK IN ▸
              </button>
            ) : (
              <span className="text-[13px] font-bold text-unplayed-mint">On a computer: unplayed.wtf</span>
            )}
          </div>
          <div>
            <button onClick={save} className="inline-flex min-h-[34px] items-center whitespace-nowrap border-[3px] border-[#2E352F] px-2.5 text-xs font-bold text-[#C9D1C9] hover:text-unplayed-amber">
              SAVE IMAGE
            </button>
          </div>
        </>
      )}
    </>
  );
}
