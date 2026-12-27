import { useCallback, useEffect, useRef, useState } from 'react';
import type { StoreItem } from '../data/inventory';
import { createTrailerPlayer, trailerCount, trailersFor, type TrailerPlayer as Player } from '../engine/trailers';
import { BigTv } from './BigTv';
import { turnKnob } from './tvKnob';
import { paperPrimary, paperSecondary } from './buttons';

type State = 'finding' | 'playing' | 'paused' | 'none' | 'lost';
const SKIPS = 25; // games without a trailer to pass over before saying so

/**
 * Steam trailers on the big TV, with sound: your unopened games that have one, oldest first. Flip back and forth (← and
 * → too), or go find the one on screen on its shelf. When one ends the next comes on.
 */
export function TrailerPlayer({
  now,
  onFlip,
  onFind,
  onInfomercial,
  onChannel,
  onClose,
  startMuted,
}: {
  /** The game the TV is on. */
  now: () => StoreItem | null;
  onFlip: (dir: 1 | -1) => void;
  onFind: (item: StoreItem) => void;
  /** Put the infomercial on instead. */
  onInfomercial: () => void;
  /** Or our YouTube channel. */
  onChannel: () => void;
  onClose: () => void;
  /** The store's sound is off: so is this, until they turn it on. */
  startMuted: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const player = useRef<Player | null>(null);
  const [item, setItem] = useState<StoreItem | null>(() => now());
  const [state, setState] = useState<State>('finding');
  const [muted, setMuted] = useState(startMuted);
  const turn = useRef(0);

  /** Put on whatever the TV is on now, passing over games Steam has no trailer for. */
  const show = useCallback(
    async (dir: 1 | -1) => {
      const mine = ++turn.current;
      const gone = () => turn.current !== mine || !player.current; // flipped past, or turned off
      player.current?.stop();
      setState('finding');
      for (let skipped = 0; skipped <= SKIPS; skipped++) {
        const it = now();
        setItem(it);
        if (!it) break;
        const n = await trailerCount(it.appId);
        if (gone()) return;
        if (n === null) return setState('lost');
        if (n > 0) {
          const [first] = await trailersFor(it.appId);
          if (gone()) return;
          const ok = !!first && (await player.current!.play(first.hls));
          if (gone()) return;
          return setState(ok ? 'playing' : 'lost');
        }
        if (skipped < SKIPS) onFlip(dir);
      }
      setState('none');
    },
    [now, onFlip],
  );
  const go = useCallback(
    (dir: 1 | -1) => {
      onFlip(dir);
      void show(dir);
    },
    [onFlip, show],
  );
  const flip = useCallback(
    (dir: 1 | -1) => {
      turnKnob(dir);
      go(dir);
    },
    [go],
  );

  useEffect(() => {
    const v = video.current;
    if (!v) return;
    v.volume = 0.7; // trailers are mixed loud
    v.muted = startMuted;
    const p = createTrailerPlayer({ on: v, lines: 720 });
    player.current = p;
    nextButton.current?.focus({ preventScroll: true });
    void show(1);
    return () => {
      p.dispose();
      player.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the set comes on
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) flip(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [flip]);

  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) v.play().catch(() => setState('paused'));
    else v.pause();
  };
  const on = state === 'playing' || state === 'paused';

  return (
    <BigTv
      label="Game trailers"
      channel={4}
      onKnob={() => flip(1)}
      video={video}
      snow={!on}
      onScreen={{
        left: item?.title,
        right: item && !item.played ? (item.releaseDate ? `Sealed since ${item.releaseDate.slice(0, 4)}` : 'Still sealed') : undefined,
        middle: state === 'none' ? 'No trailers on these shelves' : state === 'lost' ? 'No signal from Steam' : undefined,
      }}
      videoProps={{
        // only once it's on: loading the next one pauses and plays too
        onPlay: () => setState((s) => (s === 'paused' ? 'playing' : s)),
        onPause: (e) => {
          if (!e.currentTarget.ended) setState((s) => (s === 'playing' ? 'paused' : s));
        },
        onEnded: () => go(1), // by itself: nobody touched the knob
        onVolumeChange: (e) => setMuted(e.currentTarget.muted),
      }}
    >
      <button className={paperSecondary} aria-label="Previous trailer" onClick={() => flip(-1)}>
        ◀
      </button>
      <button ref={nextButton} className={paperSecondary} aria-label="Next trailer" onClick={() => flip(1)}>
        ▶
      </button>
      <button className={paperPrimary} disabled={!item} onClick={() => item && onFind(item)}>
        Find it on the shelf
      </button>
      <button className={`min-w-[5rem] ${paperSecondary}`} disabled={!on} onClick={toggle}>
        {state === 'paused' ? 'Play' : 'Pause'}
      </button>
      {muted && (
        <button
          className={paperSecondary}
          onClick={() => {
            if (video.current) video.current.muted = false;
          }}
        >
          Sound on
        </button>
      )}
      <button className={paperSecondary} onClick={onInfomercial}>
        Infomercial
      </button>
      <button className={paperSecondary} onClick={onChannel}>
        Unplayed TV
      </button>
      <button className={paperSecondary} onClick={onClose}>
        Turn it off
      </button>
    </BigTv>
  );
}
