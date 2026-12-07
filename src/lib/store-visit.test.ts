import { beforeEach, describe, expect, it } from 'vitest';
import { buildInventory } from '@/store/data/inventory';
import { buildMembership } from '@/store/lib/membership';
import { row } from '@/test/library-rows';
import {
  cardPrintedKey,
  dismissPhoneLine,
  hasLocalCardPrinted,
  memberNumber,
  phoneLineDismissed,
  showVisitNudges,
  snoozeStorePanel,
  storePanelSnoozed,
  visitTickerLine,
} from './store-visit';

const base = { storeOn: true, signedIn: true, imported: true, visitedAt: null, printedHere: false };

describe('first store visit nudges', () => {
  beforeEach(() => window.localStorage.clear());

  it('show only to imported members who have never been in', () => {
    expect(showVisitNudges(base)).toBe(true);
    expect(showVisitNudges({ ...base, visitedAt: '2026-12-07T20:00:00Z' })).toBe(false);
    expect(showVisitNudges({ ...base, visitedAt: undefined })).toBe(false);
    expect(showVisitNudges({ ...base, imported: false })).toBe(false);
    expect(showVisitNudges({ ...base, storeOn: false })).toBe(false);
    expect(showVisitNudges({ ...base, printedHere: true })).toBe(false);
  });

  it("reads the store's own card-printed note", () => {
    expect(hasLocalCardPrinted('u1')).toBe(false);
    window.localStorage.setItem(cardPrintedKey('u1'), '1');
    expect(hasLocalCardPrinted('u1')).toBe(true);
  });

  it('prints the same member number as the store', () => {
    const id = '11111111-2222-3333-4444-555555555555';
    const m = buildMembership(buildInventory([row('Alpha')]), { id });
    expect(memberNumber(id)).toBe(m.number);
  });

  it('not now = a week; ✕ = for good', () => {
    const t = Date.parse('2026-12-07T20:00:00Z');
    snoozeStorePanel('u1', t);
    expect(storePanelSnoozed('u1', t + 6 * 86_400_000)).toBe(true);
    expect(storePanelSnoozed('u1', t + 8 * 86_400_000)).toBe(false);
    expect(phoneLineDismissed('u1')).toBe(false);
    dismissPhoneLine('u1');
    expect(phoneLineDismissed('u1')).toBe(true);
  });

  it('rotates SAM ticker lines by day, with the days waiting when there are some', () => {
    const lines = new Set([0, 1, 2].map((d) => visitTickerLine(new Date(Date.UTC(2026, 11, 7 + d, 20)), 5)));
    expect(lines.size).toBe(3);
    expect([...lines].some((l) => l.includes('5 DAYS'))).toBe(true);
  });
});
