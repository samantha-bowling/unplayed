import * as THREE from 'three';
import { assetUrl } from '../engine/assets';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyPS1Material } from '../engine/ps1Material';
import { setHiResLayer } from '../engine/pixelRenderer';

/**
 * SAM behind the counter: Sam's rigged model (public/models/sam-clerk.glb, from SamClerk_Ready), there
 * from the moment it loads (no stand-in before it: Sam asked for the old blocky one to go). The store
 * talks to the same small interface either way: react with a clip, point at something, update.
 *
 * Mostly she stays behind the counter. Now and then the store walks her somewhere (the handoff's
 * neutral-idle and dwarf-walk clips): the walk is made in-place here, and the store moves the holder.
 */
export type ClerkClip =
  | 'whatever' | 'sigh' | 'dismiss' | 'look-away' | 'nod-sarcastic' | 'shake-annoyed' | 'cocky'
  | 'acknowledge' | 'angry' | 'happy' | 'nod-hard' | 'nod-yes' | 'nod-lengthy' | 'shake-no' | 'thoughtful';

export const SAM_MODEL_URL = `${import.meta.env.BASE_URL}models/sam-clerk.glb`;
/** Bob, from BobClerk_Ready: same rig, same 18 clips, 2.03 m to Sam's 1.90 at the same scale. */
export const BOB_MODEL_URL = `${import.meta.env.BASE_URL}models/bob-clerk.glb`;
const IDLE = 'weight-shift';
const STAND = 'neutral-idle';
const WALK = 'dwarf-walk';
/** Her walk, a touch lazier than Mixamo's. */
const WALK_RATE = 0.8;

/**
 * What she's doing when she isn't reacting: leaning on the counter, standing somewhere, or walking.
 * Bob also sits (at the reception desk): 'sit' lowers him into the chair, 'seated' is already there,
 * 'talk' is talking from the chair. Models without the sitting clips just keep their current loop.
 */
export type ClerkMode = 'counter' | 'stand' | 'walk' | 'sit' | 'seated' | 'talk';
const SIT_DOWN = 'sit-down';
const SIT_IDLE = 'sit-idle';
const SIT_TALK = 'sit-talk';

/**
 * Where something is worn or carried. 'head' and 'back' turn with those bones; 'hand' (his left) and 'hand-r' go where
 * the hand goes but stay upright, the way a watering can or a bunch of balloons does: they start in his closed fingers,
 * so a handle goes through (0, 0, 0), front to back.
 */
export type WearAt = 'head' | 'back' | 'hand' | 'hand-r';
/** A part of a costume: build it round the joint it's on (x to his left, y up, z forward, in the model's own meters). */
export function wornOn(costume: THREE.Object3D, at: WearAt): THREE.Group {
  const g = new THREE.Group();
  g.userData.wear = at;
  costume.add(g);
  return g;
}

export interface ClerkController {
  /** Position and turn this; clicks hit anything inside it. */
  holder: THREE.Group;
  react(clip: ClerkClip): void;
  /** Aim her right arm at a world point; null lowers it. */
  pointAt(target: THREE.Vector3 | null): void;
  /** Turn her head (and a little of her neck) toward a world point, within a natural reach; null lets the clip lead. */
  lookAt(target: THREE.Vector3 | null): void;
  update(dt: number, t: number): void;
  /** Put a costume on (its wornOn() parts each go where they're worn), or take it off (null). */
  wear(costume: THREE.Object3D | null): void;
  /** Switch her base loop. Reactions play over it and return to it. */
  setMode(mode: ClerkMode): void;
  /** Ground speed of her walk, m/s, so the store can move her in step (0 on the stand-in). */
  readonly walkSpeed: number;
  /** True once the rigged model is in. */
  readonly loaded: boolean;
  dispose(): void;
}

interface Rig {
  root: THREE.Object3D;
  /** What each worn thing hangs from. */
  anchors: Partial<Record<WearAt, THREE.Object3D>>;
  walkSpeed: number;
  /** `instant`: straight into the pose, no blend (catching up on a mode asked for before the model loaded). */
  setMode(mode: ClerkMode, instant?: boolean): void;
  react(clip: ClerkClip): void;
  update(dt: number, t: number, point: THREE.Vector3 | null, w: number, look?: THREE.Vector3 | null, lw?: number): void;
  dispose(): void;
}

const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpQ2 = new THREE.Quaternion();
const Y = new THREE.Vector3(0, 1, 0);

/** Turn a Mixamo bone (which points down its +Y) toward a world point, blended by w. */
function aimBone(bone: THREE.Object3D, target: THREE.Vector3, w: number) {
  if (!bone.parent) return;
  bone.updateWorldMatrix(true, false);
  const from = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const axis = tmpV.copy(Y).applyQuaternion(world);
  const dir = target.clone().sub(from).normalize();
  const delta = tmpQ.setFromUnitVectors(axis, dir);
  const wanted = delta.multiply(world); // delta * world
  const parentWorld = bone.parent.getWorldQuaternion(tmpQ2).invert();
  const local = parentWorld.multiply(wanted);
  bone.quaternion.slerp(local, w);
}

const FWD = new THREE.Vector3(0, 0, 1);
/** Turn a bone so its face (+z) points at a target, by at most `max` radians and `w` of the way. */
function faceBone(bone: THREE.Object3D, target: THREE.Vector3, w: number, max: number) {
  if (!bone.parent) return;
  bone.updateWorldMatrix(true, false);
  const from = new THREE.Vector3().setFromMatrixPosition(bone.matrixWorld);
  const world = bone.getWorldQuaternion(new THREE.Quaternion());
  const fwd = FWD.clone().applyQuaternion(world);
  const dir = target.clone().sub(from).normalize();
  const delta = new THREE.Quaternion().setFromUnitVectors(fwd, dir);
  const angle = 2 * Math.acos(Math.min(1, Math.abs(delta.w)));
  if (angle > max) delta.slerp(new THREE.Quaternion(), 1 - max / angle); // as far as a neck goes, no further
  const wanted = delta.multiply(world);
  const local = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(wanted);
  bone.quaternion.slerp(local, w);
}

/** How far each finger joint closes round something he's holding, knuckles first. */
const GRIP = [0.95, 1.25, 0.8].map((a) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), a));

/**
 * The models come with finger bones that move nothing: every bit of a hand follows the wrist. Hand the four fingers
 * over to them (all together, like a mitten; the thumb stays put), so a hand can close.
 */
function jointFingers(root: THREE.Object3D, hand: THREE.Object3D, fingers: THREE.Object3D[]): void {
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh || fingers.length < 3) return;
    const at = (b: THREE.Object3D) => mesh.skeleton.bones.indexOf(b as THREE.Bone);
    const wrist = at(hand);
    const joints = fingers.map(at);
    if (wrist < 0 || joints.includes(-1)) return;
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const toHand = mesh.skeleton.boneInverses[wrist].clone().multiply(mesh.bindMatrix);
    // how far down the hand each joint is, and how much of it bends (the model's centimeters)
    const bends: Array<[number, number]> = [[10.6, 1.4], [14.3, 1.1], [18.4, 0.9]];
    const p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== wrist || skinWeight.getX(i) < 0.98) continue;
      p.fromBufferAttribute(position, i).applyMatrix4(toHand);
      if (p.y < 15.4 && (p.z > 1.9 || Math.abs(p.x) > 5.9)) continue; // the thumb
      const past = bends.findIndex(([y, r]) => p.y < y + r);
      const n = past < 0 ? 2 : past;
      const [y, r] = bends[n];
      const w = Math.min(1, Math.max(0, (p.y - y + r) / (2 * r)));
      skinIndex.setXYZW(i, n ? joints[n - 1] : wrist, joints[n], 0, 0);
      skinWeight.setXYZW(i, 1 - w, w, 0, 0);
    }
  });
}

/** How tall each model stands at scale 1. */
const MODEL_HEIGHT: Record<string, number> = { [SAM_MODEL_URL]: 1.9, [BOB_MODEL_URL]: 2.03 };
/** How tall they are in the store: Bob's a little shorter than the vending machine; SAM's about 5 in shorter. */
export const CLERK_HEIGHT = { sam: 1.7, bob: 1.83 };

/** Which model, and what it does when it's doing nothing. */
export interface ClerkOptions {
  url?: string;
  /** Standing height in meters (default: SAM's or Bob's, by model). */
  height?: number;
  /** The loop for 'counter' mode: SAM leans her weight about; Bob just stands. */
  idle?: string;
}

// a clerk's model, downloaded ahead of time (the storefront starts SAM's: 5 MB, so she's behind the counter
// when you walk in instead of appearing a few seconds later). The bytes are kept, so every rig parses its own copy.
const preloaded = new Map<string, Promise<ArrayBuffer | null>>();

/** Start downloading a clerk's model now. A failed download is forgotten (the rig then loads it itself). */
export function preloadClerk(url = SAM_MODEL_URL): void {
  if (preloaded.has(url) || typeof fetch === 'undefined') return;
  const bytes = fetch(assetUrl(url))
    .then((r) => (r.ok ? r.arrayBuffer() : null))
    .catch(() => null);
  preloaded.set(url, bytes);
  void bytes.then((b) => b || preloaded.delete(url));
}

async function loadClerkGltf(url: string) {
  const bytes = await preloaded.get(url);
  if (bytes) {
    try {
      return await new GLTFLoader().parseAsync(bytes, '');
    } catch {
      preloaded.delete(url); // bad bytes: fetch it properly below
    }
  }
  return new GLTFLoader().loadAsync(assetUrl(url));
}

async function modelRig(url: string, idle: string): Promise<Rig> {
  const gltf = await loadClerkGltf(url);
  const root = gltf.scene;
  // the handoff's settings, drawn at full screen resolution like her preview (not the store's 1/3)
  applyPS1Material(root, { snapRes: 180, dither: true, scanlines: true, scanlineStrength: 0.14, occludeBy: 'scene' });
  setHiResLayer(root);
  root.traverse((o) => {
    o.frustumCulled = false; // skinned bounds don't follow the animation
  });
  // where costumes hang. The model stands facing +z with its arms out before anything plays, so an anchor that undoes a
  // bone's own turn and scale here has the model's axes, and then moves as the bone does
  root.updateMatrixWorld(true);
  const bone = (name: string) => root.getObjectByName(`mixamorig${name}`) ?? root.getObjectByName(`mixamorig:${name}`);
  const anchors: Rig['anchors'] = {};
  (
    [
      ['head', 'Head'],
      ['back', 'Spine2'],
    ] as const
  ).forEach(([at, name]) => {
    const b = bone(name);
    if (!b) return;
    const a = new THREE.Group();
    a.quaternion.copy(b.getWorldQuaternion(new THREE.Quaternion())).invert();
    a.scale.setScalar(1 / b.getWorldScale(new THREE.Vector3()).x);
    b.add(a);
    anchors[at] = a;
  });
  // hands: they follow the hand, upright
  const rest = new THREE.Vector3();
  const carried = (
    [
      ['hand', 'LeftHandIndex'],
      ['hand-r', 'RightHandIndex'],
    ] as const
  ).flatMap(([at, name]) => {
    // one chain of bones moves all four fingers
    const [b, ...tips] = [1, 2, 3].flatMap((n) => bone(`${name}${n}`) ?? []);
    if (!b) return [];
    if (b.parent) jointFingers(root, b.parent, [b, ...tips]);
    const a = new THREE.Group();
    root.add(a);
    anchors[at] = a;
    return [{ a, fingers: [b, ...tips].map((f) => ({ f, open: f.quaternion.clone() })) }];
  });
  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  // The walk carries root motion (the hips travel ~2 m per cycle). Pin it in place and keep the
  // distance, so the store can slide her along at the same speed her feet move.
  let walkSpeed = 1.1;
  gltf.animations.forEach((clip) => {
    if (clip.name === WALK) {
      const hips = clip.tracks.find((tr) => /Hips\.position$/.test(tr.name));
      if (hips) {
        const v = hips.values;
        const n = v.length / 3;
        // forward is the axis that moved furthest over the clip
        const d = [0, 1, 2].map((k) => Math.abs(v[(n - 1) * 3 + k] - v[k]));
        const axis = d.indexOf(Math.max(...d));
        const travel = d[axis] * (root.getObjectByName('Armature')?.scale.x ?? 0.01);
        walkSpeed = (travel / clip.duration) * WALK_RATE;
        for (let i = 0; i < n; i++) v[i * 3 + axis] = v[axis];
      }
    }
    actions.set(clip.name, mixer.clipAction(clip));
  });
  actions.get(WALK)?.setEffectiveTimeScale(WALK_RATE);
  let base = actions.get(idle) ?? actions.get(IDLE);
  base?.play();
  let current = base;
  mixer.addEventListener('finished', (e) => {
    if (base && e.action !== base) {
      base.reset().play();
      e.action.crossFadeTo(base, 0.35, false);
      current = base;
    }
  });
  const arm = root.getObjectByName('mixamorigRightArm') ?? root.getObjectByName('mixamorig:RightArm');
  const neck = root.getObjectByName('mixamorigNeck') ?? root.getObjectByName('mixamorig:Neck');
  const head = root.getObjectByName('mixamorigHead') ?? root.getObjectByName('mixamorig:Head');
  const fore = root.getObjectByName('mixamorigRightForeArm') ?? root.getObjectByName('mixamorig:RightForeArm');
  return {
    root,
    anchors,
    walkSpeed,
    setMode(mode, instant = false) {
      if (instant) {
        // already there: 'sit' is the chair it ends in
        const a = actions.get(mode === 'walk' ? WALK : mode === 'stand' ? STAND : mode === 'seated' || mode === 'sit' ? SIT_IDLE : mode === 'talk' ? SIT_TALK : idle) ?? actions.get(IDLE);
        if (!a) return;
        mixer.stopAllAction();
        a.reset().setLoop(THREE.LoopRepeat, Infinity).setEffectiveWeight(1).play();
        if (mode === 'walk') a.setEffectiveTimeScale(WALK_RATE);
        base = current = a;
        return;
      }
      if (mode === 'sit') {
        // into the chair once, then the seated loop (the 'finished' handler crossfades to base)
        const down = actions.get(SIT_DOWN);
        const seated = actions.get(SIT_IDLE);
        if (!down || !seated) return;
        base = seated;
        down.reset().setLoop(THREE.LoopOnce, 1);
        down.clampWhenFinished = true;
        down.play();
        current?.crossFadeTo(down, 0.3, false);
        current = down;
        return;
      }
      const next = actions.get(mode === 'walk' ? WALK : mode === 'stand' ? STAND : mode === 'seated' ? SIT_IDLE : mode === 'talk' ? SIT_TALK : idle) ?? actions.get(IDLE);
      if (!next || next === base) return;
      base = next;
      next.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      if (mode === 'walk') next.setEffectiveTimeScale(WALK_RATE);
      current?.crossFadeTo(next, 0.3, false);
      current = next;
    },
    react(name) {
      const a = actions.get(name);
      if (!a || a === current) return;
      a.reset().setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.play();
      current?.crossFadeTo(a, 0.25, false);
      current = a;
    },
    update(dt, _t, point, w, look, lw = 0) {
      mixer.update(dt);
      if (point && w > 0.001 && arm && fore) {
        root.updateMatrixWorld(true);
        aimBone(arm, point, w);
        aimBone(fore, point, w);
      }
      if (look && lw > 0.001 && head) {
        root.updateMatrixWorld(true);
        if (neck) faceBone(neck, look, lw * 0.4, 0.5);
        faceBone(head, look, lw, 1.1);
      }
      carried.forEach(({ a, fingers }) => {
        const holding = a.children.length > 0;
        // open as modeled (the clips' finger tracks were made for another hand), or closed round what he's holding
        fingers.forEach(({ f, open }, i) => {
          f.quaternion.copy(open);
          if (holding) f.quaternion.multiply(GRIP[i]);
        });
        if (!holding) return;
        // in the crook of the fingers: halfway round the fist
        const [knuckle, tip] = [fingers[0].f, fingers[fingers.length - 1].f];
        tip.updateWorldMatrix(true, false);
        a.position.setFromMatrixPosition(knuckle.matrixWorld).lerp(rest.setFromMatrixPosition(tip.matrixWorld), 0.5);
        root.worldToLocal(a.position);
      });
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}

const emptyRig = (): Rig => ({ root: new THREE.Group(), anchors: {}, walkSpeed: 1.1, setMode() {}, react() {}, update() {}, dispose() {} });

export function createClerk(onLoaded?: () => void, opts: ClerkOptions = {}): ClerkController {
  const { url = SAM_MODEL_URL, idle = IDLE } = opts;
  const height = opts.height ?? (url === BOB_MODEL_URL ? CLERK_HEIGHT.bob : CLERK_HEIGHT.sam);
  const scale = height / (MODEL_HEIGHT[url] ?? height);
  const holder = new THREE.Group();
  holder.scale.setScalar(scale);
  // nothing to see until the model's in
  let rig = emptyRig();
  holder.add(rig.root);
  let loaded = false;
  let disposed = false;
  // the last mode asked for: one asked for before the model loaded is applied the moment it does (Bob
  // put in the break room chair while still downloading used to load standing, then sit when you walked in)
  let mode: ClerkMode | null = null;
  let point: THREE.Vector3 | null = null;
  let lastPoint: THREE.Vector3 | null = null; // keeps aiming while the arm lowers
  let w = 0;
  let look: THREE.Vector3 | null = null;
  let lastLook: THREE.Vector3 | null = null; // keeps turning while the head goes back to the clip
  let lw = 0;

  let costume: THREE.Object3D | null = null;
  let worn: THREE.Object3D[] = [];
  const dress = () => {
    if (!costume) return;
    worn = costume.children.filter((c) => rig.anchors[c.userData.wear as WearAt]);
    worn.forEach((c) => rig.anchors[c.userData.wear as WearAt]!.add(c));
  };
  /** Everything back in the costume, so whoever built it can put it on again (or throw it out). */
  const undress = () => {
    worn.forEach((c) => costume?.add(c));
    worn = [];
  };

  // with no stand-in, a failed download would leave the counter empty: try once more after a moment
  const land = (m: Rig) => {
    if (disposed) return m.dispose();
    holder.remove(rig.root);
    rig.dispose();
    rig = m;
    holder.add(m.root);
    if (mode) m.setMode(mode, true);
    dress();
    loaded = true;
    onLoaded?.();
  };
  modelRig(url, idle)
    .catch(() => new Promise<Rig>((resolve, reject) => window.setTimeout(() => (disposed ? reject(new Error('gone')) : modelRig(url, idle).then(resolve, reject)), 2500)))
    .then(land)
    .catch((err) => console.warn(`clerk model ${url} failed to load`, err));

  return {
    holder,
    get loaded() {
      return loaded;
    },
    get walkSpeed() {
      return rig.walkSpeed * scale; // shorter legs, shorter steps
    },
    setMode: (next) => {
      mode = next;
      rig.setMode(next);
    },
    react: (clip) => rig.react(clip),
    wear(next) {
      undress();
      costume = next;
      dress();
    },
    pointAt(target) {
      point = target ? target.clone() : null;
      if (point) lastPoint = point;
    },
    lookAt(target) {
      if (target) look = (look ?? new THREE.Vector3()).copy(target);
      else look = null;
      if (look) lastLook = (lastLook ?? new THREE.Vector3()).copy(look);
    },
    update(dt, t) {
      w += ((point ? 1 : 0) - w) * Math.min(1, dt * 6);
      lw += ((look ? 1 : 0) - lw) * Math.min(1, dt * 4);
      rig.update(dt, t, w > 0.001 ? (point ?? lastPoint) : null, w, lw > 0.001 ? (look ?? lastLook) : null, lw);
    },
    dispose() {
      disposed = true;
      rig.dispose();
    },
  };
}
