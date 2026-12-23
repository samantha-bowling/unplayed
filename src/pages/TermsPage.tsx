import PageMeta from '@/components/PageMeta';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { TermsBody, TermsDates } from '@/components/TermsOfServiceDialog';
import { PageTitle } from '@/components/classic/parts';

/** /terms: the footer dialog's text as a page of its own, with an address to link to. */
export default function TermsPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PageMeta title="Terms of Service" description="The terms for using Unplayed, in plain words." path="/terms" />
      <Header />
      <div className="classic-page flex-grow">
        <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-8 px-4 pb-16 pt-8 md:px-8 md:pt-11">
          <PageTitle title="TERMS OF SERVICE" line={<TermsDates />} />
          <div className="flex max-w-[80ch] flex-col gap-5 text-sm leading-relaxed text-gray-300">
            <TermsBody />
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}
