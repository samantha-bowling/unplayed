import { useAuth } from '@/context/AuthContext';
import { useUserMetrics } from '@/hooks/use-user-metrics';

/**
 * The three numbers in the header: unopened of the library, what the unopened games cost at today's
 * prices, hours actually played. From the saved metrics (the same numbers the dashboard uses), so
 * every page gets them without loading the whole library.
 */
export default function HeaderStats({ compact = false }: { compact?: boolean }) {
  const { user } = useAuth();
  const { data } = useUserMetrics();
  if (!user || !data || !data.totalGames) return null;
  const stat = (value: string, label: string, color: string, extra = '', title?: string) => (
    <span title={title} className={`whitespace-nowrap ${color} ${extra}`}>
      {value} <span className="text-[10px] font-bold tracking-wide text-[#A8B2A8]">{label}</span>
    </span>
  );
  return (
    <div aria-label="Your stats" className={`flex flex-wrap items-baseline gap-x-5 gap-y-1 font-mono font-bold leading-none ${compact ? 'text-sm' : 'text-base'}`}>
      {stat(`${data.unplayedGames.toLocaleString()}/${data.totalGames.toLocaleString()}`, 'UNPLAYED', 'text-unplayed-pink', '', 'Unplayed = under 30 minutes played')}
      {stat(`$${Math.round(data.unplayedValueCents / 100).toLocaleString()}`, 'SITTING THERE', 'text-unplayed-mint', compact ? 'hidden sm:inline' : '', "Your unplayed games at today's Steam prices")}
      {stat(`${Math.round(data.totalPlaytimeHours).toLocaleString()} H`, 'ACTUALLY PLAYED', 'text-unplayed-amber', compact ? 'hidden sm:inline' : '')}
    </div>
  );
}
