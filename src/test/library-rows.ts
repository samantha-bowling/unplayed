import type { UserGame } from '@/hooks/use-user-games';

/**
 * Test helper: one user_games row (as useUserGames returns it) with its catalog game.
 * Only for tests; nothing in the app imports it.
 */
let next = 1;
export function row(
  name: string,
  over: Partial<Omit<UserGame, 'games'>> & { game?: Partial<NonNullable<UserGame['games']>> } = {},
): UserGame {
  const id = next++;
  const { game, ...rest } = over;
  return {
    id: `ug-${id}`,
    game_id: game?.id ?? id,
    playtime_minutes: 0,
    last_played_date: null,
    dust_score: 40,
    hidden: false,
    acquisition_date: null,
    notes: null,
    ...rest,
    games: {
      id: game?.id ?? id,
      name,
      genres: ['Action'],
      release_date: '2015-06-01',
      header_image: null,
      image_url: null,
      library_capsule: null,
      tags: null,
      price_cents: 1999,
      metacritic_score: null,
      ...game,
    },
  };
}

/**
 * A small library with every kind of row the counting rules care about:
 * 4 counted games (2 played), 1 hidden game, and 2 extras (a demo and a soundtrack).
 */
export function mixedLibrary(): UserGame[] {
  return [
    row('Sealed RPG', { dust_score: 60, game: { genres: ['RPG'], price_cents: 5999, release_date: '2010-01-01' } }),
    row('Sealed Shooter', { dust_score: 30, game: { genres: ['Action'], price_cents: 2999 } }),
    row('Played A Bit', { playtime_minutes: 90, dust_score: 20, game: { genres: ['Action'], price_cents: 999 } }),
    row('Played A Lot', { playtime_minutes: 2400, dust_score: 0, last_played_date: '2026-12-01T10:00:00Z', game: { genres: ['RPG'], price_cents: 1999 } }),
    row('Hidden Strategy', { hidden: true, dust_score: 70, game: { genres: ['Strategy'], price_cents: 3999 } }),
    row('Sealed RPG Demo', { dust_score: 33, game: { genres: ['RPG'], price_cents: 0 } }),
    row('Sealed RPG Soundtrack', { playtime_minutes: 600, dust_score: 0, game: { genres: ['RPG'], price_cents: 999 } }),
  ];
}
