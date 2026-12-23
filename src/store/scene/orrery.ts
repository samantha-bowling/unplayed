import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../engine/textures';
import { seeded } from '../lib/picker';
import type { StoreItem } from '../data/inventory';
import type { Toy } from './backlogToys';

/**
 * The orrery in the middle of the Rotunda: a brass machine with the library going round it. One engraved brass
 * hoop per stretch of years, oldest at the core. The games played most ride the hoop as planets, spaced so they
 * never touch; every other game is a gem in a flat belt around that hoop, like a ringed planet's. Twelve games or
 * twelve thousand, each hoop keeps to its own shell, so nothing piles up and nothing collides.
 */

/** Where one game sits on its hoop: how far out, how far round, how far off the hoop's plane, and how big. */
export interface OrbSpot {
  item: StoreItem;
  r: number;
  a: number;
  z: number;
  size: number;
  planet: boolean;
}

const hoursOf = (i: StoreItem) => i.playtimeMinutes / 60;
const planetSize = (i: StoreItem, most: number) => (i.played ? 0.07 + Math.min(1, Math.sqrt(hoursOf(i)) * 0.09) * (most - 0.07) : 0.065);
/** Clear air between two planets on a hoop. */
const AIR = 0.1;

/**
 * Seat a hoop's games. `R` is the hoop, `half` how far its shell reaches either side of it. A short list all goes
 * on the hoop; past what fits, the least played move out to the belts, which get finer as they get fuller.
 */
export function seatRing(items: StoreItem[], R: number, half: number, seed = 1): OrbSpot[] {
  const rnd = seeded(seed);
  const most = Math.min(0.24, half * 0.95);
  const byHours = [...items].sort((a, b) => Number(b.played) - Number(a.played) || b.playtimeMinutes - a.playtimeMinutes || a.title.localeCompare(b.title));
  // a crowded hoop keeps well over half its length clear, so the brass reads and so do its biggest planets
  const seatsFor = (room: number) => {
    let used = 0;
    let n = 0;
    while (n < byHours.length) {
      used += planetSize(byHours[n], most) * 2 + AIR;
      if (used > room) break;
      n++;
    }
    return n;
  };
  const C = Math.PI * 2 * R;
  const n = seatsFor(C) === byHours.length ? byHours.length : seatsFor(C * 0.42);
  // big ones apart from each other: deal them round rather than in order of size
  const dealt: StoreItem[] = [];
  const planets = byHours.slice(0, n);
  for (let lo = 0, hi = planets.length - 1; lo <= hi; lo++, hi--) {
    dealt.push(planets[lo]);
    if (hi !== lo) dealt.push(planets[hi]);
  }
  const total = dealt.reduce((s, i) => s + planetSize(i, most) * 2, 0);
  const air = dealt.length ? (C - total) / dealt.length : 0;
  let at = 0;
  const out: OrbSpot[] = dealt.map((item) => {
    const size = planetSize(item, most);
    at += size + air / 2;
    const a = at / R;
    at += size + air / 2;
    return { item, r: R, a, z: 0, size, planet: true };
  });
  const rest = byHours.slice(n);
  if (!rest.length) return out;
  // the belts: two flat bands, inside the hoop and outside it, clear of the hoop itself
  const clear = 0.085;
  const wide = half - clear;
  const layers = rest.length > 900 ? 3 : rest.length > 350 ? 2 : 1;
  // the pitch that fits them all: area of both bands over how many there are, a little generous
  let pitch = Math.min(0.15, Math.sqrt((2 * C * wide * layers) / rest.length) * 1.02);
  let lanes: Array<{ r: number; z: number; n: number }> = [];
  for (let tries = 0; tries < 40; tries++) {
    lanes = [];
    const per = Math.max(1, Math.floor(wide / pitch));
    for (let s = -1; s <= 1; s += 2)
      for (let k = 0; k < per; k++)
        for (let l = 0; l < layers; l++) {
          const r = R + s * (clear + (k + 0.5) * (wide / per));
          lanes.push({ r, z: (l - (layers - 1) / 2) * Math.min(pitch, 0.045), n: Math.floor((Math.PI * 2 * r) / pitch) });
        }
    if (lanes.reduce((s, l) => s + l.n, 0) >= rest.length) break;
    pitch *= 0.95;
  }
  const seats = lanes.reduce((s, l) => s + l.n, 0);
  const size = Math.min(0.05, pitch * 0.4);
  // every lane as full as the others
  let given = 0;
  let cum = 0;
  // shuffled, so each belt is a mix of colors and not one long smear of each
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [rest[i], rest[j]] = [rest[j], rest[i]];
  }
  lanes.forEach((l) => {
    cum += l.n;
    const upto = Math.round((cum / seats) * rest.length);
    const m = upto - given;
    const off = rnd() * Math.PI * 2;
    for (let k = 0; k < m; k++) out.push({ item: rest[given + k], r: l.r, a: off + (k / m) * Math.PI * 2, z: l.z, size: size * (0.8 + rnd() * 0.2), planet: false });
    given = upto;
  });
  return out;
}

export interface Orrery {
  group: THREE.Group;
  toys: Toy[];
  update(t: number): void;
  dispose(): void;
}

export interface OrreryOptions {
  items: StoreItem[];
  /** The stretches of years, newest first (one hoop each). */
  buckets: Array<{ label: string; items: StoreItem[] }>;
  colorOf(item: StoreItem): number;
  gold: THREE.Material;
}

const R0 = 1.28;
const R1 = 3.62;

/** A gear lying flat: teeth, a rim, spokes. */
function gearGeo(r: number, teeth: number, h: number) {
  const s = new THREE.Shape();
  for (let i = 0; i < teeth; i++) {
    const at = (k: number, rr: number) => {
      const a = ((i + k) / teeth) * Math.PI * 2;
      return [Math.cos(a) * rr, Math.sin(a) * rr] as const;
    };
    if (i) s.lineTo(...at(0, r * 0.88));
    else s.moveTo(...at(0, r * 0.88));
    s.lineTo(...at(0.18, r));
    s.lineTo(...at(0.42, r));
    s.lineTo(...at(0.6, r * 0.88));
  }
  for (let i = 0; i < 5; i++) {
    const hole = new THREE.Path();
    const a0 = ((i + 0.12) / 5) * Math.PI * 2;
    const a1 = ((i + 0.88) / 5) * Math.PI * 2;
    hole.absarc(0, 0, r * 0.72, a0, a1, false);
    hole.absarc(0, 0, r * 0.3, a1 - 0.1, a0 + 0.1, true);
    s.holes.push(hole);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 6 });
  g.translate(0, 0, -h / 2);
  g.rotateX(Math.PI / 2);
  return g;
}

export function buildOrrery(o: OrreryOptions): Orrery {
  const group = new THREE.Group();
  const toys: Toy[] = [];
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const texs: THREE.Texture[] = [];
  const insts: THREE.InstancedMesh[] = [];
  const keep = <T extends THREE.BufferGeometry>(g: T) => (geos.push(g), g);
  const keepM = <T extends THREE.Material>(m: T) => (mats.push(m), m);
  const brass = (list: THREE.BufferGeometry[], parent: THREE.Object3D) => {
    const flat = list.map((g) => {
      const f = g.index ? g.toNonIndexed() : g;
      if (f !== g) g.dispose();
      return f;
    });
    const m = new THREE.Mesh(keep(mergeGeometries(flat)!), o.gold);
    flat.forEach((f) => f.dispose());
    parent.add(m);
    return m;
  };

  // ---- the sun: a boiling surface in a brass cage
  const sunTex = canvasTexture(96, 48, (g, w, h) => {
    const rnd = seeded(31);
    px(g, '#ffe08a', 0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const c = ['#fff3c4', '#ffe9a0', '#ffd052', '#ffb63c', '#fffbe8'][Math.floor(rnd() * 5)];
      const x = Math.floor(rnd() * w);
      const y = Math.floor(rnd() * h);
      const l = 2 + Math.floor(rnd() * 7);
      px(g, c, x, y, l, 1 + Math.floor(rnd() * 2));
      if (x + l > w) px(g, c, 0, y, x + l - w, 1);
    }
  });
  sunTex.wrapS = THREE.RepeatWrapping;
  texs.push(sunTex);
  const sun = new THREE.Mesh(keep(new THREE.SphereGeometry(0.52, 24, 16)), keepM(new THREE.MeshBasicMaterial({ map: sunTex, fog: false })));
  group.add(sun);
  const corona = new THREE.Mesh(keep(new THREE.SphereGeometry(0.86, 20, 14)), keepM(new THREE.MeshBasicMaterial({ color: 0xffb84a, transparent: true, opacity: 0.3, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  group.add(corona);
  const cage = new THREE.Group();
  group.add(cage);
  {
    const list: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const g = new THREE.TorusGeometry(0.7, 0.014, 5, 40);
      g.rotateY((i / 4) * Math.PI);
      list.push(g);
    }
    const eq = new THREE.TorusGeometry(0.7, 0.026, 6, 48);
    eq.rotateX(Math.PI / 2);
    list.push(eq);
    [-1, 1].forEach((s) => {
      const c = new THREE.CylinderGeometry(s > 0 ? 0.06 : 0.13, s > 0 ? 0.13 : 0.06, 0.12, 14);
      c.translate(0, s * 0.72, 0);
      list.push(c);
    });
    brass(list, cage);
  }

  // ---- the spindle: a turned shaft, its collars, and the gears that drive it all
  {
    const list: THREE.BufferGeometry[] = [];
    const turned = (s: number) =>
      new THREE.LatheGeometry(
        [
          [0.034, 0.72], [0.034, 1.0], [0.075, 1.03], [0.085, 1.09], [0.05, 1.14], [0.034, 1.2], [0.034, 3.72], [0.07, 3.76], [0.11, 3.84], [0.07, 3.92], [0.04, 3.98],
          [0.04, 4.18], [0.1, 4.24], [0.155, 4.36], [0.165, 4.46], [0.14, 4.57], [0.07, 4.66], [0.03, 4.72], [0.012, 4.94], [0, 4.96],
        ].map(([r, y]) => new THREE.Vector2(r, y * s)),
        14,
      );
    // (the lower half is turned the other way up: wound to face out)
    list.push(turned(1));
    const low = turned(1);
    low.rotateX(Math.PI);
    list.push(low);
    brass(list, group);
  }
  const gears: Array<{ m: THREE.Object3D; speed: number }> = [];
  [
    [0, -4.06, 0, 0.42, 26, 0.16],
    [0.56, -4.06, 0, 0.18, 11, -0.378],
    [0, 4.08, 0, 0.3, 18, -0.2],
  ].forEach(([x, y, z, r, n, speed]) => {
    const m = new THREE.Mesh(keep(gearGeo(r, n, 0.05)), o.gold);
    m.position.set(x, y, z);
    group.add(m);
    gears.push({ m, speed });
  });
  // the little gear's own bracket
  {
    const arm = new THREE.BoxGeometry(0.62, 0.03, 0.06);
    arm.translate(0.29, -4.14, 0);
    const pin = new THREE.CylinderGeometry(0.03, 0.03, 0.16, 8);
    pin.translate(0.56, -4.08, 0);
    brass([arm, pin], group);
  }

  // ---- which hoop a game rides: its own stretch of years, or the nearest one
  const ranges = o.buckets.map((b) => {
    let lo = Infinity;
    let hi = -Infinity;
    b.items.forEach((i) => {
      const y = Number(i.releaseDate?.slice(0, 4));
      if (y > 0) {
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    });
    return hi > 0 ? [lo, hi] : [0, 0];
  });
  const NB = Math.max(1, o.buckets.length);
  const ringItems: StoreItem[][] = Array.from({ length: NB }, () => []);
  o.items.forEach((item) => {
    const y = Number(item.releaseDate?.slice(0, 4));
    let best = NB - 1; // undated: with the oldest
    if (y > 0) {
      let bd = Infinity;
      ranges.forEach(([a, b], i) => {
        const d = y < a ? a - y : y > b ? y - b : 0;
        if (d < bd) {
          bd = d;
          best = i;
        }
      });
    }
    ringItems[best].push(item);
  });

  const planetGeo = keep(new THREE.SphereGeometry(1, 18, 12));
  const gemGeo = keep(new THREE.OctahedronGeometry(1));
  // unlit color would flatten them and lamps would wash them out: a picture of how a polished stone catches the
  // light, tinted per game (white hot spot up top, a warm rim from the sun underneath)
  const stone = (sealed: boolean) =>
    canvasTexture(64, 64, (g, w, h) => {
      const l = g.createLinearGradient(0, 0, 0, h);
      l.addColorStop(0, sealed ? '#ffffff' : '#f4f4f4');
      l.addColorStop(0.5, sealed ? '#dfe2ec' : '#dedede');
      l.addColorStop(1, sealed ? '#8c90a8' : '#74707c');
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
      const spot = g.createRadialGradient(22, 18, 0, 22, 18, sealed ? 11 : 13);
      spot.addColorStop(0, '#ffffff');
      spot.addColorStop(0.5, 'rgba(255,255,255,.75)');
      spot.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = spot;
      g.fillRect(0, 0, w, h);
    });
  const litTex = stone(false);
  const glassTex = stone(true);
  texs.push(litTex, glassTex);
  const litM = keepM(new THREE.MeshMatcapMaterial({ matcap: litTex, fog: false }));
  const glassM = keepM(new THREE.MeshMatcapMaterial({ matcap: glassTex, fog: false, transparent: true, opacity: 0.82 }));
  const gemM = keepM(new THREE.MeshMatcapMaterial({ matcap: litTex, fog: false, flatShading: true }));

  const rings: Array<{ spin: THREE.Group; pivot: THREE.Group; lean: number; speed: number }> = [];
  const gap = NB > 1 ? (R1 - R0) / (NB - 1) : 0.9;
  const half = Math.min(0.42, gap / 2 - 0.03);
  const M = new THREE.Matrix4();
  const Q = new THREE.Quaternion();
  const E = new THREE.Euler();
  const P = new THREE.Vector3();
  const S = new THREE.Vector3();
  const col = new THREE.Color();
  const PALE = new THREE.Color(0xe8e2ec);
  for (let bi = 0; bi < NB; bi++) {
    // oldest at the core, newest on the outside
    const ri = NB - 1 - bi;
    const R = NB > 1 ? R0 + ri * gap : 2.4;
    const pivot = new THREE.Group();
    // each leans a little further round than the last: a nest you can see down through, not a ball of hoops
    const lean = ri * 2.4;
    pivot.rotation.set(Math.PI / 2 + 0.2 + ((ri * 0.37) % 0.5), lean, 0, 'YXZ');
    group.add(pivot);
    const spin = new THREE.Group();
    pivot.add(spin);

    // the hoop: a flat band with a bead along each edge, tick marks cut round it, and a pin at each side where it
    // hangs in a finer outer hoop
    const list: THREE.BufferGeometry[] = [];
    const band = new THREE.LatheGeometry(
      [[R - 0.045, -0.018], [R + 0.045, -0.018], [R + 0.045, 0.018], [R - 0.045, 0.018], [R - 0.045, -0.018]].map(([a, b]) => new THREE.Vector2(a, b)),
      112,
    );
    band.rotateX(Math.PI / 2);
    list.push(band);
    [-1, 1].forEach((s) => {
      const bead = new THREE.TorusGeometry(R + s * 0.048, 0.018, 5, 112);
      list.push(bead);
    });
    const ticks = Math.round(R * 14) * 2;
    for (let i = 0; i < ticks; i++) {
      const tick = new THREE.BoxGeometry(i % 6 ? 0.036 : 0.08, 0.01, 0.052);
      tick.translate(R, 0, 0);
      tick.rotateZ((i / ticks) * Math.PI * 2);
      list.push(tick);
    }
    brass(list, spin);

    const spots = seatRing(ringItems[bi], R, half, 7 + ri);
    // one draw per kind of stone however many there are; a click asks which one it was
    const cast = (list: OrbSpot[], geo: THREE.BufferGeometry, mat: THREE.Material, tint: (i: StoreItem) => THREE.Color) => {
      if (!list.length) return;
      const m = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((s, i) => {
        P.set(Math.cos(s.a) * s.r, Math.sin(s.a) * s.r, s.z);
        E.set(s.planet ? 0 : (i * 1.7) % 3, s.planet ? 0 : (i * 2.3) % 3, s.a);
        m.setMatrixAt(i, M.compose(P, Q.setFromEuler(E), S.setScalar(s.size)));
        m.setColorAt(i, tint(s.item));
      });
      m.computeBoundingSphere();
      spin.add(m);
      insts.push(m);
      toys.push({
        obj: m,
        hit: { kind: 'item', item: list[0].item },
        hitAt: (h) => (h.instanceId === undefined ? null : { kind: 'item', item: list[h.instanceId].item }),
      });
    };
    const full = (i: StoreItem) => col.set(o.colorOf(i)).lerp(PALE, 0.08);
    const pale = (i: StoreItem) => col.set(o.colorOf(i)).lerp(PALE, 0.42);
    cast(spots.filter((s) => s.planet && s.item.played), planetGeo, litM, full);
    cast(spots.filter((s) => s.planet && !s.item.played), planetGeo, glassM, pale);
    cast(spots.filter((s) => !s.planet), gemGeo, gemM, (i) => (i.played ? full(i) : pale(i)));
    // the hoop's most-played game is a ringed planet
    const star = spots.reduce<OrbSpot | null>((b, s) => (s.item.played && s.planet && (!b || s.item.playtimeMinutes > b.item.playtimeMinutes) ? s : b), null);
    if (star) {
      const halo = new THREE.TorusGeometry(star.size * 1.55, 0.02, 5, 32);
      halo.scale(1, 1, 0.45);
      halo.rotateX(1.1);
      halo.rotateZ(star.a);
      halo.translate(Math.cos(star.a) * star.r, Math.sin(star.a) * star.r, 0);
      brass([halo], spin);
    }
    rings.push({ spin, pivot, lean, speed: (ri % 2 ? -1 : 1) * (0.05 + ri * 0.006) });
  }

  return {
    group,
    toys,
    update(t) {
      rings.forEach((r, i) => {
        r.spin.rotation.z = t * r.speed;
        r.pivot.rotation.y = r.lean + t * 0.012 * (i % 2 ? 1 : -1);
      });
      gears.forEach((g) => (g.m.rotation.y = t * g.speed));
      sun.rotation.y = t * 0.05;
      cage.rotation.y = -t * 0.08;
      corona.scale.setScalar(1 + Math.sin(t * 0.6) * 0.06);
    },
    dispose() {
      insts.forEach((m) => m.dispose());
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      texs.forEach((x) => x.dispose());
    },
  };
}
