import { useCallback, useEffect, useRef, useState } from 'react';
import { CHANNEL_URL, turnOnChannel, type Channel } from '@/lib/unplayed-tv';
import { TvCase } from './TvCase';
import { paperPrimary, paperSecondary } from './buttons';

/**
 * Unplayed TV: our YouTube channel, newest first. It's YouTube's own player, so plays there are plays on YouTube and new
 * videos turn up by themselves; the cost is that its picture can't be bent, and nothing may cover it. So it
 * plays flat on the same set the infomercial and the trailers are bent onto.
 */
export function ChannelPlayer({
  startMuted,
  onTrailers,
  onInfomercial,
  onClose,
}: {
  startMuted: boolean;
  /** Over to the trailers; left out when there are none. */
  onTrailers?: () => void;
  onInfomercial: () => void;
  onClose: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const channel = useRef<Channel | null>(null);
  const [at, setAt] = useState<[number, number] | null>(null);
  const [lost, setLost] = useState(false);
  const [turns, setTurns] = useState(0); // the knob, which clicks round with every flip

  useEffect(() => {
    if (!host.current) return;
    nextButton.current?.focus({ preventScroll: true });
    const c = turnOnChannel(host.current, { muted: startMuted, onVideo: (n, of) => setAt((was) => (was?.[0] === n && was[1] === of ? was : [n, of])), onFail: () => setLost(true) });
    channel.current = c;
    return () => {
      channel.current = null;
      c.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, as the set comes on
  }, []);
  useEffect(() => {
    if (lost) channel.current?.dispose();
  }, [lost]);
  const flip = useCallback((dir: 1 | -1) => {
    channel.current?.flip(dir);
    setTurns((t) => t + dir);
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

  return (
    <TvCase
      label="Unplayed TV"
      channel={lost ? null : at?.[0]}
      clicks={turns}
      onKnob={lost ? undefined : () => flip(1)}
      glass={
        <>
          {/* in a little from the glass's round corners, so none of the player is cut off */}
          <div ref={host} className="absolute inset-[1%]" />
          {lost && (
            <p role="status" className="absolute inset-0 m-0 grid place-items-center text-center font-vt text-4xl text-white">
              NO SIGNAL FROM YOUTUBE
            </p>
          )}
        </>
      }
    >
      <button className={paperSecondary} aria-label="Previous video" disabled={lost} onClick={() => flip(-1)}>
        ◀
      </button>
      <button ref={nextButton} className={paperPrimary} aria-label="Next video" disabled={lost} onClick={() => flip(1)}>
        ▶
      </button>
      {onTrailers && (
        <button className={paperSecondary} onClick={onTrailers}>
          Trailers
        </button>
      )}
      <button className={paperSecondary} onClick={onInfomercial}>
        Infomercial
      </button>
      <button className={paperSecondary} onClick={onClose}>
        Turn it off
      </button>
      {at && (
        <span className="font-vt text-2xl leading-none text-unplayed-amber">
          {at[0]} OF {at[1]}
        </span>
      )}
      <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" className="ml-auto font-mono text-xs font-bold text-unplayed-mint hover:text-unplayed-amber">
        Our YouTube channel ▸
      </a>
    </TvCase>
  );
}
