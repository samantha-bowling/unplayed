import { toast } from 'sonner';
import type { StoreItem } from '../data/inventory';

/**
 * Checking a game out launches it in Steam, the same way PlayNowButton does.
 * Due date: whenever.
 */
export function checkout(item: Pick<StoreItem, 'appId' | 'title'>): void {
  try {
    window.open(`steam://run/${item.appId}`, '_self');
    toast.success(`Checked out ${item.title}`, { description: 'Due back: whenever. Launching in Steam…' });
  } catch (err) {
    console.error('Store checkout failed', err);
    toast.error(`Couldn't launch ${item.title}`, { description: 'Is Steam installed and running?' });
  }
}

export const formatPlaytime = (minutes: number): string => {
  if (!minutes) return 'Never played';
  if (minutes < 60) return `${minutes} min played`;
  const h = minutes / 60;
  return `${h < 10 ? h.toFixed(1) : Math.round(h).toLocaleString()} hrs played`;
};
