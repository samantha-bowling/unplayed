import { describe, expect, it } from 'vitest';
import type { StoreItem } from '../data/inventory';
import { arcadeName, cleanTier, cleanTotal, dustBonuses, dustLevel, dustTally, toBoard, type BoardEntry, type BreakdownRow } from './arcade';
import { buildInventory } from '../data/inventory';
import { mixedLibrary } from '@/test/library-rows';

const item = (over: Partial<StoreItem>): StoreItem => ({ genres: [], playtimeMinutes: 0, metacritic: null, priceCents: null, releaseDate: null, ...over }) as StoreItem;
const NOW = Date.parse('2026-12-05T00:00:00Z');

describe('dust levels (the DUST DYNASTY cabinet and the Dust Report)', () => {
  it('names the tier and level at the boundaries', () => {
    expect(dustLevel(0)).toMatchObject({ level: 1, name: 'Freshly Polished' });
    expect(dustLevel(499)).toMatchObject({ level: 1 });
    expect(dustLevel(500)).toMatchObject({ level: 2, name: 'Light Dusting' });
    expect(dustLevel(3180)).toMatchObject({ level: 3, name: 'Dust Bunnies', next: { level: 4, toGo: 320 } });
    expect(dustLevel(1_000_000)).toMatchObject({ level: 8, of: 8, name: 'Mythical Archive', next: null, progress: 1 });
  });

  it('progress runs 0..1 through a level', () => {
    expect(dustLevel(1500).progress).toBe(0);
    expect(dustLevel(2500).progress).toBe(0.5);
  });
});

describe('clean tiers', () => {
  it('uses the classic site tiers', () => {
    expect(cleanTier(0)).toBe('Gathering Dust');
    expect(cleanTier(54)).toBe('Reasonably Clean');
    expect(cleanTier(90)).toBe('Pristine Collection');
  });

  it('the four weighted parts add up to the score', () => {
    expect(cleanTotal({ conversion: 10, recency: 22, depth: 12, diversity: 10, streakDays: 3 })).toBe(54);
  });
});

describe('one game\'s dust, factor by factor (port of calculate_enhanced_dust_score)', () => {
  // Expected values computed by Postgres: calculate_enhanced_dust_score from
  // docs/runbooks/data-c-the-numbers.md, run on 2026-12-05.
  const AT = Date.parse('2026-12-05T20:00:00Z');
  const cases: Array<[string, Partial<StoreItem>, ReturnType<typeof dustBonuses>]> = [
    ['unplayed old acclaimed RPG', { releaseDate: '2006-12-05', playtimeMinutes: 0, priceCents: 6999, genres: ['RPG'], metacritic: 96 }, { age: 30, critic: 20, price: 15, genre: 10, factor: 1, score: 75 }],
    ['12 minutes counts as unplayed', { releaseDate: '2015-12-05', playtimeMinutes: 12, priceCents: 2999, genres: ['RPG'], metacritic: 88 }, { age: 25, critic: 17, price: 10, genre: 10, factor: 1, score: 62 }],
    ['30 minutes: 0.6', { releaseDate: '2020-12-05', playtimeMinutes: 30, priceCents: 1999, genres: ['Action'], metacritic: 80 }, { age: 20, critic: 17, price: 8, genre: 5, factor: 0.6, score: 30 }],
    ['3 hours: 0.3', { releaseDate: '2023-12-05', playtimeMinutes: 180, priceCents: 4499, genres: ['Strategy'], metacritic: 72 }, { age: 15, critic: 14, price: 12, genre: 10, factor: 0.3, score: 15 }],
    ['6 hours: no dust', { releaseDate: '2023-12-05', playtimeMinutes: 360, priceCents: 4499, genres: ['Strategy'], metacritic: 72 }, { age: 15, critic: 14, price: 12, genre: 10, factor: 0, score: 0 }],
    ['40 hours: no dust', { releaseDate: '2015-12-05', playtimeMinutes: 2400, priceCents: 2999, genres: ['RPG'], metacritic: 88 }, { age: 25, critic: 17, price: 10, genre: 10, factor: 0, score: 0 }],
    ['unknown price: middle tier', { releaseDate: '2015-12-05', playtimeMinutes: 0, priceCents: null, genres: ['RPG'], metacritic: 88 }, { age: 25, critic: 17, price: 8, genre: 10, factor: 1, score: 60 }],
    ['free', { releaseDate: '2025-06-05', playtimeMinutes: 0, priceCents: 0, genres: ['Indie'], metacritic: null }, { age: 10, critic: 6, price: 2, genre: 7, factor: 1, score: 25 }],
    ['unknown release: middle', { releaseDate: null, playtimeMinutes: 0, priceCents: 999, genres: ['Racing'], metacritic: 61 }, { age: 15, critic: 10, price: 5, genre: 5, factor: 1, score: 35 }],
    ['coming soon: no age', { releaseDate: '2027-06-23', playtimeMinutes: 0, priceCents: 5999, genres: ['Action'], metacritic: null }, { age: 0, critic: 6, price: 12, genre: 5, factor: 1, score: 23 }],
    ['released this year', { releaseDate: '2026-09-05', playtimeMinutes: 0, priceCents: 1499, genres: ['Casual'], metacritic: 55 }, { age: 5, critic: 6, price: 8, genre: 7, factor: 1, score: 26 }],
    ['slow genre beats quick', { releaseDate: '2019-12-05', playtimeMinutes: 0, priceCents: 1999, genres: ['Action', 'Simulation'], metacritic: 65 }, { age: 20, critic: 10, price: 8, genre: 10, factor: 1, score: 48 }],
    ['3 hours 20 minutes: 0.3, rounded down', { releaseDate: '2023-12-05', playtimeMinutes: 200, priceCents: 999, genres: ['Adventure'], metacritic: 75 }, { age: 15, critic: 14, price: 5, genre: 7, factor: 0.3, score: 12 }],
  ];
  it.each(cases)('%s', (_label, game, expected) => {
    expect(dustBonuses(item(game), AT)).toEqual(expected);
  });

  it('no game scores over 75 (MAX_GAME_DUST)', () => {
    expect(dustBonuses(item({ releaseDate: '1999-01-01', metacritic: 99, priceCents: 9999, genres: ['Grand Strategy'] }), NOW).score).toBe(75);
  });
});

describe('arcade names', () => {
  it('upper case, letters and digits only, cut to fit', () => {
    expect(arcadeName('sam_v')).toBe('SAMV');
    expect(arcadeName("Baldur's Gate 3", 9)).toBe('BALDURS G');
    expect(arcadeName('???')).toBe('???');
    expect(arcadeName('✨✨')).toBe('???');
  });
});

describe('high score tables', () => {
  const entry = (over: Partial<BoardEntry>): BoardEntry => ({ ranking: null, clean_ranking: null, previous_ranking: null, dust_score: 0, clean_score: 0, username: 'player', is_anonymous: false, ...over });
  const board = [
    entry({ ranking: 1, dust_score: 900, username: 'top_dog', previous_ranking: 2 }),
    entry({ ranking: 2, dust_score: 500, username: 'tied_a' }),
    entry({ ranking: 2, dust_score: 500, username: 'tied_b', is_anonymous: true }),
    entry({ ranking: 4, dust_score: 100, username: null }),
  ];

  it('ties share a rank, anonymous players are ???', () => {
    const b = toBoard(board, null, 'dust');
    expect(b.rows.map((r) => [r.rank, r.name, r.score])).toEqual([
      [1, 'TOPDOG', 900],
      [2, 'TIEDA', 500],
      [2, '???', 500],
      [4, '???', 100],
    ]);
    expect(b.rows[0].move).toBe(1);
    expect(b.you).toBeNull();
  });

  it('your line is your own snapshot row: rank and score always agree, on the page shown or not', () => {
    const b = toBoard(board.slice(0, 2), { rank: 25, score: 40, move: -3 }, 'dust');
    expect(b.you).toEqual({ rank: 25, name: 'YOU', score: 40, move: -3 });
  });

  it('the clean board ranks and moves by clean rank', () => {
    const b = toBoard(
      [
        entry({ clean_ranking: 3, previous_clean_ranking: 5, clean_score: 61, ranking: 1, previous_ranking: 9 }),
        entry({ clean_ranking: 4, previous_clean_ranking: null, clean_score: 60, ranking: 2, previous_ranking: 1 }),
      ],
      null,
      'clean',
    );
    expect(b.rows[0]).toMatchObject({ rank: 3, score: 61, move: 2 });
    expect(b.rows[1]).toMatchObject({ rank: 4, move: null });
  });
});

describe('the bonus round tally: counted games only', () => {
  const inv = buildInventory(mixedLibrary());

  it('worked out here: hidden games and extras are left out', () => {
    const t = dustTally(inv, null);
    expect(t.count).toBe(4);
    expect(t.top.map((g) => g.title)).not.toContain('Hidden Strategy');
    expect(t.top.map((g) => g.title)).not.toContain('Sealed RPG Demo');
    expect(t.total).toBe(t.top.reduce((n, g) => n + g.bonuses.score, 0) + t.rest);
  });

  it('from the database rows: extras are dropped there too', () => {
    const b = (gameName: string, dustScore: number): BreakdownRow => ({ gameId: 0, gameName, dustScore, ageScore: 0, qualityScore: 0, priceScore: 0, genreScore: 0, playtimeFactor: 1, releaseDate: null });
    const t = dustTally(inv, [b('Sealed RPG', 60), b('Sealed RPG Demo', 33), b('Sealed Shooter', 30)]);
    expect(t).toMatchObject({ count: 2, total: 90 });
  });
});
