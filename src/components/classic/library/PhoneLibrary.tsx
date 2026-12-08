import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { useUserGames, type UserGame } from '@/hooks/use-user-games';
import { useUserGameActions } from '@/hooks/use-user-game-actions';
import { buildInventory, type StoreItem } from '@/store/data/inventory';
import { MOODS } from '@/lib/today-picker';
import { NOTE_MAX_LENGTH } from '@/lib/library-rules';
import {
  ALSO_OPTIONS,
  DEFAULT_SHELF,
  SHELF_GROUPS,
  notCountedKind,
  rowMeta,
  shelfAlsoCounts,
  shelfGroupCounts,
  shelfHours as hours,
  shelfItems,
  shelfList,
  shelfMoodCounts,
  shelfMoney as money,
  shelfShowCounts,
  type ShelfQuery,
  type ShelfShow,
  type ShelfSort,
} from '@/lib/library-shelf';
import SteamLoader from '@/components/SteamLoader';
import { Art } from '../today/TodayPanels';
import { TonightButton } from '../PlayOrTonight';
import { SteamRatingLine } from '../SteamRatingStamp';

/**
 * The Library on a phone (board PhoneLibrary): a compact header with search and SHOW / SORT / FILTER
 * menus, then one list of games; tap a row to open PLAY, STEAM PAGE, MARK PLAYED, NOTE and IGNORE.
 * Same filters and counts as the desktop shelves (src/lib/library-shelf.ts), plus ALSO (has a note,
 * ignored, not counted). The stats tabs are linked at the bottom (`/library?tab=…`).
 */

const STEP = 30;
const SHOWS: Array<[ShelfShow, string]> = [
  ['unplayed', 'UNPLAYED'],
  ['played', 'PLAYED'],
  ['all', 'EVERYTHING'],
];
const SORTS: Array<[ShelfSort, string]> = [
  ['dust', 'DUSTIEST'],
  ['oldest', 'OLDEST'],
  ['price', 'PRICIEST (TODAY)'],
  ['lastPlayed', 'LAST PLAYED'],
  ['playtime', 'MOST PLAYED'],
  ['name', 'A–Z'],
];
const MOOD_OPTS = MOODS.filter((m) => m.id !== null) as Array<{ id: string; label: string }>;
const MORE_TABS = [
  ['genres', 'GENRES'],
  ['shelf-life', 'SHELF LIFE'],
  ['dna', 'DNA'],
  ['overview', 'OVERVIEW'],
] as const;
type MenuId = 'show' | 'sort' | 'filter';
const steamPage = (appId: number) => `https://store.steampowered.com/app/${appId}`;

function Chip({ label, count, on, onClick }: { label: string; count?: number | string; on: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={on}
      className={`flex min-h-[40px] flex-none items-center gap-1.5 whitespace-nowrap border-2 px-2.5 text-xs font-bold ${
        on ? 'border-unplayed-pink bg-unplayed-pink text-[#0B0C0B]' : count === 0 ? 'border-[#2E352F] bg-[#141614] text-[#7A837A]' : 'border-[#2E352F] bg-[#141614] text-[#E8EDE8]'
      }`}
    >
      {label}
      {count !== undefined && count !== '' && <span className={on ? 'text-[#0B0C0B]' : 'text-unplayed-amber'}>{on ? '✓' : count}</span>}
    </button>
  );
}

function Row({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="font-pixel text-[8px] text-[#A8B2A8]">{title}</span>
      <div className="classic-swipe -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">{children}</div>
    </div>
  );
}

/** What opens under a tapped game. */
function GameDrawer({ item, row }: { item: StoreItem; row: UserGame | undefined }) {
  const actions = useUserGameActions();
  const [noteOpen, setNoteOpen] = useState(!!row?.notes);
  const [note, setNote] = useState(row?.notes ?? '');
  const [busy, setBusy] = useState(false);
  useEffect(() => setNote(row?.notes ?? ''), [row?.notes]);
  const run = async (fn: () => Promise<void>, done: string, fail: string) => {
    setBusy(true);
    try {
      await fn();
      toast.success(done);
    } catch {
      toast.error(fail, { description: 'Please try again.' });
    } finally {
      setBusy(false);
    }
  };
  const price = money(item.priceCents);
  const btn = 'min-h-[44px] border-[3px] border-[#2E352F] bg-[#141614] text-[13px] font-bold text-[#E8EDE8] disabled:opacity-50';
  return (
    <div className="grid grid-cols-2 gap-2 pb-3.5 pl-[58px]">
      <div className="col-span-2 -mt-1.5 flex min-h-[32px] flex-wrap items-center gap-x-3 text-xs font-bold">
        <a href={steamPage(item.appId)} target="_blank" rel="noopener noreferrer" className="text-unplayed-mint hover:text-unplayed-amber">
          STEAM PAGE ▸
        </a>
        <SteamRatingLine appId={item.appId} rating={item.steamRating} />
        {price && <span className="text-[#A8B2A8]">{price} TODAY</span>}
        {item.played && <span className="text-[#A8B2A8]">{hours(item.playtimeMinutes)} PLAYED</span>}
      </div>
      <TonightButton
        item={item}
        className="flex min-h-[44px] items-center justify-center border-[3px] border-black bg-unplayed-mint text-[13px] font-bold text-[#0B0C0B] shadow-[3px_3px_0_#000] aria-pressed:bg-unplayed-amber"
      />
      {item.played ? (
        <span className="flex min-h-[44px] items-center justify-center border-[3px] border-dashed border-[#2E352F] text-[13px] font-bold text-[#A8B2A8]">PLAYED</span>
      ) : (
        <button disabled={busy} onClick={() => run(() => actions.markAsPlayed(item.key), `Marked ${item.title} as played`, "Couldn't mark it played")} className={btn}>
          MARK PLAYED
        </button>
      )}
      <button onClick={() => setNoteOpen((o) => !o)} aria-expanded={noteOpen} className={btn}>
        {row?.notes ? '✎ NOTE' : 'NOTE'}
      </button>
      <button
        disabled={busy}
        onClick={() =>
          run(
            () => actions.setHidden(item.key, !item.hidden),
            item.hidden ? `${item.title} is back in your numbers` : `${item.title} ignored: out of your numbers`,
            "Couldn't update it",
          )
        }
        className={`${btn} !text-[#C9D1C9]`}
      >
        {item.hidden ? 'UNIGNORE' : 'IGNORE'}
      </button>
      {noteOpen && (
        <div className="col-span-2 flex flex-col gap-2">
          <textarea
            value={note}
            maxLength={NOTE_MAX_LENGTH}
            onChange={(e) => setNote(e.target.value)}
            placeholder="A note to yourself. Only you see it."
            aria-label={`Note for ${item.title}`}
            rows={3}
            className="w-full resize-y border-[3px] border-dashed border-[#2E352F] bg-[#0B0C0B] px-3 py-2 text-sm text-[#E8EDE8] placeholder:text-[#7A837A] focus:border-unplayed-mint focus:outline-none"
          />
          <div className="flex items-center gap-3">
            <button
              disabled={busy || note === (row?.notes ?? '')}
              onClick={() => run(() => actions.saveNote(item.key, note), 'Note saved', "Couldn't save the note")}
              className="min-h-[40px] border-[3px] border-black bg-unplayed-amber px-3.5 text-sm font-bold text-[#0B0C0B] disabled:opacity-50"
            >
              SAVE NOTE
            </button>
            <span className="text-xs text-[#7A837A]">
              {note.length}/{NOTE_MAX_LENGTH}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}

export default function PhoneLibrary({ initialSearch = '' }: { initialSearch?: string }) {
  const { data: rows, isLoading } = useUserGames();
  const inv = useMemo(() => buildInventory(rows ?? []), [rows]);
  const rowByKey = useMemo(() => new Map((rows ?? []).map((r) => [r.id, r])), [rows]);
  const noted = useMemo(() => new Set((rows ?? []).filter((r) => r.notes?.trim()).map((r) => r.id)), [rows]);
  const items = useMemo(() => shelfItems(inv), [inv]);

  const [query, setQuery] = useState<ShelfQuery>(() => (initialSearch ? { ...DEFAULT_SHELF, q: initialSearch, show: 'all' } : DEFAULT_SHELF));
  useEffect(() => {
    if (initialSearch) setQuery((q) => ({ ...q, q: initialSearch, show: 'all' }));
  }, [initialSearch]);
  const [menu, setMenu] = useState<MenuId | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [limit, setLimit] = useState(STEP);

  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    const down = (e: PointerEvent) => !(e.target as Element | null)?.closest?.('[data-phone-menu]') && setMenu(null);
    window.addEventListener('keydown', key);
    window.addEventListener('pointerdown', down);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('pointerdown', down);
    };
  }, [menu]);

  const q: ShelfQuery = useMemo(() => ({ ...query, noted }), [query, noted]);
  const list = useMemo(() => shelfList(items, q, (k) => rowByKey.get(k)?.last_played_date ?? null), [items, q, rowByKey]);
  const shown = list.slice(0, limit);

  const set = (patch: Partial<ShelfQuery>) => {
    setQuery((x) => ({ ...x, ...patch }));
    setLimit(STEP);
  };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const filterCount = query.moods.length + Object.values(query.filters).reduce((n, v) => n + (v?.length ?? 0), 0) + (query.also?.length ?? 0);

  if (isLoading && !rows) {
    return (
      <div className="flex flex-grow justify-center py-20">
        <SteamLoader message="Stocking the shelves…" size="md" variant="secondary" />
      </div>
    );
  }

  const showCounts = menu === 'show' ? shelfShowCounts(items, q) : null;
  const showNow = SHOWS.find((s) => s[0] === query.show)!;
  const drops: Array<[MenuId, string, string, boolean]> = [
    ['show', 'SHOW', showNow[1], false],
    ['sort', 'SORT', SORTS.find((s) => s[0] === query.sort)?.[1] ?? 'DUSTIEST', false],
    ['filter', 'FILTER', filterCount ? `${filterCount} ON` : 'NONE', filterCount > 0],
  ];

  return (
    <div className="classic-page flex-grow">
      <header data-phone-menu className="sticky top-0 z-20 flex flex-col gap-2.5 border-b-[3px] border-[#2E352F] bg-[#070807] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <h1 className="m-0 font-pixel text-xs font-normal text-unplayed-amber">LIBRARY</h1>
          <label className="flex min-h-[44px] min-w-0 flex-1 items-center gap-2 border-2 border-[#2E352F] bg-black px-2.5 focus-within:border-unplayed-mint">
            <svg aria-hidden="true" width="14" height="14" viewBox="0 0 6 6" shapeRendering="crispEdges">
              <path fill="#A8B2A8" d="M1 0h2v1h1v2h-1v1h-2v-1h-1v-2h1zM1 1v2h2v-2zM3 4h1v1h1v1h-1v-1h-1z" />
            </svg>
            <input
              type="search"
              value={query.q}
              onChange={(e) => set({ q: e.target.value })}
              placeholder={`search ${items.length.toLocaleString()}`}
              aria-label="Search your library"
              className="min-w-0 flex-1 border-0 bg-transparent text-sm text-[#E8EDE8] placeholder:text-[#7A837A] focus:outline-none"
            />
          </label>
        </div>
        <div className="relative">
          <div role="group" aria-label="View" className="grid grid-cols-3 gap-1.5">
            {drops.map(([id, cap, value, on]) => {
              const isOpen = menu === id;
              return (
                <button
                  key={id}
                  onClick={() => setMenu(isOpen ? null : id)}
                  aria-expanded={isOpen}
                  aria-haspopup="true"
                  className={`flex min-h-[50px] min-w-0 flex-col items-start justify-center gap-[3px] border-2 px-2 py-1 text-left text-xs font-bold text-[#E8EDE8] ${
                    isOpen ? 'border-unplayed-mint bg-[#0B0C0B]' : on ? 'border-unplayed-pink bg-[#24162A]' : 'border-[#2E352F] bg-[#0B0C0B]'
                  }`}
                >
                  <span className={`font-pixel text-[9px] ${on ? 'text-unplayed-pink' : 'text-[#A8B2A8]'}`}>{cap}</span>
                  <span className="flex w-full justify-between gap-1">
                    <span className="truncate">{value}</span>
                    <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
                  </span>
                </button>
              );
            })}
          </div>
          {menu && (
            <div
              role="dialog"
              aria-label={menu.toUpperCase()}
              className="absolute inset-x-0 top-[calc(100%+6px)] flex max-h-[calc(100dvh-220px)] flex-col gap-3 overflow-y-auto border-[3px] border-unplayed-mint bg-[#0B0C0B] p-3 shadow-[6px_6px_0_#000]"
            >
              {menu === 'show' && (
                <Row title="SHOW">
                  {SHOWS.map(([id, label]) => (
                    <Chip key={id} label={label} count={showCounts?.[id]} on={query.show === id} onClick={() => (set({ show: id }), setMenu(null))} />
                  ))}
                </Row>
              )}
              {menu === 'sort' && (
                <div className="flex flex-col gap-1.5">
                  <span className="font-pixel text-[8px] text-[#A8B2A8]">SORT BY</span>
                  <div className="flex flex-wrap gap-1.5">
                    {SORTS.map(([id, label]) => (
                      <Chip key={id} label={label} on={query.sort === id} onClick={() => (set({ sort: id }), setMenu(null))} />
                    ))}
                  </div>
                </div>
              )}
              {menu === 'filter' && (
                <>
                  <Row title="MOOD">
                    {(() => {
                      const counts = shelfMoodCounts(items, q, MOOD_OPTS.map((x) => x.id));
                      return MOOD_OPTS.map((m, k) => (
                        <Chip key={m.id} label={m.label} count={counts[k]} on={query.moods.includes(m.id)} onClick={() => set({ moods: toggle(query.moods, m.id) })} />
                      ));
                    })()}
                  </Row>
                  {SHELF_GROUPS.map((g) => {
                    const v = query.filters[g.id] ?? [];
                    const counts = shelfGroupCounts(items, q, g);
                    return (
                      <Row key={g.id} title={g.cap}>
                        {g.opts.map(([val, label], k) => (
                          <Chip key={val} label={label} count={counts[k]} on={v.includes(val)} onClick={() => set({ filters: { ...query.filters, [g.id]: toggle(v, val) } })} />
                        ))}
                      </Row>
                    );
                  })}
                  <Row title="ALSO">
                    {(() => {
                      const counts = shelfAlsoCounts(items, q);
                      return ALSO_OPTIONS.map(([id, label], k) => (
                        <Chip key={id} label={label} count={counts[k]} on={(query.also ?? []).includes(id)} onClick={() => set({ also: toggle(query.also ?? [], id) })} />
                      ));
                    })()}
                  </Row>
                  {filterCount > 0 && (
                    <button onClick={() => set({ moods: [], filters: {}, also: [] })} className="self-start bg-transparent text-[13px] font-bold text-unplayed-mint">
                      CLEAR
                    </button>
                  )}
                </>
              )}
              <button onClick={() => setMenu(null)} className="min-h-[44px] flex-none border-[3px] border-black bg-unplayed-mint text-[13px] font-bold text-[#0B0C0B]">
                DONE
              </button>
            </div>
          )}
        </div>
      </header>

      <main id="main-content" className="px-4 pb-10">
        <p aria-live="polite" className="m-0 pt-3 text-xs font-bold text-[#A8B2A8]">
          {list.length.toLocaleString()} {list.length === 1 ? 'GAME' : 'GAMES'}
          {query.q.trim() ? ` MATCHING "${query.q.trim().toUpperCase()}"` : ''}
        </p>
        {!inv.owned ? (
          <p className="m-0 py-10 text-[#C9D1C9]">
            Nothing on the shelves yet.{' '}
            <Link to="/" className="font-bold text-unplayed-mint">
              LINK STEAM ON TODAY ▸
            </Link>
          </p>
        ) : !shown.length ? (
          <p className="m-0 py-10 text-center text-[#A8B2A8]">Nothing on the shelf matches that. Try FILTER · CLEAR, or SHOW · EVERYTHING.</p>
        ) : (
          <ul className="m-0 flex list-none flex-col p-0">
            {shown.map((i) => {
              const isOpen = open === i.key;
              const kind = notCountedKind(i);
              const dust = i.dustScore == null ? null : Math.round(i.dustScore);
              return (
                <li key={i.key} className="border-b-2 border-dotted border-[#2E352F]">
                  <button
                    onClick={() => setOpen(isOpen ? null : i.key)}
                    aria-expanded={isOpen}
                    className={`flex w-full items-center gap-3 bg-transparent py-3 text-left text-[#E8EDE8] ${i.hidden ? 'opacity-60' : ''}`}
                  >
                    <span className="relative block h-[69px] w-[46px] flex-none overflow-hidden border-[3px] border-black bg-[repeating-linear-gradient(135deg,#2E3A2A_0_8px,#222622_8px_16px)] shadow-[3px_3px_0_#000]">
                      <Art item={i} className="h-full w-full object-cover" />
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="line-clamp-2 text-sm font-bold uppercase leading-tight">{i.title}</span>
                      <span className="truncate text-xs text-[#A8B2A8]">{rowMeta(i)}</span>
                      {kind ? (
                        <span className="text-[11px] font-bold text-[#A8B2A8]">NOT COUNTED</span>
                      ) : dust != null ? (
                        <span className="flex items-center gap-2">
                          <span role="img" aria-label={`Dust ${dust} of 100`} className="block h-2 flex-1 border-2 border-[#2E352F] bg-black">
                            <span className={`block h-full ${dust >= 60 ? 'bg-[#FF3C38]' : 'bg-unplayed-amber'}`} style={{ width: `${Math.min(100, Math.max(0, dust))}%` }} />
                          </span>
                          <span className="min-w-[26px] text-right text-xs font-bold text-unplayed-amber">{dust}</span>
                        </span>
                      ) : null}
                    </span>
                  </button>
                  {isOpen && <GameDrawer item={i} row={rowByKey.get(i.key)} />}
                </li>
              );
            })}
          </ul>
        )}
        {list.length > shown.length && (
          <button
            onClick={() => setLimit((n) => n + STEP)}
            className="mt-4 min-h-[44px] w-full border-[3px] border-[#2E352F] bg-[#141614] text-[13px] font-bold text-[#E8EDE8]"
          >
            SHOW {Math.min(STEP, list.length - shown.length)} MORE ({(list.length - shown.length).toLocaleString()} LEFT)
          </button>
        )}
        {inv.owned > 0 && (
          <nav aria-label="Library stats" className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-bold">
            <span className="font-pixel text-[8px] text-[#A8B2A8]">MORE</span>
            {MORE_TABS.map(([id, label]) => (
              <Link key={id} to={`/library?tab=${id}`} className="text-unplayed-mint hover:text-unplayed-amber">
                {label} ▸
              </Link>
            ))}
          </nav>
        )}
      </main>
    </div>
  );
}
