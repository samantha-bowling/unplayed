import PageMeta from '@/components/PageMeta';
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicDust from "@/components/classic/dust/ClassicDust";

const DustPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <PageMeta title="Dust Report" noindex />
      <Header />
      <ClassicDust />
      <Footer />
    </div>
  );
};

export default DustPage;
