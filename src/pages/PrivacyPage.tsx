import PageMeta from '@/components/PageMeta';
import Header from '@/components/Header';
import Footer from '@/components/Footer';
import { PrivacyBody, PrivacyDates } from '@/components/PrivacyPolicyDialog';
import { PageTitle } from '@/components/classic/parts';

/** /privacy: the footer dialog's text as a page of its own, with an address to link to. */
export default function PrivacyPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PageMeta title="Privacy Policy" description="What Unplayed collects from your sign-in and Steam account, what is public, and how to delete it." path="/privacy" />
      <Header />
      <div className="classic-page flex-grow">
        <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-8 px-4 pb-16 pt-8 md:px-8 md:pt-11">
          <PageTitle title="PRIVACY POLICY" line={<PrivacyDates />} />
          <div className="flex max-w-[80ch] flex-col gap-5 text-sm leading-relaxed text-gray-300">
            <PrivacyBody />
          </div>
        </main>
      </div>
      <Footer />
    </div>
  );
}
