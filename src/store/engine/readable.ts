/**
 * Paper you can pick up and read: the restroom's cleaning log, the hallway corkboard. The scene draws it
 * small on a texture; clicking it hands the same drawing to the HUD, which redraws it at a few times the
 * size (crisp text, not a scaled-up texture) in the middle of the screen.
 */
export type ReadableDraw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

export interface Readable {
  title: string;
  /** The drawing's own size in canvas units (the texture's size). */
  w: number;
  h: number;
  draw: ReadableDraw;
  /** Paper colour behind it, for drawings with see-through gaps (the corkboard's notes). */
  backing?: string;
  /** What it's held on when you read it: a clipboard (Bob's member file) shows on its board, under the clip. */
  holder?: 'clipboard';
}

type HandListener = (read: Readable) => void;
const handListeners = new Set<HandListener>();

/** Someone hands you paper to read (Bob's member file): the store UI opens it like a picked-up note. */
export function handOver(read: Readable) {
  handListeners.forEach((l) => l(read));
}

/** The store UI listens; returns the unsubscribe. */
export function onHandOver(l: HandListener): () => void {
  handListeners.add(l);
  return () => handListeners.delete(l);
}
