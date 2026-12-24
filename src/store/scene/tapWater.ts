import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';

/**
 * Water out of a tap: a stream with the light running down it, a splash where it lands, and a sink that slowly fills
 * and then drains once it's off. Everything's in the sink model's own space.
 */
export interface TapSpec {
  /** The end of the spout. */
  spout: [number, number, number];
  /** The bottom of the basin under it. */
  floor: number;
  /** The water that collects: its middle, half its width and depth, how far up it comes, and how square it is (0 round, 1 square). */
  pool: { x: number; z: number; rx: number; rz: number; rise: number; square: number };
}

const FILL = 9;
const DRAIN = 3.2;
/** How full the sink is (0 to 1) after `dt` more seconds, with the tap on or off. */
export const fillStep = (level: number, on: boolean, dt: number) => Math.max(0, Math.min(1, level + (on ? dt / FILL : -dt / DRAIN)));

const DROPS = 9;

export function tapWater(spec: TapSpec, reduce: boolean) {
  const [sx, sy, sz] = spec.spout;
  const { pool } = spec;
  const group = new THREE.Group();
  group.visible = false;
  const add = <T extends THREE.Object3D>(o: T) => {
    o.raycast = () => undefined; // the click is for the tap
    group.add(o);
    return o;
  };

  // long streaks that scroll down the stream
  const streaks = canvasTexture(16, 64, (g, w, h) => {
    px(g, '#b9d9e0', 0, 0, w, h);
    for (let i = 0; i < 26; i++) px(g, ['#e9fbff', '#7fbdd2', '#ffffff'][i % 3], (i * 7) % w, (i * 23) % h, 1 + (i % 2), 8 + ((i * 5) % 14));
  });
  streaks.wrapS = streaks.wrapT = THREE.RepeatWrapping;
  const waterM = new THREE.MeshLambertMaterial({ map: streaks, emissive: 0x2b4a55, transparent: true, opacity: 0.82, depthWrite: false });
  // it leaves the spout as wide as the spout and pulls in as it falls
  const stream = add(new THREE.Mesh(new THREE.CylinderGeometry(0.0095, 0.0065, 1, 9, 1, true), waterM));

  // the pool: light wobbling on it, brighter round the edge
  const caustics = canvasTexture(64, 64, (g, w, h) => {
    px(g, '#86b0b8', 0, 0, w, h);
    g.lineWidth = 1.5;
    for (let i = 0; i < 9; i++) {
      g.strokeStyle = i % 3 ? 'rgba(214,238,242,.3)' : 'rgba(255,255,255,.5)';
      g.beginPath();
      // whole waves across the tile, so it repeats without a seam
      for (let x = 0; x <= w; x += 4) g[x ? 'lineTo' : 'moveTo'](x, (i + 0.5) * (h / 9) + Math.sin((x / w) * Math.PI * 2 * (1 + (i % 2)) + i * 2) * 4);
      g.stroke();
    }
  });
  caustics.wrapS = caustics.wrapT = THREE.RepeatWrapping;
  const shape = new THREE.Shape();
  for (let i = 0; i <= 32; i++) {
    const a = (i / 32) * Math.PI * 2;
    // between a circle and a square with its corners taken off
    const p = 1 - 0.65 * pool.square;
    const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** p;
    const y = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** p;
    shape[i ? 'lineTo' : 'moveTo'](x, y);
  }
  const poolM = new THREE.MeshLambertMaterial({ map: caustics, emissive: 0x16323a, transparent: true, opacity: 0.5, depthWrite: false });
  const surface = add(new THREE.Mesh(new THREE.ShapeGeometry(shape), poolM));
  surface.rotation.x = -Math.PI / 2;
  surface.renderOrder = 1;

  const foamM = new THREE.MeshBasicMaterial({ color: 0xf2fcff, transparent: true, opacity: 0.7, depthWrite: false });
  const foam = add(new THREE.Mesh(new THREE.CircleGeometry(0.02, 12), foamM));
  foam.rotation.x = -Math.PI / 2;
  foam.renderOrder = 3;
  const rings = [0, 0.5].map((phase) => {
    const m = add(new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 24), new THREE.MeshBasicMaterial({ color: 0xeafaff, transparent: true, depthWrite: false })));
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 2;
    return { m, phase };
  });
  const dropGeo = new THREE.SphereGeometry(0.0035, 5, 4);
  const dropM = new THREE.MeshBasicMaterial({ color: 0xdff6fc });
  const drops = Array.from({ length: DROPS }, () => add(new THREE.Mesh(dropGeo, dropM)));

  let on = false;
  let t = 0;
  let level = 0;
  let head = 0; // how far down the front of the water has got, then (once it's off) how far down its tail has
  let tail = 0;
  return {
    group,
    turn(next: boolean) {
      on = next;
      if (on) head = tail = 0;
    },
    /** Returns false once it's off and the sink is empty. */
    step(dt: number) {
      t += dt;
      level = fillStep(level, on, dt);
      group.visible = true;
      const top = spec.floor + level * pool.rise;
      const fall = reduce ? 40 : 3.2;
      head = Math.min(1, head + dt * fall);
      if (!on) tail = Math.min(1, tail + dt * fall);
      const from = sy + (top - sy) * tail;
      const to = sy + (top - sy) * head;
      stream.visible = from - to > 0.004;
      stream.position.set(sx, (from + to) / 2, sz);
      const wob = reduce ? 0 : Math.sin(t * 41) * 0.07 + Math.sin(t * 27) * 0.05;
      stream.scale.set(1 + wob, Math.max(0.001, from - to), 1 - wob);
      if (!reduce) streaks.offset.y = (t * 2.6) % 1;

      surface.visible = level > 0.01;
      surface.position.set(pool.x, top, pool.z);
      const spread = 0.45 + 0.55 * Math.sqrt(level);
      surface.scale.set(pool.rx * spread, pool.rz * spread, 1);
      if (!reduce) caustics.offset.set(Math.sin(t * 0.9) * 0.12, t * 0.09);

      const hits = head >= 1 && tail < 1;
      foam.visible = hits;
      foam.position.set(sx, top + 0.003, sz);
      foam.scale.setScalar(reduce ? 1 : 1 + Math.sin(t * 33) * 0.16);
      rings.forEach(({ m, phase }) => {
        const u = reduce ? 0.4 + phase * 0.6 : (t * 1.5 + phase) % 1;
        m.visible = hits;
        m.position.set(sx, top + 0.002, sz);
        m.scale.setScalar(0.02 + u * 0.065);
        (m.material as THREE.MeshBasicMaterial).opacity = 0.75 * (1 - u);
      });
      drops.forEach((d, i) => {
        const u = (t * 2.7 + i / DROPS) % 1;
        const a = i * 2.4 + Math.floor(t * 2.7 + i / DROPS) * 1.3;
        const r = u * (0.03 + (i % 3) * 0.011);
        d.visible = hits && !reduce;
        d.position.set(sx + Math.cos(a) * r, top + 0.004 + 4 * u * (1 - u) * (0.022 + (i % 4) * 0.007), sz + Math.sin(a) * r);
      });
      const more = on || level > 0 || tail < 1;
      group.visible = more;
      return more;
    },
  };
}
