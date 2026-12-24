import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';

/**
 * The 70s room's front (Sam, 2026-12-22: "Hillside house porch"): the glass house's own front door, one steel frame from
 * the floor to the top of the grand doorway's arch. Breeze blocks either side of the way in, a thin flat roof over it,
 * and glass all the way up, with the evening sky and the palms in it. From the Rotunda it's the sunset the room looks
 * out on; from inside it's the other half of the sky, dusk coming on with the moon up.
 */
const VIEW = { w: 6.4, h: 6.6 };
const DEPTH = 1.5;

const skyTex = (dusk: boolean) => {
  const [W, H] = [288, 297];
  const S = W / VIEW.w;
  const y = (m: number) => H - m * S;
  const r = seeded(dusk ? 71 : 70);
  return canvasTexture(W, H, (g) => {
    const hz = y(2.3);
    const gr = g.createLinearGradient(0, 0, 0, hz);
    (dusk
      ? [[0, '#141a3c'], [0.35, '#2a2a5c'], [0.62, '#5a4682'], [0.82, '#9a6090'], [1, '#d08a94']]
      : [[0, '#343a6c'], [0.24, '#5c4a88'], [0.46, '#a05a90'], [0.66, '#d96c76'], [0.84, '#f5945a'], [1, '#ffc270']]
    ).forEach(([k, c]) => gr.addColorStop(k as number, c as string));
    g.fillStyle = gr;
    g.fillRect(0, 0, W, hz);
    if (dusk) {
      for (let i = 0; i < 46; i++) px(g, r() < 0.3 ? '#fff4dc' : '#a8a4d0', r() * W, r() * hz * 0.62, 1, 1);
      g.fillStyle = '#fff0d0';
      g.beginPath();
      g.arc(W * 0.42, y(4.55), 8, 0, 7);
      g.fill();
      g.fillStyle = '#e4cfb0';
      [[-3, -2, 2], [2, 2, 2.4], [-1, 4, 1.4]].forEach(([dx, dy, s]) => {
        g.beginPath();
        g.arc(W * 0.42 + dx, y(4.55) + dy, s, 0, 7);
        g.fill();
      });
    } else {
      const sun = [W * 0.6, y(3.95)];
      const glow = g.createRadialGradient(sun[0], sun[1], 0, sun[0], sun[1], 90);
      glow.addColorStop(0, 'rgba(255,236,170,0.9)');
      glow.addColorStop(0.3, 'rgba(255,200,120,0.4)');
      glow.addColorStop(1, 'rgba(255,170,100,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, W, hz);
      g.fillStyle = '#fff6d2';
      g.beginPath();
      g.arc(sun[0], sun[1], 9, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 16; i++) {
      const cy = 24 + r() * (hz - 60);
      const l = 20 + r() * 66;
      const x = r() * W;
      for (let k = 0; k < 3; k++) px(g, dusk ? 'rgba(190,130,170,0.28)' : 'rgba(255,196,160,0.4)', x + k * 4 * r(), cy + k, l * (1 - k * 0.24), 1);
    }
    // the city, through the breeze blocks: lights coming on under the haze
    const land = g.createLinearGradient(0, hz, 0, H);
    land.addColorStop(0, dusk ? '#7a5478' : '#c07a68');
    land.addColorStop(0.3, dusk ? '#40365a' : '#6a4664');
    land.addColorStop(1, '#2a2446');
    g.fillStyle = land;
    g.fillRect(0, hz, W, H - hz);
    for (let i = 0; i < 420; i++) px(g, ['#ffd890', '#ffbe68', '#fff0cc'][Math.floor(r() * 3)], r() * W, hz + 3 + Math.pow(r(), 1.5) * (H - hz), 1, 1);
  });
};

/** Palms standing just past the glass, tall enough to show both through the blocks and over the roof. */
const palmTex = () => {
  const [W, H] = [288, 297];
  const S = W / VIEW.w;
  const t = canvasTexture(W, H, (g) => {
    const r = seeded(12);
    g.clearRect(0, 0, W, H);
    const DARK = '#241a2c';
    ([[1.28, 4.2, 0.16], [4.92, 4.02, -0.12], [5.35, 3.45, 0.1]] as Array<[number, number, number]>).forEach(([x, h, lean]) => {
      const [x0, top] = [x * S, H - h * S];
      for (let y = H; y > top; y--) {
        const k = (H - y) / (H - top);
        px(g, DARK, x0 + lean * S * k * k, y, 3 - k, 1);
        if (y % 5 === 0) px(g, '#5a3a40', x0 + lean * S * k * k, y, 2, 1);
      }
      for (let f = 0; f < 15; f++) {
        const a = -Math.PI * 1.14 + (f / 14) * Math.PI * 1.28;
        const l = 25 + r() * 8;
        for (let k = 0; k < 1; k += 0.03) px(g, f % 4 === 1 && k > 0.3 ? '#4a2c38' : DARK, x0 + lean * S + 1 + Math.cos(a) * l * k, top + Math.sin(a) * l * k * 0.75 + 18 * k * k, 1, 1.5 + 4.5 * Math.sin(k * Math.PI));
      }
    });
  });
  t.magFilter = THREE.NearestFilter;
  return t;
};

type Bits = Pick<RoomKit, 'L' | 'add' | 'box' | 'SHOP_Z'>;
export function buildMoodPorch(kit: Bits, { archTop, archHalf, openW, openH, back }: { archTop: (u: number) => number; archHalf: number; openW: number; openH: number; back: THREE.Texture }) {
  const { L, add, box, SHOP_Z } = kit;
  const half = archHalf + 0.22;
  const HO = openW / 2;
  const steel = L(0x4a3226, { emissive: 0x24140c });
  const cream = L(0xf2e2c8, { emissive: 0x3a2618 });
  const palms = palmTex();

  /** The frame's outline, `m` in from its edge: the grand doorway's arch, the same on both sides (Sam). */
  const outline = (m: number) => {
    const w = half - m;
    const p = [new THREE.Vector2(-w, 0)];
    for (let k = 0; k <= 40; k++) p.push(new THREE.Vector2(((k / 40) * 2 - 1) * w, archTop((k / 40) * 2 - 1) + 0.12 - m));
    p.push(new THREE.Vector2(w, 0));
    return p;
  };
  const doorway = () => new THREE.Path([new THREE.Vector2(-HO, 0), new THREE.Vector2(HO, 0), new THREE.Vector2(HO, openH), new THREE.Vector2(-HO, openH)]);

  // one breeze block: a square with a ring in it and a petal cut from each corner
  const BW = (half - HO - 0.09) / 2;
  const ROWS = 8;
  const BH = (openH + 0.14) / ROWS;
  const blockGeo = (() => {
    const [a, b] = [BW / 2 - 0.004, BH / 2 - 0.004];
    const sh = new THREE.Shape([new THREE.Vector2(-a, -b), new THREE.Vector2(a, -b), new THREE.Vector2(a, b), new THREE.Vector2(-a, b)]);
    const c = 0.05;
    const R = Math.min(a, b);
    // four leaves between the ring's cross
    [0, 1, 2, 3].forEach((q) => {
      const h = new THREE.Path();
      const [q0, q1] = [q * (Math.PI / 2) + 0.2, (q + 1) * (Math.PI / 2) - 0.2];
      h.absarc(0, 0, R * 0.8, q0, q1, false);
      h.lineTo(Math.cos((q0 + q1) / 2) * c, Math.sin((q0 + q1) / 2) * c);
      h.closePath();
      sh.holes.push(h);
    });
    return new THREE.ExtrudeGeometry(sh, { depth: 0.12, bevelEnabled: false, curveSegments: 6 });
  })();

  [-1, 1].forEach((s) => {
    const face = SHOP_Z + s * 0.13;
    /** A box standing `d` proud of the wall on this side. */
    const out = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, off = 0) => box(w, h, d, mat, x, y, face + s * (off + d / 2));
    // the glass: it works out the sky and the palms past it from where you're standing
    const glass = new THREE.Shape(outline(0.03));
    glass.holes.push(doorway());
    const gg = new THREE.ShapeGeometry(glass);
    gg.translate(0, 0, face + s * 0.01);
    add(
      gg,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { sky: { value: skyTex(s > 0) }, palms: { value: palms } },
        vertexShader: `varying vec3 vP; varying vec3 vEye;
          void main(){ vP = position; vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform sampler2D sky; uniform sampler2D palms; varying vec3 vP; varying vec3 vEye;
          vec2 at(vec3 dir, float d){
            vec2 p = vP.xy + dir.xy / max(abs(dir.z), 0.12) * d;
            return clamp(vec2(0.5 + ${s.toFixed(1)} * p.x / ${VIEW.w.toFixed(1)}, p.y / ${VIEW.h.toFixed(1)}), 0.004, 0.996);
          }
          void main(){
            vec3 dir = normalize(vP - vEye);
            vec3 c = texture2D(sky, at(dir, ${DEPTH.toFixed(1)})).rgb;
            vec4 p = texture2D(palms, at(dir, 0.55));
            if (p.a > 0.5) c = p.rgb;
            // the glass catches the light in two slanting bars that slide as you pass
            float b = fract((vP.x * 0.8 + vP.y * 0.55 + vEye.x * 0.25) * 0.42);
            c += vec3(1.0, 0.8, 0.6) * 0.05 * (step(0.1, b) * step(b, 0.2) + step(0.24, b) * step(b, 0.27));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }) as unknown as THREE.Material,
      0,
      0,
      0,
    );
    // the frame round the whole thing, and the two posts that run from the floor right up through the glass
    const ring = new THREE.Shape(outline(0));
    ring.holes.push(new THREE.Path(outline(0.075)));
    add(new THREE.ExtrudeGeometry(ring, { depth: 0.12, bevelEnabled: false }), steel, 0, 0, s < 0 ? face - 0.12 : face);
    const postX = HO + 0.035;
    const postTop = archTop(postX / half) + 0.06;
    [-1, 1].forEach((sd) => out(0.07, postTop, 0.17, steel, sd * postX, postTop / 2));
    // the breeze blocks, either side
    const blocks: THREE.BufferGeometry[] = [];
    [-1, 1].forEach((sd) => {
      for (let c = 0; c < 2; c++) for (let k = 0; k < ROWS; k++) blocks.push(blockGeo.clone().translate(sd * (HO + 0.07 + BW * (c + 0.5)), BH * (k + 0.5), 0));
    });
    add(mergeGeometries(blocks)!, cream, 0, 0, s < 0 ? face - 0.14 : face + 0.02);
    // the head of the door
    out(openW, 0.14, 0.15, steel, 0, openH + 0.07);
    // the walls' cut edges, so the way through reads as steel
    [-1, 1].forEach((sd) => box(0.012, openH, 0.27, steel, sd * (HO - 0.004), openH / 2, SHOP_Z));
    const roofY = openH + 0.14;
    if (s < 0) {
      // the flat roof: a thin pale edge on a dark deck, its underside lit by the lantern in the porch
      out(2 * half, 0.1, 0.33, steel, 0, roofY + 0.05);
      out(2 * half, 0.05, 0.35, cream, 0, roofY + 0.125);
      out(1.3, 0.012, 0.16, new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }), 0, roofY - 0.006, 0.16);
      // the house's number, standing on the roof's edge: 405, the freeway you'd take to get here (Sam)
      const [T, NW, NH] = [0.045, 0.19, 0.32];
      const [L0, R0, MID] = [T / 2 - NW / 2, NW / 2 - T / 2, NH * 0.52];
      // (dark behind the pale, so they still read against the sun)
      const num = (bars: Array<[number, number, number, number]>, x: number) =>
        bars.forEach(([w, h, dx, dy]) => {
          out(w, h, 0.03, cream, x - dx, roofY + 0.2 + dy, 0.27);
          out(w + 0.03, h + 0.03, 0.02, steel, x - dx, roofY + 0.2 + dy, 0.248);
        });
      num([[T, NH - MID + T / 2, L0, (NH + MID - T / 2) / 2], [NW, T, 0, MID], [T, NH, R0, NH / 2]], 0.28);
      num([[NW, T, 0, NH - T / 2], [NW, T, 0, T / 2], [T, NH, L0, NH / 2], [T, NH, R0, NH / 2]], 0);
      num([[NW, T, 0, NH - T / 2], [T, NH - MID, L0, (NH + MID) / 2], [NW, T, 0, MID], [T, MID, R0, MID / 2], [NW, T, 0, T / 2]], -0.28);
      // a globe lantern hung off to one side, in front of the glass
      const [gx, gy] = [0.38, 3.62];
      add(new THREE.SphereGeometry(0.15, 18, 12), new THREE.MeshBasicMaterial({ color: 0xfff0cc, fog: false }), gx, gy, face - 0.2);
      const top = archTop(gx / half) + 0.06;
      box(0.018, top - gy - 0.15, 0.018, steel, gx, (top + gy + 0.15) / 2, face - 0.2);
      box(0.08, 0.05, 0.08, steel, gx, gy + 0.18, face - 0.2);
      const halo = canvasTexture(64, 64, (g) => {
        const gr = g.createRadialGradient(32, 32, 6, 32, 32, 32);
        gr.addColorStop(0, 'rgba(255,214,150,0.6)');
        gr.addColorStop(1, 'rgba(255,214,150,0)');
        g.clearRect(0, 0, 64, 64);
        g.fillStyle = gr;
        g.fillRect(0, 0, 64, 64);
      });
      add(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({ map: halo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }), gx, gy, face - 0.16, Math.PI);
      // an agave in a low trough at the foot of the blocks
      const ax = -(HO + 0.07 + BW);
      out(BW * 2 - 0.06, 0.3, 0.2, L(0x9a5a34, { emissive: 0x2a1408 }), ax, 0.15, 0.15);
      const leaves: THREE.BufferGeometry[] = [];
      for (let k = 0; k < 13; k++) {
        const a = -1.25 + (k / 12) * 2.5;
        const l = 0.42 + (k % 3) * 0.05;
        const c = new THREE.ConeGeometry(0.035, l, 4);
        c.translate(0, l / 2, 0);
        c.rotateZ(a * 0.85);
        c.rotateX(((k % 3) - 1) * 0.12);
        leaves.push(c);
      }
      add(mergeGeometries(leaves)!, L(0x7f9a78, { emissive: 0x1c2a1c }), ax, 0.29, face - 0.25);
    } else {
      // inside: the same line carried across as a walnut beam, with the way back on it
      out(2 * half, 0.22, 0.2, L(0x7a4826, { emissive: 0x1c0e06 }), 0, roofY + 0.11);
      add(new THREE.PlaneGeometry(1.6, 0.2), new THREE.MeshBasicMaterial({ map: back, fog: false }), 0, roofY + 0.11, face + 0.205);
    }
  });
}
