/**
 * The Great Unplayed Library's rules that don't need a scene: section order and colours, what a
 * shelf mark reads like, how member counts are worded, and which of SAM's candidates to offer.
 * (The database already rounds the counts and hides them under five owners: see
 * docs/runbooks/great-library-2026-12.md.)
 */

/** The genre sections, front of the library to the back (as the database orders them). */
export const LIBRARY_SECTIONS = ['Action', 'Adventure', 'Casual', 'Indie', 'Massively Multiplayer', 'Racing', 'RPG', 'Simulation', 'Sports', 'Strategy', 'Miscellany'] as const;

/** Muted cloth-binding colours, one per section (the spines are only ever this, never cover art). */
const SECTION_COLORS: Record<string, string> = {
  Action: '#8a2a36',
  Adventure: '#2f4a86',
  Casual: '#b0862c',
  Indie: '#3f6f5a',
  'Massively Multiplayer': '#4b3f7a',
  Racing: '#9a6238',
  RPG: '#6c3570',
  Simulation: '#2f6a42',
  Sports: '#1f7476',
  Strategy: '#566070',
  Miscellany: '#6b5a48',
};
export const sectionColor = (section: string) => SECTION_COLORS[section] ?? SECTION_COLORS.Miscellany;

/** The short form for tight spots (range cards). */
export const sectionShort = (section: string) => (section === 'Massively Multiplayer' ? 'MMO' : section);

export type ShelfLevel = 'floor' | 'gallery';
export type ShelfKind = 'wall' | 'stack' | 'back';

/** Where a book is, as a library writes it: "RPG · Bay 6 · stack, shelf 10". */
export function shelfMark(o: { section: string; bay: number; kind: ShelfKind; level: ShelfLevel; row: number }, withSection = true): string {
  const where = o.kind === 'back' ? (o.level === 'gallery' ? 'back gallery' : 'back wall') : o.level === 'gallery' ? 'gallery' : o.kind === 'stack' ? 'stack' : 'floor';
  return `${withSection ? `${o.section} · ` : ''}Bay ${o.bay} · ${where}, shelf ${o.row + 1}`;
}

/** SAM's version, out loud: "bay 6, in the stacks". */
export function whereSaid(o: { bay: number; kind: ShelfKind; level: ShelfLevel }): string {
  const where = o.kind === 'back' ? (o.level === 'gallery' ? 'up on the back wall' : 'on the back wall') : o.level === 'gallery' ? 'up on the gallery' : o.kind === 'stack' ? 'in the stacks' : 'on the floor';
  return `bay ${o.bay}, ${where}`;
}

/**
 * Member counts as the card words them. `members` comes from the database already rounded (null under
 * five owners); `mostlySealed` only ever comes true from ten owners up.
 */
export function membersLine(members: number | null, mostlySealed: boolean): string {
  if (members == null || members < 5) return 'Fewer than five members have it.';
  return `About ${members.toLocaleString('en-US')} members have it.${mostlySealed ? ' Most never started it.' : ''}`;
}

/**
 * Up to n of SAM's candidates that you don't own, keeping the database's order (most-owned, most
 * unopened) or shuffled (by genre, surprise).
 */
export function pickUnowned<T extends { id: number }>(candidates: T[], owned: (id: number) => boolean, n: number, shuffle: boolean, rnd = Math.random): T[] {
  const left = candidates.filter((c) => !owned(c.id));
  if (shuffle)
    for (let i = left.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [left[i], left[j]] = [left[j], left[i]];
    }
  return left.slice(0, n);
}

/** A stable 0..1 per shelf place (spine widths and heights don't change between visits). */
export function shelfHash(pos: number, salt = 0): number {
  let h = (pos * 374761393 + salt * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
