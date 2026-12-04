import type { Inventory, StoreItem } from '../data/inventory';

export interface DustGrade {
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  /** Average dust per title (Unplayed's per-game dust_score), the number the grade is cut from. */
  average: number;
  /** Sum of every title's dust: the classic site's Dust Score. */
  total: number;
  titles: number;
  sealed: number;
  dustiest: StoreItem[];
}

/** Bands on the average, so a big library isn't graded worse just for being big. */
const BANDS: Array<[number, DustGrade['grade']]> = [
  [10, 'A'],
  [20, 'B'],
  [35, 'C'],
  [50, 'D'],
];

/** The window's inspection card: the library graded on how much dust it carries, per title. */
export function dustGrade(inv: Inventory): DustGrade {
  const counted = inv.shelved.filter((i) => !i.extra);
  const total = counted.reduce((t, i) => t + (i.dustScore ?? 0), 0);
  const average = counted.length ? total / counted.length : 0;
  return {
    grade: BANDS.find(([max]) => average <= max)?.[1] ?? 'F',
    average,
    total,
    titles: counted.length,
    sealed: counted.filter((i) => !i.played).length,
    dustiest: [...counted].sort((a, b) => (b.dustScore ?? 0) - (a.dustScore ?? 0)).slice(0, 5),
  };
}
