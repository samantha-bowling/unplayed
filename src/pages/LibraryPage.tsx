import { Helmet } from "react-helmet-async";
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
      <Helmet>
        <title>Library · Unplayed</title>
        <meta name="description" content="Your whole Steam library on shelves: sort by dust, filter by mood, and see genres, shelf life and your Library DNA." />
        <link rel="canonical" href="https://unplayed.wtf/library" />
        <meta property="og:url" content="https://unplayed.wtf/library" />
        <meta property="og:title" content="Library · Unplayed" />
        <meta property="og:description" content="Your whole Steam library on shelves: sort by dust, filter by mood, and see genres, shelf life and your Library DNA." />
        <meta property="og:image" content="https://storage.googleapis.com/gpt-engineer-file-uploads/gKolm4BO26SZgtzHFVTH9PMyhqV2/social-images/social-1759980433279-Screenshot 2025-10-04 082507.png" />
        <meta name="twitter:title" content="Library · Unplayed" />
        <meta name="twitter:description" content="Your whole Steam library on shelves: sort by dust, filter by mood, and see genres, shelf life and your Library DNA." />
      </Helmet>
      <Header phoneBare={phoneList} />
      {phoneList ? <PhoneLibrary initialSearch={params.get("q") ?? ""} /> : <ClassicLibrary />}
      <Footer />
    </div>
  );
};

export default LibraryPage;
