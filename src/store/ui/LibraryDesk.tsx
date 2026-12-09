import { useCallback, useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../engine/timeOfDay';
import { SPEAKERS } from '../engine/speech';
import { paperBuy, paperPrimary, paperSecondary } from './buttons';
import { ratingView, TONE_COLOR } from '@/lib/steam-rating';
import { steamStoreUrl } from '../data/wishlist';
import { libraryDetails, type LibBook, type LibDetails, type PickKind } from '../data/library';
import { CoverArt, RequirementsPanel } from './BoxBack';
import { formatPrice } from '../data/useStoreSales';
import { steamCoverUrl, steamHeaderUrl, type StoreItem } from '../data/inventory';
import type { LibraryControls } from '../scene/greatLibrary';
import { membersLine, pickUnowned, sectionColor, shelfMark } from '../lib/greatLibrary';

/**
 * The Great Unplayed Library's HUD, in the store's own look: SAM at the desk (her speech bubble with
 * numbered paper-button prompts, keys 1–9 like the counter terminal), a book's card (like a wishlist
 * box back) and the directory (like the wishlist clipboard).
 */

type Choice = { label: string; go: () => void };
type Beat = { lines: string[]; choices: Choice[]; input?: (q: string) => void };

const SAM = SPEAKERS.sam;

export function LibraryTalk({ lib, onClose, onCard, onDirectory }: { lib: LibraryControls; onClose: () => void; onCard: (pos: number, here: boolean) => void; onDirectory: () => void }) {
  const [beat, setBeat] = useState<Beat>({ lines: [], choices: [] });
  const [li, setLi] = useState(0);
  const [chars, setChars] = useState(0);
  const [query, setQuery] = useState('');
  const reduce = prefersReducedMotion();
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const say = useCallback((lines: string[], choices: Choice[] = [], input?: (q: string) => void) => {
    if (!alive.current) return;
    setBeat({ lines, choices, input });
    setLi(0);
    setChars(0);
    setQuery('');
  }, []);
  const line = beat.lines[li] ?? '';
  const typed = chars >= line.length && li >= beat.lines.length - 1;
  useEffect(() => {
    if (!line) return;
    if (reduce) {
      setChars(line.length);
    } else if (chars < line.length) {
      const id = window.setTimeout(() => setChars((c) => c + 1), 18);
      return () => window.clearTimeout(id);
    }
    if (li < beat.lines.length - 1) {
      const id = window.setTimeout(() => {
        setLi(li + 1);
        setChars(0);
      }, 900);
      return () => window.clearTimeout(id);
    }
  }, [chars, line, li, beat.lines.length, reduce]);

  const own = (b: LibBook) => lib.owns(b.id);
  async function ask(kind: PickKind, section: string | undefined, intro: (list: LibBook[]) => string[], shuffle: boolean) {
    say(['Hang on.']);
    try {
      const list = pickUnowned(await lib.picks(kind, section), lib.owns, 3, shuffle);
      if (!list.length) return say(["You've got everything I'd pick. Show-off."], [{ label: 'Something else', go: menu }]);
      say(intro(list), [...list.map((b) => ({ label: b.name, go: () => offer(b) })), { label: 'Something else', go: menu }]);
    } catch {
      say(["The card catalogue's jammed. Try me again in a bit."], [{ label: 'OK', go: menu }]);
    }
  }

  function offer(b: LibBook) {
    const sp = lib.spot(b.pos);
    if (!sp) return say(["I can't find where I put that one."], [{ label: 'Something else', go: menu }]);
    lib.glow(b.pos);
    const walk = () => {
      onClose();
      lib.walkTo(b.pos, () => onCard(b.pos, true));
    };
    say(
      [own(b) ? `${b.name}. You own that one. ${b.section}, ${sp.said}. It's glowing.` : `${b.name}. ${b.section}, ${sp.said}. It's glowing.`],
      [
        { label: "I'll walk", go: walk },
        {
          label: 'Fetch it',
          go: () => {
            if (!sp.fetchable) return say(["It's right there. You have legs."], [{ label: "Fine, I'll walk", go: walk }, { label: 'Something else', go: menu }]);
            onClose();
            lib.fetch(b.pos, () => onCard(b.pos, true));
          },
        },
        { label: 'Just the card', go: () => onCard(b.pos, false) },
        {
          label: 'Something else',
          go: () => {
            lib.glow(null);
            menu();
          },
        },
      ],
    );
  }

  function menu() {
    const sections = lib.sections();
    const bays = (name: string) => {
      const s = sections.find((x) => x.name === name);
      return s ? (s.bays[0] === s.bays[1] ? `bay ${s.bays[0]}` : `bays ${s.bays[0]}–${s.bays[1]}`) : '';
    };
    say(
      ['What are we looking for?'],
      [
        {
          label: 'Got anything in…',
          go: () =>
            say(
              ["Pick a genre. Any genre. I'm not going anywhere."],
              [
                ...sections.map((s) => ({
                  label: s.name,
                  go: () => void ask('section', s.name, () => [`Three ${s.name === 'RPG' ? 'RPGs' : `${s.name.toLowerCase()} games`} you don't own. ${s.name} is ${bays(s.name)} if you'd rather look yourself.`], true),
                })),
                { label: 'Never mind', go: menu },
              ],
            ),
        },
        { label: "What's everyone got?", go: () => void ask('popular', undefined, (l) => ["The most-owned stuff around here that you're missing.", `${l[0].name} tops it. ${membersLine(l[0].members, false)}`], false) },
        { label: 'What does nobody play?', go: () => void ask('unopened', undefined, () => ["The members' backlog. Everybody bought it. Nobody started it.", 'Relatable.'], false) },
        {
          label: 'Surprise me',
          go: async () => {
            say(['Ugh. Fine.']);
            try {
              const [b] = pickUnowned(await lib.picks('surprise'), lib.owns, 1, true);
              if (b) window.setTimeout(() => alive.current && offer(b), 700);
              else say(['Nothing. You own everything. Congratulations?'], [{ label: 'Something else', go: menu }]);
            } catch {
              say(["The card catalogue's jammed. Try me again in a bit."], [{ label: 'OK', go: menu }]);
            }
          },
        },
        {
          label: "I'm looking for something",
          go: () =>
            say(['Title? Close enough is fine.'], [{ label: 'Never mind', go: menu }], async (q) => {
              if (q.trim().length < 2) return;
              say(['Checking the cards.']);
              try {
                const found = await lib.search(q);
                if (!found.length) return say(["Not on my shelves. If nobody here owns it, it isn't here."], [{ label: 'Try another', go: () => menu() }, { label: 'Never mind', go: menu }]);
                if (found.length === 1) return offer(found[0]);
                say(['A few of those.'], [...found.slice(0, 6).map((b) => ({ label: b.name, go: () => offer(b) })), { label: 'None of these', go: menu }]);
              } catch {
                say(["The card catalogue's jammed. Try me again in a bit."], [{ label: 'OK', go: menu }]);
              }
            }),
        },
        {
          label: 'Where is everything?',
          go: () => {
            onClose();
            onDirectory();
          },
        },
        { label: 'Just browsing', go: () => say(['Cool. Genres run front to back, A to Z. Way out is at the back.', 'Pull the oldest one.'], [{ label: 'OK', go: onClose }]) },
      ],
    );
  }

  // hello, then the prompts
  useEffect(() => {
    const sample = lib.plan?.sample;
    say(
      sample ? ['Welcome to the library.', "These are the display shelves. The real catalogue isn't hooked up yet."] : ['Welcome to the library. Every game anyone here owns is on these shelves.'],
    );
    const id = window.setTimeout(() => alive.current && menu(), reduce ? 300 : 2400);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // number keys pick a prompt, Escape walks off
  const choices = typed ? beat.choices : [];
  const latest = useRef(choices);
  latest.current = choices;
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && latest.current[n - 1]) {
        e.preventDefault();
        e.stopPropagation();
        latest.current[n - 1].go();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  if (!line) return null;
  return (
    <div className="pointer-events-auto flex max-w-[min(92vw,520px)] flex-col gap-2" role="dialog" aria-label="Talking to SAM">
      <div className="flex items-end gap-2">
        <div className="relative shrink-0">
          <img src={SAM.portrait} alt="" width={64} height={64} className="block h-16 w-16 border-2 border-black shadow-[3px_3px_0_#000] [image-rendering:pixelated]" style={{ background: SAM.bg }} />
          <div className={`absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap border-2 border-black px-1.5 py-0.5 font-vt text-lg leading-none text-black ${SAM.tag}`}>{SAM.name}</div>
        </div>
        <p
          aria-live="polite"
          onClick={() => setChars(line.length)}
          className="cursor-pointer border-2 border-black bg-[#f6f3ea] px-3 py-2 font-mono text-sm text-[#1b1c22] shadow-[4px_4px_0_#000]"
        >
          {line.slice(0, chars)}
          <span className="sr-only">{line}</span>
        </p>
      </div>
      {typed && (beat.choices.length > 0 || beat.input) && (
        <div className="ml-[72px] flex flex-wrap gap-1.5">
          {beat.input && (
            <form
              className="flex w-full gap-1.5"
              onSubmit={(e) => {
                e.preventDefault();
                beat.input?.(query);
              }}
            >
              <input
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => e.stopPropagation()}
                placeholder="A title…"
                aria-label="Title to find"
                className="min-w-0 flex-1 border-2 border-black bg-white px-2 py-1 font-mono text-sm text-[#1b1c22] shadow-[3px_3px_0_#000]"
              />
              <button type="submit" className={paperPrimary}>
                Find
              </button>
            </form>
          )}
          {beat.choices.map((c, i) => (
            <button key={`${c.label}-${i}`} onClick={c.go} className={`${paperSecondary} !text-lg`}>
              {i < 9 ? `${i + 1}. ` : ''}
              {c.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const Row = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-baseline justify-between gap-2">
    <dt className="opacity-60">{label}</dt>
    <dd className="text-right">{children}</dd>
  </div>
);

/** A book's details as the store's boxes have them, for CoverArt (no playtime, no dust: it isn't yours). */
const asItem = (book: LibBook, d: LibDetails | null): StoreItem => ({
  key: `lib-${book.id}`,
  appId: book.id,
  title: book.name,
  genre: book.section,
  genres: [],
  tags: d?.tags ?? [],
  played: false,
  playtimeMinutes: 0,
  dust: 0,
  dustScore: null,
  hidden: false,
  extra: false,
  // made-up (sample) books: no art, the printed cover
  coverUrl: book.id > 0 ? steamCoverUrl(book.id) : '',
  capsuleUrl: d?.capsuleUrl ?? null,
  headerUrl: book.id > 0 ? (d?.headerUrl ?? steamHeaderUrl(book.id)) : null,
  releaseDate: null,
  lastPlayed: null,
  acquiredAt: null,
  priceCents: d?.priceCents ?? null,
  metacritic: null,
});

const longDate = (iso: string) => {
  const t = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(t.getTime()) ? iso.slice(0, 4) : t.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
};

/**
 * A book off the shelf: the back of the box, as the store's are (box art, Steam's rating, its tags, the
 * release date, today's price, the minimum requirements), plus the library's own: where it's shelved and
 * how many members have it. Nothing of yours but "In your library". "Walk there" and "Fetch it" until
 * you're standing at it.
 */
export function LibraryCard({ lib, pos, here, onClose, onWalk, onFetch }: { lib: LibraryControls; pos: number; here: boolean; onClose: () => void; onWalk: () => void; onFetch: () => void }) {
  const [book, setBook] = useState<LibBook | null>(null);
  const [details, setDetails] = useState<LibDetails | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let on = true;
    setBook(null);
    setDetails(null);
    setFailed(false);
    lib
      .book(pos)
      .then((b) => {
        if (!on) return;
        if (!b) return setFailed(true);
        setBook(b);
        void libraryDetails(b.id).then((d) => on && setDetails(d));
      })
      .catch(() => on && setFailed(true));
    return () => {
      on = false;
    };
  }, [lib, pos]);
  const sp = lib.spot(pos);
  const view = ratingView(book?.rating);
  const owned = book ? lib.owns(book.id) : false;
  const color = parseInt(sectionColor(book?.section ?? sp?.section ?? 'Miscellany').slice(1), 16);
  const released = details?.released ?? book?.released ?? null;
  const price = details?.priceCents;
  return (
    <div
      role="dialog"
      aria-label={book ? `${book.name}, from the library` : 'A book from the library'}
      className="pointer-events-auto flex w-[min(92vw,440px)] gap-4 border-2 border-black bg-[#f6f3ea] p-3 text-[#1b1c22] shadow-[6px_6px_0_#000]"
    >
      {book ? (
        <CoverArt item={asItem(book, details)} color={color} className="h-[180px] w-[120px] shrink-0 border-2 border-black" />
      ) : (
        <div className="h-[180px] w-[120px] shrink-0 border-2 border-black" style={{ background: `#${color.toString(16).padStart(6, '0')}` }} />
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-vt text-2xl uppercase leading-none">{book?.name ?? (failed ? 'Smudged card' : '…')}</h2>
          <button onClick={onClose} aria-label="Put it back" className="-mr-1 -mt-1 px-1 font-mono text-sm hover:text-unplayed-red">
            ✕
          </button>
        </div>
        {book && (
          <div className="mt-1 flex flex-wrap gap-1 font-mono text-[10px] uppercase">
            <span className="border border-black px-1 text-white" style={{ background: sectionColor(book.section) }}>
              {book.section}
            </span>
            {view && (
              <span className="border border-black px-1" style={{ background: TONE_COLOR[view.tone] }} title={view.label}>
                {view.short}
              </span>
            )}
            <span className={`border border-black px-1 ${owned ? 'bg-unplayed-mint' : 'bg-white'}`}>{owned ? 'In your library' : 'Not in your library'}</span>
          </div>
        )}
        {details && details.tags.length > 0 && (
          <div className="mt-1 flex flex-wrap gap-1 font-mono text-[10px]">
            {details.tags.map((t) => (
              <span key={t} className="border border-black/40 bg-white/70 px-1">
                {t}
              </span>
            ))}
          </div>
        )}
        <dl className="mt-2 space-y-0.5 font-mono text-xs">
          {sp && <Row label="Shelf">{shelfMark(sp, false)}</Row>}
          {released && <Row label="Released">{longDate(released)}</Row>}
          {price != null && <Row label="Price today">{price ? formatPrice(price, 'USD') : 'Free'}</Row>}
          {book && <Row label="Members">{membersLine(book.members, book.mostlySealed)}</Row>}
          {failed && <Row label="Card">Couldn't read it. Try again in a bit.</Row>}
        </dl>
        {book && book.id > 0 && <RequirementsPanel appId={book.id} />}
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          {!here && (
            <button onClick={onWalk} className={paperPrimary}>
              Walk there
            </button>
          )}
          {!here && sp?.fetchable && (
            <button onClick={onFetch} className={paperPrimary}>
              Fetch it
            </button>
          )}
          {book && book.id > 0 && (
            // not yours yet: off to Steam to buy it, the way the wishlist's boxes do
            <a href={steamStoreUrl(book.id)} target="_blank" rel="noopener noreferrer" className={owned ? `${paperPrimary} !bg-[#9b8cff] hover:!bg-unplayed-mint` : paperBuy}>
              {owned ? 'Steam page' : 'Buy on Steam'}
            </a>
          )}
          <button onClick={onClose} className={paperSecondary}>
            Put it back
          </button>
        </div>
      </div>
    </div>
  );
}

/** The directory: every section and its bays. Pick one and you're walked to where it starts. */
export function LibraryDirectory({ lib, onClose, onGo }: { lib: LibraryControls; onClose: () => void; onGo: (pos: number, name: string) => void }) {
  const sections = lib.sections();
  return (
    <div role="dialog" aria-label="Library directory" className="pointer-events-auto w-[min(92vw,340px)] border-2 border-black bg-[#f6f3ea] p-3 text-[#1b1c22] shadow-[6px_6px_0_#000]">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-vt text-2xl uppercase leading-none">Directory</h2>
        <button onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 px-1 font-mono text-sm hover:text-unplayed-red">
          ✕
        </button>
      </div>
      <p className="mt-1 font-mono text-[10px] uppercase opacity-70">Front to back, A–Z in each. Pick one to walk there.</p>
      <ul className="mt-2 space-y-1">
        {sections.map((s) => (
          <li key={s.name}>
            <button onClick={() => onGo(s.first, s.name)} className="flex w-full items-center gap-2 border-2 border-black bg-white px-2 py-1 text-left font-mono text-xs shadow-[2px_2px_0_#000] hover:bg-unplayed-pink">
              <i className="h-3 w-3 shrink-0 border border-black" style={{ background: s.color }} />
              <span className="flex-1">{s.name}</span>
              <em className="not-italic opacity-70">{s.bays[0] === s.bays[1] ? `Bay ${s.bays[0]}` : `Bays ${s.bays[0]}–${s.bays[1]}`}</em>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
