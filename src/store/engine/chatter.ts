/**
 * When SAM bothers to answer (Sam, 2026-12-23: "if I pet Miles twice, Sam doesn't have to talk the second time").
 * Click a thing and she says something. Keep clicking it and the thing still does what it does, but she has already
 * said her piece: she leaves it alone for a while, and doesn't repeat herself for a good while longer. Lines that
 * answer what you've just done ("That was the last one.") are marked with `owed`, and always get said.
 */

/** Seconds before she'll pass another remark on the same thing. */
export const QUIET = 20;
/** Seconds before she'll say the very same words about it again. */
export const REPEAT = 120;

const owes = new WeakSet<string[]>();
/** These lines answer something you did, not just a click: said every time. */
export const owed = (lines: string[]) => {
  owes.add(lines);
  return lines;
};

/** Keeps track of what she's said about what. `clock` is in seconds. */
export function createChatter(clock: () => number = () => performance.now() / 1000) {
  const remarked = new Map<string, number>();
  const words = new Map<string, number>();
  /** Would she say `lines` about `thing` now? If so, count them as said. */
  return (thing: string, lines: string[]): boolean => {
    if (!lines.length) return false;
    const now = clock();
    const key = `${thing}\n${lines.join('\n')}`;
    if (!owes.has(lines)) {
      if (now - (remarked.get(thing) ?? -Infinity) < QUIET) return false;
      if (now - (words.get(key) ?? -Infinity) < REPEAT) return false;
    }
    remarked.set(thing, now);
    words.set(key, now);
    return true;
  };
}

/** The store's own. */
export const wouldSay = createChatter();
