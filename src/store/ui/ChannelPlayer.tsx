import { useEffect, useRef, useState } from 'react';
import { CHANNEL_URL, turnOnChannel, type Channel } from '@/lib/unplayed-tv';
import { paperPrimary, paperSecondary } from './buttons';

/**
 * Unplayed TV: our YouTube channel, newest first. It's YouTube's own player, so plays there are plays on YouTube and new
 * videos turn up by themselves; the cost is that its picture can't be bent, and nothing may cover it. So it isn't on the
 * curved set (BigTv) but on the store's one flat-screen, an early 2000s PC monitor: square corners, picture to the edge.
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
    <div role="dialog" aria-label="Unplayed TV" className="pointer-events-auto fixed inset-0 z-50 grid place-items-center bg-[#050506] p-2 sm:p-3">
      <div className="flex max-h-full w-[min(100%,calc((100dvh-96px)*4/3))] flex-col rounded-md border-[3px] border-black bg-gradient-to-b from-[#c9cace] via-[#b3b4ba] to-[#94959c] p-2.5 shadow-[inset_0_2px_0_#e9eaec,inset_0_-3px_0_#6c6d74] sm:p-3">
        <div className="relative aspect-[4/3] w-full bg-black shadow-[0_0_0_2px_#2a2b30]">
          <div ref={host} className="absolute inset-0" />
          {lost && (
            <p role="status" className="absolute inset-0 m-0 grid place-items-center text-center font-vt text-4xl text-white">
              NO SIGNAL FROM YOUTUBE
            </p>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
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
            <span className="font-vt text-2xl leading-none text-black">
              {at[0]} OF {at[1]}
            </span>
          )}
          <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" className="ml-auto font-mono text-xs font-bold text-[#1b1c22] underline hover:text-black">
            Our YouTube channel ▸
          </a>
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-[#3bff7a] shadow-[0_0_6px_#3bff7a]" />
        </div>
      </div>
    </div>
  );
}
