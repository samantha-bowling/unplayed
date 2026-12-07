import { Helmet } from "react-helmet-async";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import ClassicLibrary from "@/components/classic/library/ClassicLibrary";

/** /library: Classic v2's Library (shelves + the genres, shelf life, DNA and overview tabs). */
const LibraryPage = () => {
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
      <Header />
      <ClassicLibrary />
      <Footer />
    </div>
  );
};

export default LibraryPage;
