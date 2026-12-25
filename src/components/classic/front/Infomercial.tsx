import { useEffect, useRef, useState } from 'react';
import { useAudioPlayer } from '@/context/AudioPlayerContext';

/**
 * The 1997 infomercial, between the storefront and the picker on the signed-out front page. It has sound
 * and the hero is already moving, so it never starts by itself: a still of its title card stands in until
 * someone presses play. Only then does the page contact YouTube (the no-cookie player), which is what the
 * Privacy Policy says; keep the two in step. The tape is 4:3, so the player is too. On computers it sits on the
 * right, to balance the picker's cases on the left below it; on phones it comes first.
 */

const VIDEO_ID = '2dm9TElbozk';
const WATCH_URL = `https://youtu.be/${VIDEO_ID}`;
const PLAYER_URL = `https://www.youtube-nocookie.com/embed/${VIDEO_ID}?autoplay=1&rel=0&playsinline=1`;

export default function Infomercial() {
  const [playing, setPlaying] = useState(false);
  const { pause: pauseMusic } = useAudioPlayer();
  const player = useRef<HTMLIFrameElement>(null);
  // the button that had focus is gone once the player replaces it
  useEffect(() => {
    if (playing) player.current?.focus({ preventScroll: true });
  }, [playing]);

  const play = () => {
    pauseMusic(); // the header's player would talk over it
    setPlaying(true);
  };

  return (
    <section
      aria-labelledby="infomercial-h"
      className="classic-panel flex flex-col gap-4 px-3.5 pb-4 pt-7 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] md:items-center md:gap-10 md:px-8 md:pb-8 md:pt-10"
    >
      <h2 id="infomercial-h" className="classic-tab bg-unplayed-amber text-[10px] md:text-xs">
        AS SEEN ON TV
      </h2>
      <div className="relative aspect-[4/3] w-full md:order-last overflow-hidden border-[3px] border-black bg-black">
        {playing ? (
          <iframe
            ref={player}
            src={PLAYER_URL}
            title="The Unplayed infomercial"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        ) : (
          <button onClick={play} aria-label="Play the Unplayed infomercial, 2 minutes, with sound" className="group absolute inset-0 cursor-pointer">
            <img src="/front/infomercial.jpg" alt="" width={960} height={720} loading="lazy" decoding="async" className="h-full w-full object-cover" />
            <span aria-hidden="true" className="absolute bottom-3 left-3 bg-black px-2.5 py-1 font-vt text-2xl leading-none text-white group-hover:text-unplayed-amber md:bottom-4 md:left-4 md:text-4xl">
              PLAY ▶
            </span>
            <span aria-hidden="true" className="absolute bottom-3 right-3 bg-black px-2.5 py-1 font-vt text-2xl leading-none text-white md:bottom-4 md:right-4 md:text-4xl">
              2:07
            </span>
          </button>
        )}
      </div>
      <div className="flex flex-col gap-2.5 md:gap-4">
        <p className="m-0 font-vt text-[34px] leading-[0.92] text-white [text-shadow:3px_3px_0_#000] md:text-[56px] md:[text-shadow:4px_4px_0_#000]">Has this ever happened to YOU?</p>
        <p className="m-0 text-sm text-[#C9D1C9] md:text-base">A Steam sale. You buy a game, or two. Then you never, ever play them. There's got to be a better way! Welcome to Unplayed.</p>
        <p className="m-0 text-xs text-[#A8B2A8]">
          Has sound. Plays from YouTube, or{' '}
          <a href={WATCH_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
            watch it there ▸
          </a>
        </p>
      </div>
    </section>
  );
}
