import { Helmet } from "react-helmet-async";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicPile from "@/components/classic/pile/ClassicPile";

const PilePage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>The Pile · Unplayed</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <Header phoneBare />
      <ClassicPile />
      <Footer />
    </div>
  );
};

export default PilePage;
