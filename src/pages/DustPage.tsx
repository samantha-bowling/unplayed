import { Helmet } from "react-helmet-async";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicDust from "@/components/classic/dust/ClassicDust";

const DustPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>Dust Report · Unplayed</title>
        <meta name="description" content="Your Steam library's dust, graded A to F: where it comes from, your Clean Score, and the dustiest games." />
        <link rel="canonical" href="https://unplayed.wtf/dust" />
        <meta property="og:url" content="https://unplayed.wtf/dust" />
        <meta property="og:title" content="Dust Report · Unplayed" />
        <meta property="og:description" content="Your Steam library's dust, graded A to F: where it comes from, your Clean Score, and the dustiest games." />
        <meta property="og:image" content="https://storage.googleapis.com/gpt-engineer-file-uploads/gKolm4BO26SZgtzHFVTH9PMyhqV2/social-images/social-1759980433279-Screenshot 2025-10-04 082507.png" />
        <meta name="twitter:title" content="Dust Report · Unplayed" />
        <meta name="twitter:description" content="Your Steam library's dust, graded A to F: where it comes from, your Clean Score, and the dustiest games." />
      </Helmet>
      <Header />
      <ClassicDust />
      <Footer />
    </div>
  );
};

export default DustPage;
