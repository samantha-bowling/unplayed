import type { UserGame } from '@/hooks/use-user-games';
import { seeded } from '../lib/picker';

/**
 * Invented demo stock for visitors and the dev preview. Titles are made up and the
 * appids don't exist, so covers fall back to the procedural box art.
 */
const A = ['Dust', 'Backlog', 'Tutorial', 'Neon', 'Haunted', 'Pixel', 'Moonlit', 'Feral', 'Tiny', 'Endless', 'Forgotten', 'Velvet', 'Turbo', 'Quiet', 'Cursed', 'Paper'];
const B = ['Knight', 'Blaster', 'Island', 'Odyssey', 'Garden', 'Heist', 'Arcade', 'Dungeon', 'Rally', 'Signal', 'Lighthouse', 'Kingdom', 'Drifter', 'Orchard', 'Protocol', 'Carnival'];
const S = ['', '', '', ' II', ' 3', ': Remastered', ' Deluxe', ': Origins'];
const GENRES = [
  ['Action', 'Indie'], ['Indie', 'Adventure'], ['RPG'], ['Strategy'], ['Simulation', 'Casual'], ['Action', 'Adventure'],
  ['Indie', 'Casual'], ['Racing', 'Sports'], ['Action', 'RPG'], ['Adventure', 'Indie', 'RPG'], ['Free to Play', 'Action'], ['Puzzle'],
];

const demoPrice = (roll: number, set?: number) => set ?? Math.floor(roll * 6000);

/**
 * What each unplayed one is like to play, dealt out in turn, so the store's moods and all six of the Backlog's
 * rooms (lib/backlogRooms.ts) have something in them for a visitor. Same titles whatever's in here.
 */
const KINDS: Array<{ tags: string[]; minutes?: number; cents?: number }> = [
  { tags: ['Story Rich', 'Atmospheric', 'Mystery'], minutes: 17 },
  { tags: ['Relaxing', 'Cute', 'Farming Sim'], cents: 1999 },
  { tags: ['Co-op', 'Party Game', 'Funny'], cents: 1499 },
  { tags: ['Puzzle', 'Short', 'Minimalist'], cents: 499 },
  { tags: ['Open World', 'Exploration', 'Fantasy'], cents: 3999 },
  { tags: ['Free to Play', 'Arcade', 'Colorful'], cents: 0 },
  { tags: ['Horror', 'Thriller', 'Pixel Graphics'], cents: 2499 },
  { tags: ['Roguelike', 'Difficult', 'Retro'], cents: 799 },
];

export function demoLibrary(count = 180, seed = 7): UserGame[] {
  const r = seeded(seed);
  const rows: UserGame[] = [];
  const used = new Set<string>();
  for (let n = 0; rows.length < count && n < count * 4; n++) {
    const title = A[Math.floor(r() * A.length)] + ' ' + B[Math.floor(r() * B.length)] + S[Math.floor(r() * S.length)];
    if (used.has(title)) continue;
    used.add(title);
    const i = rows.length;
    const played = r() < 0.38;
    const year = 2008 + Math.floor(r() * 18);
    const kind = KINDS[i % KINDS.length];
    rows.push({
      id: `demo-${i}`,
      game_id: 9_000_000 + i,
      playtime_minutes: played ? Math.floor(r() * 4000) + 5 : (kind.minutes ?? 0),
      last_played_date: null,
      dust_score: Math.floor(r() * 900),
      hidden: r() < 0.04,
      acquisition_date: null,
      notes: null,
      games: {
        id: 9_000_000 + i,
        name: title,
        genres: GENRES[Math.floor(r() * GENRES.length)],
        tags: kind.tags,
        release_date: `${year}-0${1 + Math.floor(r() * 9)}-1${Math.floor(r() * 9)}`,
        header_image: null,
        image_url: null,
        price_cents: demoPrice(r(), played ? undefined : kind.cents),
        metacritic_score: null,
      },
    } as UserGame);
  }
  return rows;
}

export const isDemoItem = (appId: number) => appId >= 9_000_000 && appId < 10_000_000;
