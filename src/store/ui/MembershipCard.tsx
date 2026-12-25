import { useEffect, useRef, useState } from 'react';
import type { Membership } from '../lib/membership';
import { sfx } from '../engine/sfx';
import { drawCard, H, SIGNATURE_FONT, W } from './cardArt';

/** A 90s rental-store membership card, drawn on a canvas so the same pixels are the share image. */
export function MembershipCard({ membership, storeUrl = null, onStoreCopied, onClose }: { membership: Membership; /** Your own store's link, while your page is public. */ storeUrl?: string | null; onStoreCopied?: () => void; onClose: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [side, setSide] = useState<'front' | 'back'>('front');
  const [flipping, setFlipping] = useState(false);
  const [copied, setCopied] = useState<'store' | 'page' | null>(null);
  // the Steam avatar: Steam's image servers send Access-Control-Allow-Origin, so it can go on the
  // canvas without stopping Save Image. If it won't load (or would), the card says NO PHOTO ON FILE.
  const [photo, setPhoto] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    setPhoto(null);
    if (!membership.photoUrl) return;
    let live = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => live && setPhoto(img);
    img.src = membership.photoUrl;
    return () => {
      live = false;
    };
  }, [membership.photoUrl]);

  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = canvas.current;
      if (!c || !live) return;
      const g = c.getContext('2d')!;
      g.setTransform(2, 0, 0, 2, 0, 0); // drawn at 2x: crisp on screen and as a download
      drawCard(g, membership, side, photo);
    };
    draw();
    // redraw once the store's fonts are in (a canvas doesn't ask for fonts itself, so the signature's is loaded by name)
    document.fonts?.ready.then(draw);
    document.fonts?.load(`30px ${SIGNATURE_FONT}`).then(draw, () => undefined);
    return () => {
      live = false;
    };
  }, [membership, side, photo]);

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
    try {
      a.href = c.toDataURL('image/png');
    } catch {
      // the photo came from somewhere that doesn't allow it: save the card without it
      const g = c.getContext('2d')!;
      drawCard(g, membership, side, null);
      a.href = c.toDataURL('image/png');
      setPhoto(null);
    }
    a.click();
  };
  const copyLink = async (which: 'store' | 'page', url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(which);
      window.setTimeout(() => setCopied((c) => (c === which ? null : c)), 1500);
      if (which === 'store') onStoreCopied?.();
    } catch {
      /* clipboard blocked: the page link is printed on the back of the card anyway */
    }
  };

  const btnBase = 'border-2 border-black px-2 py-0.5 font-vt text-lg uppercase leading-none text-black shadow-[3px_3px_0_#000] hover:bg-unplayed-amber';
  const btn = `${btnBase} bg-[#f6f3ea]`;
  return (
    <div role="dialog" aria-label="Your membership card" className="pointer-events-auto relative w-[min(92vw,520px)]">
      <canvas
        ref={canvas}
        width={W * 2}
        height={H * 2}
        aria-label={`Unplayed membership card, ${side}. ${membership.dna.archetype}. ${membership.titles} titles${membership.hours === null ? '' : `, ${membership.hours} hours`}.`}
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
        {storeUrl && (
          <button onClick={() => void copyLink('store', storeUrl)} className={`${btnBase} bg-unplayed-mint`}>
            {copied === 'store' ? 'Copied' : 'Copy store link'}
          </button>
        )}
        {membership.profileUrl && (
          <button onClick={() => void copyLink('page', membership.profileUrl!)} className={btn}>
            {copied === 'page' ? 'Copied' : 'Copy page link'}
          </button>
        )}
        <button onClick={onClose} className={btn} aria-label="Put the card away">
          ✕
        </button>
      </div>
      {!membership.profileUrl && <p className="mt-2 text-right font-mono text-[10px] text-white/70">Turn your public page on to put its link on the back.</p>}
    </div>
  );
}
