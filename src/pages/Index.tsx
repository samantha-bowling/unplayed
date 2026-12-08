import { Helmet } from "react-helmet-async";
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
        <SteamLoader message="Pulling your file…" size="md" variant="secondary" />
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
        <Helmet>
          <title>Today · Unplayed</title>
        </Helmet>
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
      <Helmet>
        <title>Unplayed · your Steam backlog, counted</title>
        <meta name="description" content="We count the Steam games you own and haven't played, how old they are, and what they're worth at today's prices. Then we pick one for tonight." />
        <link rel="canonical" href="https://unplayed.wtf/" />
        <meta property="og:url" content="https://unplayed.wtf/" />
        <meta property="og:title" content="Unplayed · your Steam backlog, counted" />
        <meta property="og:description" content="We count the Steam games you own and haven't played, how old they are, and what they're worth at today's prices. Then we pick one for tonight." />
        <meta property="og:image" content="https://storage.googleapis.com/gpt-engineer-file-uploads/gKolm4BO26SZgtzHFVTH9PMyhqV2/social-images/social-1759980433279-Screenshot 2025-10-04 082507.png" />
        <meta name="twitter:title" content="Unplayed · your Steam backlog, counted" />
        <meta name="twitter:description" content="We count the Steam games you own and haven't played, how old they are, and what they're worth at today's prices. Then we pick one for tonight." />
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          "name": "Unplayed",
          "url": "https://unplayed.wtf",
          "description": "We count the Steam games you own and haven't played, how old they are, and what they're worth at today's prices. Then we pick one for tonight."
        })}</script>
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          "name": "Unplayed",
          "applicationCategory": "GameApplication",
          "operatingSystem": "Web",
          "url": "https://unplayed.wtf",
          "description": "We count the Steam games you own and haven't played, how old they are, and what they're worth at today's prices. Then we pick one for tonight.",
          "offers": {
            "@type": "Offer",
            "price": "0",
            "priceCurrency": "USD"
          }
        })}</script>
      </Helmet>
      <div className="relative flex min-h-screen flex-col">
        <Header overlay />
        <SignedOutFront />
        <Footer />
      </div>
    </FullScreenModeWrapper>
  );
};

export default Index;
