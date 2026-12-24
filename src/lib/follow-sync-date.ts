import type { QueryClient } from '@tanstack/react-query';
import { invalidateLibraryViews } from '@/lib/refresh-saved-numbers';

/** Waits between looks: about a minute in all. */
const WAITS_MS = [0, 2_000, 4_000, 8_000, 15_000, 30_000];

/**
 * import-library answers before it's finished: playtimes and users.last_sync are saved a little after
 * the browser calls a sync done (at once, when there are no new games). So reload the profile until its
 * sync date moves, then refresh the library views once more for the new playtimes. Gives up quietly.
 */
export async function followSyncDate(queryClient: QueryClient, userId: string): Promise<void> {
  const key = ['profile', userId];
  const syncDate = () => queryClient.getQueryData<{ last_sync?: string | null } | null>(key)?.last_sync ?? null;
  const before = syncDate();
  for (const wait of WAITS_MS) {
    if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
    await queryClient.refetchQueries({ queryKey: key });
    if (syncDate() !== before) return invalidateLibraryViews(queryClient, userId);
  }
}
