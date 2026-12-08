import PageMeta from '@/components/PageMeta';
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicPile from "@/components/classic/pile/ClassicPile";

const PilePage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <PageMeta title="The Pile" noindex />
      <Header phoneBare />
      <ClassicPile />
      <Footer />
    </div>
  );
};

export default PilePage;
