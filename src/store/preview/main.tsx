/**
 * Dev-only preview of the store, outside the app's router (App.tsx is off limits until the
 * DB cleanup merges). Run `bun run dev` and open /store-preview.html. Not part of the production
 * build: Vite only bundles index.html.
 *
 * Query params: ?demo=1 (invented stock) · ?mode=game|lite · ?inside=1 · ?phase=dawn|day|dusk|night
 * Signed in on the same origin? You'll see your own library.
 */
import { Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import '@/index.css';
import { AuthProvider } from '@/context/AuthContext';
import { Toaster } from '@/components/ui/sonner';
import { StoreExperience } from '../index';
import type { Phase } from '../engine/timeOfDay';

const params = new URLSearchParams(window.location.search);
const mode = params.get('mode');
const phase = params.get('phase') as Phase | null;

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, refetchOnWindowFocus: false } } });

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <Toaster />
    <BrowserRouter>
      <AuthProvider>
        <Suspense fallback={<div className="grid h-screen place-items-center bg-[#0d0b1e] font-vt text-3xl text-unplayed-mint">LOADING…</div>}>
          <StoreExperience
            demo={params.get('demo') === '1'}
            mode={mode === 'game' || mode === 'lite' ? mode : undefined}
            startInside={params.get('inside') === '1'}
            phase={phase && ['dawn', 'day', 'dusk', 'night'].includes(phase) ? phase : 'auto'}
            onExit={() => (window.location.href = '/')}
          />
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
);
