import PageMeta from '@/components/PageMeta';
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicLeaderboard from "@/components/classic/leaderboard/ClassicLeaderboard";

const LeaderboardPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <PageMeta
        title="Leaderboard: the dustiest Steam libraries"
        description="Whose Steam backlog is the worst? Unplayed members ranked by how much dust their unplayed games have gathered, updated daily."
        path="/leaderboard"
      />
      <Header />
      <ClassicLeaderboard />
      <Footer />
    </div>
  );
};

export default LeaderboardPage;
