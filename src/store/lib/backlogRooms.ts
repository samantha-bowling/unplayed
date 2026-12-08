/**
 * The Backlog's six rooms: why a game is still waiting. Each unplayed game goes in exactly one room, the
 * first rule it matches, in this order:
 *
 *   1. Tried it once          played 1 to 29 minutes (under 30 is unplayed: library-rules)
 *   2. The freebie            never launched, free (list price 0, or no price and tagged Free to Play)
 *   3. Waiting for friends    never launched, fits the With friends mood
 *   4. Saving it for a big weekend   never launched, fits The big one mood
 *   5. Under $10              never launched, list price under $10
 *   6. Waiting for the right mood    everything else
 *
 * This reads the counting rule (unplayed) and the mood rules as they are and changes neither. Price is
 * Steam's current list price, not what the player paid, so the cheap room is "Under $10" (the sales floor's bargain bin is games on sale today), not
 * "impulse buys". Checked on two libraries (66 and 1,538 unplayed): every room 3-31% of the backlog.
 */
import { moodsOf, MOODS, type MoodId } from '@/lib/moods';
import type { StoreItem } from '../data/inventory';

export type WhyRoomId = 'tried' | 'free' | 'mood' | 'big' | 'friends' | 'bin';

export interface WhyRoom {
  id: WhyRoomId;
  /** As it reads on banners and signs. */
  name: string;
  /** Lower-case, for lines like "This is the under-$10 room." */
  phrase: string;
}

/**
 * In the order the rooms sit round the Rotunda (the Backlog's wedge order: west near the Lobby, round by
 * the exit, east back to the Lobby). Neighbours in this list share a side door; the ends fold.
 */
export const WHY_ROOMS: WhyRoom[] = [
  { id: 'tried', name: 'Tried it once', phrase: 'tried it once' },
  { id: 'free', name: 'The freebie', phrase: 'the freebie' },
  { id: 'mood', name: 'Waiting for the right mood', phrase: 'the right-mood room' },
  { id: 'big', name: 'Saving it for a big weekend', phrase: 'the big weekend' },
  { id: 'friends', name: 'Waiting for friends', phrase: 'waiting for friends' },
  { id: 'bin', name: 'Under $10', phrase: 'the under-$10 room' },
];

/** How long each room's games have tended to wait: 0 by the Lobby, 1 by the exit. Drives fade and dust. */
export const WHY_ROOM_AGE = [0, 0.5, 1, 1, 0.5, 0];

export const BARGAIN_UNDER_CENTS = 1000;

type Sortable = Pick<StoreItem, 'playtimeMinutes' | 'priceCents' | 'tags'> & { genres?: string[] };

/** No price is not the same as free: delisted games have none too. Only Free to Play ones count. */
const isFree = (item: Sortable) =>
  item.priceCents === 0 || (item.priceCents === null && [...item.tags, ...(item.genres ?? [])].some((t) => t.trim().toLowerCase() === 'free to play'));

/** Which room an unplayed game waits in. */
export function whyRoomOf(item: Sortable): WhyRoomId {
  if (item.playtimeMinutes > 0) return 'tried';
  const price = item.priceCents;
  if (isFree(item)) return 'free';
  const moods = moodsOf(item.tags);
  if (moods.includes('friends')) return 'friends';
  if (moods.includes('big')) return 'big';
  if (price !== null && price < BARGAIN_UNDER_CENTS) return 'bin';
  return 'mood';
}

/** The unplayed games, room by room, in WHY_ROOMS order. */
export function sortIntoWhyRooms<T extends Sortable>(unplayed: T[]): T[][] {
  const out = WHY_ROOMS.map(() => [] as T[]);
  unplayed.forEach((item) => out[WHY_ROOMS.findIndex((r) => r.id === whyRoomOf(item))].push(item));
  return out;
}

/** The mood most of these games fit (ties: the order of MOODS), or null if none fit any. */
export function topMoodOf(items: Array<Pick<StoreItem, 'tags'>>): MoodId | null {
  const counts = new Map<MoodId, number>();
  items.forEach((i) => moodsOf(i.tags).forEach((m) => counts.set(m, (counts.get(m) ?? 0) + 1)));
  let best: MoodId | null = null;
  let n = 0;
  MOODS.forEach((m) => {
    const c = counts.get(m.id) ?? 0;
    if (c > n) {
      best = m.id;
      n = c;
    }
  });
  return best;
}

export const moodLabel = (id: MoodId | null) => (id ? (MOODS.find((m) => m.id === id)?.label ?? id) : 'ANY');

const COOP = ['co-op', 'online co-op', 'local co-op', 'local multiplayer', 'party game'];
const byScore = (a: StoreItem, b: StoreItem) => (b.metacritic ?? -1) - (a.metacritic ?? -1) || (b.dustScore ?? 0) - (a.dustScore ?? 0);

/** The game on the room's pedestal: the one most worth rescuing, by the room's own reason. */
export function pedestalPick(id: WhyRoomId, items: StoreItem[], mood: MoodId | null = null): StoreItem | null {
  if (!items.length) return null;
  const sorted = [...items];
  switch (id) {
    case 'tried':
      // the one you nearly got going with
      return sorted.sort((a, b) => b.playtimeMinutes - a.playtimeMinutes)[0];
    case 'friends': {
      const coop = (i: StoreItem) => i.tags.slice(0, 10).filter((t) => COOP.includes(t.trim().toLowerCase())).length;
      return sorted.sort((a, b) => coop(b) - coop(a) || byScore(a, b))[0];
    }
    case 'mood': {
      const fits = mood ? sorted.filter((i) => moodsOf(i.tags).includes(mood)) : [];
      return (fits.length ? fits : sorted).sort(byScore)[0];
    }
    case 'big':
      // no lengths in the data, so: the big one that has waited longest
      return sorted.sort((a, b) => (b.dustScore ?? 0) - (a.dustScore ?? 0) || byScore(a, b))[0];
    default:
      return sorted.sort(byScore)[0];
  }
}

export interface YearAisle {
  /** "2020–24", "2025–26", or "UNDATED" */
  label: string;
  items: StoreItem[];
}

/** The Stacks: five release years to an aisle, newest first, undated last. */
export function yearAisles(items: StoreItem[]): YearAisle[] {
  const spans = new Map<number, StoreItem[]>();
  const undated: StoreItem[] = [];
  items.forEach((i) => {
    const y = Number(i.releaseDate?.slice(0, 4));
    if (!y) undated.push(i);
    else {
      const s = Math.floor(y / 5) * 5;
      spans.set(s, [...(spans.get(s) ?? []), i]);
    }
  });
  const out: YearAisle[] = [...spans.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([s, list]) => {
      const top = Math.max(...list.map((i) => Number(i.releaseDate!.slice(0, 4))));
      const end = Math.max(s, Math.min(s + 4, top));
      return { label: end > s ? `${s}–${String(end).slice(2)}` : `${s}`, items: list.sort((a, b) => (b.releaseDate ?? '').localeCompare(a.releaseDate ?? '')) };
    });
  if (undated.length) out.push({ label: 'UNDATED', items: undated });
  return out;
}
