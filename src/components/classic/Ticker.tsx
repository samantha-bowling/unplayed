import { useMemo } from 'react';
import { useAuth } from '@/context/AuthContext';
import { isPlayed, useUserGames } from '@/hooks/use-user-games';
import { isCounted } from '@/lib/library-rules';
import { parseDateOnly } from '@/utils/date-only';
import { useStoreVisit } from '@/hooks/use-store-visit';
import { visitTickerLine } from '@/lib/store-visit';

/**
 * The amber news ticker under the header: a few true lines from your library (last played, the oldest
 * unopened game (by release year: Steam doesn't say when you bought it), your most-played), and a line from
 * SAM until your first store visit. Stops moving under reduced motion. Nothing to say, no ticker.
 */
export default function Ticker() {
  const { user } = useAuth();
  const { data } = useUserGames();
  const { nudge, createdAt } = useStoreVisit();
  const lines = useMemo(() => {
    const rows = (data ?? []).filter((r) => r.games && isCounted(r, r.games.name));
    if (!rows.length) return [];
    const out: string[] = [];
    const last = rows.filter((r) => r.last_played_date).sort((a, b) => Date.parse(b.last_played_date!) - Date.parse(a.last_played_date!))[0];
    if (last) out.push(`LAST PLAYED: ${last.games!.name.toUpperCase()}, ${new Date(last.last_played_date!).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }).toUpperCase()}`);
    const oldest = rows.filter((r) => !isPlayed(r) && r.games!.release_date).sort((a, b) => Date.parse(a.games!.release_date!) - Date.parse(b.games!.release_date!))[0];
    if (oldest) out.push(`OLDEST IN THE WRAP: ${oldest.games!.name.toUpperCase()} (${parseDateOnly(oldest.games!.release_date)?.getFullYear()})`);
    const top = rows.slice().sort((a, b) => (b.playtime_minutes ?? 0) - (a.playtime_minutes ?? 0))[0];
    if (top && (top.playtime_minutes ?? 0) >= 60) out.push(`${top.games!.name.toUpperCase()}: ${Math.round(top.playtime_minutes! / 60)} HOURS AND COUNTING`);
    const sealed = rows.filter((r) => !isPlayed(r)).length;
    if (sealed) out.push(`${sealed.toLocaleString()} STILL IN THE WRAP`);
    // before the first store visit: one line from SAM, a different one each day (board V2FirstVisit)
    if (nudge) {
      const now = new Date();
      const days = createdAt ? Math.floor((now.getTime() - Date.parse(createdAt)) / 86_400_000) : null;
      out.unshift(visitTickerLine(now, days));
    }
    return out;
  }, [data, nudge, createdAt]);
  if (!user || !lines.length) return null;
  const run = `${lines.join('  ★  ')}  ★  `;
  return (
    <div aria-label="News" className="overflow-hidden whitespace-nowrap border-b-[3px] border-black bg-unplayed-amber font-mono text-[13px] font-bold text-[#0B0C0B]">
      <div className="inline-block whitespace-pre py-1.5 motion-safe:animate-[classic-tick_40s_linear_infinite]">
        {run}
        <span aria-hidden="true">{run}</span>
      </div>
    </div>
  );
}
