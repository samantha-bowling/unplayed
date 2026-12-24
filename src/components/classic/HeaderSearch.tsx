import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isPlayed, useUserGames } from '@/hooks/use-user-games';

const MAX_RESULTS = 6;

/** Steam's wide header art, straight from the CDN when the row doesn't carry one. */
const headerFor = (id: number, url?: string | null) => (url && url.startsWith('http') ? url : `https://cdn.cloudflare.steamstatic.com/steam/apps/${id}/header.jpg`);

/**
 * "Find a game", in the classic header on every page: type to see up to six games from your library
 * (names that start with what you typed first), pick one or press Enter to open the Library filtered by
 * it. "/" jumps here from anywhere that isn't a text field. Signed-in members with a library only.
 */
export default function HeaderSearch() {
  const { data: rows } = useUserGames();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();

  const games = useMemo(
    () =>
      (rows ?? [])
        .filter((r) => r.games && !r.hidden)
        .map((r) => ({ id: r.games!.id, name: r.games!.name, art: headerFor(r.games!.id, r.games!.header_image), played: isPlayed(r), minutes: r.playtime_minutes ?? 0 })),
    [rows],
  );
  const results = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const hits = games.filter((g) => g.name.toLowerCase().includes(t));
    hits.sort((a, b) => Number(!a.name.toLowerCase().startsWith(t)) - Number(!b.name.toLowerCase().startsWith(t)) || a.name.localeCompare(b.name));
    return hits.slice(0, MAX_RESULTS);
  }, [games, q]);

  // "/" focuses the box
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || (t && t.closest('input, textarea, select, [contenteditable="true"]'))) return;
      e.preventDefault();
      input.current?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!games.length) return null;

  const go = (name: string) => {
    setOpen(false);
    setQ('');
    input.current?.blur();
    navigate(`/library?q=${encodeURIComponent(name)}`);
  };

  const showList = open && q.trim().length > 0;

  return (
    <div className="relative">
      <label className="flex min-h-[38px] items-center gap-2 border-2 border-[#2E352F] bg-[#0B0C0B] px-3 text-[13px] text-[#A8B2A8] focus-within:border-unplayed-mint">
        <svg aria-hidden="true" className="flex-none" width="14" height="14" viewBox="0 0 7 7" shapeRendering="crispEdges">
          <path fill="currentColor" d="M1 0h3v1h1v3h-1v1h-3v-1h-1v-3h1zM1 1v3h3v-3zM4 4h1v1h1v1h1v1h-1v-1h-1v-1h-1z" />
        </svg>
        <span className="sr-only">Find a game in your library</span>
        <input
          ref={input}
          type="search"
          value={q}
          placeholder="Find a game"
          role="combobox"
          aria-expanded={showList}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList && results[active] ? `${listId}-${active}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => window.setTimeout(() => setOpen(false), 120)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, results.length - 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            } else if (e.key === 'Enter' && q.trim()) {
              e.preventDefault();
              go(results[active]?.name ?? q.trim());
            } else if (e.key === 'Escape') {
              setOpen(false);
              input.current?.blur();
            }
          }}
          className="w-full min-w-0 flex-1 bg-transparent text-[#E8EDE8] outline-none placeholder:text-[#7A837A]"
        />
        <span aria-hidden="true" className="classic-key flex-none text-[11px]">
          /
        </span>
      </label>
      {showList && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Games in your library"
          className="absolute right-0 top-[calc(100%+6px)] z-50 m-0 w-[340px] list-none border-[3px] border-unplayed-mint bg-[#0B0C0B] p-1.5 shadow-[6px_6px_0_#000]"
        >
          {results.length ? (
            results.map((g, k) => (
              <li
                key={g.id}
                id={`${listId}-${k}`}
                role="option"
                aria-selected={k === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  go(g.name);
                }}
                onMouseEnter={() => setActive(k)}
                className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 px-2 py-1 ${k === active ? 'bg-[#1C211D]' : ''}`}
              >
                <img src={g.art} alt="" loading="lazy" className="h-[26px] w-14 flex-none border-2 border-black object-cover" />
                <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-[#E8EDE8]">{g.name}</span>
                <span className={`flex-none text-[11px] font-bold ${g.played ? 'text-unplayed-mint' : 'text-unplayed-pink'}`}>
                  {g.played ? `${Math.round(g.minutes / 60)} H` : 'SEALED'}
                </span>
              </li>
            ))
          ) : (
            <li className="px-2 py-2 text-[13px] text-[#A8B2A8]">Nothing on your shelves by that name.</li>
          )}
        </ul>
      )}
    </div>
  );
}
