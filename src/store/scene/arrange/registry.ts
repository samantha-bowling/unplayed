import * as THREE from 'three';
import { emptyLayout, type AddedThing, type Placement, type RoomLayout, type V3 } from './layout';

/** A collision box on the floor (world space), as the Backlog keeps them. `off`: not there right now. */
export type FloorBox = { cx: number; cz: number; hw: number; hd: number; cos: number; sin: number; bigOnly?: boolean; off?: boolean };

/** A collision box as the room's code made it: room-local center, half sizes, heading. */
type BoxBase = { lx: number; lz: number; hw: number; hd: number; ry: number; bigOnly?: boolean };

/** One thing in a room that arrange mode can move: built by the room's code, or added by Sam. */
export interface ArrangeProp {
  /** Its name in the room's layout file. */
  id: string;
  /** What arrange mode calls it. */
  label: string;
  ri: number;
  roomId: string;
  /** Everything it's made of, in one group in the room (identity until moved). */
  group: THREE.Object3D;
  kind: 'built' | 'added' | 'copy';
  /** An added model's file, or the built thing a copy is of. */
  file?: string;
  of?: string;
  /** Where it is now. */
  at: Placement;
  /** Where its code put it (an added thing: where it was first put). */
  base: Placement;
  hidden: boolean;
  /** Its collision boxes, each with how the room's code made it. */
  boxes: Array<{ box: FloorBox; base: BoxBase }>;
  /** Its models still loading. */
  loads: Promise<unknown>[];
}

export interface ArrangeRoomCtx {
  ri: number;
  roomId: string;
  room: THREE.Group;
  /** The room's heading in the world. */
  ang: number;
  toWorld: (lx: number, lz: number) => [number, number];
  /** One of Sam's models, 1 m tall, centered on its foot. */
  model: (file: string) => Promise<THREE.Group | null>;
  /** The room's floor, front (its entrance) to back, and its ceiling's height; its half-width at a depth. */
  z0: number;
  z1: number;
  height: number;
  halfAt: (z: number) => number;
}

const v3 = (v: THREE.Vector3): V3 => [round(v.x), round(v.y), round(v.z)];
const round = (n: number) => Math.round(n * 1000) / 1000;
const ident = (c: V3): Placement => ({ c: [...c], p: [...c], r: [0, 0, 0], s: [1, 1, 1] });
const same = (a: V3, b: V3) => a.every((x, i) => Math.abs(x - b[i]) < 1e-4);

/** The matrix that takes a thing from where its code built it to a placement. */
export function placementMatrix(pl: Placement, out = new THREE.Matrix4()) {
  const t = new THREE.Matrix4().makeTranslation(pl.p[0], pl.p[1], pl.p[2]);
  const r = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pl.r[0], pl.r[1], pl.r[2]));
  const s = new THREE.Matrix4().makeScale(pl.s[0], pl.s[1], pl.s[2]);
  const back = new THREE.Matrix4().makeTranslation(-pl.c[0], -pl.c[1], -pl.c[2]);
  return out.copy(t).multiply(r).multiply(s).multiply(back);
}

/** The bounds of what's drawn under `root`, in `root`'s own frame (visible things only). */
export function localBounds(root: THREE.Object3D, visibleOnly = true): THREE.Box3 {
  const box = new THREE.Box3();
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const b = new THREE.Box3();
  const walk = (o: THREE.Object3D) => {
    if (visibleOnly && !o.visible) return;
    const g = (o as THREE.Mesh).geometry as THREE.BufferGeometry | undefined;
    if (g?.attributes?.position && !(o as THREE.Points).isPoints) {
      if (!g.boundingBox) g.computeBoundingBox();
      m.multiplyMatrices(inv, o.matrixWorld);
      b.copy(g.boundingBox!).applyMatrix4(m);
      if ((o as THREE.InstancedMesh).isInstancedMesh) {
        // its instances, roughly: the bounds of every instance's position
        const im = o as THREE.InstancedMesh;
        const mi = new THREE.Matrix4();
        for (let i = 0; i < im.count; i++) {
          im.getMatrixAt(i, mi);
          box.union(g.boundingBox!.clone().applyMatrix4(m.clone().multiply(mi)));
        }
      } else box.union(b);
    }
    o.children.forEach(walk);
  };
  walk(root);
  return box;
}

/**
 * The things arrange mode can move, every room's. A room's code names a thing by building it inside `scope`
 * (backlog.ts routes what's added to the room, its collision boxes and its models into the thing's own group).
 */
export function createArrangeRegistry(opts: { addBox: (b: FloorBox) => void; removeBox: (b: FloorBox) => void }) {
  const props: ArrangeProp[] = [];
  const rooms = new Map<number, ArrangeRoomCtx>();
  /** How tall each of Sam's models was made in each room (so an added one comes in at a sensible size). */
  const heights = new Map<string, number>();

  const m4 = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scl = new THREE.Vector3();
  const eul = new THREE.Euler();

  /** Put a thing where its placement says, collision boxes and all. */
  const place = (pr: ArrangeProp) => {
    const ctx = rooms.get(pr.ri)!;
    placementMatrix(pr.at, m4);
    m4.decompose(pos, quat, scl);
    pr.group.position.copy(pos);
    pr.group.quaternion.copy(quat);
    pr.group.scale.copy(scl);
    pr.group.visible = !pr.hidden;
    pr.group.updateMatrixWorld(true);
    eul.setFromQuaternion(quat, 'YXZ');
    const yaw = eul.y;
    pr.boxes.forEach(({ box, base }) => {
      const c = new THREE.Vector3(base.lx, 0, base.lz).applyMatrix4(m4);
      const [wx, wz] = ctx.toWorld(c.x, c.z);
      // stretched along its own axes: near enough for boxes that line up with the thing (most do)
      const along = Math.abs(Math.cos(base.ry));
      const sx = scl.x * along + scl.z * (1 - along);
      const sz = scl.z * along + scl.x * (1 - along);
      const a = ctx.ang + base.ry + yaw;
      Object.assign(box, { cx: wx, cz: wz, hw: base.hw * sx, hd: base.hd * sz, cos: Math.cos(a), sin: Math.sin(a), off: pr.hidden });
    });
  };

  /** A collision box for an added thing: its footprint. */
  const footprint = (pr: ArrangeProp, ctx: ArrangeRoomCtx) => {
    pr.group.updateMatrixWorld(true);
    const bb = localBounds(pr.group);
    if (bb.isEmpty() || bb.max.y - bb.min.y < 0.12) return; // flat (a rug, a mat): walk over it
    const c = bb.getCenter(new THREE.Vector3());
    const base: BoxBase = { lx: c.x, lz: c.z, hw: ((bb.max.x - bb.min.x) / 2) * 0.9, hd: ((bb.max.z - bb.min.z) / 2) * 0.9, ry: 0 };
    const box: FloorBox = { cx: 0, cz: 0, hw: 0, hd: 0, cos: 1, sin: 0 };
    opts.addBox(box);
    pr.boxes.push({ box, base });
    void ctx;
  };

  const roomApi = (ctx: ArrangeRoomCtx) => {
    rooms.set(ctx.ri, ctx);
    return {
      /** Record a thing the room's code just built in its own group. */
      register(id: string, label: string, group: THREE.Object3D, boxes: Array<{ box: FloorBox; base: BoxBase }>, loads: Promise<unknown>[]) {
        if (props.some((p) => p.ri === ctx.ri && p.id === id)) throw new Error(`arrange: two things called ${id} in ${ctx.roomId}`);
        // its pivot: the middle of its footprint, on its foot (on the floor for anything standing on it)
        const pivot = (): V3 | null => {
          const bb = localBounds(group);
          if (bb.isEmpty()) return null;
          return [round((bb.min.x + bb.max.x) / 2), bb.min.y < 0.05 ? 0 : round(bb.min.y), round((bb.min.z + bb.max.z) / 2)];
        };
        const c = pivot() ?? [0, 0, 0];
        const pr: ArrangeProp = { id, label, ri: ctx.ri, roomId: ctx.roomId, group, kind: 'built', at: ident(c), base: ident(c), hidden: false, boxes, loads };
        props.push(pr);
        // nothing to measure till its model's in (a picture with no stand-in): find its pivot then, unless it's
        // been moved already
        if (!pivot() && loads.length)
          void Promise.all(loads).then(() => {
            const later = pivot();
            if (!later || !same(pr.at.p, pr.base.c) || !same(pr.at.s, [1, 1, 1]) || !same(pr.at.r, [0, 0, 0])) return;
            pr.base = ident(later);
            pr.at = ident(later);
          });
        return pr;
      },
      /** How tall a model of Sam's was made here. */
      sized(file: string, h: number) {
        if (!heights.has(file)) heights.set(file, h);
      },
    };
  };

  /** Add one of Sam's models (or a copy of a built thing) to a room. */
  const add = async (ri: number, a: AddedThing): Promise<ArrangeProp | null> => {
    const ctx = rooms.get(ri);
    if (!ctx) return null;
    const group = new THREE.Group();
    group.name = `arrange:${a.id}`;
    let label = a.id;
    let kind: ArrangeProp['kind'] = 'added';
    let srcBoxes: ArrangeProp['boxes'] = [];
    if (a.of) {
      const src = props.find((p) => p.ri === ri && p.id === a.of);
      if (!src) return null;
      await Promise.all(src.loads);
      // a copy as it's built: its own pieces, unmoved (the copy's placement moves it)
      const clone = src.group.clone(true);
      clone.position.set(0, 0, 0);
      clone.quaternion.identity();
      clone.scale.set(1, 1, 1);
      clone.visible = true;
      group.add(clone);
      label = `${src.label} (copy)`;
      kind = 'copy';
      srcBoxes = src.boxes;
    } else if (a.file) {
      const m = await ctx.model(a.file);
      if (!m) return null;
      group.add(m.clone());
      label = a.file.replace(/^[a-z0-9]+-/, '').replace(/-/g, ' ');
    } else return null;
    ctx.room.add(group);
    const pr: ArrangeProp = { id: a.id, label, ri, roomId: ctx.roomId, group, kind, file: a.file, of: a.of, at: { c: [...a.c], p: [...a.p], r: [...a.r], s: [...a.s] }, base: { c: [...a.c], p: [...a.p], r: [...a.r], s: [...a.s] }, hidden: !!a.hidden, boxes: [], loads: [] };
    if (kind === 'copy') {
      srcBoxes.forEach(({ base }) => {
        const box: FloorBox = { cx: 0, cz: 0, hw: 0, hd: 0, cos: 1, sin: 0, bigOnly: base.bigOnly };
        opts.addBox(box);
        pr.boxes.push({ box, base: { ...base } });
      });
    } else footprint(pr, ctx);
    props.push(pr);
    place(pr);
    return pr;
  };

  /** Take an added thing (or a copy) back out. */
  const remove = (pr: ArrangeProp) => {
    if (pr.kind === 'built') return;
    pr.group.removeFromParent();
    pr.boxes.forEach(({ box }) => opts.removeBox(box));
    props.splice(props.indexOf(pr), 1);
  };

  /** A room as its code built it, then the layout on top. Resolves once every added thing is in. */
  const apply = async (ri: number, layout: RoomLayout) => {
    props.filter((p) => p.ri === ri && p.kind !== 'built').forEach(remove);
    props
      .filter((p) => p.ri === ri)
      .forEach((pr) => {
        const ch = layout.props[pr.id];
        pr.at = { c: [...(ch?.c ?? pr.base.c)], p: [...(ch?.p ?? pr.base.c)], r: [...(ch?.r ?? [0, 0, 0])], s: [...(ch?.s ?? [1, 1, 1])] };
        pr.hidden = !!ch?.hidden;
        place(pr);
      });
    await Promise.all(layout.added.map((a) => add(ri, a)));
  };

  /** A room's layout as it stands: only what differs from its code. */
  const layoutOf = (ri: number): RoomLayout => {
    const out = emptyLayout();
    props
      .filter((p) => p.ri === ri)
      .forEach((pr) => {
        if (pr.kind === 'built') {
          const moved = !same(pr.at.p, pr.base.c) || !same(pr.at.r, [0, 0, 0]) || !same(pr.at.s, [1, 1, 1]);
          if (!moved && !pr.hidden) return;
          out.props[pr.id] = { ...(moved ? { c: pr.at.c, p: pr.at.p, r: pr.at.r, s: pr.at.s } : {}), ...(pr.hidden ? { hidden: true } : {}) };
        } else out.added.push({ id: pr.id, ...(pr.file ? { file: pr.file } : { of: pr.of }), c: pr.at.c, p: pr.at.p, r: pr.at.r, s: pr.at.s, ...(pr.hidden ? { hidden: true } : {}) });
      });
    return out;
  };

  /** A placement from a world-space matrix for the thing's pivot (what arrange mode's handles move). */
  const setFromPivot = (pr: ArrangeProp, pivotLocal: THREE.Matrix4) => {
    pivotLocal.decompose(pos, quat, scl);
    eul.setFromQuaternion(quat, 'XYZ');
    pr.at = { c: pr.at.c, p: v3(pos), r: [round(eul.x), round(eul.y), round(eul.z)], s: v3(scl) };
    place(pr);
  };

  /** The thing's pivot as it stands, in its room's frame. */
  const pivotOf = (pr: ArrangeProp, out = new THREE.Matrix4()) => {
    const t = new THREE.Matrix4().makeTranslation(pr.at.p[0], pr.at.p[1], pr.at.p[2]);
    const r = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pr.at.r[0], pr.at.r[1], pr.at.r[2]));
    const s = new THREE.Matrix4().makeScale(pr.at.s[0], pr.at.s[1], pr.at.s[2]);
    return out.copy(t).multiply(r).multiply(s);
  };

  return { props, rooms, heights, roomApi, add, remove, apply, layoutOf, place, setFromPivot, pivotOf };
}

export type ArrangeRegistry = ReturnType<typeof createArrangeRegistry>;
