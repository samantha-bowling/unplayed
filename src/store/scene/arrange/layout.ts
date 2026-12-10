/**
 * Arrange mode's saved layouts: Sam's changes to a Backlog room's things, on top of what the room's code builds.
 * One per room (`rooms/layouts/<roomId>.json`), applied as the room is built; a host that stores them elsewhere
 * (the hosted preview keeps hers in its own storage) hands newer ones over at run time.
 */

export type V3 = [number, number, number];

/**
 * Where a thing is, in its room's own frame: it turns (r, radians, XYZ) and scales (s) about its pivot c (as built),
 * and the pivot ends up at p.
 */
export interface Placement {
  c: V3;
  p: V3;
  r: V3;
  s: V3;
}

/** A built thing Sam moved or hid. */
export type PropChange = Partial<Placement> & { hidden?: boolean };

/** A thing Sam added: one of her models (`file`) or a copy of a built thing (`of`). */
export interface AddedThing extends Placement {
  id: string;
  file?: string;
  of?: string;
  hidden?: boolean;
}

export interface RoomLayout {
  v: 1;
  /** Changes to the room's own things, by their names. */
  props: Record<string, PropChange>;
  added: AddedThing[];
}

export const emptyLayout = (): RoomLayout => ({ v: 1, props: {}, added: [] });

/** A layout from a file or a store, or null if it isn't one. */
export function parseLayout(raw: unknown): RoomLayout | null {
  if (!raw || typeof raw !== 'object') return null;
  const o = raw as Partial<RoomLayout>;
  if (o.v !== 1 || typeof o.props !== 'object' || !Array.isArray(o.added)) return null;
  return { v: 1, props: { ...o.props }, added: o.added.filter((a) => a && typeof a.id === 'string' && (a.file || a.of)) };
}

/** Where a host keeps the layouts Sam saves (the repo's files are the fallback). */
export interface ArrangeHost {
  /** Arrange mode is offered at all. */
  enabled: boolean;
  /** The newest saved layout for a room, if the host keeps one. */
  load?: (roomId: string) => Promise<RoomLayout | null>;
  /** Keep a room's layout. Resolves to where it went, for the confirmation. */
  save?: (roomId: string, layout: RoomLayout) => Promise<string>;
}

/** On a dev server: on, and saves stay in this browser (and in window.__arrangeLayouts, to copy out). */
const devHost: ArrangeHost = {
  enabled: true,
  load: async (roomId) => {
    try {
      return parseLayout(JSON.parse(localStorage.getItem(`unplayed.arrange.${roomId}`) ?? 'null'));
    } catch {
      return null;
    }
  },
  save: async (roomId, layout) => {
    const all = ((window as { __arrangeLayouts?: Record<string, RoomLayout> }).__arrangeLayouts ??= {});
    all[roomId] = layout;
    try {
      localStorage.setItem(`unplayed.arrange.${roomId}`, JSON.stringify(layout));
    } catch {
      // storage full or blocked: window.__arrangeLayouts still has it
    }
    return 'this browser';
  },
};

let host: ArrangeHost = import.meta.env.DEV ? devHost : { enabled: false };

/** A host (the hosted preview) turns arrange mode on and says where layouts are kept. */
export function setArrangeHost(h: ArrangeHost) {
  host = h;
}

export const arrangeHost = () => host;

let active = false;
/** Arrange mode has the controls: the store's own walking, looking and clicking stand down. */
export const arranging = () => active;
export const setArranging = (on: boolean) => {
  active = on;
};
