import { useSyncExternalStore } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useProfile } from '@/hooks/use-profile';
import { getImportState, startImport, subscribeImport } from '@/lib/library-import';

const shortDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase();

/**
 * "SYNCED NOV 21 ↻ SYNC" at the end of the nav: when the library last came from Steam, and a button
 * that runs the same import as everywhere else (lib/library-import). While one runs: the real count.
 */
export default function SyncStatus() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const imp = useSyncExternalStore(subscribeImport, getImportState);
  if (!user || !profile?.steam_id) return null;
  const mine = imp.userId === user.id;
  const running = mine && imp.phase === 'running';
  const span = mine && imp.total !== null ? imp.total - imp.before : null;
  const landed = mine ? imp.shelved - imp.before : 0;
  return (
    <span className="ml-auto flex items-center gap-3 whitespace-nowrap font-mono text-xs font-bold uppercase text-[#A8B2A8]" aria-live="polite">
      {running ? (span ? `SYNCING ${landed.toLocaleString()} / ${span.toLocaleString()}` : 'ASKING STEAM…') : profile.last_sync ? `SYNCED ${shortDate(profile.last_sync)}` : 'NEVER SYNCED'}
      <button
        disabled={running}
        onClick={() => void startImport({ userId: user.id, steamId: profile.steam_id! })}
        className="min-h-[32px] font-bold text-unplayed-mint hover:text-unplayed-amber disabled:opacity-50"
        title="Fetch new games from Steam"
      >
        ↻ SYNC
      </button>
    </span>
  );
}
