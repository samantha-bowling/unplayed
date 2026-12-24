/**
 * Dev-only preview of the store, outside the app's router (App.tsx is off limits until the
 * DB cleanup merges). Run `bun run dev` and open /store-preview.html. Not part of the production
 * build: Vite only bundles index.html.
 *
 * Query params: ?demo=1 (invented stock) · ?mode=game|lite · ?inside=1 · ?phase=dawn|day|dusk|night · ?rows=380 (pixel size)
 *   ?fixture=<name> loads fixtures.local/<name>-library.json (exported user_games rows, UserGame shape)
 *   and, if present, fixtures.local/<name>-sales.json (a saved get-sales response) and <name>-arcade.json
 *   (sample leaderboards and clean score for the arcade cabinets), and <name>-member.json (the name, Steam
 *   avatar url and tagline for the membership card), and <name>-counts.json (everyone's numbers for its
 *   games, `{ [appId]: CrowdCount }`, as get_library_counts answers). fixtures.local/ is
 *   gitignored (*.local): real libraries never go in the repo.
 *   ?member=new|linked|private (with a fixture) walks through a new member's first visit: the application,
 *   the delivery and a pretend import that fills the shelves with the fixture, or a private library.
 *   ?steam=2009-06-10 (with a fixture): when the Steam account was made (the party room's cake).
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
import { setPixelRows } from '../engine/pixelRenderer';
import { setLibraryCountsSource, type CrowdCount } from '../data/libraryCounts';

const params = new URLSearchParams(window.location.search);
const mode = params.get('mode');
const phase = params.get('phase') as Phase | null;
const rows = Number(params.get('rows'));
if (rows >= 100 && rows <= 2000) setPixelRows(rows); // ?rows=380: tune the pixel size by eye

const fixtureName = params.get('fixture');
async function loadFixture() {
  if (!fixtureName || !/^[\w-]+$/.test(fixtureName)) return undefined;
  const get = async (suffix: string) => {
    const r = await fetch(`/fixtures.local/${fixtureName}-${suffix}.json`);
    // the dev server answers missing files with index.html, so check it's really JSON
    if (!r.ok || !(r.headers.get('content-type') ?? '').includes('json')) return undefined;
    return r.json().catch(() => undefined);
  };
  const rows = await get('library');
  const counts = (await get('counts')) as Record<string, CrowdCount> | undefined;
  if (counts) setLibraryCountsSource(async (ids) => new Map(ids.filter((id) => counts[id]).map((id) => [id, counts[id]])));
  const member = params.get('member');
  const newMember = member === 'new' || member === 'linked' || member === 'private' ? (member as 'new' | 'linked' | 'private') : undefined;
  return rows ? { rows, sales: await get('sales'), arcade: await get('arcade'), newMember, member: { ...(await get('member')), steamSince: params.get('steam') ?? undefined } } : undefined;
}

const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 5 * 60 * 1000, refetchOnWindowFocus: false } } });

loadFixture().then((fixture) => createRoot(document.getElementById('root')!).render(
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
            fixture={fixture}
            // the dev preview keeps the Backlog open (the live site has it closed); ?backlog=0 to see it shut
            backlogOpen={params.get('backlog') !== '0'}
          />
        </Suspense>
      </AuthProvider>
    </BrowserRouter>
  </QueryClientProvider>,
));
