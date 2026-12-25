import * as THREE from 'three';
import { assetUrl } from '../engine/assets';
import { gltfLoader } from '../engine/gltf';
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
 * 'float' is standing with no floor (up in the planetarium): limbs adrift, and any reaction is a wave.
 */
export type ClerkMode = 'counter' | 'stand' | 'walk' | 'sit' | 'seated' | 'talk' | 'float';
const SIT_DOWN = 'sit-down';
const SIT_IDLE = 'sit-idle';
const SIT_TALK = 'sit-talk';

/**
 * Where something is worn or carried. 'head' and 'back' turn with those bones; 'hand' (his left) and 'hand-r' go where
 * the hand goes but stay upright, the way a watering can or a bunch of balloons does: they start in his closed fingers.
 * What's in 'hand' hangs from it by a handle: straight through (0, 0, 0), front to back, and clear of his fingers for
 * 7 cm each way and 7 cm down.
 */
export type WearAt = 'head' | 'back' | 'hand' | 'hand-r';
/** A part of a costume: build it round the joint it's on (x to his left, y up, z forward, in the model's own meters). */
export function wornOn(costume: THREE.Object3D, at: WearAt): THREE.Group {
  const g = new THREE.Group();
  g.userData.wear = at;
  costume.add(g);
  return g;
}
/** The same, for something hanging from his left hand: he holds his arm out enough that it (`half` its width) clears his leg. */
export function heldBy(costume: THREE.Object3D, half: number): THREE.Group {
  const g = wornOn(costume, 'hand');
  g.userData.half = half;
  return g;
}
/** How far out the outside of his leg is, pockets and all. */
const LEG = 0.275;
/**
 * The same, for something that sits on his head: his mohawk's down under it (`reach`: only that near x, z). `steady`:
 * where he's got his right palm against it, so it doesn't fall off.
 */
export function hatOn(costume: THREE.Object3D, { reach = Infinity, x = 0, z = 0, steady }: { reach?: number; x?: number; z?: number; steady?: [number, number, number] } = {}): THREE.Group {
  const g = wornOn(costume, 'head');
  g.userData.hair = { x, z, reach };
  g.userData.steady = steady;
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
  /** How much of the light they give back (1: as anywhere). For a spot whose light is all painted on. */
  brighten(k: number): void;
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
  /** Hair down under a hat centered at x, z (all of it within `reach`), or back up (null). */
  pressHair(hat: { x: number; z: number; reach: number } | null): void;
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
/** Turn a bone to a facing given in the world: where its +y (down the bone) and +z go. */
function setFacing(bone: THREE.Object3D, y: THREE.Vector3, z: THREE.Vector3) {
  if (!bone.parent) return;
  const x = new THREE.Vector3().crossVectors(y, z).normalize();
  const world = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)));
  bone.parent.updateWorldMatrix(true, false);
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
}
/** How far a turn goes round the bone it's on (its +y), -PI to PI. */
const twistOf = (q: THREE.Quaternion) => {
  const a = 2 * Math.atan2(q.y, q.w);
  return Math.atan2(Math.sin(a), Math.cos(a));
};
type Aim = [x: number, y: number, z: number];
/** Where his limbs drift to with nothing under him: each bone, and which way it points (x to his left, y up, z forward). `wave`: 0 to 1. */
const adrift = (t: number, wave: number): Array<[bone: string, to: Aim]> => {
  const s = (rate: number, phase = 0) => Math.sin(t * rate + phase);
  const mix = (a: Aim, b: Aim): Aim => [a[0] + (b[0] - a[0]) * wave, a[1] + (b[1] - a[1]) * wave, a[2] + (b[2] - a[2]) * wave];
  return [
    ['LeftArm', [0.9, 0.12 + 0.16 * s(0.8), 0.32]],
    ['LeftForeArm', [0.6, 0.5 + 0.2 * s(0.8, -0.7), 0.55]],
    ['RightArm', mix([-0.9, -0.08 + 0.16 * s(0.7, 2), 0.36], [-0.85, 0.5, 0.2])],
    ['RightForeArm', mix([-0.55, 0.3 + 0.2 * s(0.7, 1.3), 0.7], [-0.15 + 0.5 * s(7.5), 1, 0.15])],
    ['LeftUpLeg', [0.2, -0.9, 0.42 + 0.16 * s(0.6, 1)]],
    ['LeftLeg', [0.14, -0.85, -0.5 + 0.16 * s(0.6, 0.2)]],
    ['RightUpLeg', [-0.24, -1, 0.02 + 0.16 * s(0.55, 3.6)]],
    ['RightLeg', [-0.16, -0.8, -0.62 + 0.14 * s(0.55, 2.8)]],
  ];
};
/** How long he waves for. */
const WAVE_SECONDS = 2.6;

/** Bend an arm so its wrist gets to `to`, elbow out toward `pole`. */
function reach(upper: THREE.Object3D, fore: THREE.Object3D, hand: THREE.Object3D, to: THREE.Vector3, pole: THREE.Vector3) {
  const at = (o: THREE.Object3D) => (o.updateWorldMatrix(true, false), new THREE.Vector3().setFromMatrixPosition(o.matrixWorld));
  const [s, e, h] = [at(upper), at(fore), at(hand)];
  const [a, b] = [s.distanceTo(e), e.distanceTo(h)];
  const dir = to.clone().sub(s);
  const d = Math.min(dir.length(), (a + b) * 0.995);
  dir.normalize();
  const along = (a * a - b * b + d * d) / (2 * d);
  const out = pole.clone().addScaledVector(dir, -pole.dot(dir)).normalize();
  aimBone(upper, s.clone().addScaledVector(dir, along).addScaledVector(out, Math.sqrt(Math.max(0, a * a - along * along))), 1);
  aimBone(fore, s.addScaledVector(dir, d), 1);
}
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

/** The middle of his closed fist: this far down the hand, and out from the palm. */
const HOLLOW = [8.4, 3.9];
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
    const bends: Array<[number, number]> = [[10.4, 1.9], [14.4, 1.9], [18.3, 1.6]];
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

/**
 * A hat goes on his head, not on top of his mohawk: press the hair above his brow down to the skull (an oval, measured
 * off the model, in 'head' space). Under a hat with `reach`, only the hair that close to its middle; the rest stands.
 */
const SKULL = { y: 0.13, r: [0.094, 0.132, 0.143], z: -0.008 };
function hairPress(root: THREE.Object3D, head: THREE.Object3D, anchor: THREE.Object3D) {
  const hair: Array<{ at: THREE.BufferAttribute; i: number; up: THREE.Vector3; down: THREE.Vector3; x: number; z: number }> = [];
  anchor.updateMatrix();
  root.traverse((o) => {
    const mesh = o as THREE.SkinnedMesh;
    if (!mesh.isSkinnedMesh) return;
    const b = mesh.skeleton.bones.indexOf(head as THREE.Bone);
    if (b < 0) return;
    const toHead = anchor.matrix.clone().invert().multiply(mesh.skeleton.boneInverses[b]).multiply(mesh.bindMatrix);
    const back = toHead.clone().invert();
    const { position, skinIndex, skinWeight } = mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const p = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
      if (skinIndex.getX(i) !== b || skinWeight.getX(i) < 0.5) continue;
      const up = new THREE.Vector3().fromBufferAttribute(position, i);
      p.copy(up).applyMatrix4(toHead);
      const [x, y, z] = [p.x / SKULL.r[0], (p.y - SKULL.y) / SKULL.r[1], (p.z - SKULL.z) / SKULL.r[2]];
      const out = Math.hypot(x, y, z);
      if (p.y < 0.165 || out <= 1) continue;
      // easing in over a couple of centimeters, so there's no step where it starts
      const k = 1 + (1 / out - 1) * Math.min(1, (p.y - 0.165) / 0.025);
      const down = new THREE.Vector3(x * k * SKULL.r[0], y * k * SKULL.r[1] + SKULL.y, z * k * SKULL.r[2] + SKULL.z);
      hair.push({ at: position, i, up, down: down.applyMatrix4(back), x: p.x, z: p.z });
    }
  });
  return (hat: { x: number; z: number; reach: number } | null) =>
    hair.forEach(({ at, i, up, down, x, z }) => {
      const p = hat && Math.hypot(x - hat.x, z - hat.z) < hat.reach ? down : up;
      at.setXYZ(i, p.x, p.y, p.z);
      at.needsUpdate = true;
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

// a clerk's model, downloaded ahead of time (the storefront starts SAM's: 2 MB, so she's behind the counter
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
      return await gltfLoader.parseAsync(bytes, '');
    } catch {
      preloaded.delete(url); // bad bytes: fetch it properly below
    }
  }
  return gltfLoader.loadAsync(assetUrl(url));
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
  const carried = (
    [
      ['hand', 'LeftHandIndex'],
      ['hand-r', 'RightHandIndex'],
    ] as const
  ).flatMap(([at, name]) => {
    // one chain of bones moves all four fingers
    const [b, ...tips] = [1, 2, 3].flatMap((n) => bone(`${name}${n}`) ?? []);
    const hand = b?.parent;
    if (!hand) return [];
    jointFingers(root, hand, [b, ...tips]);
    const a = new THREE.Group();
    root.add(a);
    anchors[at] = a;
    return [{ a, hand, hangs: at === 'hand', fingers: [b, ...tips].map((f) => ({ f, open: f.quaternion.clone() })) }];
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
  const skull = bone('Head');
  const limbs = new Map(adrift(0, 0).map(([name]) => [name, bone(name)]));
  let floating = false;
  let waveFor = 0;
  let wave = 0;
  const pressHair = skull && anchors.head ? hairPress(root, skull, anchors.head) : () => {};
  return {
    root,
    anchors,
    pressHair,
    walkSpeed,
    setMode(mode, instant = false) {
      floating = mode === 'float';
      if (!floating) waveFor = wave = 0;
      if (instant) {
        // already there: 'sit' is the chair it ends in
        const a = actions.get(mode === 'walk' ? WALK : mode === 'stand' || mode === 'float' ? STAND : mode === 'seated' || mode === 'sit' ? SIT_IDLE : mode === 'talk' ? SIT_TALK : idle) ?? actions.get(IDLE);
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
      const next = actions.get(mode === 'walk' ? WALK : mode === 'stand' || mode === 'float' ? STAND : mode === 'seated' ? SIT_IDLE : mode === 'talk' ? SIT_TALK : idle) ?? actions.get(IDLE);
      if (!next || next === base) return;
      base = next;
      next.reset().setLoop(THREE.LoopRepeat, Infinity).play();
      if (mode === 'walk') next.setEffectiveTimeScale(WALK_RATE);
      current?.crossFadeTo(next, 0.3, false);
      current = next;
    },
    react(name) {
      if (floating) {
        waveFor = WAVE_SECONDS;
        return;
      }
      const a = actions.get(name);
      if (!a || a === current) return;
      a.reset().setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.play();
      current?.crossFadeTo(a, 0.25, false);
      current = a;
    },
    update(dt, t, point, w, look, lw = 0) {
      mixer.update(dt);
      if (floating) {
        waveFor = Math.max(0, waveFor - dt);
        wave += ((waveFor > 0 ? 1 : 0) - wave) * Math.min(1, dt * 5);
        root.updateMatrixWorld(true);
        adrift(t, wave).forEach(([name, to]) => {
          const b = limbs.get(name);
          if (!b) return;
          const dir = new THREE.Vector3(...to).transformDirection(root.matrixWorld);
          aimBone(b, dir.add(b.getWorldPosition(new THREE.Vector3())), 1);
        });
      }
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
      // a hand up to whatever he's balancing
      const steady = anchors.head?.children.find((c) => c.userData.steady)?.userData.steady as [number, number, number] | undefined;
      const right = bone('RightHand');
      if (steady && anchors.head && arm && fore && right) {
        root.updateMatrixWorld(true);
        const m = root.getWorldScale(new THREE.Vector3()).x;
        const side = new THREE.Vector3(1, 0, 0).transformDirection(root.matrixWorld);
        const front = FWD.clone().transformDirection(root.matrixWorld);
        const up = new THREE.Vector3(0, 1, 0).transformDirection(anchors.head.matrixWorld);
        const palm = side.clone().addScaledVector(front, -0.25);
        palm.addScaledVector(up, -palm.dot(up)).normalize();
        const wrist = anchors.head.localToWorld(new THREE.Vector3(...steady)).addScaledVector(up, -0.085 * m).addScaledVector(palm, -0.028 * m);
        const pole = side.clone().multiplyScalar(-1).addScaledVector(front, 0.35).addScaledVector(Y, -0.3);
        reach(arm, fore, right, wrist, pole);
        setFacing(right, up, palm);
        // the turn of the wrist comes from all the way up the arm, or his wrist wrings like a towel
        // (about half a turn, always the same way round: he can't wind it up)
        const twist = twistOf(right.quaternion);
        const turn = twist > Math.PI / 2 ? twist - Math.PI * 2 : twist;
        [[arm, 0.3], [fore, 0.4]].forEach(([b, k]) => {
          (b as THREE.Object3D).quaternion.multiply(tmpQ.setFromAxisAngle(Y, turn * (k as number)));
        });
        root.updateMatrixWorld(true);
        reach(arm, fore, right, wrist, pole);
        setFacing(right, up, palm);
      }
      carried.forEach(({ a, hand, hangs, fingers }) => {
        const holding = a.children.some((c) => c.visible); // (hidden: he's put it down)
        // open as modeled (the clips' finger tracks were made for another hand), or closed round what he's holding
        fingers.forEach(({ f, open }, i) => {
          f.quaternion.copy(open);
          if (holding) f.quaternion.multiply(GRIP[i]);
        });
        if (!holding) return;
        // a weight pulls his wrist straight: fingers down, palm in, so the handle lies along them
        if (hangs) {
          root.updateMatrixWorld(true);
          const [upper, lower] = [bone('LeftArm'), bone('LeftForeArm')];
          const wrist = root.worldToLocal(hand.getWorldPosition(new THREE.Vector3()));
          const clear = LEG + (a.children[0].userData.half ?? 0) + HOLLOW[1] / 100;
          if (upper && lower && wrist.x < clear) {
            const elbow = lower.getWorldPosition(new THREE.Vector3());
            const mid = upper.getWorldPosition(new THREE.Vector3()).add(hand.getWorldPosition(new THREE.Vector3())).multiplyScalar(0.5);
            wrist.x = clear;
            reach(upper, lower, hand, root.localToWorld(wrist), elbow.sub(mid));
            root.updateMatrixWorld(true);
          }
          setFacing(hand, new THREE.Vector3(0, -1, 0).transformDirection(root.matrixWorld), new THREE.Vector3(-1, 0, 0).transformDirection(root.matrixWorld));
        }
        // the hollow of his fist, between the palm and the closed fingers (the hand's own centimeters)
        hand.updateWorldMatrix(true, false);
        root.worldToLocal(hand.localToWorld(a.position.set(0, HOLLOW[0], HOLLOW[1])));
      });
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}

const emptyRig = (): Rig => ({ root: new THREE.Group(), anchors: {}, pressHair() {}, walkSpeed: 1.1, setMode() {}, react() {}, update() {}, dispose() {} });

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
    const hat = worn.find((c) => c.userData.hair);
    if (hat) rig.pressHair(hat.userData.hair);
  };
  /** Everything back in the costume, so whoever built it can put it on again (or throw it out). */
  const undress = () => {
    worn.forEach((c) => costume?.add(c));
    if (worn.some((c) => c.userData.hair)) rig.pressHair(null);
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
    brighten(k) {
      rig.root.traverse((o) => {
        const m = (o as THREE.SkinnedMesh).isSkinnedMesh && ((o as THREE.SkinnedMesh).material as THREE.MeshLambertMaterial);
        if (m) m.color.setScalar(k);
      });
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
