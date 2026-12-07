import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/AuthContext';
import { useUserGames } from '@/hooks/use-user-games';
import { buildInventory } from '@/store/data/inventory';
import { shelfIntro } from '@/lib/library-shelf';
import SteamLoader from '@/components/SteamLoader';
import LibraryOverview from '@/components/LibraryOverview';
import LibraryGenresTab from '@/components/LibraryGenresTab';
import LibraryShelfLifeTab from '@/components/LibraryShelfLifeTab';
import LibraryGameDNA from '@/components/LibraryGameDNA';
import LibraryShelves, { type ShelfView } from './LibraryShelves';

const TABS = [
  ['shelves', 'SHELVES'],
  ['genres', 'GENRES'],
  ['shelf-life', 'SHELF LIFE'],
  ['dna', 'DNA'],
  ['overview', 'OVERVIEW'],
] as const;
type TabId = (typeof TABS)[number][0];
const isTab = (t: string | null): t is TabId => TABS.some(([id]) => id === t);

/**
 * Classic v2's Library (board V2Library): every game you own on one set of shelves, plus the old page's
 * other four tabs. `?q=` (the header's "Find a game") opens the shelves searched; `?tab=` picks a tab.
 */
export default function ClassicLibrary() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const tab: TabId = isTab(params.get('tab')) ? (params.get('tab') as TabId) : 'shelves';
  const [view, setView] = useState<ShelfView>('grid');
  const { data: rows, isLoading } = useUserGames();
  const inv = useMemo(() => buildInventory(rows ?? []), [rows]);

  // Z toggles ZEN on the shelves (not while typing)
  useEffect(() => {
    if (tab !== 'shelves') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key.toLowerCase() !== 'z' || e.metaKey || e.ctrlKey || e.altKey) return;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      setView((v) => (v === 'zen' ? 'grid' : 'zen'));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab]);

  const pickTab = (id: TabId) => {
    const next = new URLSearchParams(params);
    if (id === 'shelves') next.delete('tab');
    else next.set('tab', id);
    setParams(next, { replace: true });
  };

  let body: JSX.Element;
  if (!user) {
    body = (
      <p className="m-0 text-[#C9D1C9]">
        Your shelves live here once you're a member.{' '}
        <Link to="/auth" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
          JOIN ▸
        </Link>
      </p>
    );
  } else if (isLoading && !rows) {
    body = (
      <div className="flex justify-center py-20">
        <SteamLoader message="Stocking the shelves..." size="md" variant="secondary" />
      </div>
    );
  } else if (!inv.owned) {
    body = (
      <p className="m-0 text-[#C9D1C9]">
        Nothing on the shelves yet.{' '}
        <Link to="/" className="font-bold text-unplayed-mint hover:text-unplayed-amber">
          LINK STEAM ON TODAY ▸
        </Link>
      </p>
    );
  } else {
    body = (
      <div>
        <div role="tablist" aria-label="Library" className="flex gap-1.5 overflow-x-auto pl-1.5">
          {TABS.map(([id, label]) => (
            <button
              key={id}
              role="tab"
              aria-selected={tab === id}
              onClick={() => pickTab(id)}
              className={`relative whitespace-nowrap border-[3px] border-b-0 px-3 py-2.5 font-pixel text-[9px] md:px-3.5 md:py-3 md:text-[11px] ${
                tab === id ? 'top-[3px] z-[1] border-[#2E352F] bg-[#141614] text-unplayed-amber' : 'border-[#2E352F] bg-[#0E100E] text-[#A8B2A8] hover:text-[#E8EDE8]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <section role="tabpanel" className="classic-panel flex flex-col gap-5 px-3 pb-5 pt-4 md:px-[22px] md:pb-[26px] md:pt-[22px]">
          {tab === 'shelves' && <LibraryShelves inv={inv} rows={rows ?? []} initialSearch={search} view={view} onExitZen={() => setView('grid')} />}
          {tab === 'genres' && <LibraryGenresTab />}
          {tab === 'shelf-life' && <LibraryShelfLifeTab />}
          {tab === 'dna' && <LibraryGameDNA />}
          {tab === 'overview' && <LibraryOverview />}
        </section>
      </div>
    );
  }

  const viewChip = (id: ShelfView, label: React.ReactNode) => (
    <button
      onClick={() => setView(id)}
      aria-pressed={view === id}
      className={`flex min-h-[34px] items-center whitespace-nowrap border-[3px] px-2.5 text-xs font-bold ${
        view === id ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] bg-transparent text-[#C9D1C9] hover:text-[#E8EDE8]'
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="classic-page flex-grow">
      <main id="main-content" className="mx-auto flex max-w-[1240px] flex-col gap-7 px-4 pb-16 pt-8 md:gap-9 md:px-8 md:pb-16 md:pt-11">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:gap-6">
          <div className="min-w-0 flex-1">
            <h1 className="m-0 font-vt text-[56px] font-normal leading-[0.9] text-white [text-shadow:4px_4px_0_#000] md:text-[84px]">LIBRARY</h1>
            {user && inv.owned > 0 && <p className="m-0 mt-2.5 max-w-[70ch] text-[#C9D1C9]">{shelfIntro(inv)}</p>}
          </div>
          {user && inv.owned > 0 && tab === 'shelves' && (
            <div className="flex gap-2">
              {viewChip('grid', 'GRID')}
              {viewChip('list', 'LIST')}
              {viewChip(
                'zen',
                <>
                  ZEN <span className="classic-key ml-1.5 hidden md:inline-block">Z</span>
                </>,
              )}
            </div>
          )}
        </div>
        {body}
      </main>
    </div>
  );
}
