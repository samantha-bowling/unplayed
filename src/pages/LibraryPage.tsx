import PageMeta from '@/components/PageMeta';
import { useSearchParams } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicLibrary from "@/components/classic/library/ClassicLibrary";
import PhoneLibrary from "@/components/classic/library/PhoneLibrary";
import { useAuth } from "@/context/AuthContext";
import { usePhone } from "@/hooks/use-phone";

/**
 * /library: Classic v2's Library (shelves + the genres, shelf life, DNA and overview tabs). Signed in
 * on a phone, the shelves are the phone list (board PhoneLibrary); `?tab=` still opens a stats tab.
 */
const LibraryPage = () => {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const phone = usePhone();
  const phoneList = phone && !!user && !params.get("tab");
  return (
    <div className="min-h-screen flex flex-col">
      <PageMeta title="Library" noindex />
      <Header phoneBare={phoneList} />
      {phoneList ? <PhoneLibrary initialSearch={params.get("q") ?? ""} /> : <ClassicLibrary />}
      <Footer />
    </div>
  );
};

export default LibraryPage;
