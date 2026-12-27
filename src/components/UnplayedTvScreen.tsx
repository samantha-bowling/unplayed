import { useEffect, useRef, useState } from 'react';
import { useAudioPlayer } from '@/context/AudioPlayerContext';
import { CHANNEL_URL, turnOnChannel, type Channel } from '@/lib/unplayed-tv';

const BARS = ['#C9D1C9', '#FFD166', '#6FD3E0', '#A3F7BF', '#EF5DE0', '#FF6B6B', '#4B5BD6'];

/**
 * Unplayed TV on the classic site (/tv and Today): a test card until someone turns it on, then YouTube's player with
 * the whole channel in it. Tall on phones, where most of it is Shorts, and 4:3 on computers.
 */
export default function UnplayedTvScreen() {
  const [state, setState] = useState<'off' | 'on' | 'lost'>('off');
  const [at, setAt] = useState<[number, number] | null>(null);
  const { pause: pauseMusic } = useAudioPlayer();
  const host = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const channel = useRef<Channel | null>(null);

  useEffect(() => {
    if (state !== 'on' || !host.current) return;
    next.current?.focus({ preventScroll: true }); // the button that had focus is gone
    const c = turnOnChannel(host.current, { onVideo: (n, of) => setAt([n, of]), onFail: () => setState('lost') });
    channel.current = c;
    return () => {
      channel.current = null;
      c.dispose();
    };
  }, [state]);

  const turnOn = () => {
    pauseMusic(); // the header's player would talk over it
    setAt(null);
    setState('on');
  };

  return (
    <div className="flex flex-col gap-3">
      <div className={`relative w-full overflow-hidden border-[3px] border-black bg-black md:aspect-[4/3] md:max-h-none ${state === 'on' ? 'aspect-[9/16] max-h-[72svh]' : 'aspect-[4/3]'}`}>
        {state === 'on' ? (
          <div ref={host} className="absolute inset-0" />
        ) : (
          <button onClick={turnOn} aria-label={state === 'lost' ? 'Try Unplayed TV again' : 'Turn on Unplayed TV, with sound'} className="group absolute inset-0 flex cursor-pointer flex-col">
            <span aria-hidden="true" className={`flex w-full flex-[3] ${state === 'lost' ? 'opacity-25' : ''}`}>
              {BARS.map((c) => (
                <i key={c} className="flex-1" style={{ background: c }} />
              ))}
            </span>
            <span className="flex w-full flex-1 flex-wrap items-center justify-between gap-x-4 bg-black px-3 font-vt text-3xl leading-none text-white md:px-5 md:text-5xl">
              <span>{state === 'lost' ? 'NO SIGNAL FROM YOUTUBE' : 'UNPLAYED TV'}</span>
              <span className="text-unplayed-amber group-hover:text-unplayed-mint">{state === 'lost' ? 'TRY AGAIN' : 'TURN IT ON ▶'}</span>
            </span>
          </button>
        )}
      </div>
      <div className="flex min-h-[44px] flex-wrap items-center gap-3">
        {state === 'on' && (
          <>
            <button className="classic-btn bg-white" aria-label="Previous video" onClick={() => channel.current?.flip(-1)}>
              ◀
            </button>
            <button ref={next} className="classic-btn bg-white" aria-label="Next video" onClick={() => channel.current?.flip(1)}>
              ▶
            </button>
            {at && (
              <span className="font-vt text-2xl leading-none text-unplayed-amber">
                {at[0]} OF {at[1]}
              </span>
            )}
          </>
        )}
        <p className="m-0 text-xs text-[#A8B2A8]">
          Has sound. Plays from YouTube, or{' '}
          <a href={CHANNEL_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
            watch it there ▸
          </a>
        </p>
      </div>
    </div>
  );
}
