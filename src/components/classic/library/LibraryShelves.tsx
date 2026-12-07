import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';
import type { Inventory, StoreItem } from '@/store/data/inventory';
import type { UserGame } from '@/hooks/use-user-games';
import { useUserGameActions } from '@/hooks/use-user-game-actions';
import { MOODS } from '@/lib/today-picker';
import { NOTE_MAX_LENGTH } from '@/lib/library-rules';
import {
  DEFAULT_SHELF,
  SHELF_GROUPS,
  SHOW_OPTIONS,
  SORT_OPTIONS,
  notCountedKind,
  pageWindow,
  shelfGroupCounts,
  shelfItems,
  shelfList,
  shelfMoodCounts,
  type ShelfQuery,
} from '@/lib/library-shelf';
import { releaseYear } from '@/lib/today-picker';
import FloatingIcons from '@/components/FloatingIcons';
import FloatingGameNames from '@/components/FloatingGameNames';
import { Art } from '../today/TodayPanels';

const steamPage = (appId: number) => `https://store.steampowered.com/app/${appId}`;
const PAGE_SIZES = [12, 24, 48, 96];
const MOOD_OPTS = MOODS.filter((m) => m.id !== null) as Array<{ id: string; label: string }>;
type MenuId = 'show' | 'sort' | 'mood' | 'size' | (typeof SHELF_GROUPS)[number]['id'];
export type ShelfView = 'grid' | 'list' | 'zen';

const hours = (min: number) => (min >= 60 ? `${Math.round(min / 60).toLocaleString()} H` : min > 0 ? `${min} MIN` : '0 H');
const money = (cents: number | null) => (cents == null ? null : cents === 0 ? 'FREE' : `$${(cents / 100).toFixed(2)}`);

/** SEALED · 2009 / PLAYED 12 H · 2016 / SOFTWARE · 2018 / IGNORED · 2007 */
function metaLine(i: StoreItem): string {
  const year = releaseYear(i.releaseDate);
  const kind = notCountedKind(i);
  const what = i.hidden ? 'IGNORED' : kind ? kind : i.played ? `PLAYED ${hours(i.playtimeMinutes)}` : 'SEALED';
  return year ? `${what} · ${year}` : what;
}

function DustBadge({ item }: { item: StoreItem }) {
  if (notCountedKind(item)) {
    return <span className="absolute right-1.5 top-1.5 border-2 border-black bg-[#2E352F] px-1 text-[10px] font-bold text-[#E8EDE8] md:text-[11px]">NOT COUNTED</span>;
  }
  if (item.dustScore == null) return null;
  const d = Math.round(item.dustScore);
  return (
    <span className={`absolute right-1.5 top-1.5 border-2 border-black px-1 text-[10px] font-bold text-[#0B0C0B] md:text-[11px] ${d >= 60 ? 'bg-[#FF3C38]' : 'bg-unplayed-amber'}`}>
      DUST {d}
    </span>
  );
}

/** One dropdown in the toolbar: a caption, its value, and a menu of options under it. */
function Menu({
  id,
  cap,
  value,
  on,
  open,
  setOpen,
  wide,
  children,
}: {
  id: MenuId;
  cap?: string;
  value: string;
  on: boolean;
  open: MenuId | null;
  setOpen: (m: MenuId | null) => void;
  wide?: boolean;
  children: React.ReactNode;
}) {
  const isOpen = open === id;
  return (
    <div data-shelf-menu className="relative">
      <button
        onClick={() => setOpen(isOpen ? null : id)}
        aria-expanded={isOpen}
        aria-haspopup="true"
        className={`flex min-h-[40px] items-center gap-2 whitespace-nowrap border-[3px] px-3 text-[13px] font-bold text-[#E8EDE8] ${
          isOpen ? 'border-unplayed-mint bg-[#0B0C0B]' : on ? 'border-unplayed-pink bg-[#24162A]' : 'border-[#2E352F] bg-[#0B0C0B]'
        }`}
      >
        {cap && <span className={`font-normal ${on ? 'text-unplayed-pink' : 'text-[#A8B2A8]'}`}>{cap}</span>}
        {value}
        <span aria-hidden="true">{isOpen ? '▴' : '▾'}</span>
      </button>
      {isOpen && (
        <div
          role="menu"
          className={`absolute left-0 top-[calc(100%+6px)] z-30 flex max-w-[calc(100vw-32px)] flex-col gap-1.5 border-[3px] border-unplayed-mint bg-[#0B0C0B] p-2.5 shadow-[6px_6px_0_#000] ${wide ? 'w-[520px]' : 'w-[260px]'}`}
        >
          {children}
        </div>
      )}
    </div>
  );
}

function Option({ label, on, count, onClick, multi }: { label: string; on: boolean; count?: number | null; onClick: () => void; multi?: boolean }) {
  return (
    <button
      role={multi ? 'menuitemcheckbox' : 'menuitemradio'}
      aria-checked={on}
      onClick={onClick}
      className={`flex min-h-[38px] items-center justify-between gap-2 border-2 px-2.5 text-left text-xs font-bold ${
        on ? 'border-unplayed-pink bg-unplayed-pink text-[#0B0C0B]' : count === 0 ? 'border-[#2E352F] bg-[#141614] text-[#7A837A]' : 'border-[#2E352F] bg-[#141614] text-[#E8EDE8]'
      }`}
    >
      <span>
        {multi ? (on ? '■ ' : '□ ') : ''}
        {label}
      </span>
      {count != null && <span className={on ? 'text-[#0B0C0B]' : 'text-unplayed-amber'}>{count}</span>}
    </button>
  );
}

/** The selected game, under the shelves: everything the old game card did. */
function Drawer({ item, row, onClose }: { item: StoreItem; row: UserGame | undefined; onClose: () => void }) {
  const actions = useUserGameActions();
  const [noteOpen, setNoteOpen] = useState(!!row?.notes);
  const [note, setNote] = useState(row?.notes ?? '');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    setNote(row?.notes ?? '');
    setNoteOpen(!!row?.notes);
  }, [item.key, row?.notes]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [item.key]);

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
  const year = releaseYear(item.releaseDate);
  const price = money(item.priceCents);
  const kind = notCountedKind(item);
  const btn = 'classic-btn bg-[#2E352F] px-3.5 text-sm !text-[#E8EDE8] md:text-[15px]';

  return (
    <section
      ref={ref}
      aria-label={`Selected: ${item.title}`}
      className="flex flex-col gap-4 border-[3px] border-unplayed-pink bg-[#0E100E] p-3.5 shadow-[4px_4px_0_#000] sm:flex-row sm:gap-5 md:p-4"
    >
      <span className="relative block aspect-[2/3] w-[96px] flex-none overflow-hidden border-[3px] border-black bg-[repeating-linear-gradient(135deg,#3A2E1C_0_10px,#463722_10px_20px)] sm:w-[120px]">
        <Art item={item} className="h-full w-full object-cover" />
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <div className="flex items-start justify-between gap-3">
          <span className="font-pixel text-[9px] text-unplayed-pink">SELECTED{kind ? ` · NOT COUNTED (${kind})` : item.hidden ? ' · IGNORED' : ''}</span>
          <button onClick={onClose} aria-label="Close" className="min-h-[32px] min-w-[32px] bg-transparent text-lg font-bold text-[#A8B2A8] hover:text-unplayed-amber">
            ×
          </button>
        </div>
        <h3 className="m-0 font-vt text-[34px] font-normal leading-[0.9] text-white [text-shadow:3px_3px_0_#000] md:text-[48px]">{item.title}</h3>
        <div className="flex flex-wrap gap-x-[18px] gap-y-1 text-sm font-bold">
          {item.dustScore != null && !kind && <span className="text-unplayed-amber">DUST {Math.round(item.dustScore)}</span>}
          {item.metacritic ? <span className="text-unplayed-mint">METACRITIC {item.metacritic}</span> : null}
          {year && <span className="text-[#E8EDE8]">RELEASED {year}</span>}
          {price && <span className="text-[#E8EDE8]">{price} TODAY</span>}
          <span className="text-[#A8B2A8]">{hours(item.playtimeMinutes)} PLAYED</span>
        </div>
        <div className="flex flex-wrap gap-2.5 pt-1">
          <a href={`steam://run/${item.appId}`} className="classic-btn bg-unplayed-mint px-3.5 text-sm text-[#0B0C0B] md:text-[15px]">
            ▶ PLAY
          </a>
          <a href={steamPage(item.appId)} target="_blank" rel="noopener noreferrer" className={btn}>
            STEAM PAGE
          </a>
          <button onClick={() => setNoteOpen((o) => !o)} aria-expanded={noteOpen} className={btn}>
            ✎ NOTE
          </button>
          {!item.played && (
            <button disabled={busy} onClick={() => run(() => actions.markAsPlayed(item.key), `Marked ${item.title} as played`, "Couldn't mark it played")} className={btn}>
              MARK PLAYED
            </button>
          )}
          <button
            disabled={busy}
            onClick={() =>
              run(
                () => actions.setHidden(item.key, !item.hidden),
                item.hidden ? `${item.title} is back in your numbers` : `${item.title} ignored: out of your numbers`,
                "Couldn't update it",
              )
            }
            className={btn}
          >
            {item.hidden ? 'UNIGNORE' : 'IGNORE'}
          </button>
        </div>
        {noteOpen && (
          <div className="flex flex-col gap-2">
            <textarea
              value={note}
              maxLength={NOTE_MAX_LENGTH}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add your thoughts about this game..."
              aria-label={`Note for ${item.title}`}
              rows={3}
              className="w-full resize-y border-[3px] border-dashed border-[#2E352F] bg-[#0B0C0B] px-3 py-2 text-sm text-[#E8EDE8] placeholder:text-[#7A837A] focus:border-unplayed-mint focus:outline-none"
            />
            <div className="flex items-center gap-3">
              <button
                disabled={busy || note === (row?.notes ?? '')}
                onClick={() => run(() => actions.saveNote(item.key, note), 'Note saved', "Couldn't save the note")}
                className="classic-btn bg-unplayed-amber px-3.5 text-sm text-[#0B0C0B]"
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
    </section>
  );
}

export default function LibraryShelves({
  inv,
  rows,
  initialSearch = '',
  view,
  onExitZen,
}: {
  inv: Inventory;
  rows: UserGame[];
  initialSearch?: string;
  view: ShelfView;
  onExitZen: () => void;
}) {
  // arriving from the header's "Find a game": search everything, played or not
  const [query, setQuery] = useState<ShelfQuery>(() => (initialSearch ? { ...DEFAULT_SHELF, q: initialSearch, show: 'all' } : DEFAULT_SHELF));
  useEffect(() => {
    if (initialSearch) setQuery((q) => ({ ...q, q: initialSearch, show: 'all' }));
  }, [initialSearch]);
  const [pageSize, setPageSize] = useState(12);
  const [page, setPage] = useState(1);
  const [menu, setMenu] = useState<MenuId | null>(null);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!menu) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null);
    const down = (e: MouseEvent) => !(e.target as Element | null)?.closest?.('[data-shelf-menu]') && setMenu(null);
    window.addEventListener('keydown', key);
    window.addEventListener('mousedown', down);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('mousedown', down);
    };
  }, [menu]);

  const rowByKey = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);
  const items = useMemo(() => shelfItems(inv), [inv]);
  const list = useMemo(() => shelfList(items, query, (k) => rowByKey.get(k)?.last_played_date ?? null), [items, query, rowByKey]);
  const pages = Math.max(1, Math.ceil(list.length / pageSize));
  const current = Math.min(page, pages);
  const shown = list.slice((current - 1) * pageSize, current * pageSize);
  const sel = selected ? items.find((i) => i.key === selected) ?? null : null;

  const set = (patch: Partial<ShelfQuery>) => {
    setQuery((q) => ({ ...q, ...patch }));
    setPage(1);
  };
  const anyFilter = query.moods.length > 0 || Object.values(query.filters).some((v) => v && v.length) || !!query.q.trim();
  const groupValue = (id: (typeof SHELF_GROUPS)[number]['id']) => {
    const g = SHELF_GROUPS.find((x) => x.id === id)!;
    const v = query.filters[id] ?? [];
    const lab = (x: string) => g.opts.find((o) => o[0] === x)?.[1] ?? x;
    return !v.length ? 'ANY' : v.length === 1 ? lab(v[0]) : `${lab(v[0])} +${v.length - 1}`;
  };
  const moodValue = !query.moods.length
    ? 'ANY'
    : `${MOOD_OPTS.find((m) => m.id === query.moods[0])?.label ?? query.moods[0]}${query.moods.length > 1 ? ` +${query.moods.length - 1}` : ''}`;
  const moodCounts = menu === 'mood' ? shelfMoodCounts(items, query, MOOD_OPTS.map((m) => m.id)) : [];

  if (view === 'zen') {
    // ZEN: the names on this page drift by; Z or EXIT ZEN brings the shelves back
    return (
      <div className="fixed inset-0 z-[9999] h-screen w-screen overflow-hidden bg-black">
        <button
          onClick={onExitZen}
          className="absolute left-4 top-4 z-10 min-h-[40px] border-[3px] border-[#2E352F] bg-black/60 px-3 text-xs font-bold text-[#C9D1C9] opacity-50 transition-opacity hover:opacity-100 focus:opacity-100"
        >
          EXIT ZEN <span className="classic-key ml-1">Z</span>
        </button>
        <div className="absolute inset-0 overflow-hidden">
          <FloatingIcons count={5} />
          <FloatingGameNames gameNames={shown.map((i) => i.title)} count={Math.min(shown.length, 24)} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      {/* toolbar */}
      <div className="flex flex-wrap items-center gap-2.5">
        <label className="flex min-h-[40px] min-w-[200px] flex-[1_1_220px] items-center gap-2 border-[3px] border-unplayed-mint bg-[#0B0C0B] px-3 text-sm">
          <span aria-hidden="true" className="text-[#A8B2A8]">
            ⌕
          </span>
          <input
            type="search"
            value={query.q}
            onChange={(e) => set({ q: e.target.value })}
            placeholder={`Search ${items.length.toLocaleString()} games`}
            aria-label="Search your library"
            className="w-full bg-transparent font-bold text-[#E8EDE8] placeholder:text-[#A8B2A8] focus:outline-none"
          />
        </label>
        <Menu id="show" cap="SHOW" value={SHOW_OPTIONS.find((o) => o[0] === query.show)![1]} on={false} open={menu} setOpen={setMenu}>
          {SHOW_OPTIONS.map(([id, label]) => (
            <Option key={id} label={label} on={query.show === id} onClick={() => (set({ show: id }), setMenu(null))} />
          ))}
        </Menu>
        <Menu id="sort" cap="SORT" value={SORT_OPTIONS.find((o) => o[0] === query.sort)![1]} on={false} open={menu} setOpen={setMenu}>
          {SORT_OPTIONS.map(([id, label]) => (
            <Option key={id} label={label} on={query.sort === id} onClick={() => (set({ sort: id }), setMenu(null))} />
          ))}
        </Menu>
        <Menu id="mood" cap="MOOD" value={moodValue} on={query.moods.length > 0} open={menu} setOpen={setMenu} wide>
          <span className="flex items-baseline justify-between px-0.5 pb-1">
            <span className="font-pixel text-[8px] text-unplayed-pink">MOOD · PICK ANY</span>
            <span className="text-[11px] text-[#A8B2A8]">same moods as the picker</span>
          </span>
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
            {MOOD_OPTS.map((m, k) => (
              <Option
                key={m.id}
                multi
                label={m.label}
                count={moodCounts[k]}
                on={query.moods.includes(m.id)}
                onClick={() => set({ moods: query.moods.includes(m.id) ? query.moods.filter((x) => x !== m.id) : [...query.moods, m.id] })}
              />
            ))}
          </div>
        </Menu>
        {SHELF_GROUPS.map((g) => {
          const v = query.filters[g.id] ?? [];
          const counts = menu === g.id ? shelfGroupCounts(items, query, g) : [];
          return (
            <Menu key={g.id} id={g.id} cap={g.cap} value={groupValue(g.id)} on={v.length > 0} open={menu} setOpen={setMenu} wide={g.opts.length > 4}>
              <div className={`grid gap-1.5 ${g.opts.length > 4 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {g.opts.map(([val, label], k) => {
                  const on = v.includes(val);
                  return (
                    <Option
                      key={val}
                      multi
                      label={label}
                      count={counts[k]}
                      on={on}
                      onClick={() => set({ filters: { ...query.filters, [g.id]: on ? v.filter((x) => x !== val) : [...v, val] } })}
                    />
                  );
                })}
              </div>
            </Menu>
          );
        })}
        <Menu id="size" value={`${pageSize} / PAGE`} on={false} open={menu} setOpen={setMenu}>
          {PAGE_SIZES.map((n) => (
            <Option key={n} label={`${n} PER PAGE`} on={pageSize === n} onClick={() => (setPageSize(n), setPage(1), setMenu(null))} />
          ))}
        </Menu>
        <button
          onClick={() => set({ hideIgnored: !query.hideIgnored })}
          aria-pressed={query.hideIgnored}
          className={`min-h-[34px] whitespace-nowrap border-[3px] px-2.5 text-xs font-bold ${
            query.hideIgnored ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] bg-transparent text-[#C9D1C9]'
          }`}
        >
          {query.hideIgnored ? '■' : '□'} HIDE IGNORED
        </button>
        {anyFilter && (
          <button onClick={() => set({ q: '', moods: [], filters: {} })} className="min-h-[34px] bg-transparent px-1 text-[13px] font-bold text-unplayed-mint hover:text-unplayed-amber">
            CLEAR
          </button>
        )}
      </div>

      <div aria-live="polite" className="flex flex-wrap justify-between gap-2 text-xs font-bold text-[#A8B2A8]">
        <span>
          {list.length.toLocaleString()} {list.length === 1 ? 'GAME' : 'GAMES'}
          {list.length > pageSize ? ` · SHOWING ${((current - 1) * pageSize + 1).toLocaleString()}-${Math.min(current * pageSize, list.length).toLocaleString()}` : ''}
        </span>
        {pages > 1 && (
          <span>
            PAGE {current} OF {pages}
          </span>
        )}
      </div>

      {/* the shelves */}
      {!shown.length ? (
        <p className="m-0 py-10 text-center text-[#A8B2A8]">Nothing on the shelf matches that. Try CLEAR, or SHOW · EVERYTHING.</p>
      ) : view === 'grid' ? (
        <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-5 p-0 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 lg:gap-x-[22px] lg:gap-y-[26px]">
          {shown.map((i) => (
            <li key={i.key} className="flex min-w-0 flex-col gap-1.5">
              <button
                onClick={() => setSelected(selected === i.key ? null : i.key)}
                aria-pressed={selected === i.key}
                aria-label={`${i.title}, ${metaLine(i).toLowerCase()}`}
                className={`relative block aspect-[2/3] overflow-hidden border-[3px] bg-[repeating-linear-gradient(135deg,#3B2433_0_10px,#1F3A33_10px_20px)] p-0 text-left shadow-[4px_4px_0_#000] transition-transform hover:-translate-y-0.5 ${
                  selected === i.key ? 'border-unplayed-pink' : 'border-black'
                } ${i.hidden ? 'opacity-60' : ''}`}
              >
                <span className="absolute inset-0 flex items-end p-2 font-vt text-lg leading-[0.95] text-white [text-shadow:2px_2px_0_#000] md:text-[22px]">{i.title.toUpperCase()}</span>
                <Art item={i} className="absolute inset-0 h-full w-full object-cover" />
                <DustBadge item={i} />
              </button>
              <span className="line-clamp-2 text-xs font-bold leading-tight text-[#E8EDE8]">{i.title}</span>
              <span className="text-[11px] font-bold text-[#A8B2A8] md:text-xs">{metaLine(i)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <ul className="m-0 flex list-none flex-col p-0">
          {shown.map((i) => (
            <li key={i.key}>
              <button
                onClick={() => setSelected(selected === i.key ? null : i.key)}
                aria-pressed={selected === i.key}
                className={`flex min-h-[52px] w-full items-center gap-3 border-b-2 border-dotted border-[#2E352F] bg-transparent px-1 py-1.5 text-left hover:bg-[#1A1D1A] ${
                  selected === i.key ? 'outline outline-[3px] outline-unplayed-pink' : ''
                } ${i.hidden ? 'opacity-60' : ''}`}
              >
                <span className="relative block h-[36px] w-[76px] flex-none overflow-hidden border-2 border-black bg-[repeating-linear-gradient(135deg,#2A2A3E_0_8px,#33334A_8px_16px)]">
                  <Art item={i} wide className="h-full w-full object-cover" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-bold text-[#E8EDE8]">{i.title}</span>
                  <span className="block text-[11px] font-bold text-[#A8B2A8]">{metaLine(i)}</span>
                </span>
                <span className="hidden w-[90px] text-right text-xs font-bold text-[#C9D1C9] sm:block">{money(i.priceCents) ?? ''}</span>
                <span className="w-[96px] text-right text-xs font-bold">
                  {notCountedKind(i) ? (
                    <span className="text-[#A8B2A8]">NOT COUNTED</span>
                  ) : i.dustScore != null ? (
                    <span className={Math.round(i.dustScore) >= 60 ? 'text-[#FF3C38]' : 'text-unplayed-amber'}>DUST {Math.round(i.dustScore)}</span>
                  ) : null}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {sel && <Drawer item={sel} row={rowByKey.get(sel.key)} onClose={() => setSelected(null)} />}

      {pages > 1 && (
        <nav aria-label="Pages" className="flex flex-wrap justify-center gap-2 font-bold">
          <button disabled={current <= 1} onClick={() => setPage(current - 1)} className="min-h-[36px] border-[3px] border-[#2E352F] px-2.5 text-xs text-[#C9D1C9] disabled:opacity-40">
            ◀ PREV
          </button>
          {pageWindow(current, pages).map((p, k) =>
            p === null ? (
              <span key={`gap-${k}`} aria-hidden="true" className="grid min-h-[36px] place-items-center px-1 text-[#7A837A]">
                …
              </span>
            ) : (
              <button
                key={p}
                onClick={() => setPage(p)}
                aria-current={p === current ? 'page' : undefined}
                className={`min-h-[36px] min-w-[36px] border-[3px] px-2 text-xs ${p === current ? 'border-unplayed-mint bg-unplayed-mint text-[#0B0C0B]' : 'border-[#2E352F] text-[#C9D1C9]'}`}
              >
                {p}
              </button>
            ),
          )}
          <button disabled={current >= pages} onClick={() => setPage(current + 1)} className="min-h-[36px] border-[3px] border-[#2E352F] px-2.5 text-xs text-[#C9D1C9] disabled:opacity-40">
            NEXT ▶
          </button>
        </nav>
      )}
    </div>
  );
}

