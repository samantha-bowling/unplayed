import PageMeta from '@/components/PageMeta';
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicLeaderboard from "@/components/classic/leaderboard/ClassicLeaderboard";

const LeaderboardPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <PageMeta title="Leaderboard" path="/leaderboard" />
      <Header />
      <ClassicLeaderboard />
      <Footer />
    </div>
  );
};

export default LeaderboardPage;
