import { useMemo } from 'react';
import { AuthStatus, useAuth } from '@/context/AuthContext';
import { useUserGames, type UserGame } from '@/hooks/use-user-games';
import { buildInventory, type Inventory } from './inventory';
import { demoLibrary } from './demo';

export type StockStatus = 'loading' | 'ready' | 'empty' | 'error';

export interface StoreStock {
  inventory: Inventory;
  status: StockStatus;
  /** True when showing invented demo stock (signed out, or asked for). */
  isDemo: boolean;
  refetch: () => void;
}

/**
 * The store's only data source is useUserGames(). Signed-out visitors (or `demo: true`)
 * get invented demo stock instead.
 */
/** `playtimeHidden`: a visit to a member who keeps playtime private. `rows` (a visit or the dev preview) replaces the signed-in library with exported rows, e.g. a real library for look dev. */
export function useStoreInventory({ demo = false, rows, playtimeHidden = false }: { demo?: boolean; rows?: UserGame[]; playtimeHidden?: boolean } = {}): StoreStock {
  const { user, status: authStatus } = useAuth();
  const query = useUserGames();
  const authLoading = authStatus === AuthStatus.LOADING;
  const useDemo = demo || (!authLoading && !user);

  const inventory = useMemo(
    () => buildInventory(rows ?? (useDemo ? demoLibrary() : query.data), { playtimeHidden }),
    [rows, useDemo, query.data, playtimeHidden],
  );

  let status: StockStatus = 'ready';
  if (rows) return { inventory, status, isDemo: false, refetch: () => undefined };
  if (!useDemo) {
    if (authLoading) status = 'loading';
    else if (query.isError) status = 'error';
    else if (query.isLoading) status = 'loading';
    else if (!inventory.owned) status = 'empty';
  }

  return { inventory, status, isDemo: useDemo, refetch: () => void query.refetch() };
}
