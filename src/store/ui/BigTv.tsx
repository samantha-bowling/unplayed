import { useEffect, useRef, useState } from 'react';
import { createCrtTube, type CrtTube } from '../engine/crtTube';

const WARM_UP = 0.55; // seconds for the picture to open up
const SNOW_MS = 45; // between frames of static

/** Words on the glass, the way a VCR puts them there: a line along the bottom, and a message in the middle. */
export interface OnScreen {
  left?: string;
  right?: string;
  middle?: string;
}

/** The set itself, filling the window: a molded shell, a deep dark bezel, whatever's on the glass, and the buttons. */
export function TvSet({ label, glass, children }: { label: string; glass: React.ReactNode; children: React.ReactNode }) {
  return (
    <div role="dialog" aria-label={label} className="pointer-events-auto fixed inset-0 z-50 grid place-items-center bg-[#050506] p-2 sm:p-3">
      <div className="flex max-h-full w-[min(100%,calc((100dvh-104px)*4/3))] flex-col rounded-[28px] border-[3px] border-black bg-gradient-to-b from-[#4a4850] via-[#34323a] to-[#201f25] p-2.5 shadow-[inset_0_2px_0_#6d6a75,inset_0_-3px_0_#121116] sm:p-3.5">
        <div className="relative aspect-[4/3] w-full overflow-hidden rounded-[34px/44px] bg-[#040405] shadow-[0_0_0_3px_#0a0a0c,0_0_0_5px_#55525d]">{glass}</div>
        <div className="mt-3 flex flex-wrap items-center gap-2 px-1">{children}</div>
      </div>
    </div>
  );
}

/**
 * The store's TV, up close: a set with a curved tube that fills the window, for the infomercial and the trailers.
 * Whoever uses it plays things on `video`; its frames are bent onto the glass (or shown flat without WebGL 2).
 */
export function BigTv({
  label,
  video,
  snow = false,
  onScreen,
  videoProps,
  children,
}: {
  label: string;
  video: React.RefObject<HTMLVideoElement>;
  /** Static instead of the picture: between trailers, or nothing to show. */
  snow?: boolean;
  onScreen?: OnScreen;
  videoProps?: React.VideoHTMLAttributes<HTMLVideoElement>;
  /** The buttons under the glass. */
  children: React.ReactNode;
}) {
  const glass = useRef<HTMLCanvasElement>(null);
  const [flat, setFlat] = useState(false);
  const snowing = useRef(snow);
  const tubeRef = useRef<CrtTube | null>(null);
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    const v = video.current;
    const canvas = glass.current;
    if (!v || !canvas) return;
    const tube = createCrtTube(canvas);
    if (!tube) {
      setFlat(true);
      return;
    }
    tubeRef.current = tube;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let lit = 0; // when there was first something to show
    let flakes = 1;
    const paint = () => tube.draw(v, !lit ? 0 : still ? 1 : Math.min(1, (performance.now() - lit) / 1000 / WARM_UP), snowing.current ? flakes : 0);
    const perFrame = typeof HTMLVideoElement.prototype.requestVideoFrameCallback === 'function';
    // the screen's own pace while the picture opens up or there's static to keep moving; after that, only when the
    // video has a new frame
    let raf = 0;
    let snowed = 0;
    const turn = (now: number) => {
      if (!lit && (snowing.current || v.readyState >= 2)) lit = performance.now();
      const opening = !lit || (!still && performance.now() - lit < WARM_UP * 1000 + 50);
      if (snowing.current && !still && now - snowed > SNOW_MS) {
        flakes = 1 + Math.random() * 99;
        snowed = now;
      }
      if (opening || !snowing.current || snowed === now) paint();
      // a browser that can't say when there's a new frame keeps the screen's pace
      raf = opening || (snowing.current && !still) || !perFrame ? requestAnimationFrame(turn) : 0;
    };
    let next = 0;
    const onFrame = () => {
      next = v.requestVideoFrameCallback(onFrame);
      if (!raf && !snowing.current) paint();
    };
    if (perFrame) next = v.requestVideoFrameCallback(onFrame);
    raf = requestAnimationFrame(turn);
    wake.current = () => {
      paint();
      if (!raf) raf = requestAnimationFrame(turn);
    };
    // a paused picture still has to fit a resized window
    const resized = new ResizeObserver(() => !raf && paint());
    resized.observe(canvas);
    return () => {
      cancelAnimationFrame(raf);
      if (perFrame) v.cancelVideoFrameCallback(next);
      resized.disconnect();
      wake.current = () => {};
      tubeRef.current = null;
      tube.dispose();
      // let go of the file too, or the rest of it keeps downloading
      v.pause();
      v.removeAttribute('src');
      v.load();
    };
  }, [video]);

  const { left = '', right = '', middle = '' } = onScreen ?? {};
  useEffect(() => {
    let on = true;
    const write = () => {
      if (!on) return;
      tubeRef.current?.write(left || right || middle ? { left, right, middle } : null);
      wake.current();
    };
    write();
    // again once the lettering is in, if it wasn't
    if (document.fonts && !document.fonts.check('40px VT323')) void document.fonts.load('40px VT323').then(write, () => {});
    return () => {
      on = false;
    };
  }, [left, right, middle]);
  useEffect(() => {
    snowing.current = snow;
    wake.current();
  }, [snow]);

  return (
    <TvSet
      label={label}
      glass={
        <>
          <canvas ref={glass} aria-hidden="true" className={`absolute inset-0 h-full w-full ${flat ? 'hidden' : ''}`} />
          <video
            ref={video}
            crossOrigin="anonymous"
            playsInline
            preload="auto"
            {...videoProps}
            className={flat ? `absolute inset-0 h-full w-full ${snow ? 'invisible' : ''}` : 'pointer-events-none absolute h-px w-px opacity-0'}
          />
          <p aria-live="polite" className={flat ? 'absolute inset-x-6 bottom-4 m-0 text-center font-vt text-2xl text-white' : 'sr-only'}>
            {[middle, left, right].filter(Boolean).join('. ')}
          </p>
        </>
      }
    >
      {children}
    </TvSet>
  );
}
