import { describe, expect, it } from 'vitest';
import { isSoftware, moodsOf } from './moods';

// Real games and their top Steam tags, from the catalog checks (Dec 2026).
const T = {
  tinyGlade: ['Building', 'Relaxing', 'Cozy', 'Sandbox', 'City Builder', 'Medieval', 'Cute', 'Singleplayer'],
  mouthwashing: ['Psychological Horror', 'Horror', 'Story Rich', 'Indie', 'Atmospheric', 'Short', 'Singleplayer', 'Gore'],
  bioshock: ['FPS', 'Story Rich', 'Atmospheric', 'Horror', 'Singleplayer', 'First-Person', 'Action', 'Dystopian'],
  slayTheSpire: ['Roguelike Deckbuilder', 'Card Game', 'Card Battler', 'Roguelike', 'Deckbuilding', 'Turn-Based', 'Strategy', 'Singleplayer', 'Indie', 'Difficult', 'Casual', 'RPG'],
  samAndMax: ['Adventure', 'Point & Click'],
  counterStrike2: ['FPS', 'Shooter', 'Multiplayer', 'Competitive', 'Action', 'Team-Based', 'eSports', 'Tactical'],
  hotlineMiami: ['Great Soundtrack', 'Violent', 'Action', 'Indie', 'Pixel Graphics', 'Top-Down', 'Gore', '1980s'],
  frostpunk: ['City Builder', 'Survival', 'Resource Management', 'Strategy', 'Post-apocalyptic', 'Colony Sim', 'Steampunk', 'Building'],
  bg3likeOpenWorld: ['RPG', 'Story Rich', 'Choices Matter', 'Fantasy', 'Co-op', 'Turn-Based Combat', 'Multiplayer', 'Adventure'],
  spaceChannel5: ['Rhythm', 'Action', 'Female Protagonist', 'Great Soundtrack', 'Music', 'Classic', 'Retro', 'Sci-fi'],
  katamari: ['Great Soundtrack', 'Casual', 'Colorful', 'Surreal', 'Classic', 'Cute'],
  wallpaperEngine: ['Utilities', 'Anime', 'Software', 'Design & Illustration', 'Animation & Modeling', 'First-Person', 'Indie', 'Cute'],
  houseFlipper: ['Cleaning', 'Simulation', 'Design & Illustration', 'Singleplayer', 'Multiplayer', 'Building', 'Relaxing', 'Sandbox'],
  blender: ['Animation & Modeling', 'Software', 'Design & Illustration', 'Free to Play', 'Game Development', '3D', 'Video Production', 'Difficult'],
};

describe('moods', () => {
  it('cozy is cozy, horror never is', () => {
    expect(moodsOf(T.tinyGlade)).toContain('cozy');
    expect(moodsOf(T.mouthwashing)).toEqual(expect.arrayContaining(['spooky', 'story']));
    expect(moodsOf(T.mouthwashing)).not.toContain('cozy');
  });

  it("Steam's broad genres don't count: BioShock isn't THE BIG ONE", () => {
    expect(moodsOf(T.bioshock).sort()).toEqual(['adrenaline', 'spooky', 'story']);
  });

  it('a "never" tag only counts in the top 8: Slay the Spire stays QUICK despite RPG at #12', () => {
    expect(moodsOf(T.slayTheSpire)).toEqual(expect.arrayContaining(['quick', 'thinky']));
  });

  it('gives the old misfits a home', () => {
    expect(moodsOf(T.samAndMax)).toEqual(['story']);
    expect(moodsOf(T.hotlineMiami)).toContain('adrenaline');
    expect(moodsOf(T.frostpunk)).toContain('thinky');
    expect(moodsOf(T.frostpunk)).not.toContain('cozy');
    expect(moodsOf(T.spaceChannel5)).toEqual(['quick']);
  });

  it('tactical shooters are not THINKY', () => {
    expect(moodsOf(T.counterStrike2).sort()).toEqual(['adrenaline', 'challenge', 'friends']);
  });

  it('some games fit no mood, and that is fine (they come up under ANY)', () => {
    expect(moodsOf(T.katamari)).toEqual(['cozy']);
    expect(moodsOf([])).toEqual([]);
  });

  it('software is no mood, and Design & Illustration alone is not software', () => {
    expect(isSoftware(T.wallpaperEngine)).toBe(true);
    expect(isSoftware(T.blender)).toBe(true);
    expect(isSoftware(T.houseFlipper)).toBe(false);
    expect(moodsOf(T.wallpaperEngine)).toEqual([]);
    expect(moodsOf(T.houseFlipper)).toContain('cozy');
  });

  it('matches tags whatever the casing or stray spaces', () => {
    expect(moodsOf([' psychological horror '])).toEqual(['spooky']);
  });
});
