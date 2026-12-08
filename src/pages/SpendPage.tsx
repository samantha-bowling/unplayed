import { Helmet } from "react-helmet-async";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicDamage from "@/components/classic/damage/ClassicDamage";

const SpendPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>The Damage · Unplayed</title>
        <meta name="description" content="What your unplayed Steam games are worth at today's prices." />
        <link rel="canonical" href="https://unplayed.wtf/spend" />
        <meta property="og:url" content="https://unplayed.wtf/spend" />
        <meta property="og:title" content="The Damage · Unplayed" />
        <meta property="og:description" content="What your unplayed Steam games are worth at today's prices." />
        <meta property="og:image" content="https://storage.googleapis.com/gpt-engineer-file-uploads/gKolm4BO26SZgtzHFVTH9PMyhqV2/social-images/social-1759980433279-Screenshot 2025-10-04 082507.png" />
        <meta name="twitter:title" content="The Damage · Unplayed" />
        <meta name="twitter:description" content="What your unplayed Steam games are worth at today's prices." />
      </Helmet>
      <Header />
      <ClassicDamage />
      <Footer />
    </div>
  );
};

export default SpendPage;
