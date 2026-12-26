import { Link } from 'react-router-dom';
import PageMeta from '@/components/PageMeta';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { AboutInfomercial, AboutIntro } from '@/components/AboutDialog';
import { PageTitle } from '@/components/classic/parts';
import { CONTACT_EMAIL, FAQ } from '@/lib/about-faq';

/** /about: the footer's About & FAQ as a page of its own, every answer open, so search engines can read it. */
export default function AboutPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PageMeta
        title="About & FAQ"
        description="How Unplayed finds the Steam games you own and haven't played, what a Dust Score is, how Tonight's Pick works, and what it reads from your Steam account."
        path="/about"
      />
      <Header />
      <div className="classic-page flex-grow">
        <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-10 px-4 pb-16 pt-8 md:px-8 md:pt-11">
          <PageTitle title="ABOUT UNPLAYED" line="What it is, how it counts, and what it does with your Steam account." />
          <div className="flex max-w-[75ch] flex-col gap-4 leading-relaxed text-[#C9D1C9]">
            <AboutIntro />
          </div>
          <AboutInfomercial heading="h2" />
          <Link to="/auth" className="classic-btn justify-center self-start bg-unplayed-pink">
            JOIN · IT'S FREE
          </Link>
          <section aria-labelledby="faq-h" className="flex max-w-[75ch] flex-col gap-7">
            <h2 id="faq-h" className="m-0 font-vt text-[36px] font-normal leading-none text-unplayed-amber md:text-[48px]">
              FAQ (Frequently Avoided Questions)
            </h2>
            {FAQ.map(([id, q, a]) => (
              <div key={id} id={id} className="scroll-mt-6">
                <h3 className="m-0 text-base font-bold text-unplayed-mint">{q}</h3>
                <p className="m-0 mt-1.5 leading-relaxed text-[#C9D1C9]">{a}</p>
              </div>
            ))}
            <div>
              <h3 className="m-0 text-base font-bold text-unplayed-mint">I have more questions.</h3>
              <p className="m-0 mt-1.5 text-[#C9D1C9]">
                Cool, we probably have more answers. Email us at{' '}
                <a href={`mailto:${CONTACT_EMAIL}`} className="text-unplayed-pink hover:underline">
                  {CONTACT_EMAIL}
                </a>
                .
              </p>
            </div>
          </section>
        </main>
      </div>
      <Footer />
    </div>
  );
}
