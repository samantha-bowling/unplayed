import { Helmet } from "react-helmet-async";
import { Navigate } from "react-router-dom";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import PhoneMe from "@/components/classic/member/PhoneMe";
import { useAuth } from "@/context/AuthContext";
import { usePhone } from "@/hooks/use-phone";

/** /me: the ME tab on phones (board PhoneMe). On a computer, Me is your Member file. */
const MePage = () => {
  const { user } = useAuth();
  const phone = usePhone();
  if (user && !phone) return <Navigate to={`/u/${user.id}`} replace />;
  return (
    <div className="min-h-screen flex flex-col">
      <Helmet>
        <title>Me – unplayed</title>
        <meta name="robots" content="noindex" />
      </Helmet>
      <Header phoneBare />
      <PhoneMe />
      <Footer />
    </div>
  );
};

export default MePage;
