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
import { connectedPads, PAD, type PadFrame } from '../engine/gamepad';
import { takePad } from '../engine/padTarget';

/**
 * The Great Unplayed Library's HUD, in the store's own look: SAM at the desk (her speech bubble with
 * numbered paper-button prompts, keys 1–9 like the counter terminal), a book's card (like a wishlist
 * box back) and the directory (like the wishlist clipboard).
 */

type Choice = { label: string; go: () => void };
/** One thing SAM says, the prompts under it, a title box if she asked for one, and where B / Esc goes (else away). */
type Beat = { lines: string[]; choices: Choice[]; input?: (q: string) => void; back?: () => void };

/** SAM's prompts: small paper chips in the bubble's own type, so her conversation reads like the rest of her lines. */
const chip = 'border-2 border-black bg-white px-2 py-0.5 text-left font-mono text-xs text-[#1b1c22] shadow-[2px_2px_0_#000] hover:bg-unplayed-pink';

/** The on-screen keyboard for the title box, with a controller: ten keys a row. */
const KEYS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', ' ', '⌫'];
const KCOLS = 10;
/** Small button glyphs for the hints (Xbox letters; the same buttons on any standard pad). */
const Glyph = ({ k }: { k: string }) => (
  <span className="mx-0.5 inline-grid h-4 w-4 place-items-center rounded-full border border-black bg-white font-mono text-[9px] font-bold leading-none">{k}</span>
);

const SAM = SPEAKERS.sam;

export function LibraryTalk({
  lib,
  onClose,
  onCard,
  onDirectory,
  onMine,
}: {
  lib: LibraryControls;
  onClose: () => void;
  onCard: (pos: number, here: boolean) => void;
  onDirectory: () => void;
  /** "One of mine": the store's Ask SAM, a search of your own games. */
  onMine: () => void;
}) {
  const [beat, setBeat] = useState<Beat>({ lines: [], choices: [] });
  const [li, setLi] = useState(0);
  const [chars, setChars] = useState(0);
  const [query, setQuery] = useState('');
  // the controller: in use or not (the mouse moving hands it back), which prompt is picked, which key
  const [pad, setPad] = useState(() => connectedPads().length > 0);
  const [sel, setSel] = useState(0);
  const [kbd, setKbd] = useState(0);
  // the on-screen keys stay tucked away until asked for (it's a browser game: there's nearly always a keyboard)
  const [keys, setKeys] = useState(false);
  const buttons = useRef<Array<HTMLButtonElement | null>>([]);
  const reduce = prefersReducedMotion();
  const alive = useRef(true);
  useEffect(
    () => () => {
      alive.current = false;
    },
    [],
  );

  const say = useCallback((lines: string[], choices: Choice[] = [], input?: (q: string) => void, back?: () => void) => {
    if (!alive.current) return;
    setBeat({ lines, choices, input, back });
    setLi(0);
    setChars(0);
    setQuery('');
    setSel(0);
    setKbd(0);
    setKeys(false);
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
      if (!list.length) return say(["You've got everything I'd pick. Show-off."], [{ label: 'Something else', go: menu }], undefined, menu);
      say(intro(list), [...list.map((b) => ({ label: b.name, go: () => offer(b) })), { label: 'Something else', go: menu }], undefined, menu);
    } catch {
      say(["The card catalog's jammed. Try me again in a bit."], [{ label: 'OK', go: menu }], undefined, menu);
    }
  }

  function offer(b: LibBook) {
    const sp = lib.spot(b.pos);
    if (!sp) return say(["I can't find where I put that one."], [{ label: 'Something else', go: menu }], undefined, menu);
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
            if (!sp.fetchable) return say(["It's right there. You have legs."], [{ label: "Fine, I'll walk", go: walk }, { label: 'Something else', go: menu }], undefined, menu);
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
      undefined,
      () => {
        lib.glow(null);
        menu();
      },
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
              undefined,
              menu,
            ),
        },
        { label: "What's everyone got?", go: () => void ask('popular', undefined, (l) => ["The most-owned stuff around here that you're missing.", l[0].id > 0 ? `${l[0].name} tops it. ${membersLine(l[0].members, false)}` : `${l[0].name} tops it.`], false) },
        { label: 'What does nobody play?', go: () => void ask('unopened', undefined, () => ["The members' backlog. Everybody bought it. Nobody started it.", 'Relatable.'], false) },
        {
          label: 'Surprise me',
          go: async () => {
            say(['Ugh. Fine.']);
            try {
              const [b] = pickUnowned(await lib.picks('surprise'), lib.owns, 1, true);
              if (b) window.setTimeout(() => alive.current && offer(b), 700);
              else say(['Nothing. You own everything. Congratulations?'], [{ label: 'Something else', go: menu }], undefined, menu);
            } catch {
              say(["The card catalog's jammed. Try me again in a bit."], [{ label: 'OK', go: menu }], undefined, menu);
            }
          },
        },
        {
          label: "I'm looking for something",
          go: () =>
            say(
              ['Title? Close enough is fine.'],
              [{ label: 'Never mind', go: menu }],
              async (q) => {
                if (q.trim().length < 2) return;
                say(['Checking the cards.']);
                try {
                  const found = await lib.search(q);
                  if (!found.length) return say(["Not on my shelves. If nobody here owns it, it isn't here."], [{ label: 'Try another', go: () => menu() }, { label: 'Never mind', go: menu }], undefined, menu);
                  if (found.length === 1) return offer(found[0]);
                  say(['A few of those.'], [...found.slice(0, 6).map((b) => ({ label: b.name, go: () => offer(b) })), { label: 'None of these', go: menu }], undefined, menu);
                } catch {
                  say(["The card catalog's jammed. Try me again in a bit."], [{ label: 'OK', go: menu }], undefined, menu);
                }
              },
              menu,
            ),
        },
        { label: 'One of mine', go: onMine },
        {
          label: 'Where is everything?',
          go: () => {
            onClose();
            onDirectory();
          },
        },
        { label: 'Just browsing', go: () => say(['Cool. Genres run front to back, A to Z. Way out is at the back.', 'Pull the oldest one.'], [{ label: 'OK', go: onClose }], undefined, menu) },
      ],
    );
  }

  // hello, then the prompts
  useEffect(() => {
    const sample = lib.plan?.sample;
    say(
      sample ? ['Welcome to the library.', "The real catalog isn't answering, so these are display copies. None of them are real games. Try again later."] : ['Welcome to the library. Every game anyone here owns is on these shelves.'],
    );
    const id = window.setTimeout(() => alive.current && menu(), reduce ? 300 : 2400);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // number keys pick a prompt; Esc goes back a step where there is one (else the store closes the talk)
  const choices = typed ? beat.choices : [];
  const latest = useRef({ choices, beat, typed, line, li, sel, kbd, query, pad, keys });
  latest.current = { choices, beat, typed, line, li, sel, kbd, query, pad, keys };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.key === 'Escape' && latest.current.beat.back) {
        e.preventDefault();
        e.stopImmediatePropagation();
        latest.current.beat.back();
        return;
      }
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
      const n = Number(e.key);
      if (n >= 1 && n <= 9 && latest.current.choices[n - 1]) {
        e.preventDefault();
        e.stopPropagation();
        latest.current.choices[n - 1].go();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => window.removeEventListener('keydown', key, true);
  }, []);

  // the controller, while SAM's talking: the d-pad or the left stick moves through her prompts (or the
  // keyboard's keys), A picks (or hurries her along), B goes back a step or walks off
  const skip = useCallback(() => {
    const { line: l, li: i, beat: b } = latest.current;
    if (chars < l.length) setChars(l.length);
    else if (i < b.lines.length - 1) {
      setLi(i + 1);
      setChars(0);
    }
  }, [chars]);
  const skipRef = useRef(skip);
  skipRef.current = skip;
  useEffect(() => {
    let flick = 0; // the stick has to come back to the middle before it moves again
    return takePad((f: PadFrame) => {
      const c = latest.current;
      if (f.active && !c.pad) setPad(true);
      const sx = Math.abs(f.move.x) > Math.abs(f.move.y) ? f.move.x : 0;
      const sy = Math.abs(f.move.y) >= Math.abs(f.move.x) ? f.move.y : 0;
      let dx = (f.pressed(PAD.RIGHT) ? 1 : 0) - (f.pressed(PAD.LEFT) ? 1 : 0);
      let dy = (f.pressed(PAD.DOWN) ? 1 : 0) - (f.pressed(PAD.UP) ? 1 : 0);
      if (Math.hypot(f.move.x, f.move.y) < 0.3) flick = 0;
      else if (!flick && Math.hypot(f.move.x, f.move.y) > 0.6) {
        flick = 1;
        dx += Math.sign(sx);
        dy += Math.sign(sy);
      }
      if (f.pressed(PAD.B)) {
        if (c.beat.input && c.keys) setKeys(false); // tuck the keys away first
        else if (c.beat.back) c.beat.back();
        else onClose();
        return;
      }
      if (!c.typed) {
        if (f.pressed(PAD.A)) skipRef.current();
        return;
      }
      if (c.beat.input) {
        // the title box: type on the keyboard; A brings up the on-screen keys if there isn't one, Y finds
        if (f.pressed(PAD.Y)) return c.beat.input(c.query);
        if (!c.keys) {
          if (f.pressed(PAD.A)) setKeys(true);
          return;
        }
        // the keys: the d-pad moves, A types the key under the cursor, X deletes
        const n = KEYS.length;
        if (dx || dy) setKbd((k) => Math.max(0, Math.min(n - 1, k + dx + dy * KCOLS)));
        if (f.pressed(PAD.X)) setQuery((q) => q.slice(0, -1));
        if (f.pressed(PAD.A)) {
          const k = KEYS[c.kbd];
          setQuery((q) => (k === '⌫' ? q.slice(0, -1) : (q + k).slice(0, 40)));
        }
        return;
      }
      const n = c.choices.length;
      if (!n) return;
      const step = dx || dy;
      if (step) setSel((i) => (i + step + n) % n);
      if (f.pressed(PAD.A)) c.choices[Math.min(c.sel, n - 1)]?.go();
    });
  }, [onClose]);
  // the mouse moving again hands the screen back to it (hides the controller's cursor and hints)
  useEffect(() => {
    if (!pad) return;
    let travel = 0;
    const move = (e: MouseEvent) => {
      travel += Math.abs(e.movementX) + Math.abs(e.movementY);
      if (travel > 12) setPad(false);
    };
    window.addEventListener('mousemove', move);
    return () => window.removeEventListener('mousemove', move);
  }, [pad]);
  // keep the picked prompt focused, so screen readers follow it too
  useEffect(() => {
    if (pad && typed && !beat.input) buttons.current[sel]?.focus({ preventScroll: true });
  }, [pad, typed, sel, beat]);

  if (!line) return null;
  return (
    <div data-store-panels className="pointer-events-auto flex w-[min(92vw,480px)] flex-col gap-2" role="dialog" aria-label="Talking to SAM">
      <div className="flex items-end gap-2">
        <div className="relative shrink-0">
          <img src={SAM.portrait} alt="" width={64} height={64} className="block h-16 w-16 border-2 border-black shadow-[3px_3px_0_#000] [image-rendering:pixelated]" style={{ background: SAM.bg }} />
          <div className={`absolute -bottom-2 left-1/2 -translate-x-1/2 whitespace-nowrap border-2 border-black px-1.5 py-0.5 font-vt text-lg leading-none text-black ${SAM.tag}`}>{SAM.name}</div>
        </div>
        <p
          aria-live="polite"
          onClick={() => setChars(line.length)}
          className="min-w-0 flex-1 cursor-pointer border-2 border-black bg-[#f6f3ea] px-3 py-2 font-mono text-sm text-[#1b1c22] shadow-[4px_4px_0_#000]"
        >
          {line.slice(0, chars)}
          <span aria-hidden className="invisible">{line.slice(chars)}</span>
          <span className="sr-only">{line}</span>
        </p>
      </div>
      {/* the prompts hold their place while she talks, so the box doesn't jump up when they arrive */}
      {(beat.choices.length > 0 || beat.input) && (
        <div className={`ml-[72px] flex flex-wrap gap-1 ${typed ? '' : 'invisible'}`}>
          {beat.input && !typed && <div className="h-6 w-full" />}
          {beat.input && typed && (
            <form
              className="flex w-full gap-1"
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
                className="min-w-0 flex-1 border-2 border-black bg-white px-2 py-0.5 font-mono text-xs text-[#1b1c22] shadow-[2px_2px_0_#000]"
              />
              <button type="submit" className={`${chip} !bg-unplayed-mint hover:!bg-unplayed-amber`}>
                Find
              </button>
            </form>
          )}
          {beat.input && typed && pad && keys && (
            <div className="grid w-full gap-0.5" style={{ gridTemplateColumns: `repeat(${KCOLS}, minmax(0, 1fr))` }} aria-hidden>
              {KEYS.map((k, i) => (
                <span
                  key={k}
                  className={`grid h-5 place-items-center border border-black font-mono text-[11px] leading-none text-black ${i === kbd ? 'bg-unplayed-amber outline outline-2 outline-[#ffd866]' : 'bg-white'} ${k === ' ' ? 'col-span-2' : ''}`}
                >
                  {k === ' ' ? 'space' : k}
                </span>
              ))}
            </div>
          )}
          {beat.choices.map((c, i) => (
            <button
              key={`${c.label}-${i}`}
              ref={(el) => (buttons.current[i] = el)}
              onClick={c.go}
              className={`${chip} ${pad && !beat.input && i === sel ? '!bg-unplayed-amber outline outline-2 outline-offset-1 outline-[#ffd866]' : ''}`}
            >
              {!pad && i < 9 ? `${i + 1}. ` : ''}
              {c.label}
            </button>
          ))}
        </div>
      )}
      {pad && (
        <p className="ml-[72px] font-mono text-[10px] uppercase text-white [text-shadow:1px_1px_0_#000]">
          {!typed ? (
            <>
              <Glyph k="A" /> next · <Glyph k="B" /> {beat.back ? 'back' : 'leave'}
            </>
          ) : beat.input && keys ? (
            <>
              <Glyph k="A" /> type · <Glyph k="X" /> delete · <Glyph k="Y" /> find · <Glyph k="B" /> hide keys
            </>
          ) : beat.input ? (
            <>
              type a title · <Glyph k="A" /> on-screen keys · <Glyph k="Y" /> find · <Glyph k="B" /> back
            </>
          ) : (
            <>
              ✚ choose · <Glyph k="A" /> pick · <Glyph k="B" /> {beat.back ? 'back' : 'leave'}
            </>
          )}
        </p>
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
 * how many members have it. Nothing of yours but "In your library". "Walk there" and "Fetch it" only
 * when SAM hands it over at her desk: off the shelf, you're already where it is.
 */
export function LibraryCard({ lib, pos, here, onClose, onWalk, onFetch }: { lib: LibraryControls; pos: number; here: boolean; onClose: () => void; onWalk: () => void; onFetch: () => void }) {
  const [book, setBook] = useState<LibBook | null>(null);
  const [details, setDetails] = useState<LibDetails | null>(null);
  const [failed, setFailed] = useState(false);
  // with a controller plugged in, start on the first thing you'd press (Walk there, or Steam once you're here)
  const actions = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!connectedPads().length) return;
    const id = window.setTimeout(() => actions.current?.querySelector<HTMLElement>('button, a')?.focus({ preventScroll: true }), 0);
    return () => window.clearTimeout(id);
  }, [pos, here, book]);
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
  // a made-up (sample) book's rating and members are made up too: don't show them as anybody's
  const display = !!book && book.id <= 0;
  const view = display ? null : ratingView(book?.rating);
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
          {book && !display && <Row label="Members">{membersLine(book.members, book.mostlySealed)}</Row>}
          {display && <Row label="Card">Display copy. Not a real game.</Row>}
          {failed && <Row label="Card">Couldn't read it. Try again in a bit.</Row>}
        </dl>
        {book && book.id > 0 && <RequirementsPanel appId={book.id} />}
        <div ref={actions} className="mt-auto flex flex-wrap gap-2 pt-3">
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
  // with a controller plugged in, start on the first section
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (connectedPads().length) list.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, []);
  return (
    <div role="dialog" aria-label="Library directory" className="pointer-events-auto w-[min(92vw,340px)] border-2 border-black bg-[#f6f3ea] p-3 text-[#1b1c22] shadow-[6px_6px_0_#000]">
      <div className="flex items-start justify-between gap-2">
        <h2 className="font-vt text-2xl uppercase leading-none">Directory</h2>
        <button onClick={onClose} aria-label="Close" className="-mr-1 -mt-1 px-1 font-mono text-sm hover:text-unplayed-red">
          ✕
        </button>
      </div>
      <p className="mt-1 font-mono text-[10px] uppercase opacity-70">Front to back, A–Z in each. Pick one to walk there.</p>
      <ul ref={list} className="mt-2 space-y-1">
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
