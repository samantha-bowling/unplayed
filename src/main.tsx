
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import { AuthProvider } from './context/AuthContext';
import { DemoModeProvider } from './context/DemoModeContext';
import { FullScreenModeProvider } from './context/FullScreenModeContext';
import { AudioPlayerProvider } from './context/AudioPlayerContext';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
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

// The live site never runs inside another site's frame: a page that frames it could
// overlay it and trick a signed-in player into clicking (linking, deleting). Only on
// unplayed.wtf itself, so Lovable's editor preview, which frames the app on its own
// hosts, keeps working. (A header would be stronger; the host doesn't let us set one.)
const framedOnLiveSite = (() => {
  try {
    return window.top !== window.self && /(^|\.)unplayed\.wtf$/.test(window.location.hostname);
  } catch {
    return true; // a cross-origin parent: reading window.top threw
  }
})();

if (framedOnLiveSite) {
  document.getElementById("root")!.innerHTML =
    '<p style="font-family:monospace;color:#A3F7BF;background:#0b0b0b;padding:2rem;text-align:center">' +
    '<a href="https://unplayed.wtf" target="_blank" rel="noopener" style="color:#EF5DFF">Open Unplayed in its own tab</a></p>';
} else createRoot(document.getElementById("root")!).render(
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Sonner />
      <BrowserRouter>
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
