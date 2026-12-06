import { useCallback, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { callSupabaseFunction } from '@/utils/supabase-functions';
import { userGamesQueryKey } from '@/hooks/use-user-games';

/**
 * Importing a Steam library, with real progress. import-library answers straight away with the game
 * count and keeps inserting in the background, so this counts the player's user_games rows every
 * couple of seconds until they're all in (or stop arriving).
 *
 * phase: running → done; or empty (Steam sent nothing back: game details set to private, or no
 * games), late (rows stopped arriving short of the total, or it took too long), error.
 */
export type ImportPhase = 'idle' | 'running' | 'done' | 'empty' | 'late' | 'error';
export interface ImportState {
  phase: ImportPhase;
  /** games in the Steam library (once import-library says) */
  total: number | null;
  /** games in the player's library so far */
  shelved: number;
  /** how many were already there when it started (a sync: the new ones are shelved - before) */
  before: number;
  error: string | null;
}

const POLL_MS = 2000;
const STALL_MS = 15_000; // no new rows for this long, short of the total: the truck's late
const GIVE_UP_MS = 4 * 60_000;

export function useLibraryImport(opts: { userId?: string; steamId?: string; simulate?: { total: number; empty?: boolean } }) {
  const { userId, steamId, simulate } = opts;
  const queryClient = useQueryClient();
  const [state, setState] = useState<ImportState>({ phase: 'idle', total: null, shelved: 0, before: 0, error: null });
  const timer = useRef<number | undefined>(undefined);
  const alive = useRef(true);
  const tries = useRef(0);
  useEffect(
    () => () => {
      alive.current = false;
      window.clearTimeout(timer.current);
    },
    [],
  );

  const count = useCallback(async () => {
    const { count: n, error } = await supabase.from('user_games').select('id', { count: 'exact', head: true }).eq('user_id', userId!);
    if (error) throw error;
    return n ?? 0;
  }, [userId]);

  const start = useCallback(async () => {
    window.clearTimeout(timer.current);
    // dev previews: no account, so pretend (the fixture's games arrive over about eight seconds)
    tries.current += 1;
    if (simulate) {
      const t0 = performance.now();
      // a private library comes back empty the first time; "check again" pretends you fixed it
      const empty = simulate.empty && tries.current === 1;
      setState({ phase: 'running', total: empty ? null : simulate.total, shelved: 0, before: 0, error: null });
      if (empty) {
        timer.current = window.setTimeout(() => alive.current && setState((s) => ({ ...s, phase: 'empty', total: 0 })), 1800);
        return;
      }
      const tick = () => {
        if (!alive.current) return;
        const f = Math.min(1, (performance.now() - t0) / 8000);
        const shelved = Math.round(simulate.total * f * f);
        setState((s) => ({ ...s, shelved, phase: f >= 1 ? 'done' : 'running' }));
        if (f < 1) timer.current = window.setTimeout(tick, 300);
      };
      timer.current = window.setTimeout(tick, 300);
      return;
    }
    if (!userId || !steamId) return;
    let before = 0;
    try {
      before = await count();
    } catch {
      /* counted again below */
    }
    setState({ phase: 'running', total: null, shelved: before, before, error: null });
    let reply: { totalGames?: number; newGamesFound?: number; processing?: string; warning?: string };
    try {
      reply = await callSupabaseFunction('import-library', { steamId });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      // the function answers an empty or private library with a 200 and a warning; errors throw
      setState((s) => ({ ...s, phase: /private|no games|access denied/i.test(msg) ? 'empty' : 'error', error: msg }));
      return;
    }
    if (!reply.totalGames) {
      setState((s) => ({ ...s, phase: 'empty', total: 0, error: reply.warning ?? null }));
      return;
    }
    // the rows to wait for: the new ones (a sync only adds what's new), on top of what was there
    const target = typeof reply.newGamesFound === 'number' ? before + reply.newGamesFound : (reply.totalGames ?? null);
    const total = target;
    setState((s) => ({ ...s, total }));
    if (reply.processing !== 'background' || (target !== null && target <= before)) {
      // done already (no background work, or nothing new to add)
      await queryClient.invalidateQueries({ queryKey: userGamesQueryKey(userId) });
      await queryClient.invalidateQueries({ queryKey: ['profile'] });
      let n = before;
      try {
        n = await count();
      } catch {
        /* keep the earlier count */
      }
      if (alive.current) setState((s) => ({ ...s, shelved: n, phase: 'done' }));
      return;
    }
    const t0 = Date.now();
    let last = before;
    let lastChange = Date.now();
    const poll = async () => {
      if (!alive.current) return;
      let n = last;
      try {
        n = await count();
      } catch {
        /* try again next tick */
      }
      if (n !== last) {
        last = n;
        lastChange = Date.now();
      }
      const done = total !== null ? n >= total : Date.now() - lastChange > STALL_MS && n > before;
      if (done) {
        await queryClient.invalidateQueries({ queryKey: userGamesQueryKey(userId) });
        await queryClient.invalidateQueries({ queryKey: ['profile'] });
        if (alive.current) setState((s) => ({ ...s, shelved: n, phase: 'done' }));
        return;
      }
      const late = Date.now() - lastChange > STALL_MS || Date.now() - t0 > GIVE_UP_MS;
      if (late) {
        // whatever made it in goes on the shelves; the rest can be tried again
        await queryClient.invalidateQueries({ queryKey: userGamesQueryKey(userId) });
        if (alive.current) setState((s) => ({ ...s, shelved: n, phase: 'late' }));
        return;
      }
      if (alive.current) setState((s) => ({ ...s, shelved: n }));
      timer.current = window.setTimeout(poll, POLL_MS);
    };
    timer.current = window.setTimeout(poll, POLL_MS);
  }, [simulate, userId, steamId, count, queryClient]);

  const reset = useCallback(() => {
    window.clearTimeout(timer.current);
    setState({ phase: 'idle', total: null, shelved: 0, before: 0, error: null });
  }, []);

  return { ...state, start, reset };
}
