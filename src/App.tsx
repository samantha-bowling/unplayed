
// src/App.tsx
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { useAuth, AuthStatus } from "@/context/AuthContext";
import { HelmetProvider } from "react-helmet-async";
import SteamLoader from "@/components/SteamLoader";
import { Suspense, lazy } from "react";
import { UserRole } from "@/utils/auth-utils";
import { StoreHome, isDesktop, isStoreEnabled, useStoreIsHome } from "@/store";
import LibraryAutoImport from "@/components/LibraryAutoImport";
import { frontShellShown } from "@/lib/front-shell";

// Eager-loaded (common entry points)
import Index from "./pages/Index";
import AuthPage from "./pages/AuthPage";

// The rest of the public pages, eager too: search engines get a copy of each page as it looks moments after
// it opens, and a page still waiting for its own file was saved as "Opening up…" (2026-12-23). They cost
// little here, because the footer already brings in the About, Privacy and Terms text.
import LeaderboardPage from "./pages/LeaderboardPage";
import MostUnplayedPage from "./pages/MostUnplayedPage";
import AboutPage from "./pages/AboutPage";
import PrivacyPage from "./pages/PrivacyPage";
import TermsPage from "./pages/TermsPage";

// Lazy-loaded pages
const NotFound = lazy(() => import("./pages/NotFound"));
const LibraryPage = lazy(() => import("./pages/LibraryPage"));
const PilePage = lazy(() => import("./pages/PilePage"));
const MePage = lazy(() => import("./pages/MePage"));
const AuthDebugPage = lazy(() => import("./pages/AuthDebugPage"));
const AdminDashboardPage = lazy(() => import("./pages/AdminDashboardPage"));
const AdminAccountDeletionsPage = lazy(() => import("./pages/AdminAccountDeletionsPage"));
const QueueManagerPage = lazy(() => import("./pages/QueueManagerPage"));

const DustPage = lazy(() => import("./pages/DustPage"));
const SpendPage = lazy(() => import("./pages/SpendPage"));
const LoginErrorPage = lazy(() => import("./pages/LoginErrorPage"));
const ProfilePage = lazy(() => import("./pages/ProfilePage"));
const TvPage = lazy(() => import("./pages/TvPage"));
const VisitStorePage = lazy(() => import("./pages/VisitStorePage"));
const AuthCallbackHandler = lazy(() => import("@/pages/AuthCallbackHandler"));
const SteamAuthHandler = lazy(() => import("@/pages/SteamAuthHandler"));
const ProtectedRoute = lazy(() => import("@/components/ProtectedRoute"));

/**
 * "/": signed in on desktop, the store is home (unless "Classic view" was chosen). Signed out, everyone
 * gets the front page (Index → SignedOutFront): the storefront as its hero, what Unplayed is underneath,
 * and LOOK AROUND (desktop, store on) to walk into the store with sample stock.
 */
const Home = () => {
  const { user } = useAuth();
  const storeHome = useStoreIsHome();
  return storeHome && user ? <StoreHome /> : <Index />;
};

const App = () => {
  const { status } = useAuth();
  const { pathname } = useLocation();

  // Show central loading UI only during initial app loading. Not over index.html's copy of the front page:
  // nobody is signed in on this browser, so go straight to the real one.
  if (!(pathname === "/" && frontShellShown()) && status === AuthStatus.LOADING) {
    return (
      <div className="flex items-center justify-center h-screen">
        <SteamLoader message="Opening up…" size="md" variant="secondary" />
      </div>
    );
  }

  return (
    <HelmetProvider>
      <LibraryAutoImport />
      <Suspense fallback={
        <div className="flex items-center justify-center h-screen">
          <SteamLoader message="Opening up…" size="md" variant="secondary" />
        </div>
      }>
        <Routes>
          {/* Public routes */}
          <Route path="/" element={<Home />} />
          <Route path="/store" element={isStoreEnabled() && isDesktop() ? <StoreHome /> : <Navigate to="/" replace />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/auth/callback" element={<AuthCallbackHandler />} />
          <Route path="/auth/steam-callback" element={<SteamAuthHandler />} />
          <Route path="/login-error" element={<LoginErrorPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/most-unplayed-steam-games" element={<MostUnplayedPage />} />
          <Route path="/tv" element={<TvPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          
          {/* Profile routes - both long and short URLs */}
          <Route path="/profile/:userId" element={<ProfilePage />} />
          <Route path="/u/:userId" element={<ProfilePage />} />
          <Route path="/u/:userId/store" element={<VisitStorePage />} />

        {/* 
          Admin routes with role protection
          
          SECURITY: Admin routes use ProtectedRoute with requiredRole='admin', which automatically
          enables server-side RPC verification via verifyAdminRPC(). This provides defense-in-depth:
          1. Cached role check (fast UI, prevents flicker)
          2. Server RPC verification (secure enforcement, prevents privilege escalation)
          3. 5-second timeout protection (fails closed on network issues)
          4. Race condition protection (prevents state updates on unmounted components)
        */}
        <Route
          path="/admin/auth-debug"
          element={
            <ProtectedRoute requiredRole={UserRole.ADMIN}>
              <AuthDebugPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/dashboard"
          element={
            <ProtectedRoute requiredRole={UserRole.ADMIN}>
              <AdminDashboardPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/account-deletions"
          element={
            <ProtectedRoute requiredRole={UserRole.ADMIN}>
              <AdminAccountDeletionsPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/queue-manager"
          element={
            <ProtectedRoute requiredRole={UserRole.ADMIN}>
              <QueueManagerPage />
            </ProtectedRoute>
          }
        />
        {/* Redirects for old routes */}
        <Route path="/admin/data-manager" element={<Navigate to="/admin/queue-manager" replace />} />
        <Route path="/admin/steam-data" element={<Navigate to="/admin/queue-manager" replace />} />
        <Route path="/auth/steam-data" element={<Navigate to="/admin/queue-manager" replace />} />
        <Route path="/admin/hltb-data" element={<Navigate to="/admin/queue-manager" replace />} />
        <Route path="/auth-debug" element={<Navigate to="/admin/auth-debug" replace />} />

        {/* Protected routes requiring authentication */}
        <Route
          path="/me"
          element={
            <ProtectedRoute>
              <MePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/pile"
          element={
            <ProtectedRoute>
              <PilePage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/library"
          element={
            <ProtectedRoute>
              <LibraryPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/dust"
          element={
            <ProtectedRoute>
              <DustPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="/spend"
          element={
            <ProtectedRoute>
              <SpendPage />
            </ProtectedRoute>
          }
        />

        {/* 404 handler */}
        <Route path="*" element={<NotFound />} />
      </Routes>
      
    </Suspense>
    </HelmetProvider>
  );
};

export default App;
