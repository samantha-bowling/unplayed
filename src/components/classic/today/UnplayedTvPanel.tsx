import UnplayedTvScreen from '@/components/UnplayedTvScreen';

/** Unplayed TV at the foot of Today, laid out like the front page's infomercial: the screen on the right on computers. */
export default function UnplayedTvPanel() {
  return (
    <section aria-labelledby="tv-h" className="classic-panel flex flex-col gap-4 px-3.5 pb-4 pt-7 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] md:items-center md:gap-10 md:px-8 md:pb-8 md:pt-10">
      <h2 id="tv-h" className="classic-tab bg-unplayed-amber text-[10px] md:text-xs">
        UNPLAYED TV
      </h2>
      <div className="md:order-last">
        <UnplayedTvScreen />
      </div>
      <div className="flex flex-col gap-2.5 md:gap-4">
        <p className="m-0 font-vt text-[34px] leading-[0.92] text-white [text-shadow:3px_3px_0_#000] md:text-[56px] md:[text-shadow:4px_4px_0_#000]">Nothing to play? There's always something on.</p>
        <p className="m-0 text-sm text-[#C9D1C9] md:text-base">Every video on our channel, newest first. Your games will wait. They're good at it.</p>
      </div>
    </section>
  );
}
