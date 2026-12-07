import { safeStorage } from '@/lib/safe-storage';

/**
 * Before your first store visit (board V2FirstVisit): four nudges on the classic pages, for members whose
 * library is imported and who have never walked in. The account remembers the first walk-in
 * (`users.store_visited_at`, runbook docs/runbooks/store-visit-2026-12.md), so a visit on a laptop
 * clears them on a phone too. Each one can be dismissed. No popups.
 */

/** The store's own note that SAM printed your card in this browser (src/store/StoreExperience.tsx). */
export const cardPrintedKey = (userId: string) => `unplayed:card-printed:${userId}`;
export const hasLocalCardPrinted = (userId: string) => safeStorage.get(cardPrintedKey(userId)) === '1';

export interface NudgeInput {
  storeOn: boolean;
  signedIn: boolean;
  /** anything imported (the plain import steps cover the rest) */
  imported: boolean;
  /** `users.store_visited_at`: undefined while the profile loads (or before the column existed): no nudges */
  visitedAt: string | null | undefined;
  /** this browser saw the card printed (visits from before the account remembered them) */
  printedHere: boolean;
}

export const showVisitNudges = (n: NudgeInput) => n.storeOn && n.signedIn && n.imported && n.visitedAt === null && !n.printedHere;

/** A stable card number from the account id: the same digits the store prints (src/store/lib/membership.ts). */
export function memberNumber(id: string): string {
  let h = 2166136261;
  for (let k = 0; k < id.length; k++) h = Math.imul(h ^ id.charCodeAt(k), 16777619);
  const digits = String(Math.abs(h)).padStart(10, '0').slice(0, 10);
  return `${digits.slice(0, 4)} ${digits.slice(4, 8)} ${digits.slice(8)}`;
}

// ---- dismissals (this browser)

const DAY = 86_400_000;
const panelKey = (userId: string) => `unplayed:nudge:store-panel:${userId}`;
const phoneKey = (userId: string) => `unplayed:nudge:phone-line:${userId}`;

/** Today's store panel: "not now" hides it for a week. */
export const storePanelSnoozed = (userId: string, now = Date.now()) => {
  const t = Number(safeStorage.get(panelKey(userId)));
  return Number.isFinite(t) && t > 0 && now - t < 7 * DAY;
};
export const snoozeStorePanel = (userId: string, now = Date.now()) => safeStorage.set(panelKey(userId), String(now));

/** The phone's line on Today: ✕ hides it for good on this phone. */
export const phoneLineDismissed = (userId: string) => safeStorage.get(phoneKey(userId)) === '1';
export const dismissPhoneLine = (userId: string) => safeStorage.set(phoneKey(userId), '1');

/** SAM's ticker line, one a day. `days` = whole days since the account was made (the card's been waiting). */
export function visitTickerLine(now: Date, days: number | null): string {
  const lines = [
    "SAM SAYS YOUR SHELVES ARE STOCKED. SHE'S BORED.",
    days && days >= 2 ? `YOUR MEMBERSHIP CARD HAS BEEN AT THE COUNTER FOR ${days} DAYS` : 'YOUR MEMBERSHIP CARD IS AT THE COUNTER. SAM LAMINATED IT HERSELF.',
    'THE PIZZA IN THE BREAK ROOM IS SHAPED LIKE YOUR BACKLOG. ALLEGEDLY.',
  ];
  const day = Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / DAY);
  return lines[day % lines.length];
}
