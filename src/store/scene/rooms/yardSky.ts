import * as THREE from 'three';
import { canvasTexture } from '../../engine/textures';

/**
 * The garage sale's sky (Sam, 2026-12-23: clouds "a bit more natural, maybe even have some bird fly by every once in a
 * while"): soft, uneven clouds worked out from layered noise and lit from the sun's side, thin high wisps, and a few
 * birds now and then.
 */
const smooth = (a: number, b: number, x: number) => {
  const k = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const noise = (seed: number) => {
  const at = (x: number, y: number) => {
    let h = Math.imul(x + seed * 101, 374761393) ^ Math.imul(y - seed * 57, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const value = (x: number, y: number) => {
    const [ix, iy] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [smooth(0, 1, x - ix), smooth(0, 1, y - iy)];
    const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * u;
    const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * u;
    return a + (b - a) * v;
  };
  return (x: number, y: number) => {
    let [sum, amp, f] = [0, 0.5, 1];
    for (let o = 0; o < 5; o++, amp *= 0.5, f *= 2.03) sum += value(x * f + o * 7.3, y * f - o * 3.1) * amp;
    return sum / 0.97;
  };
};

export type CloudKind = 'puff' | 'wisp';
/** One cloud seen from underneath, see-through round it. The sun's toward the picture's right. */
export function softCloudTex(seed: number, kind: CloudKind): THREE.CanvasTexture {
  const n = noise(seed);
  const t = canvasTexture(160, 96, (g, W, H) => {
    const img = g.createImageData(W, H);
    const thick = (x: number, y: number) => {
      const [u, v] = [x / W - 0.5, y / H - 0.5];
      // its outline, pulled about by the noise, so no two edges match
      const wx = (n(u * 3 + 9, v * 3) - 0.5) * 0.5;
      const wy = (n(u * 3, v * 3 + 9) - 0.5) * 0.5;
      const edge = 1 - Math.hypot((u + wx * 0.5) / 0.46, (v + wy * 0.5) / 0.44);
      if (edge < -0.2) return 0;
      const d = kind === 'puff' ? n(u * 6 + wx, v * 4.2 + wy) : n(u * 3 + v * 2.2 + wx * 2, v * 15 - u * 5 + wy);
      return kind === 'puff' ? edge * 0.95 + (d - 0.5) * 1.35 : edge * 0.55 + (d - 0.55) * 1.7;
    };
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        const d = thick(x, y);
        const i = (y * W + x) * 4;
        // never up to the picture's own edge
        const rim = smooth(0, 0.1, Math.min(x / W, 1 - x / W, y / H, 1 - y / H));
        const a = (kind === 'puff' ? smooth(0.04, 0.5, d) * 0.95 : smooth(0.02, 0.75, d) * 0.5) * rim;
        // lit where it thins out toward the sun, gray-blue where it's thickest
        const lit = kind === 'puff' ? Math.max(0, Math.min(1, 0.72 + (d - thick(x + 5, y - 2)) * 1.6 - smooth(0.35, 1.1, d) * 0.42)) : 0.95;
        img.data[i] = 176 + 79 * lit;
        img.data[i + 1] = 190 + 62 * lit;
        img.data[i + 2] = 208 + 38 * lit;
        img.data[i + 3] = a * 255;
      }
    g.putImageData(img, 0, 0);
  });
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  return t;
}

/** A few birds crossing high over the yard now and then. `halfAt`: the room's half-width at a depth; `y`: how high. */
export function buildBirds(room: THREE.Object3D, y: number, halfAt: (z: number) => number, rnd: () => number) {
  const mat = new THREE.MeshBasicMaterial({ color: 0x3c4450, side: THREE.DoubleSide, fog: false });
  const tri = (pts: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  };
  // flying toward +z: a slim body with a forked tail, each wing an arm and a swept-back hand
  const body = tri([0, 0, 0.11, 0.022, 0, 0, -0.022, 0, 0, -0.022, 0, 0, 0.022, 0, 0, 0.03, 0, -0.12, -0.022, 0, 0, 0, 0, -0.07, -0.03, 0, -0.12, -0.022, 0, 0, 0.022, 0, 0, 0, 0, -0.07]);
  const arm = tri([0, 0, 0.045, 0.1, 0, 0.055, 0, 0, -0.035, 0.1, 0, 0.055, 0.1, 0, -0.025, 0, 0, -0.035]);
  const hand = tri([0, 0, 0.055, 0.13, 0, -0.045, 0, 0, -0.025]);
  const flock = new THREE.Group();
  flock.name = 'yard-birds';
  flock.visible = false;
  room.add(flock);
  const birds = [[0, 0], [0.42, -0.38], [-0.36, -0.5], [0.8, -0.85], [-0.75, -0.95]].map(([x, z], k) => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(body, mat));
    const wings = [1, -1].map((s) => {
      const w = new THREE.Group();
      w.scale.x = s;
      const tip = new THREE.Group();
      tip.position.x = 0.1;
      tip.add(new THREE.Mesh(hand, mat));
      w.add(new THREE.Mesh(arm, mat), tip);
      w.position.x = s * 0.012;
      g.add(w);
      return { w, tip, s };
    });
    flock.add(g);
    return { g, wings, x, z, ph: k * 1.9 };
  });
  let wait = 5;
  const from = new THREE.Vector3();
  const way = new THREE.Vector3();
  let gone = 0;
  let len = 1;
  let show = 3;
  return {
    /** Send them over now. */
    go: () => (wait = 0),
    tick(d: number, t: number) {
      if (!flock.visible) {
        if ((wait -= d) > 0) return;
        // in over one side wall and out over the other
        const s = rnd() < 0.5 ? 1 : -1;
        const [z0, z1] = [15.5 + rnd() * 5, 18.5 + rnd() * 5.5];
        from.set(-s * (halfAt(z0) + 1.1), y, z0);
        way.set(s * (halfAt(z1) + 1.1), y, z1).sub(from);
        len = way.length();
        way.normalize();
        flock.rotation.y = Math.atan2(way.x, way.z);
        gone = 0;
        show = 2 + Math.floor(rnd() * 4);
        flock.visible = true;
      }
      gone += d * 1.9;
      flock.position.copy(from).addScaledVector(way, gone);
      const [c, s] = [Math.cos(flock.rotation.y), Math.sin(flock.rotation.y)];
      birds.forEach((b, k) => {
        b.g.position.set(b.x + Math.sin(t * 0.7 + b.ph) * 0.06, Math.sin(t * 1.1 + b.ph) * 0.05, b.z + Math.sin(t * 0.5 + b.ph * 2) * 0.08);
        const wx = flock.position.x + b.g.position.x * c + b.g.position.z * s;
        const wz = flock.position.z - b.g.position.x * s + b.g.position.z * c;
        b.g.visible = k < show && Math.abs(wx) < halfAt(wz) + 0.2;
        // a few beats, then a glide
        const beat = smooth(-0.35, 0.2, Math.sin(t * 1.3 + b.ph));
        const up = Math.sin(t * 13 + b.ph) * 0.55 * beat + 0.14 * (1 - beat);
        b.wings.forEach(({ w, tip, s: side }) => {
          w.rotation.z = up * side;
          tip.rotation.z = Math.sin(t * 13 + b.ph - 0.9) * 0.4 * beat - 0.1;
        });
      });
      if (gone > len + 1.2) {
        flock.visible = false;
        wait = 14 + rnd() * 16;
      }
    },
  };
}
