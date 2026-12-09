import { describe, expect, it } from 'vitest';
import { EXTRA_TITLE_WORDS, PLAY_TAGS, SOFTWARE_TAGS, isCounted, isExtraTitle, isNotAGame, isPlayedMinutes, isSoftwareTags, isUnplayedMinutes } from './library-rules';

describe('unplayed: under 30 minutes', () => {
  it('draws the line at 30', () => {
    expect(isUnplayedMinutes(null)).toBe(true);
    expect(isUnplayedMinutes(29)).toBe(true);
    expect(isPlayedMinutes(30)).toBe(true);
  });
});

describe('extras: demos, soundtracks, test servers and the like', () => {
  it.each([
    'Old RPG Demo',
    'DEMO',
    'Pre-demo',
    'Hollow Knight Soundtrack',
    'Shooter - Public Test Server',
    'Counter-Strike 2 - Dedicated Server',
    'Source SDK Base 2013 Multiplayer',
    'Playtest Of Doom',
  ])('%s is an extra', (title) => expect(isExtraTitle(title)).toBe(true));

  it.each(["Demon's Souls", 'Demolition Simulator', 'Soundtracks of Life', 'Playtesting Tycoon', 'SDKs Are Fun', 'Half-Life 2: Deathmatch', 'Rust - Staging Branch'])(
    '%s is a game (whole words only)',
    (title) => expect(isExtraTitle(title)).toBe(false),
  );

  // Postgres's \m…\M count accented letters as part of a word; so does this rule now (finding 11 of
  // the 2026-12-09 review: JavaScript's \b doesn't, and the two disagreed on these).
  it.each(['Pokédemo', 'Ñdemo', 'DEMOüber', 'Ultimate SDKé', 'démo_2'])('%s is a game, as in the database', (title) => expect(isExtraTitle(title)).toBe(false));
  it.each(['Café Demo', 'Über Soundtrack', 'Демо demo', 'Ölfeld (Demo)', 'Demo: Ève'])('%s is an extra, as in the database', (title) => expect(isExtraTitle(title)).toBe(true));

  it('no title is not an extra', () => {
    expect(isExtraTitle(null)).toBe(false);
    expect(isExtraTitle('')).toBe(false);
  });

  it('matches the database rule word for word (public.is_extra_title, docs/runbooks/numbers-fixes-2026-12.md)', () => {
    expect(EXTRA_TITLE_WORDS.join('|')).toBe('demo|public test server|test server|playtest|dedicated server|soundtrack|sdk');
  });
});

describe('counted: not hidden, still owned, not an extra', () => {
  it('reads the title from the nested catalog row', () => {
    expect(isCounted({ hidden: false, games: { name: 'Celeste' } })).toBe(true);
    expect(isCounted({ hidden: false, games: { name: 'Celeste Demo' } })).toBe(false);
    expect(isCounted({ hidden: true, games: { name: 'Celeste' } })).toBe(false);
    expect(isCounted({ removed_at: '2026-01-01', games: { name: 'Celeste' } })).toBe(false);
    expect(isCounted(null)).toBe(false);
  });

  it('or from the title passed in', () => {
    expect(isCounted({ hidden: false }, 'Celeste Soundtrack')).toBe(false);
    expect(isCounted({ hidden: false }, 'Celeste')).toBe(true);
  });

  it('works with filter((g) => isCounted(g))', () => {
    const rows = [{ games: { name: 'A' } }, { games: { name: 'A Demo' } }, { hidden: true, games: { name: 'B' } }];
    expect(rows.filter((g) => isCounted(g)).length).toBe(1);
  });
});

describe('software is not a game', () => {
  it('reads the top 5 Steam tags', () => {
    expect(isSoftwareTags(['Utilities', 'Anime', 'Software', 'Design & Illustration'])).toBe(true); // Wallpaper Engine
    expect(isSoftwareTags(['Game Development', 'RPG', 'Software'])).toBe(true); // RPG Maker
    expect(isSoftwareTags(['Benchmark', 'Utilities', 'Software', '3D'])).toBe(true); // 3DMark
    // House Flipper carries Design & Illustration but is a game
    expect(isSoftwareTags(['Cleaning', 'Simulation', 'Design & Illustration', 'Singleplayer', 'Multiplayer', 'Building'])).toBe(false);
    // only the top 5 count
    expect(isSoftwareTags(['Action', 'FPS', 'Shooter', 'Multiplayer', 'Co-op', 'Utilities'])).toBe(false);
    expect(isSoftwareTags(null)).toBe(false);
  });

  it('isCounted leaves software out, from the nested row or the arguments', () => {
    expect(isCounted({ games: { name: 'Wallpaper Engine', tags: ['Utilities', 'Software'] } })).toBe(false);
    expect(isCounted({}, 'Wallpaper Engine', ['Utilities'])).toBe(false);
    expect(isCounted({ games: { name: 'House Flipper', tags: ['Cleaning', 'Simulation', 'Design & Illustration'] } })).toBe(true);
    expect(isNotAGame('Some Game Soundtrack', ['Action'])).toBe(true);
  });

  it('"Game Development" is software only without a play tag: RPG Maker yes, Mad Games Tycoon no', () => {
    expect(isSoftwareTags(['RPG', 'Game Development', 'Anime', 'Design & Illustration', 'JRPG'])).toBe(true); // RPG Maker MV
    expect(isSoftwareTags(['Management', 'Economy', 'Simulation', 'Game Development', 'Strategy'])).toBe(false); // Mad Games Tycoon 2
    expect(isSoftwareTags(['Game Development', 'Building', 'Simulation', 'Physics', 'Early Access'])).toBe(false); // Gamecraft
    expect(isSoftwareTags(['Sandbox', 'Game Development', 'Building', 'Casual', 'Action'])).toBe(false); // s&box
    expect(isSoftwareTags(['Sandbox', 'Tabletop', 'Free to Play', 'Board Game', 'Game Development'])).toBe(false); // Tabletopia
  });

  it('matches the database rule word for word (public.is_software_tags)', () => {
    expect([...SOFTWARE_TAGS]).toEqual(['software', 'utilities', 'benchmark', 'software training']);
    expect([...PLAY_TAGS]).toEqual(['management', 'simulation', 'economy', 'building', 'sandbox', 'strategy', 'board game', 'tabletop', 'action', 'puzzle']);
  });
});
