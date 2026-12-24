import { supabase } from '@/integrations/supabase/client';
import { ratingFromRow, type SteamReviewSummary } from '@/lib/steam-rating';
import { LIBRARY_SECTIONS } from '../lib/greatLibrary';
import { capsuleUrlFor } from './inventory';
import { withPatience } from './patience';

/**
 * The Great Unplayed Library's catalog: every game, in shelf order, saved by the database once a day
 * (docs/runbooks/great-library-2026-12.md). The library lays itself out from the shelf plan (a few hundred
 * rows of counts) and only asks for titles as it needs them, a run at a time.
 *
 * Until the runbook's step 2 runs (or offline, or in a preview), it falls back to a made-up catalog the
 * same size, so the room still has its shelves; SAM says so.
 */

export interface LibBook {
  /** Place on the shelves, 0 = the first book inside the door. */
  pos: number;
  id: number;
  name: string;
  section: string;
  /** "2014-05-20", or null. */
  released: string | null;
  rating: SteamReviewSummary | null;
  /** Rounded, null under five owners. */
  members: number | null;
  mostlySealed: boolean;
}

/** One letter of one section on the shelf plan. */
export interface ShelfRun {
  section: string;
  letter: string;
  books: number;
  first: number;
}

export interface LibraryPlan {
  runs: ShelfRun[];
  total: number;
  /** True for the made-up catalog. */
  sample: boolean;
}

export type PickKind = 'section' | 'popular' | 'unopened' | 'surprise';

export interface LibrarySource {
  plan(): Promise<LibraryPlan>;
  /** Books from shelf place `from`, at most `count` (cached by the run). */
  books(from: number, count: number): Promise<LibBook[]>;
  search(query: string): Promise<LibBook[]>;
  /** Candidates for SAM, best first (the HUD drops the ones you own). */
  picks(kind: PickKind, section?: string): Promise<LibBook[]>;
}

interface BookRow {
  pos: number;
  id: number;
  name: string;
  section: string;
  release_date: string | null;
  steam_review_score: number | null;
  steam_review_percent: number | null;
  steam_review_count: number | null;
  members: number | null;
  mostly_sealed: boolean | null;
}

export const toBook = (r: BookRow): LibBook => ({
  pos: r.pos,
  id: Number(r.id),
  name: r.name,
  section: r.section,
  released: r.release_date,
  rating: ratingFromRow(r),
  members: r.members,
  mostlySealed: !!r.mostly_sealed,
});

/** Book fetches go out in blocks of this many, so walking along a bay costs one call per block. */
const BLOCK = 250;

function blockCache(fetchBlock: (from: number) => Promise<LibBook[]>) {
  const blocks = new Map<number, Promise<LibBook[]>>();
  const block = (b: number) => {
    let p = blocks.get(b);
    if (!p) {
      p = fetchBlock(b * BLOCK).catch((e) => {
        blocks.delete(b); // try again next time
        throw e;
      });
      blocks.set(b, p);
    }
    return p;
  };
  return async (from: number, count: number) => {
    const out: LibBook[] = [];
    for (let b = Math.floor(from / BLOCK); b * BLOCK < from + count; b++) out.push(...(await block(b)));
    return out.filter((k) => k.pos >= from && k.pos < from + count);
  };
}

/** The real catalog, through the four public functions. */
export function supabaseLibrary(): LibrarySource {
  // the four functions aren't in the generated types until the runbook's step 2 has run
  // (bound: rpc is a method, and pulled off the client on its own it throws before it asks anything)
  const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  const call = async <T>(fn: string, args?: Record<string, unknown>): Promise<T> => {
    const { data, error } = await rpc(fn, args);
    if (error) throw new Error(error.message);
    return (data ?? []) as T;
  };
  const books = blockCache(async (from) => (await call<BookRow[]>('get_library_books', { p_from: from, p_count: BLOCK })).map(toBook));
  return {
    async plan() {
      const rows = await call<Array<{ section: string; letter: string; books: number; first_pos: number }>>('get_library_shelves');
      const runs = rows.map((r) => ({ section: r.section, letter: r.letter, books: Number(r.books), first: Number(r.first_pos) }));
      return { runs, total: runs.reduce((n, r) => n + r.books, 0), sample: false };
    },
    books,
    search: async (query) => (query.trim().length < 2 ? [] : (await call<BookRow[]>('search_library', { p_query: query.trim() })).map(toBook)),
    picks: async (kind, section) => (await call<BookRow[]>('get_library_picks', { p_kind: kind, p_section: section ?? null })).map(toBook),
  };
}

// ---- the made-up catalog: tropes only, no real titles ----
const W1 = ['Amber', 'Brass', 'Copper', 'Dusty', 'Ember', 'Feral', 'Gilded', 'Hollow', 'Iron', 'Jade', 'Kindred', 'Lantern', 'Moth', 'Night', 'Oaken', 'Paper', 'Quiet', 'Rust', 'Static', 'Tin', 'Umber', 'Velvet', 'Wax', 'Xeno', 'Yarn', 'Zinc'];
const W2 = ['Kingdom', 'Courier', 'Orchard', 'Protocol', 'Harbor', 'Circuit', 'Odyssey', 'Ledger', 'Garden', 'Engine', 'Frontier', 'Vault', 'Parish', 'Tactics', 'Drift', 'Lighthouse', 'Arcade', 'Saints', 'Familiar', 'Tycoon'];
/** About how the real catalog splits. */
const SAMPLE_WEIGHT: Record<string, number> = { Action: 0.27, Adventure: 0.17, Casual: 0.12, Indie: 0.1, 'Massively Multiplayer': 0.02, Racing: 0.03, RPG: 0.08, Simulation: 0.09, Sports: 0.03, Strategy: 0.08, Miscellany: 0.01 };
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const rng = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

/** The same size as the real catalog, every title made up from two words; counts and ratings invented too. */
export function sampleLibrary(total = 24334): LibrarySource {
  const r = rng(42);
  const runs: ShelfRun[] = [];
  const book: LibBook[] = [];
  let pos = 0;
  for (const section of LIBRARY_SECTIONS) {
    const n = Math.round(total * SAMPLE_WEIGHT[section]);
    for (let li = 0; li < 26; li++) {
      const k = Math.round(((li + 1) * n) / 26) - Math.round((li * n) / 26);
      if (!k) continue;
      runs.push({ section, letter: LETTERS[li], books: k, first: pos });
      const names = Array.from({ length: k }, (_, j) => `${W1[li]} ${W2[(j * 7 + li) % W2.length]}${j >= W2.length ? ` ${['II', 'III', 'IV', 'Zero', 'Deluxe', '98', 'Redux', 'Origins'][Math.floor(j / W2.length - 1) % 8]}` : ''}`).sort();
      names.forEach((name) => {
        const owners = Math.round(Math.pow(r(), 6) * 260);
        const pct = 50 + Math.floor(r() * 49);
        book.push({
          pos,
          id: -1 - pos, // never a real Steam id
          name,
          section,
          released: `${1995 + Math.floor(r() * 31)}-0${1 + Math.floor(r() * 9)}-1${Math.floor(r() * 9)}`,
          rating: { score: pct >= 95 ? 9 : pct >= 80 ? 8 : pct >= 70 ? 6 : 5, percent: pct, count: 20 + Math.floor(Math.pow(r(), 3) * 90000) },
          members: owners < 5 ? null : owners < 100 ? Math.round(owners / 5) * 5 : Math.round(owners / 10) * 10,
          mostlySealed: owners >= 10 && r() < 0.5,
        });
        pos++;
      });
    }
  }
  const shuffled = (list: LibBook[]) => {
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  };
  const good = (b: LibBook) => !!b.rating && b.rating.percent >= 75;
  return {
    plan: async () => ({ runs, total: book.length, sample: true }),
    books: async (from, count) => book.slice(Math.max(0, from), Math.max(0, from) + Math.min(count, 500)),
    search: async (query) => {
      const q = query.trim().toLowerCase();
      if (q.length < 2) return [];
      return book.filter((b) => b.name.toLowerCase().includes(q)).slice(0, 12);
    },
    picks: async (kind, section) => {
      if (kind === 'popular') return book.filter((b) => b.members).sort((a, b) => (b.members ?? 0) - (a.members ?? 0)).slice(0, 40);
      if (kind === 'unopened') return book.filter((b) => b.mostlySealed).sort((a, b) => (b.members ?? 0) - (a.members ?? 0)).slice(0, 40);
      if (kind === 'section') return shuffled(book.filter((b) => b.section === section && good(b))).slice(0, 40);
      return shuffled(book.filter(good)).slice(0, 40);
    },
  };
}

const TRIES = 2;

/**
 * The library's catalog: the real one when the database has its shelf, else the made-up one (an
 * empty shelf, or no luck in two tries). The hall waits for this, its door shut, so it's worth being
 * patient: once the made-up shelves are up they stay up for the visit. `force: 'sample'` skips the
 * database (previews).
 */
export async function loadLibrary(force?: 'sample'): Promise<{ source: LibrarySource; plan: LibraryPlan }> {
  if (force !== 'sample') {
    const real = supabaseLibrary();
    for (let go = 1; go <= TRIES; go++) {
      try {
        const plan = await withPatience(real.plan(), 10_000);
        if (plan.total > 0) return { source: real, plan };
        break; // it answered: there's nothing on its shelves
      } catch (e) {
        // offline, or down: the sample shelves (and say why, so a bug here can't pass for either)
        if (go === TRIES) console.warn('[library] the real catalog is unavailable, showing the sample shelves:', e);
        else await new Promise((r) => globalThis.setTimeout(r, 1500));
      }
    }
  }
  const source = sampleLibrary();
  return { source, plan: await source.plan() };
}

type Loaded = Awaited<ReturnType<typeof loadLibrary>>;
/** The shelves change once a day: how long one answer does for. */
const KEEP_MS = 60 * 60 * 1000;
let asked: { at: number; answer: Promise<Loaded> } | null = null;

/**
 * The catalog, asked for once and kept for an hour. The back hall calls this as you walk in, so the answer's
 * usually here before the Backlog is built. A made-up one is never kept: the next one to ask tries again.
 */
export function openLibrary(): Promise<Loaded> {
  if (asked && Date.now() - asked.at < KEEP_MS) return asked.answer;
  const mine = { at: Date.now(), answer: loadLibrary() };
  asked = mine;
  void mine.answer.then(({ plan }) => {
    if (plan.sample && asked === mine) asked = null;
  });
  return mine.answer;
}

/** The rest of a book's card, read straight from the games table (public, like the store's boxes): one game. */
export interface LibDetails {
  capsuleUrl: string | null;
  headerUrl: string | null;
  tags: string[];
  /** Steam's list price today, in cents (0: free; null: not known). */
  priceCents: number | null;
  /** "2014-05-20", or null. */
  released: string | null;
}

const detailsCache = new Map<number, Promise<LibDetails | null>>();

/** A book's box art, tags and price. Made-up (sample) books have none. */
export function libraryDetails(id: number): Promise<LibDetails | null> {
  if (id <= 0) return Promise.resolve(null);
  if (!detailsCache.has(id)) {
    const ask = Promise.resolve(
      supabase.from('games').select('library_capsule, header_image, tags, price_cents, release_date').eq('id', id).maybeSingle(),
    ).then(({ data, error }) => {
      if (error || !data) {
        detailsCache.delete(id); // not cached: try again next time
        return null;
      }
      return {
        capsuleUrl: capsuleUrlFor(id, data.library_capsule),
        headerUrl: data.header_image ?? null,
        tags: (data.tags ?? []).filter(Boolean).slice(0, 4),
        priceCents: data.price_cents,
        released: data.release_date ? String(data.release_date).slice(0, 10) : null,
      };
    });
    detailsCache.set(id, ask);
  }
  return detailsCache.get(id)!;
}

