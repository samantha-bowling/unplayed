import PageMeta from '@/components/PageMeta';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import UnplayedTvScreen from '@/components/UnplayedTvScreen';
import { PageTitle } from '@/components/classic/parts';

/** /tv: Unplayed TV, our whole YouTube channel on one screen, for anyone, signed in or not. */
export default function TvPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PageMeta title="Unplayed TV" description="Every video from the Unplayed YouTube channel on one screen: the infomercial, the Shorts, and whatever airs next." path="/tv" />
      <Header />
      <div className="classic-page flex-grow">
        <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-8 px-4 pb-16 pt-8 md:px-8 md:pt-11">
          <PageTitle title="UNPLAYED TV" line="Everything on our channel, newest first. It's one channel, but it's ours." />
          {/* on computers, no taller than leaves room for its buttons */}
          <div className="w-full md:max-w-[min(820px,calc((100dvh-150px)*4/3))]">
            <UnplayedTvScreen />
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}
