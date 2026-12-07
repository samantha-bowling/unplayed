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
        <title>Your Game Library – unplayed</title>
        <meta name="description" content="Browse and manage your complete Steam library with advanced filtering, genre stats, and shelf life tracking." />
        <link rel="canonical" href="https://unplayed.lovable.app/library" />
        <meta property="og:url" content="https://unplayed.lovable.app/library" />
        <meta property="og:title" content="Your Game Library – unplayed" />
        <meta property="og:description" content="Browse and manage your complete Steam library with advanced filtering, genre stats, and shelf life tracking." />
        <meta property="og:image" content="https://storage.googleapis.com/gpt-engineer-file-uploads/gKolm4BO26SZgtzHFVTH9PMyhqV2/social-images/social-1759980433279-Screenshot 2025-10-04 082507.png" />
        <meta name="twitter:title" content="Your Game Library – unplayed" />
        <meta name="twitter:description" content="Browse and manage your complete Steam library with advanced filtering, genre stats, and shelf life tracking." />
      </Helmet>
      <Header phoneBare={phoneList} />
      {phoneList ? <PhoneLibrary initialSearch={params.get("q") ?? ""} /> : <ClassicLibrary />}
      <Footer />
    </div>
  );
};

export default LibraryPage;
