import { startTransition, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { usePhone } from '@/hooks/use-phone';
import { isDesktop, isStoreEnabled, preloadStore } from '@/store';
import wideStill from '@/assets/front/storefront-wide.webp';
import wideMp4 from '@/assets/front/storefront-wide.mp4';
import wideWebm from '@/assets/front/storefront-wide.webm';
import tallStill from '@/assets/front/storefront-tall.webp';
import tallMp4 from '@/assets/front/storefront-tall.mp4';
import tallWebm from '@/assets/front/storefront-tall.webm';

/**
 * The signed-out front page's hero (board SignedOutHero, option D): the storefront at night, with the
 * headline and JOIN on the parking lot. It's an 8-second loop recorded from the store itself (demo stock,
 * so no member's library), not the 3D store: phones get a framing pulled back so the whole sign fits,
 * computers the wide one. Reduced motion gets the still; the loop pauses once it's scrolled away.
 * LOOK AROUND (desktop, store on) walks straight in with sample stock: /store?in=1 skips the storefront.
 * index.html holds a copy of the still and these words, on screen before any of this code arrives (#front-shell):
 * change both together (front-shell.test.tsx checks).
 * To re-record after the storefront changes: docs/storefront-loop.md.
 */

const MEDIA = {
  wide: { still: wideStill, mp4: wideMp4, webm: wideWebm },
  tall: { still: tallStill, mp4: tallMp4, webm: tallWebm },
};

const REDUCE = '(prefers-reduced-motion: reduce)';
function useReducedMotion(): boolean {
  const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(REDUCE).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const mql = window.matchMedia(REDUCE);
    const on = () => setReduce(mql.matches);
    mql.addEventListener('change', on);
    return () => mql.removeEventListener('change', on);
  }, []);
  return reduce;
}

const PICTURE = 'block aspect-[720/714] w-full object-cover md:aspect-auto md:h-full md:object-[50%_70%]';
const SHADOW = '[text-shadow:2px_2px_0_#000]';

export default function StorefrontHero() {
  const navigate = useNavigate();
  const phone = usePhone();
  const still = useReducedMotion();
  const media = phone ? MEDIA.tall : MEDIA.wide;
  const video = useRef<HTMLVideoElement>(null);
  const walkIn = isStoreEnabled() && isDesktop();
  const storeLater = isStoreEnabled() && phone;
  const [opening, setOpening] = useState(false);

  // Both are transitions: the click shows on screen right away, and the next page is built after it.
  const join = () => startTransition(() => navigate('/auth'));
  const lookAround = () => {
    setOpening(true); // this page stays up until the store's code (a big download) is here
    startTransition(() => navigate('/store?in=1'));
  };

  // only play while it's on screen
  useEffect(() => {
    const v = video.current;
    if (!v || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.isIntersecting) v.play().catch(() => {});
        else v.pause();
      },
      { threshold: 0.05 },
    );
    io.observe(v);
    return () => io.disconnect();
  }, [media.mp4, still]);

  return (
    <section aria-labelledby="front-h" className="relative isolate overflow-hidden bg-[#0B0C0B]">
      <p className="sr-only">The Unplayed storefront at night: a neon sign over a 90s game rental store, an empty parking lot in front.</p>
      <div className="relative md:absolute md:inset-0">
        {/* the still stays under the loop, so there's no gap while the loop loads */}
        <img src={media.still} alt="" decoding="sync" className={PICTURE} />
        {!still && (
          <video
            key={media.mp4}
            ref={video}
            autoPlay
            muted
            loop
            playsInline
            preload="auto"
            aria-hidden="true"
            className={`${PICTURE} absolute inset-0`}
          >
            {/* H.264 first (smaller, plays nearly everywhere); WebM for browsers built without it */}
            <source src={media.mp4} type="video/mp4" />
            <source src={media.webm} type="video/webm" />
          </video>
        )}
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/3 [background:linear-gradient(to_bottom,rgba(11,12,11,0),rgba(11,12,11,.7)_55%,#0B0C0B_94%)] md:h-[52%]" />
      </div>

      <div className="relative -mt-16 px-4 pb-2 md:mt-0 md:flex md:h-[min(100svh,68vw)] md:min-h-[620px] md:items-end md:px-8 md:pb-14">
        <div className="mx-auto flex w-full max-w-[1240px] flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-10">
          <div className="flex flex-col gap-4">
            <h1 id="front-h" className="m-0 font-vt text-[44px] font-normal leading-[0.92] text-white [text-shadow:3px_3px_0_#000] md:text-[72px] md:[text-shadow:4px_4px_0_#000]">
              Your PC games are gathering dust.
            </h1>
            <p className={`m-0 max-w-[60ch] text-[#C9D1C9] md:max-w-[74ch] md:text-lg md:text-[#D7F5E2] ${SHADOW}`}>
              We count the Steam games you own and haven't played yet, how old they are, and what they're worth at today's prices. Then we pick one for tonight.
            </p>
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:gap-4">
              <button onClick={join} className="classic-btn justify-center bg-unplayed-pink">
                JOIN · IT'S FREE
              </button>
              {walkIn && (
                <button onClick={lookAround} onPointerEnter={preloadStore} onFocus={preloadStore} aria-busy={opening} className="classic-btn justify-center bg-unplayed-mint">
                  {opening ? 'OPENING UP…' : '▶ LOOK AROUND'}
                </button>
              )}
            </div>
            <p className={`m-0 text-center text-xs text-[#A8B2A8] md:text-left ${SHADOW}`}>
              Sign in with Discord or Twitch, then link Steam.{walkIn && ' Or look around the store first, with sample stock.'}
            </p>
            {storeLater && (
              <p className="m-0 text-center text-xs text-[#A8B2A8]">
                The store opens on a computer: <b className="text-unplayed-mint">unplayed.wtf</b>
              </p>
            )}
          </div>
          <a
            href="#more"
            className={`hidden flex-none flex-col items-center gap-1 font-pixel text-[10px] leading-none text-[#A8B2A8] hover:text-unplayed-amber md:flex ${SHADOW}`}
          >
            MORE
            <span aria-hidden="true">▼</span>
          </a>
        </div>
      </div>
    </section>
  );
}
