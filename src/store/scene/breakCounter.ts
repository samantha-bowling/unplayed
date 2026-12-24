import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { sfx } from '../engine/sfx';
import { playClip } from '../engine/placeSound';
import { partsKit } from './backOfHouse';
import { cutModel } from './cutModel';
import { fridgeStock, type Bottle } from './fridgeStock';
import type { Step } from './hallEggs';

/**
 * What the break room's appliances do when you click them: the toaster toasts two of your sealed games, the coffee
 * maker overflows (and has to be wiped up), and the fridge opens on Bob's filing. Sam's models stay as they are;
 * these are the moving parts, in each model's own space. hall.ts puts them in and says the lines.
 */

const ease = (k: number) => k * k * (3 - 2 * k);
const clamp = (k: number) => Math.max(0, Math.min(1, k));
/** For things that are only light or steam: a click goes through to what's behind. */
const untouchable = <T extends THREE.Object3D>(o: T) => {
  o.raycast = () => undefined;
  return o;
};

/** A soft round blot: steam, or a glow. */
const blot = (color: string) =>
  canvasTexture(32, 32, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const r = g.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2);
    r.addColorStop(0, color);
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, w, h);
  });

/** Wisps of steam that climb from the group's origin and thin out. `set(k)` is how much there is, 0 to 1. */
function steam(n = 4) {
  const group = new THREE.Group();
  group.visible = false;
  const tex = blot('rgba(255,255,255,.8)');
  const wisps = Array.from({ length: n }, () => {
    const m = untouchable(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthWrite: false })));
    group.add(m);
    return m;
  });
  let t = 0;
  return {
    group,
    set(k: number, dt: number) {
      t += dt;
      group.visible = k > 0.01;
      wisps.forEach((m, i) => {
        const u = (t * 0.55 + i / n) % 1;
        m.position.set(Math.sin(u * 5 + i * 2) * 0.018, u * 0.26, 0.01 * i);
        m.scale.setScalar(0.05 + u * 0.1);
        (m.material as THREE.MeshBasicMaterial).opacity = k * 0.5 * Math.sin(Math.PI * u);
      });
    },
  };
}

// ---- the toaster

/** Its two slots, in the model's space: where each is across the toaster, how far down they go, and the top. */
const SLOT = { x: [-0.047, 0.047], z: -0.01, floor: 0.04, top: 0.2 };
const TOAST = { w: 0.084, h: 0.126, d: 0.018 };
const HEAT = 1.7;
const REST = 0.15;
const LAND = 0.75;
/** How high a slice's bottom edge is, `t` seconds after the pop: up out of the slot, and back to standing half out. */
export const toastAt = (t: number) => {
  if (t <= 0) return SLOT.floor;
  const k = clamp(t / LAND);
  return SLOT.floor + (REST - SLOT.floor) * k + 0.27 * 4 * k * (1 - k);
};

export function toaster() {
  const group = new THREE.Group();
  const crust = new THREE.MeshLambertMaterial({ color: 0x9a622c });
  const browned = canvasTexture(40, 60, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) {
      g.strokeStyle = `rgba(74,38,12,${0.75 - i * 0.12})`;
      g.lineWidth = 1;
      g.strokeRect(i + 0.5, i + 0.5, w - 1 - i * 2, h - 1 - i * 2);
    }
    // the wires leave their marks
    for (let y = 12; y < h; y += 12) px(g, 'rgba(74,38,12,.3)', 5, y, w - 10, 1);
  });
  // the covers face the way the toaster does in the room (-x here)
  const faceGeo = new THREE.PlaneGeometry(TOAST.w, TOAST.h);
  const slices = SLOT.x.map((x) => {
    const s = new THREE.Group();
    s.position.set(x, SLOT.floor, SLOT.z);
    const bread = new THREE.Mesh(new THREE.BoxGeometry(TOAST.d, TOAST.h, TOAST.w), crust);
    bread.position.y = TOAST.h / 2;
    const cover = new THREE.Mesh(faceGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }));
    const burn = untouchable(new THREE.Mesh(faceGeo, new THREE.MeshBasicMaterial({ map: browned, transparent: true, depthWrite: false })));
    [cover, burn].forEach((m, i) => {
      m.position.set(-TOAST.d / 2 - 0.001 - i * 0.001, TOAST.h / 2, 0);
      m.rotation.y = -Math.PI / 2;
    });
    s.add(bread, cover, burn);
    return { group: s, cover };
  });
  const glowM = new THREE.MeshBasicMaterial({ color: 0xff6a1a, transparent: true, opacity: 0, depthWrite: false });
  const glows = SLOT.x.map((x) => {
    const m = untouchable(new THREE.Mesh(new THREE.PlaneGeometry(0.042, 0.092), glowM));
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, SLOT.top - 0.012, SLOT.z);
    m.visible = false;
    group.add(m);
    return m;
  });
  const wisps = steam();
  wisps.group.position.set(0, SLOT.top, SLOT.z);
  wisps.group.rotation.y = -Math.PI / 2;
  group.add(wisps.group);

  return {
    group,
    slices: slices.map((s) => s.group),
    /** Toast these covers. `popped` runs as they come up. */
    play(covers: THREE.Texture[], reduce: boolean, popped: () => void): Step {
      slices.forEach((s) => group.remove(s.group)); // whatever was left in it
      let t = 0;
      let tick = 0;
      let up = false;
      sfx.clunk();
      return (dt) => {
        t += dt;
        const hot = t < HEAT ? clamp(t / 0.6) : clamp(1 - (t - HEAT) / 0.8);
        glows.forEach((m) => (m.visible = hot > 0));
        glowM.opacity = hot * (reduce ? 0.8 : 0.8 + Math.sin(t * 23) * 0.06);
        if (t < HEAT) {
          if (t > 0.5 + tick * 0.3) {
            tick++;
            sfx.tick(0.8);
          }
          return true;
        }
        if (!up) {
          up = true;
          playClip('toaster');
          covers.slice(0, 2).forEach((map, i) => {
            const m = slices[i].cover.material as THREE.MeshLambertMaterial;
            m.map = map;
            m.needsUpdate = true;
            group.add(slices[i].group);
          });
          popped();
        }
        const p = t - HEAT;
        slices.forEach((s, i) => {
          const k = reduce ? 1 : clamp((p - i * 0.07) / LAND);
          s.group.position.y = toastAt(k * LAND);
          // a turn in the air, and it lands leaning a little
          s.group.rotation.y = reduce ? 0 : ease(k) * Math.PI * 2;
          s.group.rotation.x = (i ? -0.07 : 0.05) * k;
        });
        wisps.set(clamp(p / 0.4) * clamp((4 - p) / 1.5), dt);
        return p < 4;
      };
    },
  };
}

// ---- the coffee maker

/** Down the front of the pot, over the hot plate and the controls, onto the counter: [y, z] in the model's space. */
const SPILL: Array<[number, number]> = [
  [0.182, 0.069],
  [0.165, 0.074],
  [0.15, 0.079],
  [0.1, 0.08],
  [0.068, 0.079],
  [0.056, 0.092],
  [0.05, 0.101],
  [0.036, 0.122],
  [0.026, 0.131],
  [0.014, 0.131],
  [0.013, 0.15],
];
const POT = { x: -0.014, r: 0.074 };
/** The front edge of the counter from the coffee maker, and how far down the floor is. */
export type Counter = { edge: number; floor: number };

export function coffeeMaker(at: Counter) {
  const group = new THREE.Group();
  const coffee = new THREE.MeshLambertMaterial({ color: 0x4b2a12, emissive: 0x160a03, side: THREE.DoubleSide });
  // runs down the glass: ribbons that get longer
  const runs = [-0.036, -0.008, 0.03].map((dx, n) => {
    const w = [0.007, 0.011, 0.006][n];
    const back = POT.r - Math.sqrt(POT.r ** 2 - dx ** 2); // the pot curves away to the sides
    const pts: number[] = [];
    const idx: number[] = [];
    SPILL.forEach(([y, z], i) => {
      const zz = z - (y > 0.06 ? back : 0) + 0.002;
      const sway = Math.sin(i * 1.9 + n * 2) * 0.003;
      pts.push(POT.x + dx + sway - w / 2, y, zz, POT.x + dx + sway + w / 2, y, zz);
      if (i) idx.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2 - 1, i * 2, i * 2 + 1);
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const m = untouchable(new THREE.Mesh(geo, coffee));
    m.visible = false;
    group.add(m);
    return m;
  });
  const puddleGeo = (seed: number) => {
    const s = new THREE.Shape();
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      const r = 1 + Math.sin(a * 3 + seed) * 0.09 + Math.sin(a * 5 + seed * 2) * 0.05;
      s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
    }
    return new THREE.ShapeGeometry(s);
  };
  // (a click on the puddle is a click on the coffee maker: that's how it gets wiped up)
  const pool = (seed: number, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(puddleGeo(seed), coffee);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, y, z);
    m.visible = false;
    m.scale.set(0, 0, 1); // nothing to click till it spills
    group.add(m);
    return (k: number, rx: number, rz: number) => {
      m.visible = k > 0.01;
      m.scale.set(rx * k, rz * k, 1);
    };
  };
  const midZ = (0.125 + at.edge) / 2;
  const onCounter = pool(1, POT.x, 0.012, midZ);
  const onFloor = pool(4, POT.x + 0.03, -at.floor + 0.004, at.edge + 0.03);
  const drop = untouchable(new THREE.Mesh(new THREE.SphereGeometry(0.008, 6, 5), coffee));
  drop.scale.y = 1.6;
  drop.visible = false;
  group.add(drop);
  const lampM = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0, depthWrite: false });
  const lamp = untouchable(new THREE.Mesh(new THREE.PlaneGeometry(0.02, 0.018), lampM));
  lamp.position.set(-0.054, 0.034, 0.126);
  lamp.rotation.x = -0.5;
  group.add(lamp);
  const wisps = steam();
  wisps.group.position.set(POT.x, 0.17, 0.085);
  group.add(wisps.group);
  const towel = untouchable(new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.012, 0.09), new THREE.MeshLambertMaterial({ color: 0xf6f3ea })));
  towel.visible = false;
  group.add(towel);

  const pour = (k: number) => {
    runs.forEach((m, n) => {
      const far = clamp(k * 1.25 - n * 0.12);
      m.visible = far > 0;
      m.geometry.setDrawRange(0, Math.ceil(far * (SPILL.length - 1)) * 6);
    });
  };
  const puddle = (k: number) => onCounter(k, 0.15, (at.edge - 0.125) / 2.2);

  return {
    group,
    /** Too much coffee. `over` runs when it reaches the counter. */
    brew(reduce: boolean, over: () => void): Step {
      let t = 0;
      let spilt = false;
      let gurgles = 0;
      playClip('knob');
      return (dt) => {
        t += dt;
        lampM.opacity = t < 7 ? 1 : 0;
        if (t > 0.5 + gurgles * 1.6 && t < 5) {
          gurgles++;
          sfx.bubbles();
        }
        wisps.set(clamp((t - 0.4) / 0.8) * clamp((7.5 - t) / 1.5), dt);
        pour(clamp((t - 1.4) / 1.4));
        puddle(ease(clamp((t - 2.6) / 2.2)));
        if (t > 2.6 && !spilt) {
          spilt = true;
          sfx.pour();
          over();
        }
        // off the edge of the counter, a drop at a time
        const d = t - 4.6;
        drop.visible = !reduce && d > 0 && d < 2.4;
        if (drop.visible) {
          const u = (d % 0.6) / 0.42;
          drop.position.set(POT.x + 0.03, -u * u * at.floor, at.edge + 0.012);
          drop.visible = u < 1;
        }
        onFloor(clamp((d - 0.4) / 2), 0.07, 0.05);
        return t < 7.6;
      };
    },
    wipe(reduce: boolean): Step {
      let t = 0;
      sfx.rustle();
      towel.visible = true;
      return (dt) => {
        t += dt;
        const k = clamp(t / 1.5);
        towel.position.set(POT.x + (reduce ? 0 : Math.sin(k * Math.PI * 5) * 0.09), 0.02, midZ + (reduce ? 0 : Math.cos(k * Math.PI * 2.5) * 0.02));
        towel.rotation.y = reduce ? 0 : Math.sin(k * 14) * 0.2;
        puddle(1 - ease(k));
        onFloor(1 - k, 0.07, 0.05);
        if (k > 0.4) pour(0);
        if (k < 1) return true;
        towel.visible = false;
        return false;
      };
    },
  };
}

// ---- the fridge

/** Where Bob's drawers split the alphabet. Numbers and symbols go in with the first. */
const DRAWERS: Array<[string, string]> = [
  ['A-H', 'H'],
  ['I-P', 'P'],
  ['Q-Z', '\uffff'],
];
export function fileAway(titles: string[]) {
  const counts = DRAWERS.map(() => 0);
  titles.forEach((t) => {
    const c = t.trim().charAt(0).normalize('NFD').charAt(0).toUpperCase();
    counts[DRAWERS.findIndex(([, last]) => c <= last)]++;
  });
  return DRAWERS.map(([label], i) => ({ label, count: counts[i] }));
}

/** The fridge model, as hall.ts sizes it: the gap between its doors, the back of the doors, the hinge side. */
const F = { w: 0.936, seam: 1.211, back: 0.345, hinge: 0.45 };
const IN = { x: 0.4, y0: 0.1, y1: 1.15, z0: -0.3 };
export const FRIDGE_OPEN = 1.25;

export function fridgeInside(files: Array<{ label: string; count: number }>) {
  const inside = new THREE.Group();
  inside.visible = false;
  const door = new THREE.Group();
  door.position.set(F.hinge, 0, F.back);

  // the lining is lit, though nobody has plugged it in
  const depth = F.back - IN.z0;
  const height = IN.y1 - IN.y0;
  const wall = (w: number, h: number, shade: number, x: number, y: number, z: number, rx: number, ry: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: shade }));
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    inside.add(m);
  };
  const midY = (IN.y0 + IN.y1) / 2;
  const midZ = (IN.z0 + F.back) / 2;
  wall(IN.x * 2, height, 0xd3dcd2, 0, midY, IN.z0, 0, 0);
  wall(depth, height, 0xb9c5bd, -IN.x, midY, midZ, 0, Math.PI / 2);
  wall(depth, height, 0xb9c5bd, IN.x, midY, midZ, 0, -Math.PI / 2);
  wall(IN.x * 2, depth, 0xa7b4ac, 0, IN.y0, midZ, -Math.PI / 2, 0);
  wall(IN.x * 2, depth, 0xfff6d8, 0, IN.y1, midZ, Math.PI / 2, 0);

  const k = partsKit();
  const trim = 0xcfcabb;
  // the front of the body, round the opening
  const side = F.w / 2 - 0.012 - IN.x;
  [-1, 1].forEach((s) => k.box(side, F.seam - 0.05, 0.03, trim, s * (IN.x + side / 2), (F.seam + 0.05) / 2, F.back - 0.017));
  k.box(IN.x * 2, F.seam - IN.y1, 0.03, trim, 0, (F.seam + IN.y1) / 2, F.back - 0.017);
  k.box(IN.x * 2, IN.y0 - 0.05, 0.03, trim, 0, (IN.y0 + 0.05) / 2, F.back - 0.017);
  const shelves = [0.8, 0.45, IN.y0];
  shelves.slice(0, 2).forEach((y) => {
    k.box(IN.x * 2, 0.012, depth - 0.1, 0xb7cfd0, 0, y - 0.006, midZ - 0.05);
    k.box(IN.x * 2, 0.02, 0.012, 0x9aa7a6, 0, y - 0.004, F.back - 0.1);
  });
  // a file box on each shelf, as full as its part of the alphabet
  const most = Math.max(1, ...files.map((f) => f.count));
  const paper = [0xe8cf8e, 0xd9b26a, 0xf0dca6, 0xe0a98c, 0xa9c6a0, 0xe8cf8e, 0x9fb8cf];
  const BW = 0.43;
  const BX = -0.165;
  files.forEach((f, i) => {
    const y = shelves[i];
    const front = 0.2;
    k.box(BW, 0.15, 0.012, 0x8d6a45, BX, y + 0.075, front);
    k.box(BW, 0.15, 0.012, 0x7a5a39, BX, y + 0.075, front - 0.36);
    [-1, 1].forEach((s) => k.box(0.012, 0.15, 0.36, 0x7f5e3c, BX + (s * BW) / 2, y + 0.075, front - 0.18));
    const n = f.count ? Math.max(1, Math.round((f.count / most) * 11)) : 0;
    for (let j = 0; j < n; j++) {
      const z = front - 0.03 - j * 0.029;
      const c = paper[(i * 3 + j) % paper.length];
      k.box(BW - 0.04, 0.18, 0.006, c, BX, y + 0.095, z);
      k.box(0.075, 0.026, 0.006, c, BX - 0.15 + ((j * 3 + i) % 5) * 0.075, y + 0.197, z);
    }
    const tag = new THREE.Mesh(
      new THREE.PlaneGeometry(0.3, 0.1),
      new THREE.MeshBasicMaterial({
        map: canvasTexture(90, 30, (g, w, h) => {
          px(g, '#f6f2e4', 0, 0, w, h);
          px(g, '#c2321e', 0, 0, w, 3);
          g.fillStyle = '#1b1c22';
          g.textBaseline = 'middle';
          g.font = 'bold 18px monospace';
          g.fillText(f.label, 5, 18);
          g.textAlign = 'right';
          g.fillStyle = '#1f2a7a';
          g.font = 'bold 13px monospace';
          g.fillText(String(f.count), w - 5, 18, 42);
        }),
      }),
    );
    tag.position.set(BX, y + 0.076, front + 0.008);
    inside.add(tag);
  });
  // the bulb, and the dial that says how cold it would be
  k.put(new THREE.SphereGeometry(0.035, 12, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), 0xffffff, 0.2, IN.y1 - 0.004, 0.02);
  k.box(0.12, 0.03, 0.05, 0xe4e8e0, -0.02, IN.y1 - 0.016, 0.1);
  k.put(new THREE.CylinderGeometry(0.014, 0.016, 0.014, 10), 0x3a6fb0, -0.02, IN.y1 - 0.016, 0.13, Math.PI / 2);
  inside.add(k.done({ emissive: 0x55564e }));

  const stock = fridgeStock();
  const put = (o: THREE.Object3D, x: number, y: number, z: number, ry = 0, parent: THREE.Object3D = inside) => {
    o.position.set(x, y, z);
    o.rotation.y = ry;
    parent.add(o);
    return o;
  };
  put(stock.yogurt(), 0.17, shelves[0], 0.19, -0.2);
  put(stock.leftovers(), 0.165, shelves[2], 0.17, -0.12);
  put(stock.takeout(), 0.17, shelves[2], 0.0, -0.3);
  put(stock.ketchup({ size: 1.55 }), 0.325, shelves[2], 0.15, -0.3); // the family size

  // the door's own back: a panel, and a rail of (yes) ketchup
  const dk = partsKit();
  const cx = -F.hinge;
  dk.box(F.w - 0.05, F.seam - 0.07, 0.012, 0xdfe3da, cx, (F.seam + 0.05) / 2, 0.004);
  const RAILS = [0.3, 0.7];
  RAILS.forEach((y) => {
    dk.box(0.72, 0.012, 0.095, 0xc4d2cf, cx, y, -0.047);
    dk.box(0.72, 0.045, 0.008, 0xb2c2bf, cx, y + 0.028, -0.095);
    [-1, 1].forEach((e) => dk.box(0.01, 0.045, 0.095, 0xb2c2bf, cx + e * 0.36, y + 0.028, -0.047));
  });
  const doorBack = dk.done({ emissive: 0x22231f });
  doorBack.visible = false;
  door.add(doorBack);
  // the ketchup, on the rails, labels to the room. One's standing on its head, one's nearly done, and one isn't ketchup
  const row = (y: number, list: Array<[number, Bottle | 'mustard' | 'potion']>) =>
    list.map(([x, b], i) => put(b === 'mustard' ? stock.mustard() : b === 'potion' ? stock.potion() : stock.ketchup(b), cx + x, y + 0.006, -0.05, Math.PI + ((i * 37) % 7) * 0.09 - 0.27, door));
  const bottles = [
    ...row(RAILS[1], [[-0.29, {}], [-0.19, { size: 1.15 }], [-0.08, { empty: true, upsideDown: true }], [0.03, {}], [0.14, 'potion'], [0.26, { size: 1.2 }]]),
    ...row(RAILS[0], [[-0.28, { size: 1.3 }], [-0.15, {}], [-0.05, {}], [0.06, 'mustard'], [0.17, { empty: true }], [0.28, { size: 1.1 }]]),
  ];
  bottles.forEach((b) => (b.visible = false));

  const spillM = new THREE.MeshBasicMaterial({ map: blot('rgba(255,243,205,.75)'), transparent: true, opacity: 0, depthWrite: false });
  const spill = untouchable(new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), spillM));
  spill.rotation.x = -Math.PI / 2;
  spill.position.set(-0.1, 0.006, F.back + 0.5);
  spill.visible = false;

  let cut = false;
  return {
    parts: [inside, door, spill] as THREE.Object3D[],
    door,
    seam: F.seam,
    bottles,
    /** Room for two of Sam's models on the shelves: [x, y, z] of each spot. */
    spots: { gnome: [0.31, shelves[0], 0.04], cake: [0.235, shelves[1], 0.1] } as Record<'gnome' | 'cake', [number, number, number]>,
    inside,
    /** One bottle gets a squeeze, and the rest of the rail rattles. */
    squeeze(i: number, reduce: boolean): Step {
      let t = 0;
      const lean = bottles.map((b) => b.rotation.z);
      const size = bottles[i].scale.y;
      return (dt) => {
        t = Math.min(0.7, t + dt);
        const k = reduce ? 0 : 1 - t / 0.7;
        bottles.forEach((b, j) => (b.rotation.z = lean[j] + (Math.floor(j / 6) === Math.floor(i / 6) ? Math.sin(t * 34 + j) * 0.07 * k : 0)));
        const s = 1 + Math.sin(Math.min(1, t / 0.35) * Math.PI) * (reduce ? 0.05 : 0.16);
        bottles[i].scale.set(size / s, size * s, size / s);
        return t < 0.7;
      };
    },
    /** The model's in: take its lower door off and hang it on the hinge. `root` is the fridge's own space. */
    fit(model: THREE.Object3D, root: THREE.Object3D) {
      root.updateMatrixWorld(true);
      let mesh: THREE.Mesh | null = null;
      model.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) mesh = o as THREE.Mesh;
      });
      const from = mesh as THREE.Mesh | null;
      if (!from) return;
      const into = root.matrixWorld.clone().invert().multiply(from.matrixWorld);
      const { part, rest } = cutModel(
        from.geometry,
        into,
        [
          { axis: 2, at: F.back, more: true },
          { axis: 1, at: F.seam, more: false },
          { axis: 1, at: 0.05, more: true },
        ],
        [
          { axis: 2, at: IN.z0, more: true },
          { axis: 0, at: -IN.x - 0.02, more: true },
          { axis: 0, at: IN.x + 0.02, more: false },
          { axis: 1, at: IN.y0 - 0.02, more: true },
          { axis: 1, at: IN.y1 + 0.02, more: false },
        ],
      );
      const leaf = new THREE.Mesh(part, from.material);
      leaf.position.set(-F.hinge, 0, -F.back);
      door.add(leaf);
      root.add(new THREE.Mesh(rest, from.material));
      model.visible = false;
      model.removeFromParent();
      doorBack.visible = true;
      bottles.forEach((b) => (b.visible = true));
      cut = true;
    },
    /** False until the model has loaded: then there's no door to open. */
    ready: () => cut,
    /** 0 shut, 1 as far as `angle`. */
    open(k: number, angle: number) {
      door.rotation.y = angle * k;
      inside.visible = spill.visible = k > 0;
      spillM.opacity = 0.5 * k;
    },
  };
}

/** How far the door can swing without going through whoever's standing at `you` (both in the room's space). */
export function doorSwing(hinge: { x: number; z: number }, you: [number, number] | null) {
  if (!you) return FRIDGE_OPEN;
  const dx = hinge.x - you[0];
  const dz = you[1] - hinge.z;
  if (Math.hypot(dx, dz) > F.w + 0.25) return FRIDGE_OPEN;
  return Math.max(0.45, Math.min(FRIDGE_OPEN, Math.atan2(dz, dx) - 0.3));
}
