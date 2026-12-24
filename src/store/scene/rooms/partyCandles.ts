import * as THREE from 'three';
import { canvasTexture } from '../../engine/textures';
import { PARTY_TRIO } from '../partyArt';
import type { RoomKit } from './kit';
import { joinStill } from './solid';

/** How many when we don't know the player's Steam account's age (signed out, visiting, or not synced yet). */
const PLAIN = 9;

/**
 * The cake is for the player's Steam account (Sam, 2026-12-23: "instead of an arbitrary number of candles, can we use the
 * number of years old the player's Steam account is?"): its whole years, whether today's its birthday, how many
 * candles that makes (one in its first year), and what Bob says about them.
 */
export function steamBirthday(since: string | null, now = new Date()): { candles: number; line: string | null } {
  const born = since ? new Date(since) : null;
  if (!born || Number.isNaN(born.getTime()) || born > now) return { candles: PLAIN, line: null };
  const had = now.getMonth() - born.getMonth() || now.getDate() - born.getDate();
  const years = now.getFullYear() - born.getFullYear() - (had < 0 ? 1 : 0);
  if (years < 1) return { candles: 1, line: "One candle! Your Steam account's still in its first year. Make a wish!" };
  const n = `${years} ${years === 1 ? 'candle' : 'candles'}`;
  if (had === 0) return { candles: years, line: `${n}! It's your Steam account's birthday TODAY! Make it a big wish!` };
  return { candles: years, line: `${n}! ${years === 1 ? 'Your Steam account is one year old' : "One for every year you've been on Steam"}. Make a wish!` };
}

/** How tall they stand out of the frosting, more or less. */
const TALL = 0.16;
const THICK = 0.0095;

/** Birthday candle wax: a band of color winding up through white. */
const twistTex = (color: string) => {
  const t = canvasTexture(16, 16, (g) => {
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        g.fillStyle = (x + y) % 16 < 8 ? color : '#fff6e6';
        g.fillRect(x, y, 1, 1);
      }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
const softTex = () => {
  const t = canvasTexture(32, 32, (g) => {
    const r = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.35, 'rgba(255,255,255,0.35)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 32, 32);
  });
  t.magFilter = THREE.LinearFilter;
  return t;
};

/**
 * The birthday cake's candles (Sam, 2026-12-23: the old ones "look like little towers"): `count` thin twisted ones in a
 * ring, none quite the same height or quite straight, each with a wick, a teardrop flame and a thread of smoke when
 * it's blown out. `at`: the middle of the cake's top.
 */
export function buildCandles(kit: Pick<RoomKit, 'L' | 'rnd' | 'reduce'>, room: THREE.Object3D, at: [number, number, number], ring: number, count: number) {
  const { L, rnd } = kit;
  const root = new THREE.Group();
  root.position.set(...at);
  room.add(root);
  const wax = PARTY_TRIO.map((c) => L(0xffffff, { map: twistTex(c), emissive: 0x241c14 }));
  const cap = L(0xfff6e6, { emissive: 0x4a3420 });
  const wickM = L(0x2a2220);
  const still = new THREE.Group();
  root.add(still);

  // a flame: fat near the bottom, drawn out to a point
  const drop = (w: number, h: number) => new THREE.LatheGeometry([[0, 0], [0.62, 0.1], [1, 0.3], [0.86, 0.5], [0.46, 0.76], [0, 1]].map(([x, y]) => new THREE.Vector2(x * w, y * h)), 10);
  const outerG = drop(0.0135, 0.052);
  const innerG = drop(0.0075, 0.029);
  const outerM = new THREE.MeshBasicMaterial({ color: 0xff9a2a, transparent: true, opacity: 0.82, depthWrite: false, fog: false });
  const innerM = new THREE.MeshBasicMaterial({ color: 0xfff3b8, fog: false });
  const soft = softTex();
  const haloM = new THREE.SpriteMaterial({ map: soft, color: 0xffa040, transparent: true, opacity: 0.42 * Math.min(1, Math.sqrt(9 / Math.max(1, count))), depthWrite: false, fog: false, blending: THREE.AdditiveBlending });

  const N = Math.max(1, count);
  const candles = Array.from({ length: N }, (_, i) => {
    const a = (i / N) * Math.PI * 2 + 0.4 + (rnd() - 0.5) * 0.12;
    const h = TALL * (0.9 + rnd() * 0.2);
    const c = new THREE.Group();
    c.position.set(Math.cos(a) * ring, -0.012, Math.sin(a) * ring);
    c.rotation.set((rnd() - 0.5) * 0.12, 0, (rnd() - 0.5) * 0.12);
    still.add(c);
    const geo = new THREE.CylinderGeometry(THICK * 0.94, THICK, h, 10, 1, true);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setY(k, uv.getY(k) * (h / 0.042));
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      c.add(o);
      return o;
    };
    add(geo, wax[i % 3], 0, h / 2);
    // the top, gone soft, and a run of wax down one side
    add(new THREE.SphereGeometry(THICK * 1.02, 10, 6), cap, 0, h).scale.y = 0.55;
    const b = rnd() * Math.PI * 2;
    const run = 0.014 + rnd() * 0.02;
    add(new THREE.CapsuleGeometry(0.0032, run, 3, 6), cap, Math.cos(b) * THICK, h - run / 2, Math.sin(b) * THICK);
    const wick = add(new THREE.CylinderGeometry(0.0014, 0.0018, 0.016, 5), wickM, 0.0008, h + 0.011);
    wick.rotation.z = -0.15;
    c.updateMatrix();
    const tip = new THREE.Vector3(0, h + 0.012, 0).applyMatrix4(c.matrix);

    const flame = new THREE.Group();
    flame.position.copy(tip);
    flame.add(new THREE.Mesh(innerG, innerM), new THREE.Mesh(outerG, outerM));
    const halo = new THREE.Sprite(haloM);
    halo.position.y = 0.024;
    halo.scale.setScalar(0.13);
    flame.add(halo);
    root.add(flame);
    const puffs = Array.from({ length: 3 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: soft, color: 0xc8ccd8, transparent: true, opacity: 0, depthWrite: false, fog: false }));
      s.visible = false;
      root.add(s);
      return s;
    });
    return { flame, tip, puffs, ph: rnd() * 10 };
  });
  joinStill(still);

  return {
    count,
    remove() {
      root.removeFromParent();
      const mats = new Set<THREE.Material>();
      root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) m.geometry.dispose();
        if (m.material) mats.add(m.material as THREE.Material);
      });
      mats.forEach((m) => {
        (m as THREE.SpriteMaterial).map?.dispose();
        m.dispose();
      });
    },
    /** `outT`: seconds since they were blown out (under 0: lit). They go one after another round the ring, and so they light again. */
    tick(outT: number, t: number, relit: number) {
      candles.forEach((c, i) => {
        const since = outT < 0 ? -1 : outT - (0.15 + (i / N) * 0.5);
        const back = outT < 0 ? 1 : Math.min(1, Math.max(0, (outT - relit - (i / N) * 0.65) / 0.25));
        const lit = since < 0 ? 1 : back;
        c.flame.visible = lit > 0;
        const sway = kit.reduce ? 0 : 1;
        // a soft waver, and bent right over just before it goes
        const blown = outT >= 0 && since < 0 ? 0.9 : 0;
        c.flame.scale.set(lit, lit * (1 + sway * (Math.sin(t * 4.1 + c.ph) * 0.07 + Math.sin(t * 6.7 + c.ph * 2) * 0.05)), lit);
        c.flame.rotation.x = sway * Math.sin(t * 2.3 + c.ph) * 0.09 + blown;
        c.flame.rotation.z = sway * Math.sin(t * 1.9 + c.ph * 3) * 0.09;
        c.puffs.forEach((p, k) => {
          const age = since - k * 0.32;
          const u = age / 1.9;
          p.visible = u > 0 && u < 1 && !kit.reduce;
          if (!p.visible) return;
          p.position.set(c.tip.x + Math.sin(age * 3 + c.ph + k) * 0.014 * u, c.tip.y + 0.01 + u * 0.19, c.tip.z + Math.cos(age * 2.4 + c.ph) * 0.012 * u);
          p.scale.setScalar(0.014 + u * 0.05);
          (p.material as THREE.SpriteMaterial).opacity = Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5) * (1 - u) * 0.55;
        });
      });
    },
  };
}
