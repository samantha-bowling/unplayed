import { useEffect, useRef, useState } from 'react';
import { CHANNEL_URL, turnOnChannel, type Channel } from '@/lib/unplayed-tv';
import { TvSet } from './BigTv';
import { paperPrimary, paperSecondary } from './buttons';

/**
 * Unplayed TV on the big set: our YouTube channel, newest first. It's YouTube's own player, so plays there are plays on
 * YouTube and new videos turn up by themselves; the cost is that its picture can't be bent, and nothing may cover it,
 * so it sits flat, clear of the glass's rounded corners.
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

  useEffect(() => {
    if (!host.current) return;
    nextButton.current?.focus({ preventScroll: true });
    const c = turnOnChannel(host.current, { muted: startMuted, onVideo: (n, of) => setAt([n, of]), onFail: () => setLost(true) });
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
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) channel.current?.flip(e.key === 'ArrowRight' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <TvSet
      label="Unplayed TV"
      glass={
        <>
          <div ref={host} className="absolute inset-x-[2.5%] inset-y-[3%]" />
          {lost && (
            <p role="status" className="absolute inset-0 m-0 grid place-items-center text-center font-vt text-4xl text-white">
              NO SIGNAL FROM YOUTUBE
            </p>
          )}
        </>
      }
    >
      <button className={paperSecondary} aria-label="Previous video" disabled={lost} onClick={() => channel.current?.flip(-1)}>
        ◀
      </button>
      <button ref={nextButton} className={paperPrimary} aria-label="Next video" disabled={lost} onClick={() => channel.current?.flip(1)}>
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
    </TvSet>
  );
}
