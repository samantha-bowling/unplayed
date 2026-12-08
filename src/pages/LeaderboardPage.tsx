import { Helmet } from "react-helmet-async";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicLeaderboard from "@/components/classic/leaderboard/ClassicLeaderboard";

const LeaderboardPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>Leaderboard · Unplayed</title>
        <meta name="description" content="Who has the dustiest Steam library? The all-time board, updated daily." />
        <link rel="canonical" href="https://unplayed.wtf/leaderboard" />
        <meta property="og:url" content="https://unplayed.wtf/leaderboard" />
        <meta property="og:title" content="Leaderboard · Unplayed" />
        <meta property="og:description" content="Who has the dustiest Steam library? The all-time board, updated daily." />
        <meta property="og:image" content="https://storage.googleapis.com/gpt-engineer-file-uploads/gKolm4BO26SZgtzHFVTH9PMyhqV2/social-images/social-1759980433279-Screenshot 2025-10-04 082507.png" />
        <meta name="twitter:title" content="Leaderboard · Unplayed" />
        <meta name="twitter:description" content="Who has the dustiest Steam library? The all-time board, updated daily." />
        <script type="application/ld+json">{JSON.stringify({
          "@context": "https://schema.org",
          "@type": "ItemList",
          "name": "Dust Dynasty Leaderboard",
          "description": "The ultimate Steam backlog leaderboard – ranking gamers by their unplayed library dust scores.",
          "url": "https://unplayed.wtf/leaderboard",
          "itemListOrder": "https://schema.org/ItemListOrderDescending"
        })}</script>
      </Helmet>
      <Header />
      <ClassicLeaderboard />
      <Footer />
    </div>
  );
};

export default LeaderboardPage;
