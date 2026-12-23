import * as THREE from 'three';
import type { WhyRoomId } from '../../lib/backlogRooms';
import { sfx } from '../../engine/sfx';
import { canvasTexture, px } from '../../engine/textures';
import { SEVENTIES_HEX as C70 } from '../moodArt';
import { glowTex } from './partyCake';
import { glossy, joinStill, solids } from './solid';

/**
 * What starts each room's machine (Sam, 2026-12-23: not the same big green button in every room, but something to use
 * that belongs there). The laundromat has a coin slide, the mail room a giant service bell, the 70s room an 8-track
 * player, the campground a lantern, the garage sale an old cash register. The party room's is the crank on the
 * jack-in-the-box, bigger now (partyJack.ts).
 *
 * Each is built on `g`, which stands on the floor facing -z. A soft glow breathes behind it so it's easy to find;
 * `press` plays its motion and its sound.
 */
export interface Starter {
  label: string;
  press: () => void;
  tick: (dt: number, now: number) => void;
}

/** How long a run lasts, for the ones that stay on till the game's out. */
const RUN = 9.4;
const ease = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};
/** 0 to 1 over `up` seconds from `a`, and back over `down` seconds from `b`. */
const pulse = (t: number, a: number, up: number, b: number, down: number) => (t < 0 ? 0 : ease((t - a) / up) * (1 - ease((t - b) / down)));

type Build = (g: THREE.Group) => { label: string; long: number; hint: [y: number, size: number, hex: number]; start: () => void; /** `t` runs from 0 to `long` after a press; -1 at rest. */ pose: (t: number, now: number) => void };

const chrome = () => glossy(0xc4ccd2, { spec: 0xffffff, shine: 80, glow: 0.2 });
const brass = () => glossy(0xd0a050, { spec: 0xffe8b0, shine: 60, glow: 0.25 });
const ink = () => glossy(0x2a2624, { spec: 0x555555, shine: 30, glow: 0.1 });

/** The laundromat: a coin box. Push the slide home and it takes the token. */
const coinBox: Build = (g) => {
  const { round, box, cyl, group, add } = solids(g);
  const [steel, dark, gold] = [chrome(), ink(), brass()];
  round(0.62, 0.98, 0.44, 0.06, glossy(0xe6ebe6, { spec: 0xffffff, shine: 60, glow: 0.1 }), 0, 0.52, 0);
  box(0.56, 0.06, 0.38, dark, 0, 0.03, 0);
  round(0.5, 0.5, 0.04, 0.02, steel, 0, 0.7, -0.22);
  box(0.4, 0.07, 0.03, dark, 0, 0.72, -0.235);
  round(0.34, 0.16, 0.02, 0.01, steel, 0, 0.27, -0.222);
  box(0.24, 0.05, 0.02, dark, 0, 0.27, -0.23);
  const lampM = new THREE.MeshBasicMaterial({ color: 0xffb040, fog: false });
  cyl(0.05, 0.05, 0.03, lampM, 0, 0.89, -0.24, undefined, 'z');
  // the slide: a chrome tray with a fat orange grip, a token lying in it
  const slide = group(0, 0, 0);
  const orange = glossy(0xe2683c, { spec: 0xffffff, shine: 60 });
  round(0.36, 0.05, 0.42, 0.015, steel, 0, 0.7, -0.38, slide);
  round(0.42, 0.1, 0.06, 0.025, orange, 0, 0.71, -0.6, slide);
  const token = group(0, 0.745, -0.42);
  cyl(0.13, 0.13, 0.03, gold, 0, 0, 0, token);
  add(new THREE.TorusGeometry(0.115, 0.012, 6, 28), gold, 0, 0.016, 0, token).rotation.x = Math.PI / 2;
  // a five-pointed star, so nobody takes it for real money
  const star = new THREE.Shape();
  for (let k = 0; k < 10; k++) {
    const [r, a] = [k % 2 ? 0.032 : 0.078, (k / 10) * Math.PI * 2];
    star[k ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
  }
  add(new THREE.ShapeGeometry(star), glossy(0x8a5a1c, { spec: 0xffe8b0 }), 0, 0.017, 0, token).rotation.set(-Math.PI / 2, 0, Math.PI);
  joinStill(g, [slide, token]);
  return {
    label: 'Put a coin in',
    long: 3.2,
    hint: [0.75, 1.5, 0xbfe8ff],
    start: () => {
      sfx.coin();
      window.setTimeout(sfx.clunk, 260);
    },
    pose: (t) => {
      const k = pulse(t, 0, 0.34, 0.85, 0.5);
      slide.position.z = k * 0.33;
      // the token rides in with the slide and doesn't come back; a new one drops into the tray later
      const gone = t > 0.4 && t < 2.3;
      token.visible = !gone;
      const drop = t < 2.3 ? 0 : Math.max(0, 1 - (t - 2.3) / 0.28);
      token.position.set(0, 0.745 + drop * drop * 0.5, -0.42 + (t >= 0 && t < 0.4 ? k * 0.33 : 0));
      lampM.color.setHex(t >= 0.3 && t < 2.4 ? 0x7dff9a : 0xffb040);
    },
  };
};

/** The mail room: a service bell nobody could miss, on a stand like the counters. */
const serviceBell: Build = (g) => {
  const { round, cyl, group, add } = solids(g);
  const [gold, dark] = [brass(), ink()];
  const pink = glossy(0xf5a0b4, { spec: 0xffffff, shine: 50 });
  cyl(0.38, 0.4, 0.06, pink, 0, 0.03, 0);
  cyl(0.29, 0.34, 0.46, glossy(0x2f9a80, { spec: 0xffffff }), 0, 0.28, 0);
  round(0.86, 0.12, 0.72, 0.05, pink, 0, 0.56, 0);
  cyl(0.33, 0.35, 0.06, dark, 0, 0.65, 0);
  const bell = group(0, 0.68, 0);
  add(new THREE.SphereGeometry(0.31, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2), gold, 0, 0, 0, bell).scale.y = 0.87;
  add(new THREE.TorusGeometry(0.31, 0.016, 8, 40), gold, 0, 0.012, 0, bell).rotation.x = Math.PI / 2;
  const plunger = group(0, 0.68, 0);
  cyl(0.032, 0.032, 0.14, gold, 0, 0.31, 0, plunger);
  cyl(0.085, 0.07, 0.045, glossy(0xe64a5e, { spec: 0xffffff, shine: 60, glow: 0.2 }), 0, 0.385, 0, plunger);
  joinStill(bell);
  joinStill(g, [bell, plunger]);
  return {
    label: 'Ring for service',
    long: 1.8,
    hint: [0.8, 1.7, 0xfff0a8],
    start: () => {
      sfx.ding();
      window.setTimeout(sfx.ding, 240);
    },
    pose: (t) => {
      // tapped twice, and the bell shivers after each
      plunger.position.y = 0.68 - 0.055 * Math.max(pulse(t, 0, 0.05, 0.07, 0.12), pulse(t, 0.24, 0.05, 0.31, 0.14));
      const s = t < 0 ? 0 : t < 0.24 ? 1 : Math.exp(-(t - 0.24) * 3.2);
      bell.rotation.set(Math.sin(t * 46) * 0.02 * s, 0, Math.cos(t * 41) * 0.02 * s);
      if (t < 0) bell.rotation.set(0, 0, 0);
    },
  };
};

/** The 70s room: an 8-track player. Push the cartridge home; it stays in till the game's out, then pops back. */
const eightTrack: Build = (g) => {
  const { round, box, cyl, group } = solids(g);
  const [gold, dark] = [brass(), ink()];
  const wood = glossy(0xffffff, {
    spec: 0x6a4a30,
    shine: 30,
    map: canvasTexture(64, 32, (c, w, h) => {
      for (let y = 0; y < h; y++) px(c, ['#7a4826', '#744322', '#80502a', '#663a1c'][Math.floor(Math.abs(Math.sin(y * 1.3) + Math.sin(y * 0.41)) * 2) % 4], 0, y, w, 1);
    }),
  });
  wood.emissive.setHex(0x24130a);
  const orange = glossy(0xe0662a, { spec: 0xffd0a0, shine: 60, glow: 0.18 });
  const cream = glossy(0xf2e8d2, { spec: 0xffffff, shine: 50 });
  round(0.96, 0.5, 0.56, 0.07, wood, 0, 0.4, 0);
  [-0.36, 0.36].forEach((x) => [-0.18, 0.18].forEach((z) => cyl(0.025, 0.015, 0.16, gold, x, 0.08, z)));
  round(0.86, 0.4, 0.04, 0.03, dark, 0, 0.4, -0.27);
  box(0.48, 0.2, 0.012, glossy(0x120a06), 0.14, 0.4, -0.29);
  round(0.52, 0.02, 0.03, 0.008, gold, 0.14, 0.51, -0.295);
  const dialM = new THREE.MeshBasicMaterial({ color: 0xb87424, fog: false });
  const window8 = box(0.5, 0.045, 0.01, dialM, 0.14, 0.555, -0.294);
  const needle = box(0.012, 0.045, 0.008, new THREE.MeshBasicMaterial({ color: 0xc83020, fog: false }), 0.3, 0.555, -0.301);
  const knobs = [0.49, 0.32].map((y) => {
    const k = group(-0.3, y, -0.31);
    cyl(0.055, 0.05, 0.06, gold, 0, 0, 0, k, 'z');
    box(0.012, 0.04, 0.01, dark, 0, 0.025, -0.031, k);
    return k;
  });
  // the cartridge: an orange shell, a cream label with the room's stripes on it
  const cart = group(0, 0, 0);
  round(0.44, 0.17, 0.4, 0.02, orange, 0.14, 0.4, -0.38, cart);
  box(0.36, 0.11, 0.01, cream, 0.14, 0.4, -0.583, cart);
  [C70.orange, C70.mustard, C70.avocado].forEach((c, k) => box(0.36, 0.016, 0.012, glossy(c), 0.14, 0.385 - k * 0.018, -0.584, cart));
  box(0.36, 0.004, 0.24, cream, 0.14, 0.487, -0.4, cart);
  joinStill(cart);
  joinStill(g, [cart, window8, needle, ...knobs]);
  return {
    label: 'Push in the 8-track',
    long: RUN + 0.6,
    hint: [0.5, 1.7, 0xffc070],
    start: () => sfx.clunk(),
    pose: (t, now) => {
      const k = pulse(t, 0, 0.24, RUN, 0.35);
      cart.position.z = k * 0.25;
      dialM.color.setHex(k > 0.5 ? 0xffc050 : 0xb87424);
      // the needle wanders over the lit window while it plays
      needle.position.x = 0.32 - k * (0.16 + 0.12 * Math.sin(now * 1.3) + 0.05 * Math.sin(now * 3.1));
      knobs[0].rotation.z = -k * 1.4;
    },
  };
};

/** The campground: a lantern on a stump. Turn it up and the lights come on up the trail. */
const lantern: Build = (g) => {
  const { cyl, group, add } = solids(g);
  const [gold, steel] = [brass(), chrome()];
  const bark = new THREE.MeshLambertMaterial({
    map: canvasTexture(64, 32, (c) => {
      px(c, '#5a3d26', 0, 0, 64, 32);
      for (let x = 0; x < 64; x += 3) px(c, x % 2 ? '#3f2a19' : '#6b4a2e', x, (x * 7) % 9, 1 + (x % 2), 20 + ((x * 5) % 12));
      for (let k = 0; k < 14; k++) px(c, '#4d6a34', (k * 23) % 64, 26 + (k % 5), 3, 2);
    }),
  });
  const rings = new THREE.MeshLambertMaterial({
    map: canvasTexture(64, 64, (c) => {
      px(c, '#c79a62', 0, 0, 64, 64);
      for (let r = 30; r > 2; r -= 4) {
        c.strokeStyle = r % 8 ? '#a87a46' : '#8f6236';
        c.beginPath();
        c.ellipse(33, 31, r, r * 0.94, 0.4, 0, 7);
        c.stroke();
      }
    }),
  });
  cyl(0.35, 0.41, 0.42, [bark, rings, rings], 0, 0.21, 0);
  [0.4, 2.3, 4.4].forEach((a) => {
    const root = add(new THREE.ConeGeometry(0.1, 0.34, 7), bark, Math.sin(a) * 0.36, 0.1, Math.cos(a) * 0.36);
    root.rotation.set(Math.cos(a) * -0.7, 0, Math.sin(a) * 0.7);
  });
  const red = glossy(0xc23a26, { spec: 0xffd0c0, shine: 60, glow: 0.15 });
  cyl(0.17, 0.2, 0.12, red, 0, 0.48, 0);
  cyl(0.1, 0.17, 0.09, red, 0, 0.87, 0);
  cyl(0.06, 0.06, 0.07, red, 0, 0.94, 0);
  [-0.18, 0.18].forEach((x) => cyl(0.012, 0.012, 0.36, steel, x, 0.68, 0));
  [0.6, 0.76].forEach((y) => (add(new THREE.TorusGeometry(0.155, 0.007, 6, 28), steel, 0, y, 0).rotation.x = Math.PI / 2));
  add(new THREE.TorusGeometry(0.2, 0.012, 6, 26, Math.PI), steel, 0, 0.84, 0).scale.y = 1.2;
  const glassM = new THREE.MeshPhongMaterial({ color: 0xffdca0, specular: 0xffffff, shininess: 80, transparent: true, opacity: 0.35, emissive: 0x6a3a10, depthWrite: false });
  const glass = cyl(0.13, 0.15, 0.27, glassM, 0, 0.69, 0);
  glass.renderOrder = 2;
  const flame = add(new THREE.SphereGeometry(0.045, 12, 10), new THREE.MeshBasicMaterial({ color: 0xffe8a0, fog: false }), 0, 0.64, 0);
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffa040, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  halo.position.set(0, 0.69, 0);
  g.add(halo);
  const knob = group(0, 0.48, -0.235);
  cyl(0.014, 0.014, 0.08, gold, 0, 0, 0.03, knob, 'z');
  cyl(0.055, 0.055, 0.03, gold, 0, 0, -0.02, knob, 'z');
  for (let k = 0; k < 8; k++) cyl(0.011, 0.011, 0.032, gold, Math.cos((k * Math.PI) / 4) * 0.055, Math.sin((k * Math.PI) / 4) * 0.055, -0.02, knob, 'z');
  joinStill(knob);
  joinStill(g, [glass, flame, knob]);
  return {
    label: 'Turn up the lantern',
    long: RUN + 1.2,
    hint: [0.69, 0, 0],
    start: () => sfx.lamp(),
    pose: (t, now) => {
      const k = pulse(t, 0.1, 0.8, RUN, 1.0);
      const f = 1 + 0.05 * Math.sin(now * 5.3) + 0.04 * Math.sin(now * 7.9 + 1);
      knob.rotation.z = -k * 2.6;
      flame.scale.set(1 + k * 0.35, (1.35 + k * 1.1) * f, 1 + k * 0.35);
      flame.position.y = 0.625 + k * 0.03;
      glassM.emissive.setRGB(0.42 + k * 0.5, 0.22 + k * 0.3, 0.06 + k * 0.1);
      halo.scale.setScalar((1.05 + k * 1.15) * f);
      halo.material.opacity = 0.5 + k * 0.4;
    },
  };
};

/** The garage sale: an old cash register on a crate. Pull the handle; the drawer flies out and SOLD goes up. */
const register: Build = (g) => {
  const { round, box, cyl, group, add } = solids(g);
  const [steel, dark] = [chrome(), ink()];
  const wood = new THREE.MeshLambertMaterial({ color: 0xc49a62, emissive: 0x1c130a });
  const wood2 = new THREE.MeshLambertMaterial({ color: 0xb48a54, emissive: 0x1a1108 });
  for (let k = 0; k < 3; k++) {
    const m = k % 2 ? wood2 : wood;
    [-0.3, 0.3].forEach((z) => box(0.84, 0.13, 0.03, m, 0, 0.09 + k * 0.17, z));
    [-0.41, 0.41].forEach((x) => box(0.03, 0.13, 0.6, m, x, 0.09 + k * 0.17, 0));
  }
  [-0.38, 0.38].forEach((x) => [-0.27, 0.27].forEach((z) => box(0.05, 0.5, 0.04, wood2, x, 0.26, z)));
  for (let k = 0; k < 4; k++) box(0.84, 0.03, 0.145, k % 2 ? wood : wood2, 0, 0.52, -0.235 + k * 0.157);
  const red = glossy(0xd83c30, { spec: 0xffffff, shine: 60 });
  const cream = glossy(0xf2e8d2, { spec: 0xffffff, shine: 50 });
  const yellow = glossy(0xf2c230, { spec: 0xffffff, shine: 50 });
  round(0.66, 0.2, 0.52, 0.03, red, 0, 0.635, 0);
  box(0.58, 0.13, 0.01, dark, 0, 0.635, -0.258);
  // the drawer, with its bins of change and a few notes
  const drawer = group(0, 0, 0);
  round(0.56, 0.12, 0.03, 0.012, steel, 0, 0.635, -0.27, drawer);
  round(0.16, 0.026, 0.035, 0.01, dark, 0, 0.635, -0.292, drawer);
  box(0.52, 0.015, 0.34, dark, 0, 0.585, -0.09, drawer);
  [-0.26, 0, 0.26].forEach((x) => box(0.012, 0.07, 0.34, steel, x, 0.62, -0.09, drawer));
  box(0.2, 0.03, 0.26, glossy(0x7aa878), 0.13, 0.605, -0.1, drawer);
  for (let k = 0; k < 6; k++) cyl(0.026, 0.026, 0.02, k % 2 ? steel : yellow, -0.2 + (k % 3) * 0.07, 0.605, -0.16 + Math.floor(k / 3) * 0.09, drawer);
  joinStill(drawer);
  round(0.62, 0.22, 0.34, 0.03, red, 0, 0.8, 0.02).rotation.x = -0.45;
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 5; c++) cyl(0.032, 0.032, 0.05, c === 4 ? yellow : cream, 0.2 - c * 0.1, 0.845 + r * 0.045, -0.13 + r * 0.095).rotation.x = -0.45;
  round(0.6, 0.24, 0.18, 0.04, red, 0, 0.98, 0.2);
  // the glass up top: a price till it's rung up, then SOLD
  const face = (word: string) =>
    canvasTexture(64, 20, (c) => {
      px(c, '#fff6dc', 0, 0, 64, 20);
      c.fillStyle = '#2a2624';
      c.font = 'bold 15px monospace';
      c.textAlign = 'center';
      c.fillText(word, 32, 15);
    });
  const [price, sold] = [face('$0.25'), face('SOLD')];
  const flagM = new THREE.MeshBasicMaterial({ map: price });
  const flag = add(new THREE.PlaneGeometry(0.46, 0.14), flagM, 0, 1.0, 0.104);
  flag.rotation.y = Math.PI;
  // the handle on its side
  cyl(0.05, 0.05, 0.03, steel, -0.335, 0.78, 0.05, undefined, 'x');
  const arm = group(-0.37, 0.78, 0.05);
  cyl(0.018, 0.018, 0.32, steel, 0, 0.16, 0, arm);
  add(new THREE.SphereGeometry(0.055, 16, 12), dark, 0, 0.34, 0, arm);
  joinStill(g, [drawer, flag, arm]);
  return {
    label: 'Ring it up',
    long: 3.4,
    hint: [0.8, 1.6, 0xffe6a8],
    start: () => {
      sfx.tick(0.6);
      window.setTimeout(sfx.drawer, 380);
    },
    pose: (t) => {
      arm.rotation.x = 0.25 - pulse(t, 0, 0.32, 0.45, 0.5) * 1.35;
      const out = pulse(t, 0.4, 0.14, 2.5, 0.5);
      drawer.position.z = -0.24 * out - (t > 0.54 && t < 1 ? Math.sin((t - 0.54) * 26) * 0.012 * (1 - (t - 0.54) / 0.46) : 0);
      flagM.map = t > 0.42 && t < 3 ? sold : price;
    },
  };
};

const BUILD: Partial<Record<WhyRoomId, Build>> = { tried: coinBox, free: serviceBell, mood: eightTrack, big: lantern, bin: register };

/** The thing that starts room `id`, on `g`; nothing for the party room, which has the crank. */
export function buildStarter(id: WhyRoomId, g: THREE.Group): Starter | null {
  const made = BUILD[id]?.(g);
  if (!made) return null;
  const [hy, size, hex] = made.hint;
  const hint = size ? new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: hex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity: 0.2 })) : null;
  if (hint) {
    hint.position.set(0, hy, 0.35);
    hint.scale.set(size, size, 1);
    g.add(hint);
  }
  let t = -1;
  made.pose(-1, 0);
  return {
    label: made.label,
    press: () => {
      // pressed again while it's still going: the short ones start over, the ones that stay on just stay on
      if (t >= 0 && made.long > RUN) return;
      t = 0;
      made.start();
    },
    tick: (dt, now) => {
      const was = t;
      if (t >= 0) t += Math.min(dt, 0.1);
      if (t > made.long) t = -1;
      if (t >= 0 || was >= 0 || made.long > RUN) made.pose(t, now);
      if (hint) hint.material.opacity = t >= 0 && t < 2 ? 0.42 : 0.2 + 0.08 * Math.sin(now * 1.8);
    },
  };
}
