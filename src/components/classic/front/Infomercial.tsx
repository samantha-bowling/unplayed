import InfomercialScreen from '@/components/InfomercialScreen';
import { INFOMERCIAL_WATCH_URL } from '@/lib/infomercial';

/**
 * The 1997 infomercial, between the storefront and the picker on the signed-out front page. On computers it sits on
 * the right, to balance the picker's cases on the left below it; on phones it comes first.
 */
export default function Infomercial() {
  return (
    <section
      aria-labelledby="infomercial-h"
      className="classic-panel flex flex-col gap-4 px-3.5 pb-4 pt-7 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] md:items-center md:gap-10 md:px-8 md:pb-8 md:pt-10"
    >
      <h2 id="infomercial-h" className="classic-tab bg-unplayed-amber text-[10px] md:text-xs">
        AS SEEN ON TV
      </h2>
      <InfomercialScreen className="md:order-last" />
      <div className="flex flex-col gap-2.5 md:gap-4">
        <p className="m-0 font-vt text-[34px] leading-[0.92] text-white [text-shadow:3px_3px_0_#000] md:text-[56px] md:[text-shadow:4px_4px_0_#000]">Has this ever happened to YOU?</p>
        <p className="m-0 text-sm text-[#C9D1C9] md:text-base">A Steam sale. You buy a game, or two. Then you never, ever play them. There's got to be a better way! Welcome to Unplayed.</p>
        <p className="m-0 text-xs text-[#A8B2A8]">
          Has sound. Plays from YouTube, or{' '}
          <a href={INFOMERCIAL_WATCH_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
            watch it there ▸
          </a>
        </p>
      </div>
    </section>
  );
}
