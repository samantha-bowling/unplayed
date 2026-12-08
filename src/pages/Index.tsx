import PageMeta from '@/components/PageMeta';
import { SHARE_IMAGE, SITE_DESCRIPTION, SITE_NAME, siteUrl } from '@/lib/site-meta';
import { useAuth } from "@/context/AuthContext";
import { useProfile } from "@/hooks/use-profile";
import { useFullScreenMode } from "@/context/FullScreenModeContext";
import Header from "../components/Header";
import Footer from "../components/Footer";
import RandomPicker from "../components/RandomPicker";
import LibraryPreview from "../components/LibraryPreview";
import ClassicToday from "@/components/classic/today/ClassicToday";
import SignedOutFront from "@/components/classic/front/SignedOutFront";
import FullScreenModeWrapper from "@/components/FullScreenModeWrapper";
import SteamLoader from "@/components/SteamLoader";

/**
 * "/" outside the store. Signed in: Classic v2's Today (the picker, Overdue, Staff Picks), or the plain
 * steps before there's a library. Signed out, on every device: the front page (board SignedOutHero: the
 * storefront as its hero, then board SignedOutFront's sections), with the header laid over the storefront.
 */
const Index = () => {
  const { user } = useAuth();
  const { isLoading: profileLoading } = useProfile();
  const { isFullScreenMode, focusedComponent } = useFullScreenMode();

  if (profileLoading && user) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <SteamLoader message="Loading your profile..." size="md" variant="secondary" />
      </div>
    );
  }

  if (isFullScreenMode && focusedComponent) {
    return (
      <FullScreenModeWrapper>
        <div className="min-h-screen flex items-center justify-center">
          {focusedComponent === "library" && <LibraryPreview zenModeFullScreen />}
          {focusedComponent === "picker" && <RandomPicker fullScreen />}
        </div>
      </FullScreenModeWrapper>
    );
  }

  if (user) {
    return (
      <FullScreenModeWrapper>
        <PageMeta title="Today" />
        <div className="flex min-h-screen flex-col">
          <Header />
          <ClassicToday userId={user.id} />
          <Footer />
        </div>
      </FullScreenModeWrapper>
    );
  }

  return (
    <FullScreenModeWrapper>
      <PageMeta path="/">
        <script type="application/ld+json">{JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebSite',
          name: SITE_NAME,
          url: siteUrl('/'),
          description: SITE_DESCRIPTION,
        })}</script>
        <script type="application/ld+json">{JSON.stringify({
          '@context': 'https://schema.org',
          '@type': 'WebApplication',
          name: SITE_NAME,
          applicationCategory: 'GameApplication',
          operatingSystem: 'Web',
          url: siteUrl('/'),
          image: SHARE_IMAGE,
          description: SITE_DESCRIPTION,
          offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        })}</script>
      </PageMeta>
      <div className="relative flex min-h-screen flex-col">
        <Header overlay />
        <SignedOutFront />
        <Footer />
      </div>
    </FullScreenModeWrapper>
  );
};

export default Index;
