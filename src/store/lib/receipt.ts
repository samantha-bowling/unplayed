import type { Inventory, StoreItem } from '../data/inventory';
import { byRating, isPlayersPick } from '@/lib/steam-rating';
import { formatReleaseDate } from '@/utils/date-only';

export interface ReceiptLine {
  label: string;
  value?: string;
  /** a full-width line of small print */
  note?: boolean;
}

const money = (cents: number) => `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthYear = (iso: string) => formatReleaseDate(iso, { month: 'short', year: 'numeric' }).toUpperCase();
const short = (t: string, n = 22) => (t.length > n ? t.slice(0, n - 1) + '…' : t).toUpperCase();

/**
 * The register's "lifetime receipt": the library as one long rental. Prices are Steam's current list
 * prices (games.price_cents), not what the player paid, and the receipt says so.
 */
export function lifetimeReceipt(inv: Inventory): ReceiptLine[] {
  const all: StoreItem[] = inv.counted;
  const unplayed = all.filter((i) => !i.played);
  const priced = (xs: StoreItem[]) => xs.reduce((t, i) => t + (i.priceCents ?? 0), 0);
  const minutes = all.reduce((t, i) => t + i.playtimeMinutes, 0);
  const hours = minutes / 60;
  const value = priced(all);
  const lines: ReceiptLine[] = [
    { label: 'TITLES IN LIBRARY', value: String(all.length) },
    { label: 'SHELF VALUE*', value: money(value) },
    { label: 'NEVER OPENED', value: `${unplayed.length}` },
    { label: '  ...WORTH*', value: money(priced(unplayed)) },
    { label: 'HOURS LOGGED', value: hours.toFixed(1) },
  ];
  if (hours >= 1 && value > 0) lines.push({ label: 'COST PER HOUR*', value: money(value / hours) });

  const best = [...all].filter((i) => i.playtimeMinutes >= 60 && (i.priceCents ?? 0) > 0).sort((a, b) => a.priceCents! / a.playtimeMinutes - b.priceCents! / b.playtimeMinutes)[0];
  if (best) {
    lines.push({ label: '' });
    lines.push({ label: 'BEST VALUE', value: short(best.title, 18) });
    lines.push({ label: `  ${Math.round(best.playtimeMinutes / 60)} HRS @`, value: `${money((best.priceCents! / best.playtimeMinutes) * 60)}/HR` });
  }
  const priciest = [...unplayed].sort((a, b) => (b.priceCents ?? 0) - (a.priceCents ?? 0))[0];
  if (priciest?.priceCents) lines.push({ label: 'PRICIEST UNOPENED', value: money(priciest.priceCents) }, { label: `  ${short(priciest.title, 30)}` });
  // players' rating, same bar as Staff Picks (Very Positive+, 90%+, 1,000+ reviews), so a 100% from 12 reviews can't win
  const rated = unplayed.filter((i) => isPlayersPick(i.steamRating)).sort(byRating)[0];
  if (rated?.steamRating)
    lines.push(
      { label: 'BEST REVIEWED, UNOPENED', value: `${rated.steamRating.percent}%` },
      { label: `  ${short(rated.title, 30)}` },
      { label: `  ${rated.steamRating.count.toLocaleString('en-US')} STEAM REVIEWS` },
    );
  // by release date: user_games.acquisition_date is when the library was imported (and was randomized by
  // the old importer), not when the game was bought, so it can't say how long anything has waited
  const oldest = [...unplayed].filter((i) => i.releaseDate).sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))[0];
  if (oldest) lines.push({ label: 'OLDEST UNOPENED', value: `FROM ${monthYear(oldest.releaseDate!)}` }, { label: `  ${short(oldest.title, 30)}` });

  lines.push({ label: '' });
  lines.push({ label: 'LATE FEES', value: '$0.00' });
  lines.push({ label: "WE DON'T DO THAT HERE.", note: true });
  lines.push({ label: '' });
  lines.push({ label: "*AT TODAY'S STEAM LIST PRICES, NOT WHAT YOU PAID.", note: true });
  return lines;
}
