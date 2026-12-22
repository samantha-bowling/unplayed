import * as THREE from 'three';
import { sfx } from '../../engine/sfx';
import { glowTex } from './partyCake';

/** How far the dome goes down, meters, and where in Sam's model it starts (in its own units: x, z out from the middle). */
const TRAVEL = 0.055;
const DOME_Y = 0.4;
const isDome = (y: number, r: number) => y > DOME_Y || (y > 0.34 && r < 0.66);
const split = new WeakMap<THREE.BufferGeometry, [THREE.BufferGeometry, THREE.BufferGeometry]>();

/** Sam's button is one mesh: its triangles sorted into the green dome and everything else, sharing its vertices. */
function parts(geo: THREE.BufferGeometry): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const had = split.get(geo);
  if (had) return had;
  const p = geo.attributes.position;
  const idx = geo.index!;
  const out: [number[], number[]] = [[], []];
  for (let i = 0; i < idx.count; i += 3) {
    const v = [0, 1, 2].map((k) => idx.getX(i + k));
    const mean = (f: (i: number) => number) => (f(v[0]) + f(v[1]) + f(v[2])) / 3;
    const y = mean((k) => p.getY(k));
    const r = Math.hypot(mean((k) => p.getX(k)), mean((k) => p.getZ(k)));
    out[isDome(y, r) ? 0 : 1].push(...v);
  }
  const made = out.map((list) => {
    const g = new THREE.BufferGeometry();
    Object.entries(geo.attributes).forEach(([k, a]) => g.setAttribute(k, a));
    g.setIndex(list);
    return g;
  }) as [THREE.BufferGeometry, THREE.BufferGeometry];
  split.set(geo, made);
  return made;
}

/**
 * The big green button's press (Sam asked after its effect, 2026-12-22): the dome alone goes down with a clunk and
 * lights up, a ring of its light runs out over the floor, and it springs back while the glow dies away. At rest it
 * breathes, faintly. Give `model` to dress() as its onModel; `parent` stands on the floor.
 */
export function bigButton(parent: THREE.Object3D) {
  const add = (o: THREE.Object3D) => (parent.add(o), o);
  const soft = { transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0 };
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0x5cff6a, ...soft }));
  halo.position.y = 0.72;
  halo.scale.set(1.7, 1.3, 1);
  add(halo);
  const rings = [0, 1].map(() => {
    const m = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40), new THREE.MeshBasicMaterial({ color: 0x5cff6a, side: THREE.DoubleSide, ...soft }));
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.022;
    m.visible = false;
    add(m);
    return m;
  });
  let dome: THREE.Mesh | null = null;
  let mat: THREE.MeshLambertMaterial | null = null;
  let rest = 0;
  let unit = 1;
  let t = -1;
  return {
    model: (m: THREE.Object3D) => {
      let body: THREE.Mesh | null = null;
      m.traverse((o) => (body ??= (o as THREE.Mesh).isMesh ? (o as THREE.Mesh) : null));
      const b = body as THREE.Mesh | null;
      if (!b?.geometry.index || Array.isArray(b.material)) return;
      const [top, bottom] = parts(b.geometry);
      mat = (b.material as THREE.MeshLambertMaterial).clone();
      mat.emissive = new THREE.Color(0x000000);
      mat.emissiveMap = mat.map;
      dome = new THREE.Mesh(top, mat);
      dome.position.copy(b.position);
      dome.quaternion.copy(b.quaternion);
      dome.scale.copy(b.scale);
      b.geometry = bottom;
      b.parent!.add(dome);
      rest = dome.position.y;
      b.parent!.updateWorldMatrix(true, false);
      unit = 1 / b.parent!.getWorldScale(new THREE.Vector3()).y;
    },
    press: () => {
      t = 0;
      sfx.clunk();
    },
    tick: (dt: number, now: number) => {
      if (t >= 0) t += Math.min(dt, 0.1);
      if (t > 2.6) t = -1;
      // down fast, held a beat, then a springy return that overshoots a hair
      const down = t < 0 ? 0 : t < 0.07 ? t / 0.07 : t < 0.24 ? 1 : Math.exp(-(t - 0.24) * 9) * Math.cos((t - 0.24) * 22);
      const lit = t < 0 ? 0 : t < 0.07 ? t / 0.07 : t < 0.7 ? 1 : 1 - (t - 0.7) / 1.9;
      if (dome) dome.position.y = rest - down * TRAVEL * unit;
      mat?.emissive.setScalar(0.12 + 0.08 * Math.sin(now * 2.2) + lit * 1.5);
      halo.material.opacity = lit * 0.75;
      rings.forEach((r, i) => {
        const k = t < 0 ? -1 : (t - 0.07 - i * 0.16) / 0.75;
        r.visible = k > 0 && k < 1;
        if (!r.visible) return;
        r.scale.setScalar(0.6 + (1 - (1 - k) ** 2) * 1.9);
        r.material.opacity = (1 - k) * (i ? 0.45 : 0.85);
      });
    },
  };
}
