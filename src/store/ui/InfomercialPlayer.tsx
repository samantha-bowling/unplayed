import { useEffect, useRef } from 'react';
import { INFOMERCIAL_PLAYER_URL, INFOMERCIAL_WATCH_URL } from '@/lib/infomercial';
import { paperPrimary, paperSecondary } from './buttons';

/**
 * The whole infomercial, with sound, over the TV at the back of the store. It's YouTube's player, so it's only mounted
 * once someone has asked to watch it (see lib/infomercial).
 */
export function InfomercialPlayer({ onTrailers, onClose }: { /** Back to the TV's trailers; left out when there are none. */ onTrailers?: () => void; onClose: () => void }) {
  const off = useRef<HTMLButtonElement>(null);
  // focus stays out here rather than in YouTube's frame, where Escape couldn't reach the store
  useEffect(() => off.current?.focus({ preventScroll: true }), []);
  return (
    <div className="pointer-events-none fixed inset-0 grid place-items-center p-3">
      <div
        role="dialog"
        aria-label="The Unplayed infomercial"
        className="pointer-events-auto w-[min(94vw,800px,calc((100dvh-150px)*4/3))] border-[3px] border-black bg-[#2b2a30] p-3 shadow-[6px_6px_0_#000]"
      >
        <div className="relative aspect-[4/3] w-full overflow-hidden border-[3px] border-black bg-black">
          <iframe
            src={INFOMERCIAL_PLAYER_URL}
            title="The Unplayed infomercial"
            allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            className="absolute inset-0 h-full w-full border-0"
          />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button ref={off} className={paperPrimary} onClick={onClose}>
            Turn it off
          </button>
          {onTrailers && (
            <button className={paperSecondary} onClick={onTrailers}>
              Flip through trailers
            </button>
          )}
          <p className="m-0 ml-auto font-mono text-xs text-[#c9c6d2]">
            Plays from YouTube, or{' '}
            <a href={INFOMERCIAL_WATCH_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
              watch it there ▸
            </a>
          </p>
        </div>
      </div>
    </div>
  );
}
