import PageMeta from '@/components/PageMeta';
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicDamage from "@/components/classic/damage/ClassicDamage";

const SpendPage = () => {
  return (
    <div className="min-h-screen flex flex-col">
      <PageMeta title="The Damage" noindex />
      <Header />
      <ClassicDamage />
      <Footer />
    </div>
  );
};

export default SpendPage;
