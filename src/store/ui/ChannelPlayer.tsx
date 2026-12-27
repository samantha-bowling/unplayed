import { useCallback, useEffect, useRef, useState } from 'react';
import { CHANNEL_URL, turnOnChannel, type Channel } from '@/lib/unplayed-tv';
import { paperPrimary, paperSecondary } from './buttons';

/**
 * Unplayed TV: our YouTube channel, newest first. It's YouTube's own player, so plays there are plays on YouTube and new
 * videos turn up by themselves; the cost is that its picture can't be bent, and nothing may cover it. So it's
 * the curved set's sibling (BigTv): the same molded plastic, but a flat screen sunk in it, and where the window has the
 * width, the speaker and the channel knob down the side.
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
    <div role="dialog" aria-label="Unplayed TV" className="pointer-events-auto fixed inset-0 z-50 grid place-items-center bg-[#050506] p-2 sm:p-3">
      <div className="flex max-h-full w-[min(100%,calc((100dvh-132px)*4/3))] flex-col rounded-[28px] border-[3px] border-black bg-gradient-to-b from-[#4a4850] via-[#34323a] to-[#201f25] p-2.5 shadow-[inset_0_2px_0_#6d6a75,inset_0_-3px_0_#121116] sm:p-3.5 [@media(min-aspect-ratio:3/2)]:w-[min(100%,calc((100dvh-132px)*4/3+172px))]">
        <div className="flex gap-3.5">
          {/* the mask around the screen: rounded like the tube's glass, sloping in to a square picture that nothing covers */}
          <div className="min-w-0 flex-1 rounded-[34px/44px] bg-gradient-to-br from-[#08080a] via-[#17161b] to-[#34323b] p-3.5 shadow-[0_0_0_3px_#0a0a0c,0_0_0_5px_#55525d] sm:p-5">
            <div className="relative aspect-[4/3] w-full bg-black shadow-[0_0_0_3px_#000,0_0_0_4px_#4b4954]">
              <div ref={host} className="absolute inset-0" />
              {lost && (
                <p role="status" className="absolute inset-0 m-0 grid place-items-center text-center font-vt text-4xl text-white">
                  NO SIGNAL FROM YOUTUBE
                </p>
              )}
            </div>
          </div>
          <div className="hidden w-[158px] shrink-0 flex-col items-center gap-5 rounded-2xl bg-gradient-to-b from-[#29272e] to-[#1a191e] px-3.5 py-5 shadow-[inset_0_2px_6px_#000,0_1px_0_#5b5864] [@media(min-aspect-ratio:3/2)]:flex">
            <p aria-hidden="true" className="m-0 w-full rounded-md border-2 border-black bg-[#1a0805] py-1 text-center font-vt text-5xl leading-none text-[#ff5a36] [text-shadow:0_0_10px_#ff5a36]">
              {lost || !at ? '--' : String(at[0]).padStart(2, '0')}
            </p>
            <button
              aria-label="Turn the channel knob"
              disabled={lost}
              onClick={() => flip(1)}
              className="relative h-[92px] w-[92px] shrink-0 rounded-full border-[3px] border-black bg-[repeating-conic-gradient(#5d5a66_0_6deg,#2b2930_6deg_12deg)] shadow-[0_4px_0_#000,0_0_0_5px_#111014]"
            >
              <span
                className="absolute inset-[11px] rounded-full bg-gradient-to-br from-[#8d8a97] to-[#3b3942] transition-transform duration-200 motion-reduce:transition-none"
                style={{ transform: `rotate(${turns * 36}deg)` }}
              >
                <i className="absolute left-1/2 top-1 h-6 w-1.5 -translate-x-1/2 rounded-full bg-unplayed-amber" />
              </span>
            </button>
            <p aria-hidden="true" className="m-0 font-pixel text-[8px] text-[#9a97a5]">
              CHANNEL
            </p>
            <div aria-hidden="true" className="min-h-0 w-full flex-1 rounded-md bg-[repeating-linear-gradient(#0b0a0d_0_5px,#3d3b44_5px_7px,#26242b_7px_11px)] shadow-[inset_0_2px_5px_#000]" />
            <p aria-hidden="true" className="m-0 flex items-center gap-2 font-vt text-2xl leading-none text-[#d6d3df]">
              <i className="h-2 w-2 rounded-full bg-[#ff5a36] shadow-[0_0_6px_#ff5a36]" />
              UNPLAYED
            </p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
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
        </div>
      </div>
    </div>
  );
}
