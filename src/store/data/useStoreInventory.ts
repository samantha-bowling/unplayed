import { useMemo } from 'react';
import { AuthStatus, useAuth } from '@/context/AuthContext';
import { useUserGames } from '@/hooks/use-user-games';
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
export function useStoreInventory({ demo = false }: { demo?: boolean } = {}): StoreStock {
  const { user, status: authStatus } = useAuth();
  const query = useUserGames();
  const authLoading = authStatus === AuthStatus.LOADING;
  const useDemo = demo || (!authLoading && !user);

  const inventory = useMemo(
    () => buildInventory(useDemo ? demoLibrary() : query.data),
    [useDemo, query.data],
  );

  let status: StockStatus = 'ready';
  if (!useDemo) {
    if (authLoading) status = 'loading';
    else if (query.isError) status = 'error';
    else if (query.isLoading) status = 'loading';
    else if (!inventory.total) status = 'empty';
  }

  return { inventory, status, isDemo: useDemo, refetch: () => void query.refetch() };
}
