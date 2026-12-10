/**
 * Arrange mode: Sam lays out the Backlog rooms herself. An editor camera (fly, orbit, pan, dolly, frame, top and
 * side views, the ceiling cut away from above), handles to move, turn and size things, an inspector to type exact
 * numbers, a list of the room's things, a drawer of her models to add, undo and redo, and Save layout (the host
 * keeps it; it goes into the repo as the room's layout file). Owner-only: the host turns it on.
 *
 * Loaded on demand (StoreExperience imports it the first time Arrange is pressed), so it costs nothing otherwise.
 */
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import type { ArrangeTarget } from '../interior';
import { WHY_ROOMS } from '../../lib/backlogRooms';
import { arrangeHost, setArranging, type AddedThing, type Placement, type RoomLayout } from './layout';
import { localBounds, type ArrangeProp } from './registry';
import { PROP_FILES } from './propFiles';

export interface ArrangeSession {
  stop(): void;
}

type Cmd = { undo: () => unknown; redo: () => unknown };
type State = { ri: number; id: string; at: Placement; hidden: boolean };

const SNAP_MOVE = 0.1;
const SNAP_TURN = THREE.MathUtils.degToRad(15);
const SNAP_SIZE = 0.1;

const copyAt = (a: Placement): Placement => ({ c: [...a.c], p: [...a.p], r: [...a.r], s: [...a.s] });

export function startArrange(o: { canvas: HTMLCanvasElement; renderer: THREE.WebGLRenderer; target: ArrangeTarget; onExit: () => void }): ArrangeSession {
  const { canvas, renderer, target } = o;
  const cam = target.camera;
  const stage = target.backlog;
  const reg = stage.arrange;
  const scene = stage.scene;
  setArranging(true);

  // ---------------------------------------------------------------- camera
  const eye0 = target.eye();
  const fov0 = cam.fov;
  const near0 = cam.near;
  const cp = new THREE.Vector3(eye0.x, eye0.y, eye0.z);
  let yaw = eye0.yaw;
  let pitch = eye0.pitch;
  let flySpeed = 4;
  const dir = () => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  const lookFrom = (from: THREE.Vector3, at: THREE.Vector3) => {
    cp.copy(from);
    const d = at.clone().sub(from);
    yaw = Math.atan2(d.x, -d.z);
    pitch = Math.atan2(d.y, Math.hypot(d.x, d.z));
  };
  const clampPitch = () => (pitch = Math.max(-Math.PI / 2 + 0.002, Math.min(Math.PI / 2 - 0.002, pitch)));
  const applyCam = () => {
    clampPitch();
    cam.position.copy(cp);
    cam.up.set(0, 1, 0);
    cam.lookAt(cp.clone().add(dir()));
    cam.updateMatrixWorld();
  };
  cam.fov = 70;
  cam.near = 0.05;
  cam.updateProjectionMatrix();

  // the room you're working in: the one under the camera (the last one, out in the Rotunda)
  let ri = Math.max(0, stage.roomOf(cp.x, cp.z));
  const ctx = (i = ri) => reg.rooms.get(i)!;
  const roomName = (i = ri) => WHY_ROOMS.find((r) => r.id === ctx(i)?.roomId)?.name ?? '';
  const toRoom = (i = ri) => new THREE.Matrix4().copy(ctx(i).room.matrixWorld).invert();
  const roomWorld = (lx: number, ly: number, lz: number, i = ri) => new THREE.Vector3(lx, ly, lz).applyMatrix4(ctx(i).room.matrixWorld);
  const focusRoom = () => {
    const c = ctx();
    const mid = roomWorld(0, 0, (c.z0 + c.z1) / 2);
    target.setEditing(true, { x: mid.x, z: mid.z });
  };
  focusRoom();

  // from above, the ceiling's cut away (clipping everything over its height); or lower, to see into the garage
  const CUTS = ['auto', '3 m', '2 m', 'on'] as const;
  let ceiling: (typeof CUTS)[number] = 'auto';
  const clip0 = renderer.clippingPlanes;
  const cut = new THREE.Plane(new THREE.Vector3(0, -1, 0), 0);
  const updateCut = () => {
    // auto: from above, the ceiling and the clouds under it go
    const h = ceiling === '3 m' ? 3 : ceiling === '2 m' ? 2 : ctx().height - 0.35;
    cut.constant = h;
    const on = ceiling === '3 m' || ceiling === '2 m' || (ceiling === 'auto' && cp.y > ctx().height - 0.03);
    renderer.clippingPlanes = on ? [cut] : [];
  };

  const views: Record<string, () => void> = {
    top: () => {
      const c = ctx();
      const midZ = (c.z0 + c.z1) / 2;
      const depth = c.z1 - c.z0;
      const wide = c.halfAt(c.z1) * 2;
      const aspect = Math.max(0.5, canvas.clientWidth / Math.max(1, canvas.clientHeight));
      const t = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
      const h = Math.max(depth / 2 / t, wide / 2 / (t * aspect)) * 1.08;
      cp.copy(roomWorld(0, h, midZ));
      yaw = Math.PI - c.ang; // the back wall at the top of the screen
      pitch = -Math.PI / 2 + 0.002;
    },
    front: () => {
      const c = ctx();
      lookFrom(roomWorld(0, 3.4, c.z0 + 0.6), roomWorld(0, 0.4, (c.z0 + c.z1) / 2 + 1.5));
    },
    back: () => {
      const c = ctx();
      lookFrom(roomWorld(0, 3.4, c.z1 - 0.6), roomWorld(0, 0.4, (c.z0 + c.z1) / 2 - 1.5));
    },
    left: () => {
      const c = ctx();
      const z = (c.z0 + c.z1) / 2;
      lookFrom(roomWorld(c.halfAt(z) - 0.6, 3.4, z), roomWorld(-1.5, 0.4, z));
    },
    right: () => {
      const c = ctx();
      const z = (c.z0 + c.z1) / 2;
      lookFrom(roomWorld(-(c.halfAt(z) - 0.6), 3.4, z), roomWorld(1.5, 0.4, z));
    },
    me: () => {
      cp.set(eye0.x, eye0.y, eye0.z);
      yaw = eye0.yaw;
      pitch = eye0.pitch;
    },
  };

  // ---------------------------------------------------------------- selection
  const byGroup = new Map<THREE.Object3D, ArrangeProp>();
  const refreshIndex = () => {
    byGroup.clear();
    reg.props.forEach((p) => byGroup.set(p.group, p));
  };
  refreshIndex();
  const find = (i: number, id: string) => reg.props.find((p) => p.ri === i && p.id === id) ?? null;
  let sel: ArrangeProp[] = [];
  let hover: ArrangeProp | null = null;
  const raycaster = new THREE.Raycaster();
  const ndc = (e: { clientX: number; clientY: number }) => {
    const r = canvas.getBoundingClientRect();
    return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  };
  const propOf = (obj: THREE.Object3D | null) => {
    for (let x = obj; x; x = x.parent) {
      const p = byGroup.get(x);
      if (p) return p;
    }
    return null;
  };
  /** The thing under the pointer, and where on it. */
  const pick = (e: { clientX: number; clientY: number }) => {
    raycaster.setFromCamera(ndc(e), cam);
    const groups = reg.props.filter((p) => !p.hidden && p.group.parent?.visible).map((p) => p.group);
    for (const h of raycaster.intersectObjects(groups, true)) {
      if (!(h.object as THREE.Mesh).isMesh || !h.object.visible) continue;
      // something hidden on the way down (a stand-in once its model's in)
      let shown = true;
      for (let x: THREE.Object3D | null = h.object; x; x = x.parent) if (!x.visible) shown = false;
      if (!shown) continue;
      const p = propOf(h.object);
      if (p) return { prop: p, point: h.point };
    }
    return null;
  };
  /** Where the pointer meets the floor (or a level at height y). */
  const onLevel = (e: { clientX: number; clientY: number }, y = 0) => {
    raycaster.setFromCamera(ndc(e), cam);
    const hit = new THREE.Vector3();
    return raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), hit) ? hit : null;
  };

  // outlines: yellow round what's selected, white round what's under the pointer
  const unitEdges = new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 1));
  const outline = (hex: number) => {
    const l = new THREE.LineSegments(unitEdges, new THREE.LineBasicMaterial({ color: hex, depthTest: false, transparent: true, fog: false }));
    l.matrixAutoUpdate = false;
    l.renderOrder = 998;
    l.frustumCulled = false;
    scene.add(l);
    return l;
  };
  const selLines: THREE.LineSegments[] = [];
  const hoverLine = outline(0xffffff);
  const bounds = new Map<ArrangeProp, THREE.Box3>();
  let boundsAge = 0;
  const boundsOf = (p: ArrangeProp) => {
    let b = bounds.get(p);
    if (!b) {
      // its own frame, so it holds however it's moved (it changes only as models arrive)
      const g = p.group;
      const saved = [g.position.clone(), g.quaternion.clone(), g.scale.clone()];
      g.position.set(0, 0, 0);
      g.quaternion.identity();
      g.scale.set(1, 1, 1);
      b = localBounds(g);
      [g.position, g.quaternion, g.scale].forEach((v, i) => (v as THREE.Vector3).copy(saved[i] as THREE.Vector3));
      g.updateMatrixWorld(true);
      bounds.set(p, b);
    }
    return b;
  };
  const fit = (l: THREE.LineSegments, p: ArrangeProp | null) => {
    if (!p || p.hidden) return void (l.visible = false);
    const b = boundsOf(p);
    if (b.isEmpty()) return void (l.visible = false);
    p.group.updateMatrixWorld(true);
    const size = b.getSize(new THREE.Vector3()).max(new THREE.Vector3(0.02, 0.02, 0.02));
    l.matrix.copy(p.group.matrixWorld).multiply(new THREE.Matrix4().compose(b.getCenter(new THREE.Vector3()), new THREE.Quaternion(), size));
    l.matrixWorld.copy(l.matrix);
    l.visible = true;
  };

  // ---------------------------------------------------------------- handles
  const tc = new TransformControls(cam, canvas);
  const tcHelper = tc.getHelper();
  scene.add(tcHelper);
  tc.setSize(0.9);
  tc.setSpace('local');
  const proxy = new THREE.Object3D();
  let snapOn = true;
  let ctrlHeld = false;
  const snapping = () => snapOn !== ctrlHeld;
  const applySnap = () => {
    const on = snapping();
    tc.setTranslationSnap(on ? SNAP_MOVE : null);
    tc.setRotationSnap(on ? SNAP_TURN : null);
    tc.setScaleSnap(on ? SNAP_SIZE : null);
  };
  applySnap();
  /** The handles sit on the selection: on its pivot (one thing) or the middle of their pivots. */
  const placeProxy = () => {
    if (!sel.length) {
      tc.detach();
      proxy.removeFromParent();
      return;
    }
    const room = ctx(sel[0].ri).room;
    if (proxy.parent !== room) room.add(proxy);
    if (sel.length === 1) reg.pivotOf(sel[0], proxy.matrix);
    else {
      const c = new THREE.Vector3();
      sel.forEach((p) => c.add(new THREE.Vector3(...p.at.p)));
      proxy.matrix.makeTranslation(c.divideScalar(sel.length));
    }
    proxy.matrix.decompose(proxy.position, proxy.quaternion, proxy.scale);
    proxy.updateMatrixWorld(true);
    if (tc.object !== proxy) tc.attach(proxy);
  };
  let dragStart: { proxy: THREE.Matrix4; pivots: THREE.Matrix4[]; before: State[] } | null = null;
  tc.addEventListener('dragging-changed', (ev) => {
    if ((ev as unknown as { value: boolean }).value) {
      dragStart = { proxy: proxy.matrix.clone(), pivots: sel.map((p) => reg.pivotOf(p)), before: states(sel) };
    } else if (dragStart) {
      commit(dragStart.before, states(sel));
      dragStart = null;
      refreshPanel();
    }
  });
  tc.addEventListener('objectChange', () => {
    if (!dragStart) return;
    proxy.updateMatrix();
    // the handles' move, from where they started, applied to each thing's pivot
    const delta = proxy.matrix.clone().multiply(dragStart.proxy.clone().invert());
    sel.forEach((p, i) => reg.setFromPivot(p, delta.clone().multiply(dragStart!.pivots[i])));
    refreshInspector();
  });

  // ---------------------------------------------------------------- undo
  const undoStack: Cmd[] = [];
  const redoStack: Cmd[] = [];
  const states = (ps: ArrangeProp[]): State[] => ps.map((p) => ({ ri: p.ri, id: p.id, at: copyAt(p.at), hidden: p.hidden }));
  const restore = (ss: State[]) =>
    ss.forEach((s) => {
      const p = find(s.ri, s.id);
      if (!p) return;
      p.at = copyAt(s.at);
      p.hidden = s.hidden;
      reg.place(p);
    });
  const push = (c: Cmd) => {
    undoStack.push(c);
    if (undoStack.length > 200) undoStack.shift();
    redoStack.length = 0;
    refreshPanel();
  };
  const commit = (before: State[], after: State[]) => {
    if (JSON.stringify(before) === JSON.stringify(after)) return;
    push({ undo: () => restore(before), redo: () => restore(after) });
  };
  /** Change the selection's placements (or hidden), one undo step. */
  const change = (fn: (p: ArrangeProp) => void, ps = sel) => {
    const before = states(ps);
    ps.forEach((p) => {
      fn(p);
      reg.place(p);
    });
    commit(before, states(ps));
    placeProxy();
    refreshPanel();
  };
  const step = async (from: Cmd[], to: Cmd[], k: 'undo' | 'redo') => {
    const c = from.pop();
    if (!c) return;
    await c[k]();
    to.push(c);
    refreshIndex();
    sel = sel.map((p) => find(p.ri, p.id)).filter((p): p is ArrangeProp => !!p);
    bounds.clear();
    placeProxy();
    refreshPanel();
  };

  // ---------------------------------------------------------------- adding, copying, removing
  let nextId = 1;
  const freshId = (base: string, i = ri) => {
    let id = '';
    do id = `${base}-${nextId++}`;
    while (find(i, id));
    return id;
  };
  const addThing = async (i: number, a: AddedThing) => {
    const p = await reg.add(i, a);
    refreshIndex();
    return p;
  };
  const removeThing = (i: number, id: string) => {
    const p = find(i, id);
    if (p) reg.remove(p);
    refreshIndex();
  };
  const addModel = async (file: string) => {
    // in front of you, on the floor (where the middle of the screen meets it, if that's close)
    const mid = { clientX: canvas.getBoundingClientRect().left + canvas.clientWidth / 2, clientY: canvas.getBoundingClientRect().top + canvas.clientHeight / 2 };
    let at = onLevel(mid);
    if (!at || at.distanceTo(cp) > 12) {
      const d = dir();
      at = cp.clone().add(new THREE.Vector3(d.x, 0, d.z).normalize().multiplyScalar(3));
      at.y = 0;
    }
    const local = at.clone().applyMatrix4(toRoom());
    const h = reg.heights.get(file) ?? 1;
    const a: AddedThing = { id: freshId(file), file, c: [0, 0, 0], p: [round2(local.x), 0, round2(local.z)], r: [0, 0, 0], s: [h, h, h] };
    const p = await addThing(ri, a);
    if (!p) return say(`Couldn't load ${file}.`);
    push({ undo: () => removeThing(ri, a.id), redo: () => addThing(ri, a) });
    select([p]);
    say(`Added ${p.label}.`);
  };
  const duplicate = async () => {
    if (!sel.length) return;
    const made: ArrangeProp[] = [];
    for (const s of sel) {
      // a copy beside it, a little to its right as you look at it
      const d = dir();
      const side = new THREE.Vector3(-d.z, 0, d.x).normalize().multiplyScalar(0.6).applyMatrix4(new THREE.Matrix4().extractRotation(toRoom(s.ri)));
      const a: AddedThing =
        s.kind === 'added'
          ? { ...copyAt(s.at), id: freshId(s.file!, s.ri), file: s.file }
          : { ...copyAt(s.at), id: freshId(`${s.kind === 'copy' ? s.of : s.id}-copy`, s.ri), of: s.kind === 'copy' ? s.of : s.id };
      a.p = [round2(a.p[0] + side.x), a.p[1], round2(a.p[2] + side.z)];
      const p = await addThing(s.ri, a);
      if (!p) continue;
      const i = s.ri;
      push({ undo: () => removeThing(i, a.id), redo: () => addThing(i, a) });
      made.push(p);
    }
    if (made.length) select(made);
  };
  const remove = () => {
    const added = sel.filter((p) => p.kind !== 'built');
    const built = sel.filter((p) => p.kind === 'built');
    if (built.length) change((p) => (p.hidden = true), built);
    added.forEach((p) => {
      const i = p.ri;
      const a: AddedThing = { ...copyAt(p.at), id: p.id, ...(p.file ? { file: p.file } : { of: p.of }), hidden: p.hidden };
      removeThing(i, p.id);
      push({ undo: () => addThing(i, a), redo: () => removeThing(i, a.id) });
    });
    select([]);
    if (built.length) say(`Hid ${built.length === 1 ? built[0].label : `${built.length} things`} (things the room's code builds hide rather than go; show them from the list).`);
  };

  // ---------------------------------------------------------------- saving
  const baseline = new Map<number, string>();
  reg.rooms.forEach((_, i) => baseline.set(i, JSON.stringify(reg.layoutOf(i))));
  const dirtyRooms = () => [...reg.rooms.keys()].filter((i) => JSON.stringify(reg.layoutOf(i)) !== baseline.get(i));
  const save = async () => {
    const host = arrangeHost();
    const ds = dirtyRooms();
    if (!ds.length) return say('Nothing to save.');
    if (!host.save) return say("This build can't save layouts.");
    try {
      const where = await Promise.all(ds.map((i) => host.save!(ctx(i).roomId, reg.layoutOf(i))));
      ds.forEach((i) => baseline.set(i, JSON.stringify(reg.layoutOf(i))));
      say(`Saved ${ds.map((i) => roomName(i)).join(', ')} (${where[0]}).`);
    } catch (err) {
      say(`Couldn't save: ${(err as Error)?.message ?? err}`);
    }
    refreshPanel();
  };
  const discard = async () => {
    const ds = dirtyRooms();
    await Promise.all(ds.map((i) => reg.apply(i, JSON.parse(baseline.get(i)!) as RoomLayout)));
    refreshIndex();
    select([]);
    undoStack.length = redoStack.length = 0;
    bounds.clear();
    say(ds.length ? 'Back to the last save.' : 'Nothing to discard.');
  };

  // ---------------------------------------------------------------- the panel
  const style = document.createElement('style');
  style.textContent = `
.am-root{position:absolute;inset:0;pointer-events:none;font-family:'IBM Plex Mono',ui-monospace,monospace;font-size:11px;color:#1a1408;z-index:40}
.am-root *{box-sizing:border-box}
.am-box{pointer-events:auto;background:#fbf8ef;border:2px solid #1a1408;box-shadow:3px 3px 0 #1a1408}
.am-btn{pointer-events:auto;background:#fff;color:#1a1408;border:2px solid #1a1408;box-shadow:2px 2px 0 #1a1408;padding:2px 7px;font:inherit;font-weight:600;cursor:pointer;text-transform:uppercase;letter-spacing:.02em}
.am-btn:active{transform:translate(1px,1px);box-shadow:1px 1px 0 #1a1408}
.am-btn.on{background:#ffd84a}.am-btn.go{background:#9ff0b8}.am-btn.warn{background:#ffb3a8}
.am-chip{display:inline-block;background:rgba(10,10,20,.8);color:#fff;padding:3px 7px;font-size:11px}
.am-h{font-weight:700;text-transform:uppercase;padding:6px 8px 4px;border-top:2px solid #1a1408;display:flex;justify-content:space-between;align-items:center}
.am-row{display:flex;gap:4px;align-items:center;padding:2px 8px;flex-wrap:wrap}
.am-num{width:58px;font:inherit;border:1px solid #1a1408;padding:1px 3px;background:#fff}
.am-list{max-height:150px;overflow:auto;border-top:1px solid #d9d2bf}
.am-item{display:flex;justify-content:space-between;gap:6px;padding:3px 8px;cursor:pointer;border-bottom:1px solid #ece6d6}
.am-item:hover{background:#fff3c4}.am-item.sel{background:#ffd84a}.am-item.off{color:#8a8274}
.am-search{width:calc(100% - 16px);margin:4px 8px;font:inherit;border:1px solid #1a1408;padding:2px 4px}
`;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.className = 'am-root';
  (canvas.parentElement ?? document.body).appendChild(root);
  const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '', parent?: HTMLElement) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    parent?.appendChild(e);
    return e;
  };
  const btn = (text: string, onClick: () => void, parent: HTMLElement, title = '') => {
    const b = el('button', 'am-btn', text, parent);
    b.type = 'button';
    if (title) b.title = title;
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
      canvas.focus();
    });
    return b;
  };
  // the store's own HUD steps aside
  const hudStyle = el('style', '', '[data-hud],[data-store-panels]{display:none!important}', document.head);

  // top left: what you're doing, where
  const top = el('div', '', '', root);
  Object.assign(top.style, { position: 'absolute', left: '10px', top: '10px', display: 'flex', gap: '8px', alignItems: 'center', pointerEvents: 'none' });
  el('span', 'am-btn on', 'Arrange mode', top).style.cursor = 'default';
  const where = el('span', 'am-chip', '', top);
  // the pointer's label
  const tip = el('span', 'am-chip', '', root);
  Object.assign(tip.style, { position: 'absolute', display: 'none', pointerEvents: 'none' });
  // a line for what just happened
  const status = el('span', 'am-chip', '', root);
  Object.assign(status.style, { position: 'absolute', left: '10px', top: '44px', display: 'none', maxWidth: '50%' });
  let statusT = 0;
  const say = (text: string) => {
    status.textContent = text;
    status.style.display = 'inline-block';
    window.clearTimeout(statusT);
    statusT = window.setTimeout(() => (status.style.display = 'none'), 4000);
  };

  // right: the panel
  const panel = el('div', 'am-box', '', root);
  Object.assign(panel.style, { position: 'absolute', right: '10px', top: '10px', width: '270px', maxHeight: 'calc(100% - 70px)', overflowY: 'auto' });
  panel.addEventListener('pointerdown', (e) => e.stopPropagation());
  panel.addEventListener('wheel', (e) => e.stopPropagation());

  const viewsRow = el('div', 'am-row', '', panel);
  viewsRow.style.padding = '6px 8px';
  btn('Top', () => views.top(), viewsRow, 'Top-down plan of the room (1)');
  btn('Front', () => views.front(), viewsRow, 'From the entrance (2)');
  btn('Back', () => views.back(), viewsRow, 'From the back wall, looking at the entrance (5)');
  btn('Left', () => views.left(), viewsRow, 'From the left wall (3)');
  btn('Right', () => views.right(), viewsRow, 'From the right wall (4)');
  btn('Me', () => views.me(), viewsRow, 'Back to where you were standing (0)');
  const toolsRow = el('div', 'am-row', '', panel);
  toolsRow.style.paddingBottom = '6px';
  const modeBtns = (['translate', 'rotate', 'scale'] as const).map((m, i) => btn(['Move', 'Turn', 'Size'][i], () => setMode(m), toolsRow, `${['Move', 'Turn', 'Size'][i]} handles (${'WER'[i]})`));
  const spaceBtn = btn('Own axes', () => setSpace(tc.space === 'local' ? 'world' : 'local'), toolsRow, 'Handles along the thing or along the world (X)');
  const snapBtn = btn('Snap', () => setSnap(!snapOn), toolsRow, 'Snap to 0.1 m and 15° (G; hold Ctrl to flip while dragging)');
  const ceilBtn = btn('Cut: auto', () => {
    ceiling = CUTS[(CUTS.indexOf(ceiling) + 1) % CUTS.length];
    refreshPanel();
  }, toolsRow, 'Cut away everything above a height: the ceiling from above (auto), at 3 m or 2 m (to see into the garage), or nothing');
  const setMode = (m: 'translate' | 'rotate' | 'scale') => {
    tc.setMode(m);
    refreshPanel();
  };
  const setSpace = (s: 'local' | 'world') => {
    tc.setSpace(s);
    refreshPanel();
  };
  const setSnap = (on: boolean) => {
    snapOn = on;
    applySnap();
    refreshPanel();
  };

  // the selection
  const selHead = el('div', 'am-h', '', panel);
  const selBody = el('div', '', '', panel);
  const fields: Record<string, HTMLInputElement> = {};
  const numRow = (label: string, key: 'p' | 'r' | 's', unit: string) => {
    const row = el('div', 'am-row', '', selBody);
    el('span', '', label, row).style.width = '44px';
    (['x', 'y', 'z'] as const).forEach((ax, i) => {
      const inp = el('input', 'am-num', '', row) as HTMLInputElement;
      inp.type = 'number';
      inp.step = key === 'r' ? '15' : key === 's' ? '0.1' : '0.1';
      inp.title = `${label} ${ax}${unit}`;
      inp.addEventListener('keydown', (e) => e.stopPropagation());
      inp.addEventListener('change', () => {
        const v = parseFloat(inp.value);
        if (!Number.isFinite(v) || !sel.length) return;
        change((p) => {
          const val = key === 'r' ? THREE.MathUtils.degToRad(v) : v;
          if (key === 's' && uniform.checked) p.at.s = [val, val, val];
          else p.at[key][i] = val;
        });
      });
      fields[key + ax] = inp;
    });
  };
  numRow('Where', 'p', ' (m)');
  numRow('Turn', 'r', ' (°)');
  numRow('Size', 's', '');
  const uRow = el('div', 'am-row', '', selBody);
  const uniform = el('input', '', '', uRow) as HTMLInputElement;
  uniform.type = 'checkbox';
  uniform.checked = true;
  el('span', '', 'Size all three together', uRow);
  const actRow = el('div', 'am-row', '', selBody);
  actRow.style.paddingBottom = '6px';
  btn('Frame', () => frame(), actRow, 'Fly to it (F)');
  const hideBtn = btn('Hide', () => change((p) => (p.hidden = !sel.every((q) => q.hidden))), actRow, 'Hide or show it (H)');
  btn('Reset', () => resetSel(), actRow, 'Back where its code put it (Shift+R)');
  btn('Copy', () => void duplicate(), actRow, 'Duplicate (Ctrl+D)');
  const delBtn = btn('Delete', () => remove(), actRow, 'Take out something you added (Delete)');
  const resetSel = () =>
    change((p) => {
      p.at = copyAt(p.base);
      p.hidden = false;
    });

  // the room's things
  const listHead = el('div', 'am-h', '', panel);
  const listSearch = el('input', 'am-search', '', panel) as HTMLInputElement;
  listSearch.placeholder = 'Find a thing';
  listSearch.addEventListener('keydown', (e) => e.stopPropagation());
  listSearch.addEventListener('input', () => refreshList());
  const list = el('div', 'am-list', '', panel);

  // the drawer of models
  el('div', 'am-h', 'Add a model', panel);
  const drawerSearch = el('input', 'am-search', '', panel) as HTMLInputElement;
  drawerSearch.placeholder = `Search ${PROP_FILES.length} models`;
  drawerSearch.addEventListener('keydown', (e) => e.stopPropagation());
  drawerSearch.addEventListener('input', () => refreshDrawer());
  const drawer = el('div', 'am-list', '', panel);

  // bottom: keys and the big buttons
  const bottom = el('div', '', '', root);
  Object.assign(bottom.style, { position: 'absolute', left: '10px', right: '290px', bottom: '10px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'flex-end', pointerEvents: 'none' });
  const keys = el('div', '', '', bottom);
  Object.assign(keys.style, { display: 'flex', flexWrap: 'wrap', gap: '4px', flex: '1 1 300px' });
  ['Right-drag + WASD fly · Q/E down/up · Shift faster', 'Alt+drag orbit · middle-drag pan · wheel zoom', 'F frame · 1–5 views · 0 me', 'W/E/R move/turn/size · X axes · G snap', 'H hide · Ctrl+D copy · Del · Shift+R reset · Ctrl+Z/Y', 'Arrows nudge · PgUp/PgDn raise · [ ] turn'].forEach((t) => el('span', 'am-chip', t, keys));
  const acts = el('div', '', '', bottom);
  Object.assign(acts.style, { display: 'flex', gap: '6px', pointerEvents: 'auto' });
  const undoBtn = btn('Undo', () => void step(undoStack, redoStack, 'undo'), acts, 'Ctrl+Z');
  const redoBtn = btn('Redo', () => void step(redoStack, undoStack, 'redo'), acts, 'Ctrl+Y');
  btn('Discard', () => void discard(), acts, 'Back to the last save');
  const saveBtn = btn('Save layout', () => void save(), acts);
  saveBtn.classList.add('go');
  btn('Done', () => done(), acts).classList.add('on');
  // leaving with changes unsaved: ask
  const leaveBox = el('div', 'am-box', '', root);
  Object.assign(leaveBox.style, { position: 'absolute', left: '50%', top: '40%', transform: 'translate(-50%,-50%)', padding: '12px', display: 'none', width: '300px' });
  el('div', '', "You've got changes you haven't saved.", leaveBox).style.marginBottom = '10px';
  const leaveRow = el('div', 'am-row', '', leaveBox);
  btn('Save and leave', async () => {
    await save();
    if (!dirtyRooms().length) stop();
  }, leaveRow).classList.add('go');
  btn('Leave without saving', async () => {
    await discard();
    stop();
  }, leaveRow).classList.add('warn');
  btn('Keep arranging', () => (leaveBox.style.display = 'none'), leaveRow);
  const done = () => {
    if (dirtyRooms().length) leaveBox.style.display = 'block';
    else stop();
  };

  const fmt = (n: number, d = 2) => (Math.round(n * 10 ** d) / 10 ** d).toString();
  const refreshInspector = () => {
    const one = sel.length === 1 ? sel[0] : null;
    (['x', 'y', 'z'] as const).forEach((ax, i) => {
      if (document.activeElement === fields['p' + ax]) return;
      fields['p' + ax].value = one ? fmt(one.at.p[i]) : '';
      fields['r' + ax].value = one ? fmt(THREE.MathUtils.radToDeg(one.at.r[i]), 1) : '';
      fields['s' + ax].value = one ? fmt(one.at.s[i]) : '';
    });
  };
  const refreshList = () => {
    list.replaceChildren();
    const q = listSearch.value.trim().toLowerCase();
    const mine = reg.props.filter((p) => p.ri === ri && (!q || p.label.toLowerCase().includes(q) || p.id.includes(q)));
    listHead.textContent = `In ${roomName()} (${reg.props.filter((p) => p.ri === ri).length})`;
    mine.forEach((p) => {
      const it = el('div', `am-item${sel.includes(p) ? ' sel' : ''}${p.hidden ? ' off' : ''}`, '', list);
      el('span', '', p.label + (p.kind === 'built' ? '' : p.kind === 'copy' ? ' ·copy' : ' ·added'), it);
      el('span', '', p.hidden ? 'hidden' : '', it);
      it.addEventListener('click', (e) => {
        if (e.shiftKey) toggle(p);
        else select([p]);
        if (!e.shiftKey) frame();
      });
    });
  };
  const refreshDrawer = () => {
    drawer.replaceChildren();
    const q = drawerSearch.value.trim().toLowerCase();
    const prefix = { tried: 'laundromat', free: 'mail', mood: '70s', big: 'adventure', friends: 'party', bin: 'garage' }[ctx().roomId] ?? '';
    const files = PROP_FILES.filter((f) => !q || f.includes(q)).sort((a, b) => Number(b.startsWith(prefix)) - Number(a.startsWith(prefix)) || a.localeCompare(b));
    files.slice(0, 200).forEach((f) => {
      const it = el('div', 'am-item', '', drawer);
      el('span', '', f, it);
      el('span', '', '+', it);
      it.addEventListener('click', () => void addModel(f));
    });
  };
  let lastPanelRoom = -1;
  const refreshPanel = () => {
    where.textContent = `${roomName()}${dirtyRooms().length ? ' · unsaved changes' : ''}`;
    modeBtns.forEach((b, i) => b.classList.toggle('on', tc.mode === ['translate', 'rotate', 'scale'][i]));
    spaceBtn.textContent = tc.space === 'local' ? 'Own axes' : 'Room axes';
    snapBtn.classList.toggle('on', snapOn);
    ceilBtn.textContent = ceiling === 'on' ? 'Cut: off' : `Cut: ${ceiling}`;
    selHead.textContent = !sel.length ? 'Nothing selected' : sel.length === 1 ? sel[0].label : `${sel.length} things`;
    selBody.style.display = sel.length ? 'block' : 'none';
    hideBtn.textContent = sel.length && sel.every((p) => p.hidden) ? 'Show' : 'Hide';
    delBtn.style.display = sel.some((p) => p.kind !== 'built') ? '' : 'none';
    undoBtn.disabled = !undoStack.length;
    redoBtn.disabled = !redoStack.length;
    refreshInspector();
    refreshList();
    if (lastPanelRoom !== ri) {
      lastPanelRoom = ri;
      refreshDrawer();
    }
  };

  const select = (ps: ArrangeProp[]) => {
    sel = ps.filter((p, i) => ps.indexOf(p) === i);
    // one room at a time
    if (sel.length) sel = sel.filter((p) => p.ri === sel[0].ri);
    while (selLines.length < sel.length) selLines.push(outline(0xffd84a));
    placeProxy();
    refreshPanel();
  };
  const toggle = (p: ArrangeProp) => select(sel.includes(p) ? sel.filter((q) => q !== p) : [...sel, p]);
  const frame = () => {
    const ps = sel.length ? sel : hover ? [hover] : [];
    if (!ps.length) return;
    const box = new THREE.Box3();
    ps.forEach((p) => {
      const b = boundsOf(p).clone();
      if (!b.isEmpty()) box.union(b.applyMatrix4(p.group.matrixWorld));
    });
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const rad = Math.max(0.3, box.getSize(new THREE.Vector3()).length() / 2);
    const dist = rad / Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) + 0.3;
    pitch = -0.45; // three-quarters, from a little above
    cp.copy(c).addScaledVector(dir(), -dist);
  };

  // ---------------------------------------------------------------- input
  const held = new Set<string>();
  let rmb = false;
  let mode: 'none' | 'orbit' | 'pan' | 'body' | 'click' = 'none';
  let last = { x: 0, y: 0 };
  let downAt = { x: 0, y: 0 };
  let orbitAt = new THREE.Vector3();
  let bodyStart: { at: THREE.Vector3; y: number; ps: Placement[]; before: State[] } | null = null;
  let downOn: { prop: ArrangeProp; was: boolean } | null = null;
  let dragged = 0;

  const onDown = (e: PointerEvent) => {
    if (tc.dragging || (tc.axis && e.button === 0 && !e.altKey)) return; // the handles have it
    canvas.setPointerCapture?.(e.pointerId);
    last = { x: e.clientX, y: e.clientY };
    downAt = { ...last };
    dragged = 0;
    if (e.button === 2) {
      rmb = true;
      return;
    }
    if (e.button === 1 || (e.button === 0 && e.altKey && e.shiftKey)) {
      e.preventDefault();
      mode = 'pan';
      return;
    }
    if (e.button === 0 && e.altKey) {
      // orbit round what's selected, or what's under the pointer, or a spot ahead
      mode = 'orbit';
      const h = pick(e);
      if (sel.length) {
        const b = new THREE.Box3();
        sel.forEach((p) => b.union(boundsOf(p).clone().applyMatrix4(p.group.matrixWorld)));
        orbitAt = b.isEmpty() ? cp.clone().addScaledVector(dir(), 6) : b.getCenter(new THREE.Vector3());
      } else orbitAt = h?.point ?? onLevel(e) ?? cp.clone().addScaledVector(dir(), 6);
      return;
    }
    if (e.button === 0) {
      const h = pick(e);
      downOn = h ? { prop: h.prop, was: sel.includes(h.prop) } : null;
      mode = 'click';
      if (h) {
        // pressing on a thing: select it (shift adds), and a drag slides it across the floor
        if (e.shiftKey) {
          if (!sel.includes(h.prop)) toggle(h.prop);
        } else if (!sel.includes(h.prop)) select([h.prop]);
        const y = new THREE.Vector3(...h.prop.at.p).applyMatrix4(ctx(h.prop.ri).room.matrixWorld).y;
        const at = onLevel(e, y);
        if (at && sel.includes(h.prop)) bodyStart = { at, y, ps: sel.map((p) => copyAt(p.at)), before: states(sel) };
      }
    }
  };
  const onMove = (e: PointerEvent) => {
    const dx = e.clientX - last.x;
    const dy = e.clientY - last.y;
    last = { x: e.clientX, y: e.clientY };
    dragged += Math.abs(dx) + Math.abs(dy);
    if (rmb) {
      yaw += dx * 0.004;
      pitch -= dy * 0.004;
      return;
    }
    if (mode === 'orbit') {
      const dist = cp.distanceTo(orbitAt);
      yaw += dx * 0.006;
      pitch -= dy * 0.006;
      clampPitch();
      cp.copy(orbitAt).addScaledVector(dir(), -dist);
      return;
    }
    if (mode === 'pan') {
      const d = dir();
      const right = new THREE.Vector3(-d.z, 0, d.x).normalize();
      const up = new THREE.Vector3().crossVectors(right, d).normalize();
      const k = Math.max(2, cp.distanceTo(orbitAt.lengthSq() ? orbitAt : cp.clone().addScaledVector(d, 6))) * 0.0016;
      cp.addScaledVector(right, -dx * k).addScaledVector(up, dy * k);
      return;
    }
    if (mode === 'click' && bodyStart && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) > 4) mode = 'body';
    if (mode === 'body' && bodyStart) {
      const at = onLevel(e, bodyStart.y);
      if (!at) return;
      const inv = toRoom(sel[0].ri);
      const d = at.clone().applyMatrix4(inv).sub(bodyStart.at.clone().applyMatrix4(inv));
      if (snapping()) {
        d.x = Math.round(d.x / SNAP_MOVE) * SNAP_MOVE;
        d.z = Math.round(d.z / SNAP_MOVE) * SNAP_MOVE;
      }
      sel.forEach((p, i) => {
        const s = bodyStart!.ps[i];
        p.at = { ...copyAt(s), p: [round2(s.p[0] + d.x), s.p[1], round2(s.p[2] + d.z)] };
        reg.place(p);
      });
      placeProxy();
      refreshInspector();
      return;
    }
    if (!e.buttons) {
      // what's under the pointer
      const h = pick(e);
      hover = h?.prop ?? null;
      tip.style.display = hover ? 'inline-block' : 'none';
      if (hover) {
        const r = (canvas.parentElement ?? canvas).getBoundingClientRect();
        tip.textContent = hover.label + (hover.kind === 'built' ? '' : hover.kind === 'copy' ? ' (copy)' : ' (added)');
        tip.style.left = `${e.clientX - r.left + 14}px`;
        tip.style.top = `${e.clientY - r.top + 10}px`;
      }
    }
  };
  const onUp = (e: PointerEvent) => {
    if (e.button === 2) rmb = false;
    if (mode === 'body' && bodyStart) {
      commit(bodyStart.before, states(sel));
      refreshPanel();
    } else if (mode === 'click' && dragged < 6 && e.button === 0) {
      // a click on nothing lets go of the selection (shift keeps it)
      if (!downOn && !e.shiftKey) select([]);
      else if (downOn && e.shiftKey && downOn.was) toggle(downOn.prop); // shift-click on one already in: out
      else if (downOn && !e.shiftKey) select([downOn.prop]); // a plain click: just this one
    }
    mode = 'none';
    bodyStart = null;
    downOn = null;
  };
  const onWheel = (e: WheelEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
    if (rmb) {
      flySpeed = Math.max(0.5, Math.min(40, flySpeed * Math.exp(-px * 0.002)));
      return say(`Fly speed ${fmt(flySpeed, 1)} m/s`);
    }
    // towards what's under the pointer
    raycaster.setFromCamera(ndc(e), cam);
    const h = pick(e);
    const dist = h ? cp.distanceTo(h.point) : 6;
    const stepLen = Math.max(0.15, Math.min(6, dist * 0.18)) * (px > 0 ? -1 : 1) * Math.min(3, Math.abs(px) / 60 + 0.4);
    cp.addScaledVector(raycaster.ray.direction, stepLen);
  };
  const noMenu = (e: Event) => e.preventDefault();
  const nudge = (dx: number, dz: number) => {
    if (!sel.length) return;
    // across the screen as you look at it, on the floor
    const d = dir();
    const fwd = new THREE.Vector3(d.x, 0, d.z).normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const w = right.multiplyScalar(dx).add(fwd.multiplyScalar(dz));
    const local = w.applyMatrix4(new THREE.Matrix4().extractRotation(toRoom(sel[0].ri)));
    change((p) => (p.at.p = [round2(p.at.p[0] + local.x), p.at.p[1], round2(p.at.p[2] + local.z)]));
  };
  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
    if (e.key === 'Control') {
      ctrlHeld = true;
      applySnap();
    }
    e.stopImmediatePropagation();
    held.add(e.code);
    const ctrl = e.ctrlKey || e.metaKey;
    if (rmb && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(e.code)) return e.preventDefault();
    const big = e.shiftKey ? 0.5 : SNAP_MOVE;
    switch (e.code) {
      case 'KeyZ':
        if (ctrl) {
          e.preventDefault();
          void step(e.shiftKey ? redoStack : undoStack, e.shiftKey ? undoStack : redoStack, e.shiftKey ? 'redo' : 'undo');
        }
        return;
      case 'KeyY':
        if (ctrl) {
          e.preventDefault();
          void step(redoStack, undoStack, 'redo');
        }
        return;
      case 'KeyD':
        if (ctrl) {
          e.preventDefault();
          void duplicate();
        }
        return;
      case 'KeyW':
        return setMode('translate');
      case 'KeyE':
        return setMode('rotate');
      case 'KeyR':
        if (ctrl) return;
        return e.shiftKey ? resetSel() : setMode('scale');
      case 'KeyX':
        return setSpace(tc.space === 'local' ? 'world' : 'local');
      case 'KeyG':
        return setSnap(!snapOn);
      case 'KeyF':
        return frame();
      case 'KeyH':
        return sel.length ? change((p) => (p.hidden = !sel.every((q) => q.hidden))) : undefined;
      case 'Delete':
      case 'Backspace':
        e.preventDefault();
        return remove();
      case 'Escape':
        if (leaveBox.style.display === 'block') leaveBox.style.display = 'none';
        else select([]);
        return;
      case 'Tab': {
        e.preventDefault();
        const mine = reg.props.filter((p) => p.ri === ri);
        if (!mine.length) return;
        const i = sel.length ? mine.indexOf(sel[0]) : -1;
        select([mine[(i + (e.shiftKey ? -1 : 1) + mine.length) % mine.length]]);
        return frame();
      }
      case 'Digit1':
        return views.top();
      case 'Digit2':
        return views.front();
      case 'Digit3':
        return views.left();
      case 'Digit4':
        return views.right();
      case 'Digit5':
        return views.back();
      case 'Digit0':
        return views.me();
      case 'ArrowLeft':
        e.preventDefault();
        return nudge(-big, 0);
      case 'ArrowRight':
        e.preventDefault();
        return nudge(big, 0);
      case 'ArrowUp':
        e.preventDefault();
        return nudge(0, big);
      case 'ArrowDown':
        e.preventDefault();
        return nudge(0, -big);
      case 'PageUp':
        e.preventDefault();
        return change((p) => (p.at.p[1] = round2(p.at.p[1] + (e.shiftKey ? 0.25 : 0.05))));
      case 'PageDown':
        e.preventDefault();
        return change((p) => (p.at.p[1] = round2(p.at.p[1] - (e.shiftKey ? 0.25 : 0.05))));
      case 'BracketLeft':
      case 'BracketRight': {
        const a = (e.code === 'BracketLeft' ? 1 : -1) * (e.shiftKey ? Math.PI / 2 : SNAP_TURN);
        return change((p) => (p.at.r[1] = Math.round((p.at.r[1] + a) * 1000) / 1000));
      }
    }
  };
  const onKeyUp = (e: KeyboardEvent) => {
    held.delete(e.code);
    if (e.key === 'Control') {
      ctrlHeld = false;
      applySnap();
    }
    e.stopImmediatePropagation();
  };
  const onBlur = () => {
    held.clear();
    rmb = false;
    ctrlHeld = false;
    applySnap();
  };
  canvas.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerup', onUp);
  canvas.addEventListener('wheel', onWheel, { passive: false, capture: true });
  canvas.addEventListener('contextmenu', noMenu);
  window.addEventListener('keydown', onKey, { capture: true });
  window.addEventListener('keyup', onKeyUp, { capture: true });
  window.addEventListener('blur', onBlur);

  // ---------------------------------------------------------------- the loop
  let raf = 0;
  let lastT = performance.now();
  const tick = (now: number) => {
    const dt = Math.min(0.05, (now - lastT) / 1000);
    lastT = now;
    if (rmb) {
      const d = dir();
      const right = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw));
      const mv = new THREE.Vector3();
      if (held.has('KeyW')) mv.add(d);
      if (held.has('KeyS')) mv.sub(d);
      if (held.has('KeyD')) mv.add(right);
      if (held.has('KeyA')) mv.sub(right);
      if (held.has('KeyE')) mv.y += 1;
      if (held.has('KeyQ')) mv.y -= 1;
      if (mv.lengthSq()) cp.addScaledVector(mv.normalize(), flySpeed * (held.has('ShiftLeft') || held.has('ShiftRight') ? 3 : 1) * dt);
    }
    applyCam();
    // the room under the camera is the one you're working in
    const r = stage.roomOf(cp.x, cp.z);
    if (r >= 0 && r !== ri && reg.rooms.has(r)) {
      ri = r;
      focusRoom();
      refreshPanel();
    }
    updateCut();
    if (++boundsAge > 45) {
      // models arrive: their outlines catch up
      boundsAge = 0;
      bounds.clear();
    }
    sel.forEach((p, i) => fit(selLines[i], p));
    for (let i = sel.length; i < selLines.length; i++) selLines[i].visible = false;
    fit(hoverLine, hover && !sel.includes(hover) ? hover : null);
    if (!tc.dragging && sel.length) placeProxy();
    raf = requestAnimationFrame(tick);
  };
  raf = requestAnimationFrame(tick);
  refreshPanel();
  if (import.meta.env.DEV) {
    // for the screenshot tests: select by name, jump to a view, read the layout, find a thing on screen
    (window as { __arrange?: unknown }).__arrange = {
      select: (id: string) => select(reg.props.filter((p) => p.ri === ri && p.id === id)),
      view: (v: string) => views[v]?.(),
      layout: () => reg.layoutOf(ri),
      screen: (id: string) => {
        const p = find(ri, id);
        if (!p) return null;
        const w = new THREE.Vector3(...p.at.p).applyMatrix4(ctx(p.ri).room.matrixWorld).project(cam);
        const r = canvas.getBoundingClientRect();
        return [r.left + ((w.x + 1) / 2) * r.width, r.top + ((1 - w.y) / 2) * r.height];
      },
      room: () => ri,
      cam: () => [cp.x, cp.y, cp.z, yaw, pitch],
    };
  }
  say('Arrange mode: right-drag and W A S D to fly, click a thing to select it.');

  // ---------------------------------------------------------------- leaving
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(raf);
    canvas.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    canvas.removeEventListener('wheel', onWheel, { capture: true });
    canvas.removeEventListener('contextmenu', noMenu);
    window.removeEventListener('keydown', onKey, { capture: true });
    window.removeEventListener('keyup', onKeyUp, { capture: true });
    window.removeEventListener('blur', onBlur);
    tc.detach();
    tc.dispose();
    tcHelper.removeFromParent();
    proxy.removeFromParent();
    [hoverLine, ...selLines].forEach((l) => l.removeFromParent());
    renderer.clippingPlanes = clip0;
    cam.fov = fov0;
    cam.near = near0;
    cam.updateProjectionMatrix();
    root.remove();
    style.remove();
    hudStyle.remove();
    target.setEditing(false);
    setArranging(false);
    o.onExit();
  };
  return { stop };
}

const round2 = (n: number) => Math.round(n * 1000) / 1000;
