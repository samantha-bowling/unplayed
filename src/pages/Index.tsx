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
        <Helmet>
          <title>Today · unplayed</title>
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
        <title>unplayed – Conquer Your Steam Backlog</title>
        <meta name="description" content="Discover how many Steam games you've never played. Track your backlog, dust scores, and what it's all worth at today's prices." />
        <link rel="canonical" href="https://unplayed.wtf/" />
        <meta property="og:url" content="https://unplayed.wtf/" />
        <meta property="og:title" content="unplayed – Conquer Your Steam Backlog" />
        <meta property="og:description" content="Discover how many Steam games you've never played. Track your backlog, dust scores, and what it's all worth at today's prices." />
        <meta property="og:image" content="https://storage.googleapis.com/gpt-engineer-file-uploads/gKolm4BO26SZgtzHFVTH9PMyhqV2/social-images/social-1759980433279-Screenshot 2025-10-04 082507.png" />
        <meta name="twitter:title" content="unplayed – Conquer Your Steam Backlog" />
        <meta name="twitter:description" content="Discover how many Steam games you've never played. Track your backlog, dust scores, and what it's all worth at today's prices." />
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "WebSite",
          "name": "unplayed",
          "url": "https://unplayed.lovable.app",
          "description": "Steam backlog tracker and gaming library analytics tool. Discover your unplayed games, dust scores, and what they're worth at today's prices.",
          "potentialAction": {
            "@type": "SearchAction",
            "target": "https://unplayed.lovable.app/leaderboard",
            "query-input": "required"
          }
        })}</script>
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "SoftwareApplication",
          "name": "unplayed",
          "applicationCategory": "GameApplication",
          "operatingSystem": "Web",
          "url": "https://unplayed.lovable.app",
          "description": "Track your Steam backlog, analyze dust scores, and discover unplayed games in your library.",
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
