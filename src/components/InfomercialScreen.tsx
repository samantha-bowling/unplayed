import { useEffect, useRef, useState } from 'react';
import { useAudioPlayer } from '@/context/AudioPlayerContext';
import { INFOMERCIAL_PLAYER_URL } from '@/lib/infomercial';

/**
 * The infomercial's screen, on the signed-out front page and in About. It has sound, so it never starts by itself: a
 * still of its title card stands in until someone presses play. Only then does the page contact YouTube (the
 * no-cookie player), which is what the Privacy Policy says; keep the two in step. The tape is 4:3, so the player is too.
 */
export default function InfomercialScreen({ className = '' }: { className?: string }) {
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
    <div className={`relative aspect-[4/3] w-full overflow-hidden border-[3px] border-black bg-black ${className}`}>
      {playing ? (
        <iframe
          ref={player}
          src={INFOMERCIAL_PLAYER_URL}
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
  );
}
