import { supabase } from '@/integrations/supabase/client';
import { callSupabaseFunction } from '@/utils/supabase-functions';

/**
 * The Steam library import, shared by everything that shows it (the store's delivery pallet, the
 * classic page's progress bar) and started either by a click or on its own (LibraryAutoImport).
 *
 * import-library answers straight away with the game count and keeps inserting in the background,
 * so progress is real: the player's user_games rows are counted every couple of seconds until the
 * new ones are in, or stop arriving. One import at a time per tab; a note in localStorage lets a
 * reload pick the count back up while the server is still going.
 *
 * phase: running → done; or empty (Steam sent nothing back: game details set to private, or no
 * games), late (rows stopped arriving short of the total, or it took too long), error.
 */
export type ImportPhase = 'idle' | 'running' | 'done' | 'empty' | 'late' | 'error';
export interface ImportState {
  phase: ImportPhase;
  /** the row count to wait for (what was there before, plus the new games), once import-library says */
  total: number | null;
  /** rows so far */
  shelved: number;
  /** rows before it started (a first import starts at 0; a sync adds to what's there) */
  before: number;
  error: string | null;
  /** started on its own (the daily sync on a visit): nothing on screen unless it finds new games */
  quiet: boolean;
  /** who it's for */
  userId: string | null;
}

const IDLE: ImportState = { phase: 'idle', total: null, shelved: 0, before: 0, error: null, quiet: false, userId: null };
const POLL_MS = 2000;
const STALL_MS = 15_000; // no new rows for this long, short of the total: the truck's late
const GIVE_UP_MS = 4 * 60_000;
const NOTE = (userId: string) => `unplayed:import:${userId}`;

let state: ImportState = IDLE;
const listeners = new Set<(s: ImportState) => void>();
let timer: number | undefined;

function set(next: Partial<ImportState>) {
  state = { ...state, ...next };
  listeners.forEach((l) => l(state));
}

export function getImportState() {
  return state;
}

export function subscribeImport(listener: (s: ImportState) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Back to idle once whoever shows the result has shown it. */
export function resetImport() {
  if (state.phase === 'running') return;
  window.clearTimeout(timer);
  state = IDLE;
  listeners.forEach((l) => l(state));
}

const note = {
  read(userId: string): { before: number; total: number | null; startedAt: number; quiet: boolean } | null {
    try {
      const raw = window.localStorage.getItem(NOTE(userId));
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },
  write(userId: string, v: { before: number; total: number | null; startedAt: number; quiet: boolean } | null) {
    try {
      if (v) window.localStorage.setItem(NOTE(userId), JSON.stringify(v));
      else window.localStorage.removeItem(NOTE(userId));
    } catch {
      /* private mode: a reload just loses the count, the import still lands */
    }
  },
};

async function countRows(userId: string) {
  const { count, error } = await supabase.from('user_games').select('id', { count: 'exact', head: true }).eq('user_id', userId);
  if (error) throw error;
  return count ?? 0;
}

function poll(userId: string, startedAt: number) {
  let last = state.shelved;
  let lastChange = Date.now();
  const tick = async () => {
    if (state.userId !== userId || state.phase !== 'running') return;
    let n = last;
    try {
      n = await countRows(userId);
    } catch {
      /* try again next tick */
    }
    if (n !== last) {
      last = n;
      lastChange = Date.now();
    }
    const total = state.total;
    const done = total !== null ? n >= total : Date.now() - lastChange > STALL_MS && n > state.before;
    if (done) {
      note.write(userId, null);
      return set({ shelved: n, phase: 'done' });
    }
    if (Date.now() - lastChange > STALL_MS || Date.now() - startedAt > GIVE_UP_MS) {
      // whatever made it in goes on the shelves; the rest can be tried again
      note.write(userId, null);
      return set({ shelved: n, phase: 'late' });
    }
    set({ shelved: n });
    timer = window.setTimeout(tick, POLL_MS);
  };
  timer = window.setTimeout(tick, POLL_MS);
}

/**
 * Start an import (no-op while one is running). quiet: the automatic daily sync, which only speaks
 * up if it finds something.
 */
export async function startImport(opts: { userId: string; steamId: string; quiet?: boolean }) {
  const { userId, steamId, quiet = false } = opts;
  if (state.phase === 'running') return;
  window.clearTimeout(timer);
  let before = 0;
  try {
    before = await countRows(userId);
  } catch {
    /* counted again while polling */
  }
  const startedAt = Date.now();
  state = { ...IDLE, phase: 'running', shelved: before, before, quiet, userId };
  listeners.forEach((l) => l(state));
  note.write(userId, { before, total: null, startedAt, quiet });
  let reply: { totalGames?: number; newGamesFound?: number; processing?: string; warning?: string };
  try {
    reply = await callSupabaseFunction('import-library', { steamId });
  } catch (e) {
    note.write(userId, null);
    const msg = e instanceof Error ? e.message : String(e);
    // a private library or one Steam won't open reads as empty boxes; anything else is an error
    return set({ phase: /private|no games|access denied/i.test(msg) ? 'empty' : 'error', error: msg });
  }
  if (!reply.totalGames) {
    note.write(userId, null);
    return set({ phase: 'empty', total: 0, error: reply.warning ?? null });
  }
  // the rows to wait for: the new ones (a sync only adds what's new), on top of what was there
  const total = typeof reply.newGamesFound === 'number' ? before + reply.newGamesFound : reply.totalGames;
  set({ total });
  if (reply.processing !== 'background' || total <= before) {
    // done already (no background work, or nothing new to add)
    note.write(userId, null);
    let n = before;
    try {
      n = await countRows(userId);
    } catch {
      /* keep the earlier count */
    }
    return set({ shelved: n, phase: 'done' });
  }
  note.write(userId, { before, total, startedAt, quiet });
  poll(userId, startedAt);
}

/** After a reload: if an import was still going for this player, keep counting it. */
export function resumeImport(userId: string) {
  if (state.phase === 'running') return;
  const n = note.read(userId);
  if (!n) return;
  if (Date.now() - n.startedAt > GIVE_UP_MS) return note.write(userId, null);
  state = { ...IDLE, phase: 'running', before: n.before, shelved: n.before, total: n.total, quiet: n.quiet, userId };
  listeners.forEach((l) => l(state));
  poll(userId, n.startedAt);
}
