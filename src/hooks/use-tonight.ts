import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { useAuth } from '@/context/AuthContext';
import type { StoreItem } from '@/store/data/inventory';
import { PILE_EVENT, pileKey, readPile, savePile, setTonight, type PileDay } from '@/lib/pile';

/** Tonight's list for the signed-in member, kept in step across every button on the page. */
export function useTonight() {
  const { user } = useAuth();
  const uid = user?.id ?? null;
  const [pile, setPile] = useState<PileDay | null>(() => (uid ? readPile(uid) : null));
  useEffect(() => {
    if (!uid) return setPile(null);
    setPile(readPile(uid));
    const sync = () => setPile(readPile(uid));
    const onStorage = (e: StorageEvent) => e.key === pileKey(uid) && sync();
    window.addEventListener(PILE_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(PILE_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, [uid]);
  const has = useCallback((key: string) => !!pile?.tonight.includes(key), [pile]);
  const toggle = useCallback(
    (item: Pick<StoreItem, 'key' | 'title'>) => {
      if (!uid) return;
      const now = readPile(uid);
      const on = !now.tonight.includes(item.key);
      savePile(uid, setTonight(now, item.key, on));
      if (on) toast.success(`${item.title} is on tonight's list`, { description: 'PILE → PICK FROM THESE when it’s time.' });
      else toast(`${item.title} is off tonight's list`);
    },
    [uid],
  );
  return { has, toggle, signedIn: !!uid };
}
