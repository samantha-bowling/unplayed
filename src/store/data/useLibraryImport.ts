import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { getImportState, resetImport, startImport, subscribeImport, type ImportPhase, type ImportState } from '@/lib/library-import';

export type { ImportPhase, ImportState };

/**
 * The Steam library import as the store and the classic page see it: the shared import
 * (lib/library-import, which LibraryAutoImport may already have started), or a pretend one for
 * dev previews, which have no account.
 */
export function useLibraryImport(opts: { userId?: string; steamId?: string; simulate?: { total: number; empty?: boolean } }) {
  const { userId, steamId, simulate } = opts;
  const shared = useSyncExternalStore(subscribeImport, getImportState);

  // ---- dev previews: no account, so pretend (the fixture's games arrive over about eight seconds)
  const [sim, setSim] = useState<ImportState>({ phase: 'idle', total: null, shelved: 0, before: 0, error: null, quiet: false, userId: null });
  const timer = useRef<number | undefined>(undefined);
  const tries = useRef(0);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const start = useCallback(async () => {
    if (!simulate) {
      if (userId && steamId) await startImport({ userId, steamId });
      return;
    }
    window.clearTimeout(timer.current);
    tries.current += 1;
    // a private library comes back empty the first time; "check again" pretends you fixed it
    const empty = simulate.empty && tries.current === 1;
    const t0 = performance.now();
    setSim({ phase: 'running', total: empty ? null : simulate.total, shelved: 0, before: 0, error: null, quiet: false, userId: null });
    if (empty) {
      timer.current = window.setTimeout(() => setSim((s) => ({ ...s, phase: 'empty', total: 0 })), 1800);
      return;
    }
    const tick = () => {
      const f = Math.min(1, (performance.now() - t0) / 8000);
      setSim((s) => ({ ...s, shelved: Math.round(simulate.total * f * f), phase: f >= 1 ? 'done' : 'running' }));
      if (f < 1) timer.current = window.setTimeout(tick, 300);
    };
    timer.current = window.setTimeout(tick, 300);
  }, [simulate, userId, steamId]);

  const reset = useCallback(() => {
    if (simulate) {
      window.clearTimeout(timer.current);
      setSim({ phase: 'idle', total: null, shelved: 0, before: 0, error: null, quiet: false, userId: null });
    } else resetImport();
  }, [simulate]);

  // someone else's import (a different account in this tab) isn't ours to show
  const mine = simulate ? sim : shared.userId && shared.userId !== userId ? { ...shared, phase: 'idle' as const } : shared;
  return { ...mine, start, reset };
}
