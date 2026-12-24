import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { cloneSnack } from './snackModels';

/**
 * The break room's vending machine, Sam's model: lit from inside (Sam, 2026-12-23: "the vending machine isn't lit"),
 * and what it drops falls out onto the floor, for you to pick up and eat. hall.ts puts it in and says the lines.
 */

/** The parts with a light behind them: shares of the model's width and height, from its bottom left, looking at its front. */
const LIT: Array<{ u: [number, number]; v: [number, number]; glow: number }> = [
  { u: [0.05, 0.71], v: [0.29, 0.84], glow: 0.8 }, // the snacks, on their shelves
  { u: [0.03, 0.78], v: [0.85, 0.985], glow: 0.95 }, // TASTY SNACKS
];

/** Splits off the lit parts of the model's front, which shine in their own colors whether the room's lights are on or not. */
function lightUp(model: THREE.Object3D) {
  const meshes: THREE.Mesh[] = [];
  model.traverse((o) => (o as THREE.Mesh).isMesh && meshes.push(o as THREE.Mesh));
  meshes.forEach((mesh) => {
    const { geometry: geo, material } = mesh;
    const mat = material as THREE.MeshLambertMaterial;
    if (!geo.index || !mat.map || !mat.emissive) return;
    geo.computeBoundingBox();
    const { min } = geo.boundingBox!;
    const size = geo.boundingBox!.getSize(new THREE.Vector3());
    const { position } = geo.attributes;
    const dark: number[] = [];
    const lit: number[][] = LIT.map(() => []);
    for (let i = 0; i < geo.index.count; i += 3) {
      const t = [0, 1, 2].map((k) => geo.index!.getX(i + k));
      const mid = (get: (n: number) => number, lo: number, l: number) => (t.reduce((s, n) => s + get(n), 0) / 3 - lo) / l;
      const u = mid((n) => position.getX(n), min.x, size.x);
      const v = mid((n) => position.getY(n), min.y, size.y);
      const w = mid((n) => position.getZ(n), min.z, size.z);
      const part = w < 0.3 ? -1 : LIT.findIndex((p) => u > p.u[0] && u < p.u[1] && v > p.v[0] && v < p.v[1]);
      (part < 0 ? dark : lit[part]).push(...t);
    }
    const some = (index: number[]) => {
      const g = new THREE.BufferGeometry();
      Object.entries(geo.attributes).forEach(([name, a]) => g.setAttribute(name, a));
      g.setIndex(index);
      return g;
    };
    mesh.geometry = some(dark);
    LIT.forEach(({ glow }, k) => {
      if (!lit[k].length) return;
      const shining = mat.clone();
      // (a clone leaves these behind: they're what gives the model its wobble)
      shining.onBeforeCompile = mat.onBeforeCompile;
      shining.customProgramCacheKey = mat.customProgramCacheKey;
      shining.emissive.set(0xf4fbff).multiplyScalar(glow);
      shining.emissiveMap = mat.map;
      mesh.add(new THREE.Mesh(some(lit[k]), shining));
    });
  });
}

/** The two little red displays, by the same shares: [across, up, width, height], and what they say. */
const LEDS: Array<[number, number, number, number, string[]]> = [
  [0.897, 0.876, 0.09, 0.046, ['EXACT', 'CHANGE']],
  [0.897, 0.785, 0.082, 0.032, ['.25']],
];

/** Puts the displays' numbers over the ones painted on the model, wherever its front is there. */
function lightNumbers(machine: THREE.Object3D, model: THREE.Object3D) {
  machine.updateWorldMatrix(true, true);
  const back = new THREE.Matrix4().copy(machine.matrixWorld).invert();
  const box = new THREE.Box3().setFromObject(model).applyMatrix4(back);
  const size = box.getSize(new THREE.Vector3());
  const ray = new THREE.Raycaster();
  LEDS.forEach(([u, v, w, h, lines]) => {
    // (its front looks to -x, so left to right runs up z)
    const from = new THREE.Vector3(box.min.x - 0.5, box.min.y + v * size.y, box.min.z + u * size.z);
    ray.set(from.clone().applyMatrix4(machine.matrixWorld), new THREE.Vector3(1, 0, 0).transformDirection(machine.matrixWorld));
    const front = ray.intersectObject(model, true)[0];
    if (!front) return;
    const map = canvasTexture(88, Math.round((88 * h * size.y) / (w * size.z)), (g, cw, ch) => {
      px(g, '#1a0405', 0, 0, cw, ch);
      g.fillStyle = '#ff4030';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const row = ch / lines.length;
      g.font = `bold ${Math.min(24, Math.floor(row * 0.86))}px monospace`;
      lines.forEach((l, i) => g.fillText(l, cw / 2, row * (i + 0.54)));
    });
    const led = new THREE.Mesh(new THREE.PlaneGeometry(w * size.z, h * size.y), new THREE.MeshBasicMaterial({ map }));
    led.position.set(box.min.x - 0.5 + front.distance - 0.006, from.y, from.z);
    led.rotation.y = -Math.PI / 2;
    machine.add(led);
  });
}

type Pack = { at: number; body: THREE.Object3D };

/** `machine` is the group it stands in, its front to -x. */
export function vendingMachine(machine: THREE.Object3D, scene: THREE.Object3D, anims: Array<(dt: number) => boolean>, reduce: boolean) {
  const FLAP = new THREE.Vector3(-0.35, 0.33, 0);
  /** Where each lands, out from the machine and along it, and how it's turned. */
  const SPOTS: Array<[number, number, number]> = [[-0.66, -0.14, 0.35], [-0.6, 0.14, -0.5], [-0.74, 0.4, 1.1]];
  const waiting: Pack[] = [];

  // its light on the floor in front
  const pool = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 2.4),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(48, 48, (g, w, h) => {
        // (squashed to fit: it's gone by the edge all the way round)
        g.translate(w, h / 2);
        g.scale(1, 0.5);
        const r = g.createRadialGradient(0, 0, 2, 0, 0, w);
        r.addColorStop(0, 'rgba(214,236,255,0.34)');
        r.addColorStop(1, 'rgba(214,236,255,0)');
        g.fillStyle = r;
        g.fillRect(-w, -h, w, h * 2);
      }),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  pool.raycast = () => undefined;
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(-0.37 - 0.75, 0.006, -0.12);
  machine.add(pool);

  return {
    lightUp(model: THREE.Object3D) {
      lightUp(model);
      lightNumbers(machine, model);
    },
    full: () => waiting.length >= SPOTS.length,
    /** It rocks when it's kept your money. */
    shudder() {
      if (reduce) return;
      let t = 0;
      anims.push((dt) => {
        t += dt;
        machine.rotation.x = t < 0.35 ? Math.sin(t * 70) * 0.006 * (1 - t / 0.35) : 0;
        return t < 0.35;
      });
    },
    /** One comes out of the flap and drops on the floor. `model` is what it is, or null for a plain box. */
    drop(model: THREE.Object3D | null, plain: () => THREE.Mesh): THREE.Object3D {
      const at = [0, 1, 2].find((k) => !waiting.some((p) => p.at === k)) ?? 0;
      const [x, z, turn] = SPOTS[at];
      const body = new THREE.Group();
      if (model) {
        const s = cloneSnack(model as THREE.Group);
        s.scale.setScalar(1.3);
        s.rotation.y = Math.PI / 2;
        body.add(s);
      } else body.add(plain());
      // something bigger than a candy bar to click
      const grab = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.14, 0.28), new THREE.MeshBasicMaterial({ visible: false }));
      grab.position.y = 0.07;
      body.add(grab);
      body.rotation.order = 'YXZ';
      machine.add(body);
      waiting.push({ at, body });
      const lie = () => {
        body.position.set(x, 0.004, z);
        body.rotation.set(0, turn, 0);
      };
      if (reduce) {
        lie();
        return body;
      }
      // pushed out through the flap, then it falls, lands on a corner and flops flat
      const OUT = 0.3;
      let t = -0.7; // (the spiral's still turning)
      let fall = 0;
      let speed = 0;
      let hops = 0;
      body.visible = false;
      anims.push((dt) => {
        // picked up already
        if (!waiting.some((p) => p.body === body)) return false;
        t += dt;
        if (t < 0) return true;
        body.visible = true;
        if (t < OUT) {
          const k = t / OUT;
          body.position.set(FLAP.x - 0.14 * k, FLAP.y, z * 0.6);
          body.rotation.set(0, 0, 0.7 * k);
          return true;
        }
        speed += 9.8 * dt;
        fall += speed * dt;
        let y = FLAP.y - fall;
        if (y <= 0) {
          y = 0;
          fall = FLAP.y;
          if (++hops > 2 || speed < 0.5) {
            lie();
            return false;
          }
          speed *= -0.34;
        }
        const k = Math.min(1, (t - OUT) / 0.42);
        body.position.set(FLAP.x - 0.14 + (x - FLAP.x + 0.14) * k, y + 0.004 + 0.05 * Math.sin(k * Math.PI), z * (0.6 + 0.4 * k));
        body.rotation.set(0, turn * k, 0.7 * (1 - k) + 0.5 * Math.sin(k * Math.PI));
        return true;
      });
      return body;
    },
    /** You pick it up: it comes to hand, and it's gone in three bites. `you` is where you're standing. */
    take(body: THREE.Object3D, you: [number, number] | null) {
      waiting.splice(waiting.findIndex((p) => p.body === body), 1);
      sfx.crinkle();
      if (reduce || !you) {
        body.removeFromParent();
        sfx.crunch();
        return;
      }
      body.visible = true;
      scene.attach(body);
      body.traverse((o) => (o.raycast = () => undefined));
      const from = body.position.clone();
      const flat = body.quaternion.clone();
      const [dx, dz] = [from.x - you[0], from.z - you[1]];
      const off = Math.hypot(dx, dz) || 1;
      const hand = new THREE.Vector3(you[0] + (dx / off) * 0.5, 1.32, you[1] + (dz / off) * 0.5);
      const up = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.1, Math.atan2(-dx, -dz), 0, 'YXZ'));
      let t = 0;
      let bites = 0;
      anims.push((dt) => {
        t += dt;
        const k = Math.min(1, t / 0.4);
        const e = k * k * (3 - 2 * k);
        body.position.lerpVectors(from, hand, e);
        body.quaternion.slerpQuaternions(flat, up, e);
        if (t > 0.6 + bites * 0.24) {
          bites++;
          sfx.crunch();
          body.scale.setScalar(1 - bites * 0.27);
        }
        if (bites < 3) return true;
        body.removeFromParent();
        return false;
      });
    },
  };
}
