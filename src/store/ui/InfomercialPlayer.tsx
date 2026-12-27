import { useEffect, useRef, useState } from 'react';
import { INFOMERCIAL_WATCH_URL } from '@/lib/infomercial';
import { assetUrl } from '../engine/assets';
import { BigTv } from './BigTv';
import { paperPrimary, paperSecondary } from './buttons';

const TAPE_URL = `${import.meta.env.BASE_URL}video/infomercial.mp4`;

/**
 * The whole infomercial, with sound, on the big TV: what you get for clicking the TV at the back of the store while the
 * tape's on. It's the store's own copy (nothing from YouTube), so its frames can be bent onto the glass.
 */
export function InfomercialPlayer({
  onTrailers,
  onChannel,
  onClose,
}: {
  /** Over to the trailers; left out when there are none. */
  onTrailers?: () => void;
  /** Over to our YouTube channel. */
  onChannel: () => void;
  onClose: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const playButton = useRef<HTMLButtonElement>(null);
  const [state, setState] = useState<'playing' | 'paused' | 'ended' | 'failed'>('playing');

  useEffect(() => {
    playButton.current?.focus({ preventScroll: true });
    // the click that opened this is the browser's permission for sound; if it disagrees, Play is right there
    video.current?.play().catch(() => setState((s) => (s === 'playing' ? 'paused' : s)));
  }, []);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused || v.ended) v.play().catch(() => setState('paused'));
    else v.pause();
  };

  return (
    <BigTv
      label="The Unplayed infomercial"
      channel={3}
      onKnob={onTrailers ?? onChannel}
      video={video}
      snow={state === 'failed'}
      onScreen={state === 'failed' ? { middle: "The tape's jammed. It's on YouTube too." } : undefined}
      videoProps={{
        src: assetUrl(TAPE_URL),
        onPlay: () => setState('playing'),
        onPause: (e) => setState(e.currentTarget.ended ? 'ended' : 'paused'),
        onEnded: () => setState('ended'),
        onError: () => setState('failed'),
      }}
    >
      <button ref={playButton} className={`min-w-[6.5rem] ${paperPrimary}`} onClick={toggle} disabled={state === 'failed'}>
        {state === 'playing' ? 'Pause' : state === 'ended' ? 'Play again' : 'Play'}
      </button>
      <button className={paperSecondary} onClick={onClose}>
        Turn it off
      </button>
      {onTrailers && (
        <button className={paperSecondary} onClick={onTrailers}>
          Flip through trailers
        </button>
      )}
      <button className={paperSecondary} onClick={onChannel}>
        Unplayed TV
      </button>
      <a href={INFOMERCIAL_WATCH_URL} target="_blank" rel="noopener noreferrer" onClick={() => video.current?.pause()} className="ml-auto font-mono text-xs font-bold text-unplayed-mint hover:text-unplayed-amber">
        Watch on YouTube ▸
      </a>
    </BigTv>
  );
}
