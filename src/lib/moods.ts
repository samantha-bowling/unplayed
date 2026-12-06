/**
 * The moods: what an evening with a game feels like, from its Steam tags.
 *
 * Steam's user tags are voted by players and ordered by votes, so a game's top tags say what it's like
 * to play (Relaxing, Horror, Co-op, Short, Open World). Steam's broad genres (Indie, Action, Adventure,
 * RPG, Casual) say how it was made and match most of a library, so they never count here.
 *
 * Each mood: any of its tags in the game's top N tags, and none of its "never" tags in the top 8 (so a
 * horror game can't be cozy and an open-world RPG can't be quick). A game can fit more than one mood;
 * most fit one or two. Checked against the whole catalog (Dec 2026: every mood 10-36% of owned copies,
 * about 2% of tagged copies in no mood). The same rules run in SQL for those checks: keep them in step.
 */

export type MoodId = 'cozy' | 'spooky' | 'story' | 'friends' | 'quick' | 'big' | 'challenge' | 'adrenaline' | 'thinky';

export interface MoodRule {
  id: MoodId;
  label: string;
  /** how far down the game's tags to look */
  topN: number;
  any: string[];
  never: string[];
}

/** How far down a game's tags a "never" tag still counts. */
const NEVER_TOP_N = 8;

export const MOODS: MoodRule[] = [
  {
    id: 'cozy',
    label: 'COZY',
    topN: 10,
    any: ['relaxing', 'cozy', 'cute', 'wholesome', 'family friendly', 'farming sim', 'life sim', 'building'],
    never: ['horror', 'psychological horror', 'survival horror', 'gore', 'violent', 'difficult', 'souls-like', 'competitive', 'survival', 'pvp'],
  },
  {
    id: 'spooky',
    label: 'SPOOKY',
    topN: 10,
    any: ['horror', 'psychological horror', 'survival horror', 'thriller', 'creepy', 'lovecraftian', 'cosmic horror'],
    never: [],
  },
  {
    id: 'story',
    label: 'A STORY',
    topN: 10,
    any: ['story rich', 'narrative', 'visual novel', 'choices matter', 'walking simulator', 'interactive fiction', 'detective', 'mystery', 'point & click'],
    never: ['massively multiplayer', 'pvp', 'competitive'],
  },
  {
    id: 'friends',
    label: 'WITH FRIENDS',
    topN: 10,
    any: ['co-op', 'online co-op', 'local co-op', 'local multiplayer', 'multiplayer', 'party game', 'party', 'pvp', 'team-based'],
    never: [],
  },
  {
    id: 'quick',
    label: 'QUICK',
    topN: 10,
    any: ['short', 'arcade', 'roguelike', 'roguelite', 'action roguelike', 'roguelike deckbuilder', 'score attack', 'party game', 'puzzle', 'rhythm'],
    never: ['open world', 'rpg', 'massively multiplayer', 'mmorpg', 'grand strategy', '4x', 'open world survival craft'],
  },
  {
    id: 'big',
    label: 'THE BIG ONE',
    topN: 5,
    any: ['open world', 'rpg', 'action rpg', 'jrpg', 'crpg', 'mmorpg', 'open world survival craft', 'grand strategy', '4x'],
    never: ['short', 'roguelike', 'roguelite', 'action roguelike', 'roguelike deckbuilder'],
  },
  {
    id: 'challenge',
    label: 'CHALLENGE',
    topN: 10,
    any: ['difficult', 'souls-like', 'precision platformer', 'bullet hell', 'competitive', 'hardcore', 'perma death', 'permadeath', 'traditional roguelike'],
    never: ['relaxing', 'cozy', 'casual', 'family friendly'],
  },
  {
    id: 'adrenaline',
    label: 'ADRENALINE',
    topN: 8,
    any: [
      'fps', 'shooter', 'hack and slash', 'fast-paced', "beat 'em up", 'character action game', 'run and gun', 'arena shooter', 'boomer shooter',
      'third-person shooter', 'top-down shooter', 'twin stick shooter', 'stealth', 'platformer', '3d platformer', 'metroidvania', 'parkour',
      'vehicular combat', 'space combat', 'racing', 'violent',
    ],
    never: [],
  },
  {
    id: 'thinky',
    label: 'THINKY',
    topN: 8,
    any: [
      'strategy', 'city builder', 'colony sim', 'management', 'base building', 'automation', 'turn-based strategy', 'turn-based tactics',
      'real time tactics', 'rts', 'card game', 'deckbuilding', 'card battler', 'resource management', 'space sim', 'tower defense', 'science', 'education',
    ],
    never: [],
  },
];

const norm = (tags: readonly string[], n: number) => tags.slice(0, n).map((t) => t.trim().toLowerCase());

/** Does a game with these Steam tags (ordered by votes) fit this mood? */
export function fitsMoodTags(tags: readonly string[], mood: MoodRule | MoodId): boolean {
  const rule = typeof mood === 'string' ? MOODS.find((m) => m.id === mood) : mood;
  if (!rule) return true;
  if (isSoftware(tags)) return false;
  const top = norm(tags, rule.topN);
  if (!top.some((t) => rule.any.includes(t))) return false;
  const head = norm(tags, NEVER_TOP_N);
  return !head.some((t) => rule.never.includes(t));
}

/** Every mood a game fits. */
export const moodsOf = (tags: readonly string[]): MoodId[] => MOODS.filter((m) => fitsMoodTags(tags, m)).map((m) => m.id);

/** Old mood ids from saved settings (the old picker and the store counter) → the new ones. */
export const LEGACY_MOODS: Record<string, MoodId> = { adventure: 'big' };

/**
 * Tools, not games: Wallpaper Engine, RPG Maker, Blender, benchmarks, mod loaders. Steam files them as
 * apps like any game; their own top tags give them away. ("Design & Illustration" alone doesn't count:
 * House Flipper and SuchArt! carry it.)
 */
const SOFTWARE_TAGS = ['software', 'utilities', 'game development', 'benchmark', 'software training'];
export const isSoftware = (tags: readonly string[]): boolean => norm(tags, 5).some((t) => SOFTWARE_TAGS.includes(t));
