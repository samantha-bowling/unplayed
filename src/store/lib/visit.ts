import type { UserGame } from '@/hooks/use-user-games';
import type { Inventory } from '../data/inventory';
import type { Membership } from './membership';

/**
 * Walking into someone else's store (board VisitStore). The classic site's /u/<id>/store page loads a
 * public member's shelf (get_visitor_store, already trimmed to what their switches allow) and hands it
 * to StoreExperience as `visit`. Their shelves, their card on the counter; nothing personal of theirs
 * (receipt, the counter computer, checkouts) and nothing of the visitor's own changes.
 */
export interface StoreVisit {
  /** Their member id (their gift list is asked for by it). */
  memberId: string;
  /** Their name, as the store says it ("◀ LEAVE ROSA'S STORE"). */
  name: string;
  /** Their Steam id, sent only with their Gift list on (ADD THEM ON STEAM: Steam gifts only to friends). */
  steamId: string | null;
  /** Their shelf: counted rows only, with switched-off fields already blank. */
  rows: UserGame[];
  /** What they let visitors see. */
  show: { playtime: boolean; backlog: boolean; worth: boolean; wishlist: boolean };
  /** Their public card, ready to draw; null when they haven't had one printed yet. */
  card: Membership | null;
  /** Signed-in visitors: their own minutes played by Steam app id (YOU OWN THIS TOO). Null signed out. */
  mine: Map<number, number> | null;
  /** Back to their member page. */
  onLeave: () => void;
}

/** "ROSA'S", "JAMES'" */
export function possessive(name: string): string {
  const n = name.trim().toUpperCase() || 'THEIR';
  return /S$/.test(n) ? `${n}'` : `${n}'S`;
}

/** Characters the window vinyl holds at full size, and at the smallest size it shrinks to. */
export const LETTERING_FULL = 30;
export const LETTERING_MAX = 34;

/**
 * The visited store's line on the right-hand window, where NEW ARRIVALS WEEKLY usually goes:
 * ROSA'S LOCATION · STORE #2070. A long name drops the store number first (the card still has it),
 * then gets cut short so the line always fits the glass at a size you can still read.
 */
export function windowLettering(name: string, number: string | null): string {
  const num = number?.replace(/\s+/g, '').slice(0, 4);
  const short = `${possessive(name)} LOCATION`;
  const full = num ? `${short} · STORE #${num}` : short;
  if (full.length <= LETTERING_FULL) return full;
  if (short.length <= LETTERING_MAX) return short;
  // signs abbreviate; an ellipsis smears at this size, so the name is just cut
  const room = LETTERING_MAX - " LOCATION".length - 2; // the 'S
  return `${possessive(name.trim().slice(0, room).trimEnd())} LOCATION`;
}

/** Games on their counted shelf that the visitor owns too. */
export function bothOwn(mine: Map<number, number> | null, inv: Inventory): number {
  if (!mine?.size) return 0;
  return inv.counted.filter((i) => mine.has(i.appId)).length;
}

export const steamStorePage = (appId: number) => `https://store.steampowered.com/app/${appId}/`;

/** What SAM says as a visitor walks in. */
export function visitWelcome(name: string, inv: Inventory): string[] {
  const sealed = inv.counted.filter((i) => !i.played).length;
  const total = inv.counted.length;
  if (!total) return [`${name}'s shelves. Empty.`, "They haven't moved in yet. Come back later."];
  return [
    `Not your shelf. ${name}'s.`,
    `${total.toLocaleString()} titles, ${sealed >= total / 2 ? 'most' : `${sealed.toLocaleString()}`} still sealed. Look all you want. Don't lick the boxes.`,
  ];
}
