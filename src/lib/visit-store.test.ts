import { describe, expect, it } from 'vitest';
import { readVisitorStore, sharedGames, VISIT_DEFAULTS, visibilityFrom, visitStorePath } from './visit-store';

const game = (id: number, extra: Record<string, unknown> = {}) => ({
  id,
  name: `Game ${id}`,
  genres: ['Action', 7],
  release_date: '2019-04-01',
  header_image: 'h.jpg',
  image_url: null,
  library_capsule: null,
  tags: ['Roguelike'],
  price_cents: 1999,
  metacritic_score: 81,
  steam_review_score: 8,
  steam_review_percent: 94,
  steam_review_count: 1200,
  ...extra,
});

const row = (id: string, gameId: number, extra: Record<string, unknown> = {}) => ({
  id,
  game_id: gameId,
  playtime_minutes: 95,
  last_played_date: '2026-11-02',
  dust_score: 3,
  games: game(gameId),
  ...extra,
});

const answer = (show: Record<string, boolean>, rows: unknown[] = [row('a', 10)]) => ({
  member: { id: 'm1', name: 'Rosa', steam_id: '7656', created_at: '2024-01-01', theme: 'mint', public_card: { tagline: 'hi' } },
  show,
  rows,
});

describe('visibilityFrom', () => {
  it('reads the switches and falls back to the defaults', () => {
    expect(visibilityFrom(null)).toEqual(VISIT_DEFAULTS);
    expect(visibilityFrom({ store_show_worth: true, store_show_backlog: false })).toEqual({ playtime: true, backlog: false, worth: true, wishlist: false });
    expect(visibilityFrom({ store_show_playtime: null })).toEqual(VISIT_DEFAULTS);
  });
});

describe('readVisitorStore', () => {
  it('returns null for private or junk answers', () => {
    expect(readVisitorStore(null)).toBeNull();
    expect(readVisitorStore('nope')).toBeNull();
    expect(readVisitorStore({ member: { name: 'x' } })).toBeNull();
  });

  it('keeps what the switches allow and blanks the rest', () => {
    const s = readVisitorStore(answer({ playtime: true, backlog: true, worth: true, wishlist: true }))!;
    expect(s.member).toMatchObject({ id: 'm1', name: 'Rosa', steamId: '7656', theme: 'mint' });
    expect(s.rows[0]).toMatchObject({ playtime_minutes: 95, last_played_date: '2026-11-02', hidden: false, notes: null, acquisition_date: null });
    expect(s.rows[0].games?.price_cents).toBe(1999);
    expect(s.rows[0].games?.genres).toEqual(['Action']);
  });

  it('drops last played, prices and the Steam id when switched off, even if the answer carries them', () => {
    const s = readVisitorStore(answer({ playtime: false, backlog: true, worth: false, wishlist: false }))!;
    expect(s.show).toEqual({ playtime: false, backlog: true, worth: false, wishlist: false });
    expect(s.rows[0].last_played_date).toBeNull();
    expect(s.rows[0].games?.price_cents).toBeNull();
    expect(s.member.steamId).toBeNull();
  });

  it('reads a missing show block as the safe reading (worth and wishlist off)', () => {
    const s = readVisitorStore({ member: { id: 'm1' }, rows: [] })!;
    expect(s.show).toEqual({ playtime: true, backlog: true, worth: false, wishlist: false });
    expect(s.member.name).toBe('Member');
  });

  it('skips malformed rows', () => {
    const s = readVisitorStore(answer({}, [row('a', 10), { id: 'b', game_id: 'x', games: game(1) }, { id: 'c', game_id: 2, games: null }, null]))!;
    expect(s.rows.map((r) => r.id)).toEqual(['a']);
  });
});

describe('sharedGames', () => {
  it('counts games both own, ignoring the visitor’s hidden ones', () => {
    const mine = [{ game_id: 1, hidden: false }, { game_id: 2, hidden: true }, { game_id: 3, hidden: false }];
    expect(sharedGames(mine, [{ game_id: 1 }, { game_id: 2 }, { game_id: 3 }, { game_id: 3 }])).toBe(2);
    expect(sharedGames(null, [{ game_id: 1 }])).toBe(0);
  });
});

it('visitStorePath', () => {
  expect(visitStorePath('abc')).toBe('/u/abc/store');
});
