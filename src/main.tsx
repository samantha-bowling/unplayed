
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './context/AuthContext';
import { DemoModeProvider } from './context/DemoModeContext';
import { FullScreenModeProvider } from './context/FullScreenModeContext';
import { AudioPlayerProvider } from './context/AudioPlayerContext';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
// Time capsule: hash URLs (/v1/#/library), so v1's pages never clash with the live site's.
import { HashRouter as BrowserRouter } from 'react-router-dom';
import MuseumBanner from '@/museum/MuseumBanner';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Toaster as Sonner } from '@/components/ui/sonner';
import AppErrorBoundary from '@/components/AppErrorBoundary';

// Create a client with stale time to prevent too many re-fetches
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 60 * 5, // 5 minutes
      refetchOnWindowFocus: false,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
        <MuseumBanner />
        {/* Outermost inside the router (it needs the route), so a crash in any
            provider shows the error card instead of a blank page. */}
        <AppErrorBoundary>
          <AuthProvider>
            <DemoModeProvider>
              <FullScreenModeProvider>
                <AudioPlayerProvider>
                  <App />
                </AudioPlayerProvider>
              </FullScreenModeProvider>
            </DemoModeProvider>
          </AuthProvider>
        </AppErrorBoundary>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);
