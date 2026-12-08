import { supabase } from '@/integrations/supabase/client';

/**
 * Minimum system requirements for the back of the box, from the steam-requirements edge function
 * (which reads games.min_requirements, or asks Steam once and saves it). See
 * docs/runbooks/min-requirements-2026-12.md. A hosted build that can't reach other hosts (a claude.ai
 * artifact) passes a map up front instead.
 */
export interface MinRequirements {
  os?: string;
  cpu?: string;
  memory?: string;
  video?: string;
  storage?: string;
  /** Old store pages: one unlabelled line instead of the list. */
  text?: string;
}

/** The box's lines, in the order the box prints them. */
export const REQUIREMENT_LINES: Array<[keyof MinRequirements, string]> = [
  ['os', 'OS'],
  ['cpu', 'CPU'],
  ['memory', 'Memory'],
  ['video', 'Video'],
  ['storage', 'Storage'],
];

/** Not a game the site keeps (a wishlisted game nobody here owns): the function doesn't ask Steam about those. */
export const UNLISTED = 'unlisted';
export type RequirementsAnswer = MinRequirements | null | typeof UNLISTED;

// null: we couldn't find out (offline, Steam busy); not kept, so the next pick-up asks again
const asked = new Map<number, Promise<RequirementsAnswer>>();
let local: Record<string, MinRequirements> | null = null;

/** A hosted build's requirements, by app id (nothing else is asked for). */
export function setLocalRequirements(map: Record<string, MinRequirements>) {
  local = map;
}

/** {} when Steam lists none; null when we couldn't find out; UNLISTED when it isn't a game we keep. */
export function requirementsFor(appId: number): Promise<RequirementsAnswer> {
  if (local) return Promise.resolve(local[String(appId)] ?? null);
  let p = asked.get(appId);
  if (!p) {
    p = supabase.functions
      .invoke('steam-requirements', { body: { appId } })
      .then(({ data, error }): RequirementsAnswer => {
        if (error || !data || data.error) return null;
        if (data.unlisted) return UNLISTED;
        return data.requirements ? (data.requirements as MinRequirements) : null;
      })
      .catch(() => null)
      .then((r) => {
        if (r === null) asked.delete(appId);
        return r;
      });
    asked.set(appId, p);
  }
  return p;
}
