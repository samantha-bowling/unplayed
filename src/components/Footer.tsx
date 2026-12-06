
import { useState, useCallback } from "react";
import { useFullScreenMode } from "@/context/FullScreenModeContext";
import { useAuth } from "@/context/AuthContext";
import PrivacyPolicyDialog from "./PrivacyPolicyDialog";
import TermsOfServiceDialog from "./TermsOfServiceDialog";
import AboutDialog from "./AboutDialog";
import AccountDeletionModal from "./AccountDeletionModal";


const Footer = () => {
  const [privacyPolicyOpen, setPrivacyPolicyOpen] = useState(false);
  const [termsOfServiceOpen, setTermsOfServiceOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [showDeletionModal, setShowDeletionModal] = useState(false);
  const { isFullScreenMode } = useFullScreenMode();
  const { user } = useAuth();
  
  // Use useCallback to prevent unnecessary re-renders
  const openPrivacyPolicy = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setPrivacyPolicyOpen(true);
  }, []);
  
  const openTermsOfService = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setTermsOfServiceOpen(true);
  }, []);
  
  const openAbout = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setAboutOpen(true);
  }, []);

  const openDeletionModal = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setShowDeletionModal(true);
  }, []);


  // Hide footer in full screen mode
  if (isFullScreenMode) {
    return null;
  }
  
  return (
    <footer className="relative z-10 mt-10 w-full border-t-[3px] border-[#2E352F] bg-[#070807] font-mono">
      <div className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 py-6 md:flex-row md:items-center md:justify-between md:px-8">
        <p className="text-xs leading-relaxed tracking-wide text-[#6B756D]">
          NOT AFFILIATED WITH VALVE OR STEAM. YOUR BACKLOG IS YOUR OWN FAULT.
          <span className="block text-[#4A524C]">© {new Date().getFullYear()} unplayed.wtf</span>
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs tracking-wide">
          <FooterButton onClick={openAbout}>ABOUT &amp; FAQ</FooterButton>
          <FooterButton onClick={openPrivacyPolicy}>PRIVACY</FooterButton>
          <FooterButton onClick={openTermsOfService}>TERMS</FooterButton>
          {user && (
            <FooterButton onClick={openDeletionModal} danger>
              DELETE ACCOUNT
            </FooterButton>
          )}
        </div>
      </div>

      {/* Dialog components with React.memo to prevent unnecessary re-renders */}
      {privacyPolicyOpen && <PrivacyPolicyDialog open={privacyPolicyOpen} onOpenChange={setPrivacyPolicyOpen} />}
      {termsOfServiceOpen && <TermsOfServiceDialog open={termsOfServiceOpen} onOpenChange={setTermsOfServiceOpen} />}
      {aboutOpen && <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} />}
      {showDeletionModal && <AccountDeletionModal open={showDeletionModal} onOpenChange={setShowDeletionModal} />}
    </footer>
  );
};

const FooterButton = ({
  onClick,
  danger,
  children,
}: {
  onClick: (e: React.MouseEvent) => void;
  danger?: boolean;
  children: React.ReactNode;
}) => (
  <button
    onClick={onClick}
    className={`min-h-[44px] cursor-pointer border-none bg-transparent ${
      danger ? 'text-[#FF6B6B] hover:text-[#FF9B9B]' : 'text-[#9AA59C] hover:text-unplayed-mint'
    }`}
  >
    {children}
  </button>
);

export default Footer;
