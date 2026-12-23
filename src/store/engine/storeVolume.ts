/**
 * How loud the store's music and the Backlog rooms' ambience are: a slider each in Options (Sam, 2026-12-22: "another
 * subtle layer with the music, but with separate controls/sliders"). They're remembered in this browser. The ♪ button
 * still turns everything off at once.
 */
export type VolumeKind = 'music' | 'ambience';

/** Where both sliders start (0 to 100): the mix as it was made, with room to turn either one up. */
export const DEFAULT_VOLUME = 70;

const KEY: Record<VolumeKind, string> = { music: 'unplayed-store-music-volume', ambience: 'unplayed-store-ambience-volume' };

function saved(kind: VolumeKind): number {
  try {
    const raw = localStorage.getItem(KEY[kind]);
    const v = raw === null || raw === '' ? NaN : Number(raw);
    return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : DEFAULT_VOLUME;
  } catch {
    return DEFAULT_VOLUME;
  }
}

const now: Partial<Record<VolumeKind, number>> = {};
const listeners = new Set<() => void>();

/** The slider's place, 0 to 100. */
export const storeVolume = (kind: VolumeKind): number => (now[kind] ??= saved(kind));

/** What to multiply a sound by: 1 at the default, 0 at 0, about twice that at 100 (squared, so it's even to the ear). */
export const volumeGain = (v: number) => (v / DEFAULT_VOLUME) ** 2;

export function setStoreVolume(kind: VolumeKind, v: number) {
  now[kind] = Math.max(0, Math.min(100, v));
  try {
    localStorage.setItem(KEY[kind], String(now[kind]));
  } catch {
    /* private mode */
  }
  listeners.forEach((f) => f());
}

/** Hear about either slider moving; call what it returns to stop. */
export function onStoreVolume(f: () => void): () => void {
  listeners.add(f);
  return () => void listeners.delete(f);
}
