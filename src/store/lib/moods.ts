/**
 * The moods, for the store (the counter's PICK FOR ME): the same nine as classic Today, from Steam tags
 * (src/lib/moods.ts). Re-exported here so the store doesn't pull in the classic UI.
 */
import { MOODS } from '@/lib/moods';

export const moodIds = MOODS.map((m) => ({ id: m.id as string, name: m.label }));
