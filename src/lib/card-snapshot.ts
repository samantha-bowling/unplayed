import type { Membership } from '@/store/lib/membership';
import type { DustGrade } from '@/store/lib/dustGrade';

/**
 * The card snapshot (`users.public_card`): exactly what's printed on a member's card, saved by the
 * member's own browser so visitors can see the card without reading the library (Sam 2026-12-07:
 * a public page means a public card). Written from the Member file; read on someone else's file.
 *
 * It is self-reported, like the tagline: the database keeps it small and shaped, and this module
 * cleans it on the way in and out, but it is not a source for rankings (those stay server-side).
 */
export type CardSnapshot = {
  v: 1;
  name: string;
  photoUrl: string | null;
  tagline: string | null;
  number: string;
  since: string | null;
  titles: number;
  /** null when the owner's playtime switch is off (store_show_playtime): no hours on the public card. */
  hours: number | null;
  topGenre: string | null;
  grade: DustGrade['grade'];
  archetype: string;
  archetypeDescription: string;
  surprisingStat: string;
  dims: Array<{ label: string; score: number }>;
  theme: string;
};

const GRADES = ['A', 'B', 'C', 'D', 'F'] as const;
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const strOrNull = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.slice(0, max) : null);
const int = (v: unknown, max: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.min(max, Math.round(v))) : 0);
// Money stays off visitor pages (library value always has been): a fun fact with a $ figure isn't shared.
const noMoney = (v: string) => (/\$\s?\d/.test(v) ? '' : v);
const steamPhoto = (v: unknown) => (typeof v === 'string' && /^https:\/\/[a-z0-9.-]*(steamstatic\.com|steampowered\.com|steamcommunity\.com)\//i.test(v) ? v.slice(0, 300) : null);

/**
 * What the member's browser saves: the card, minus the link (visitors build their own). With the
 * playtime switch off (`showPlaytime` false) the public card has no hours and no fun fact (fun
 * facts can be about hours played); the database strips the same two fields for visitors too
 * (v_public_profiles, get_visitor_store), which covers cards saved before the switch was flipped.
 */
export function toSnapshot(m: Membership, theme: string, showPlaytime = true): CardSnapshot {
  return {
    v: 1,
    name: m.name,
    photoUrl: m.photoUrl,
    tagline: m.tagline,
    number: m.number,
    since: m.since,
    titles: m.titles,
    hours: showPlaytime ? m.hours : null,
    topGenre: m.topGenre,
    grade: m.grade.grade,
    archetype: m.dna.archetype,
    archetypeDescription: m.dna.archetypeDescription,
    surprisingStat: showPlaytime ? noMoney(m.dna.surprisingStat) : '',
    dims: m.dna.dimensions.slice(0, 6).map((d) => ({ label: d.label, score: Math.round(d.score) })),
    theme,
  };
}

/** Whether two snapshots print the same card (so the browser only saves when something changed). */
export const sameSnapshot = (a: unknown, b: CardSnapshot) => JSON.stringify(readSnapshot(a)) === JSON.stringify(readSnapshot(b));

/** A cleaned snapshot from whatever came back from the database, or null when it isn't one. */
export function readSnapshot(raw: unknown): CardSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if (r.v !== 1 || typeof r.name !== 'string') return null;
  const dims = Array.isArray(r.dims)
    ? r.dims.slice(0, 6).map((d) => ({ label: str((d as Record<string, unknown>)?.label, 24), score: int((d as Record<string, unknown>)?.score, 100) }))
    : [];
  return {
    v: 1,
    name: str(r.name, 40) || 'Player One',
    photoUrl: steamPhoto(r.photoUrl),
    tagline: strOrNull(r.tagline, 60),
    number: str(r.number, 16),
    since: typeof r.since === 'string' && /^\d{4}$/.test(r.since) ? r.since : null,
    titles: int(r.titles, 100000),
    hours: r.hours === null || r.hours === undefined ? null : int(r.hours, 10000000),
    topGenre: strOrNull(r.topGenre, 40),
    grade: (GRADES as readonly string[]).includes(r.grade as string) ? (r.grade as DustGrade['grade']) : 'C',
    archetype: str(r.archetype, 40),
    archetypeDescription: str(r.archetypeDescription, 120),
    surprisingStat: noMoney(str(r.surprisingStat, 120)),
    dims,
    theme: str(r.theme, 24),
  };
}

/** A Membership the card drawing can use, from a snapshot. */
export function membershipFrom(s: CardSnapshot, profileUrl: string | null): Membership {
  return {
    name: s.name,
    photoUrl: s.photoUrl,
    tagline: s.tagline,
    number: s.number,
    since: s.since,
    titles: s.titles,
    hours: s.hours,
    topGenre: s.topGenre,
    profileUrl,
    theme: s.theme,
    grade: { grade: s.grade, average: 0, total: 0, titles: s.titles, sealed: 0, dustiest: [] },
    dna: {
      archetype: s.archetype,
      archetypeDescription: s.archetypeDescription,
      surprisingStat: s.surprisingStat,
      dimensions: s.dims.map((d) => ({ key: d.label.toLowerCase(), label: d.label, score: d.score, icon: '', stat: '', description: '', explanation: '' })),
    },
  };
}
