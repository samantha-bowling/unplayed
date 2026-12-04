import * as THREE from 'three';
import { assetUrl } from '../engine/assets';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { applyPS1Material } from '../engine/ps1Material';
import { useHiResLayer } from '../engine/pixelRenderer';
import { prefersReducedMotion } from '../engine/timeOfDay';
import { buildClerk } from './clerk';

/**
 * SAM behind the counter. Shows the primitive stand-in at once, then swaps in Sam's rigged model
 * (public/models/sam-clerk.glb, from SamClerk_Ready) when it loads. Either way the store talks to
 * the same small interface: react with a clip, point at something, update.
 *
 * Per the handoff README she stays behind the counter: there's no walk clip, so the store moves
 * the player, not her.
 */
export type ClerkClip =
  | 'whatever' | 'sigh' | 'dismiss' | 'look-away' | 'nod-sarcastic' | 'shake-annoyed' | 'cocky'
  | 'acknowledge' | 'angry' | 'happy' | 'nod-hard' | 'nod-yes' | 'nod-lengthy' | 'shake-no' | 'thoughtful';

export const SAM_MODEL_URL = `${import.meta.env.BASE_URL}models/sam-clerk.glb`;
const IDLE = 'weight-shift';

export interface ClerkController {
  /** Position and turn this; clicks hit anything inside it. */
  holder: THREE.Group;
  react(clip: ClerkClip): void;
  /** Aim her right arm at a world point; null lowers it. */
  pointAt(target: THREE.Vector3 | null): void;
  update(dt: number, t: number): void;
  /** True once the rigged model is in. */
  readonly loaded: boolean;
  dispose(): void;
}

interface Rig {
  root: THREE.Object3D;
  react(clip: ClerkClip): void;
  update(dt: number, t: number, point: THREE.Vector3 | null, w: number): void;
  dispose(): void;
}

/** The primitive stand-in from clerk.ts: no clips, just poses. */
function standInRig(): Rig {
  const root = buildClerk({ gum: true });
  root.scale.setScalar(1.18);
  const { arms, head, device } = root.userData;
  const gum = head.getObjectByName('gum');
  const reduce = prefersReducedMotion();
  let nod = 0;
  return {
    root,
    react() {
      nod = 0.6;
    },
    update(dt, t, point, w) {
      const pointing = point && w > 0.5;
      ([-1, 1] as const).forEach((s) => {
        arms[s].sh.rotation.copy(arms[s].sh0);
        arms[s].el.rotation.copy(arms[s].el0);
      });
      if (pointing) {
        arms[1].sh.rotation.set(-1.45, 0, 0.15);
        arms[1].el.rotation.set(-0.1, 0, 0);
        arms[-1].sh.rotation.set(0.05, 0, -0.05);
        arms[-1].el.rotation.set(-0.2, 0, 0);
      }
      device.visible = !pointing;
      nod = Math.max(0, nod - dt);
      head.rotation.set(pointing ? 0 : 0.12 + (reduce ? 0 : Math.sin(t * 0.7) * 0.04) + Math.sin(nod * 12) * nod * 0.3, 0, pointing ? 0.05 : 0.13);
      if (gum && !reduce) gum.scale.setScalar(1 + Math.max(0, Math.sin(t * 0.5)) * 0.8);
    },
    dispose() {},
  };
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

async function modelRig(): Promise<Rig> {
  const gltf = await new GLTFLoader().loadAsync(assetUrl(SAM_MODEL_URL));
  const root = gltf.scene;
  // the handoff's settings, drawn at full screen resolution like her preview (not the store's 1/3)
  applyPS1Material(root, { snapRes: 180, dither: true, scanlines: true, scanlineStrength: 0.14, occludeBy: 'scene' });
  useHiResLayer(root);
  root.traverse((o) => {
    o.frustumCulled = false; // skinned bounds don't follow the animation
  });
  const mixer = new THREE.AnimationMixer(root);
  const actions = new Map<string, THREE.AnimationAction>();
  gltf.animations.forEach((clip) => actions.set(clip.name, mixer.clipAction(clip)));
  const idle = actions.get(IDLE);
  idle?.play();
  let current = idle;
  mixer.addEventListener('finished', (e) => {
    if (idle && e.action !== idle) {
      idle.reset().play();
      e.action.crossFadeTo(idle, 0.35, false);
      current = idle;
    }
  });
  const arm = root.getObjectByName('mixamorigRightArm') ?? root.getObjectByName('mixamorig:RightArm');
  const fore = root.getObjectByName('mixamorigRightForeArm') ?? root.getObjectByName('mixamorig:RightForeArm');
  return {
    root,
    react(name) {
      const a = actions.get(name);
      if (!a || a === current) return;
      a.reset().setLoop(THREE.LoopOnce, 1);
      a.clampWhenFinished = true;
      a.play();
      current?.crossFadeTo(a, 0.25, false);
      current = a;
    },
    update(dt, _t, point, w) {
      mixer.update(dt);
      if (point && w > 0.001 && arm && fore) {
        root.updateMatrixWorld(true);
        aimBone(arm, point, w);
        aimBone(fore, point, w);
      }
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
    },
  };
}

export function createClerk(onLoaded?: () => void): ClerkController {
  const holder = new THREE.Group();
  let rig = standInRig();
  holder.add(rig.root);
  let loaded = false;
  let disposed = false;
  let point: THREE.Vector3 | null = null;
  let lastPoint: THREE.Vector3 | null = null; // keeps aiming while the arm lowers
  let w = 0;

  modelRig()
    .then((m) => {
      if (disposed) return m.dispose();
      holder.remove(rig.root);
      rig.dispose();
      rig = m;
      holder.add(m.root);
      loaded = true;
      onLoaded?.();
    })
    .catch((err) => console.warn('SAM model failed to load; keeping the stand-in', err));

  return {
    holder,
    get loaded() {
      return loaded;
    },
    react: (clip) => rig.react(clip),
    pointAt(target) {
      point = target ? target.clone() : null;
      if (point) lastPoint = point;
    },
    update(dt, t) {
      w += ((point ? 1 : 0) - w) * Math.min(1, dt * 6);
      rig.update(dt, t, w > 0.001 ? (point ?? lastPoint) : null, w);
    },
    dispose() {
      disposed = true;
      rig.dispose();
    },
  };
}
