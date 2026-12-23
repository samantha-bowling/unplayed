import { supabase } from '@/integrations/supabase/client';

/**
 * Everyone's numbers for a game, for the Rotunda rooms: your games, measured against every member's
 * (the store front is yours, the Great Library everyone's, the rooms sit between). Read from the library's
 * daily shelf through `get_library_counts` (docs/runbooks/great-library-2026-12.md, step 2b), so the same
 * rules hold: public profiles only, nobody named, no number under 5 owners, rounded above, "most" only
 * from 10 owners up.
 *
 * Until step 2b runs (or offline) every lookup comes back empty and the rooms say the library hasn't
 * counted yet.
 */
export interface CrowdCount {
  /** Place on the Great Library's shelves. */
  pos: number;
  section: string;
  /** Members who own it, rounded; null under 5. */
  members: number | null;
  /** What most owners did with it: played it 30+ minutes, or not; null under 10 owners. */
  most: 'opened' | 'unopened' | 'split' | null;
}

export type CrowdCounts = Map<number, CrowdCount>;

type Source = (ids: number[]) => Promise<CrowdCounts>;

interface Row {
  id: number;
  pos: number;
  section: string;
  members: number | null;
  most: string | null;
}

const MOSTS = new Set(['opened', 'unopened', 'split']);

const fromSupabase: Source = async (ids) => {
  // not in the generated types until the runbook's step 2b has run
  // (bound: see library.ts)
  const rpc = supabase.rpc.bind(supabase) as unknown as (fn: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: { message: string } | null }>;
  const out: CrowdCounts = new Map();
  for (let i = 0; i < ids.length; i += 500) {
    const { data, error } = await rpc('get_library_counts', { p_ids: ids.slice(i, i + 500) });
    if (error) throw new Error(error.message);
    ((data ?? []) as Row[]).forEach((r) =>
      out.set(Number(r.id), {
        pos: Number(r.pos),
        section: r.section,
        members: r.members === null ? null : Number(r.members),
        most: r.most && MOSTS.has(r.most) ? (r.most as CrowdCount['most']) : null,
      }),
    );
  }
  return out;
};

let source: Source = fromSupabase;

/** For a preview with no database: answer from a snapshot instead. */
export function setLibraryCountsSource(s: Source) {
  source = s;
}

/** Everyone's numbers for these games (by Steam app id). Never throws: empty when the library can't say. */
export async function libraryCounts(ids: number[]): Promise<CrowdCounts> {
  const unique = [...new Set(ids.filter((n) => Number.isFinite(n)))];
  if (!unique.length) return new Map();
  try {
    return await Promise.race([source(unique), new Promise<never>((_, no) => window.setTimeout(() => no(new Error('slow')), 8000))]);
  } catch (e) {
    console.warn("[library] everyone's numbers are unavailable:", e);
    return new Map();
  }
}

/** "about 300 members", or null when there's no number to give. */
export const membersPhrase = (c: CrowdCount | undefined): string | null => (c && c.members !== null ? `about ${c.members.toLocaleString('en-US')} members` : null);
