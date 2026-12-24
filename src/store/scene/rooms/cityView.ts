import * as THREE from 'three';
import { canvasTexture, px } from '../../engine/textures';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';
import { moodPatio, PATIO, PATIO_SHADE, POOL } from './moodPatio';

/**
 * The 70s room's back wall (Sam, 2026-12-22: sunset picture windows, with the view from the glass house up in the
 * Hollywood Hills): the whole Los Angeles basin at sunset, downtown standing on the horizon to the left, the sun going
 * down over the ocean to the right, the streets running away in long lines of lights. Out past the glass there's a
 * steel roof's overhang, a pool on the edge of the drop, and the hillside's palms and agaves.
 *
 * None of that is built: the glass works out where each line of sight lands (roof, paving, pool, garden, or city), so
 * it all shifts as you walk, the way a real view does. What stands on the terrace is (moodPatio.ts).
 */
const HORIZON = 2.2; // the horizon's height on the city's plane (m)
const CITY = { w: 56, y0: -9, y1: 14, d: 14 }; // the city's plane: width, bottom, top, how far past the glass
const GARDEN = { w: 34, y0: -2.5, y1: 5.5, d: 6.2 };

const cityTex = () => {
  const [W, H] = [1120, 460];
  const S = W / CITY.w;
  const hz = Math.round((CITY.y1 - HORIZON) * S);
  const r = seeded(22);
  const lights = document.createElement('canvas');
  lights.width = W;
  lights.height = H;
  const lg = lights.getContext('2d')!;
  lg.fillStyle = '#000';
  lg.fillRect(0, 0, W, H);
  const LAMP = ['#ffd890', '#ffbe68', '#fff0cc', '#ffa850', '#ffe4b0'];
  const spark = (x: number, y: number, s: number, a: number, hex = LAMP[Math.floor(r() * LAMP.length)]) => {
    lg.globalAlpha = a;
    lg.fillStyle = hex;
    lg.fillRect(Math.round(x), Math.round(y), s, s);
    lg.globalAlpha = 1;
  };
  const SUN = [W * 0.735, hz - 20];
  const day = canvasTexture(W, H, (g) => {
    const sky = g.createLinearGradient(0, 0, 0, hz);
    (
      [
        [0, '#343a6c'],
        [0.38, '#5c4a88'],
        [0.62, '#a05a90'],
        [0.78, '#d96c76'],
        [0.91, '#f5945a'],
        [1, '#ffc270'],
      ] as Array<[number, string]>
    ).forEach(([k, c]) => sky.addColorStop(k, c));
    g.fillStyle = sky;
    g.fillRect(0, 0, W, hz);
    // the glow round the sun
    const glow = g.createRadialGradient(SUN[0], SUN[1], 0, SUN[0], SUN[1], 330);
    glow.addColorStop(0, 'rgba(255,236,170,0.95)');
    glow.addColorStop(0.2, 'rgba(255,206,120,0.5)');
    glow.addColorStop(1, 'rgba(255,170,100,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, W, hz);
    // long thin clouds, lit from underneath
    for (let i = 0; i < 34; i++) {
      const y = 20 + Math.pow(r(), 0.8) * (hz - 70);
      const x = r() * W;
      const l = 50 + r() * 190;
      const low = y / hz;
      for (let k = 0; k < 5; k++) {
        const kw = l * (1 - k * 0.17);
        px(g, k < 3 ? `rgba(120,72,120,${0.1 + 0.08 * low})` : `rgba(255,${170 + low * 40},150,${0.3 + 0.25 * low})`, x + (l - kw) * r(), y + k, kw, 1);
      }
    }
    g.fillStyle = '#fff6d2';
    g.beginPath();
    g.arc(SUN[0], SUN[1], 13, 0, 7);
    g.fill();
    // the ground, hazy gold at the horizon down to a deep dusk blue
    const land = g.createLinearGradient(0, hz, 0, H);
    (
      [
        [0, '#d08a70'],
        [0.05, '#a86a70'],
        [0.16, '#6e4c68'],
        [0.4, '#40365a'],
        [1, '#221f3c'],
      ] as Array<[number, string]>
    ).forEach(([k, c]) => land.addColorStop(k, c));
    g.fillStyle = land;
    g.fillRect(0, hz, W, H - hz);
    // the peninsula's long low hump, and the ocean catching the sun
    g.fillStyle = '#bd7a78';
    g.beginPath();
    g.moveTo(W * 0.5, hz + 1);
    for (let x = 0; x <= 200; x += 4) g.lineTo(W * 0.5 + x, hz - 8 * Math.sin((x / 200) * Math.PI) - 2 * Math.sin(x / 17));
    g.lineTo(W * 0.5 + 200, hz + 1);
    g.fill();
    px(g, '#ffd78a', W * 0.66, hz, W * 0.34, 3);
    for (let i = 0; i < 40; i++) px(g, '#fff2c4', SUN[0] + (r() - 0.5) * 70, hz + Math.floor(r() * 3), 3 + r() * 9, 1);
    // block by block, from the horizon down: trees and roofs, bigger the nearer they are
    for (let d = 90; d > 1.9; d *= 0.965) {
      const y = hz + 430 / d;
      const s = 34 / d;
      const n = Math.ceil(W / Math.max(5, s * 5));
      const k = Math.min(1, 10 / d);
      const mix = (a: string, b: string) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
      for (let i = 0; i < n; i++) {
        const x = r() * W;
        if (r() < 0.55) {
          // trees
          const tw = Math.max(2, s * (1 + r() * 1.6));
          px(g, mix('#8a5a68', r() < 0.5 ? '#2a2a44' : '#332f4c'), x, y - tw * 0.45, tw, Math.max(1, tw * 0.5));
        } else {
          // a building: its lit side faces the sun
          const bw = Math.max(2, s * (0.8 + r() * 1.4));
          const bh = Math.max(1, s * (0.35 + r() * (r() < 0.12 ? 1.8 : 0.5)));
          px(g, mix('#a8707a', r() < 0.5 ? '#5a4a6c' : '#6c5470'), x, y - bh, bw, bh);
          px(g, mix('#eaa27c', '#c48478'), x + bw * 0.72, y - bh, Math.max(1, bw * 0.28), bh);
          px(g, mix('#c08480', '#8a6a80'), x, y - bh, bw, Math.max(1, s * 0.08));
          if (s > 3) for (let q = 0; q < 3; q++) if (r() < 0.6) spark(x + 1 + r() * (bw * 0.6), y - bh + 1 + r() * (bh - 2), 1, 0.8);
        }
      }
    }
    // towers standing up out of the haze: [x, width, height, top]
    const towers = (list: Array<[number, number, number, number]>, base: string, lit: string, y0: number) =>
      list.forEach(([x, w, h, top]) => {
        px(g, base, x, y0 - h, w, h);
        px(g, lit, x + w - Math.max(1, Math.round(w * 0.3)), y0 - h, Math.max(1, Math.round(w * 0.3)), h);
        if (top === 1) {
          px(g, base, x + 1, y0 - h - 2, w - 2, 2);
          px(g, lit, x + 2, y0 - h - 4, w - 4, 2);
        } else if (top === 2) px(g, base, x + Math.floor(w / 2), y0 - h - 6, 1, 6);
        for (let yy = y0 - h + 2; yy < y0 - 2; yy += 2) for (let xx = x + 1; xx < x + w - 1; xx += 2) if (r() < 0.34) spark(xx, yy, 1, 0.75);
      });
    const DT = W * 0.29;
    towers(
      [
        [-52, 7, 12, 0], [-42, 8, 20, 0], [-35, 7, 28, 0], [-27, 9, 36, 0], [-19, 7, 30, 2], [-13, 9, 50, 1], [-2, 8, 40, 0],
        [4, 8, 46, 0], [13, 9, 54, 2], [21, 7, 34, 0], [28, 9, 42, 0], [38, 7, 26, 1], [45, 9, 19, 0], [56, 6, 12, 0], [64, 8, 9, 0],
      ].map(([x, w, h, k]) => [Math.round(DT + x), w, h, k] as [number, number, number, number]),
      '#7c5476',
      '#d98a78',
      hz + 5,
    );
    // the towers further west, nearer and fewer
    towers(
      [[0, 9, 26, 0], [11, 11, 34, 0], [24, 8, 22, 0], [34, 12, 30, 0], [50, 9, 16, 0]].map(([x, w, h, k]) => [Math.round(W * 0.845 + x), w, h, k] as [number, number, number, number]),
      '#6c4668',
      '#e8986c',
      hz + 9,
    );
    // a line of mid-rises along the boulevard between them
    for (let i = 0; i < 34; i++) towers([[Math.round(W * 0.36 + r() * W * 0.46), 3 + Math.floor(r() * 5), 4 + Math.floor(r() * 9), 0]], '#84586e', '#d08a78', hz + 6 + Math.floor(r() * 5));
    // the haze lies over the far half of it all
    const haze = g.createLinearGradient(0, hz - 34, 0, hz + 60);
    haze.addColorStop(0, 'rgba(255,180,120,0)');
    haze.addColorStop(0.36, 'rgba(255,180,128,0.42)');
    haze.addColorStop(1, 'rgba(220,130,120,0)');
    g.fillStyle = haze;
    g.fillRect(0, hz - 34, W, 94);
  });
  // the streets: long lines of lights running straight away to the horizon, crossed by the avenues
  const VX = W * 0.47;
  for (let i = -26; i <= 26; i++) {
    const big = i % 4 === 0;
    for (let d = 70; d > 1.9; d *= big ? 0.972 : 0.95) {
      const x = VX + (i * 150 + 20) / d;
      const y = hz + 430 / d;
      if (x < 0 || x > W || r() < (big ? 0.06 : 0.45)) continue;
      spark(x + (r() - 0.5) * 1.5, y, d < 7 && big ? 2 : 1, Math.min(1, (big ? 0.95 : 0.55) * (0.55 + 6 / d)));
      // traffic on the big ones: coming one side, going the other
      if (big && r() < 0.5) spark(x + 14 / d + 1, y, 1, 0.8, i % 8 === 0 ? '#ff5a3a' : '#fff4dc');
    }
  }
  for (let d = 52; d > 2; d *= 0.8) {
    const y = hz + 430 / d;
    for (let x = r() * 6; x < W; x += Math.max(3, (30 / d) * (0.7 + r()))) if (r() < 0.72) spark(x, y + (r() < 0.2 ? 1 : 0), 1, 0.35 + Math.min(0.55, 3 / d));
  }
  for (let i = 0; i < 1500; i++) spark(r() * W, hz + 6 + Math.pow(r(), 1.8) * (H - hz - 6), 1, 0.25 + r() * 0.5);
  const night = new THREE.CanvasTexture(lights);
  night.colorSpace = THREE.SRGBColorSpace;
  [day, night].forEach((t) => {
    t.magFilter = THREE.NearestFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
  });
  return { day, night };
};

/** The garden on the edge of the drop: two palms, agaves, long grass, and a pair of wire chairs by the pool. */
const gardenTex = () => {
  const [W, H] = [680, 160];
  const S = W / GARDEN.w;
  const at = (y: number) => (GARDEN.y1 - y) * S;
  const t = canvasTexture(W, H, (g) => {
    const r = seeded(8);
    g.clearRect(0, 0, W, H);
    const DARK = '#1c1a26';
    const RIM = '#8a4a3c';
    const palm = (x: number, h: number, lean: number) => {
      const top = at(h);
      const y0 = H;
      for (let y = y0; y > top; y--) {
        const k = (y0 - y) / (y0 - top);
        const cx = x + lean * k * k;
        px(g, DARK, cx, y, 4 - k * 1.5, 1);
        px(g, RIM, cx + 3 - k * 1.4, y, 1, 1);
      }
      for (let f = 0; f < 17; f++) {
        const a = -Math.PI * 1.12 + (f / 16) * Math.PI * 1.24;
        const l = 26 + r() * 9;
        for (let k = 0; k < 1; k += 0.03) {
          const fx = x + lean + 1 + Math.cos(a) * l * k;
          const fy = top + Math.sin(a) * l * k * 0.75 + 20 * k * k;
          px(g, f % 3 === 0 && k > 0.2 ? '#4a2c34' : DARK, fx, fy, 1, 1);
          const d = 2 + 6 * Math.sin(k * Math.PI);
          px(g, DARK, fx, fy, 1, d);
        }
      }
    };
    const agave = (x: number, y: number, s: number) => {
      for (let k = 0; k < 11; k++) {
        const a = -Math.PI * (0.06 + (k / 10) * 0.88);
        g.strokeStyle = k > 6 ? '#5a4650' : k % 2 ? '#2c2c3c' : '#38384a';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + Math.cos(a) * s * 0.6, y + Math.sin(a) * s * 0.8, x + Math.cos(a) * s, y + Math.sin(a) * s * 0.85);
        g.stroke();
      }
    };
    /** The slope's edge, by x: high at the left, away under the pool, up again at the far right. */
    const edge = (x: number) => {
      const u = x / W;
      return u < 0.42 ? 0.35 - 1.9 * Math.pow(u / 0.42, 1.6) : u > 0.86 ? -1.6 + ((u - 0.86) / 0.14) * 2.1 : -1.6;
    };
    for (let x = 0; x < W; x++) {
      const y = at(edge(x)) + Math.sin(x * 0.13) * 2;
      px(g, DARK, x, y, 1, H - y);
      if (r() < 0.75) {
        const l = 4 + r() * 11;
        for (let k = 0; k < l; k++) px(g, k > l * 0.6 ? '#7a4a44' : '#2a2430', x + ((x % 5) - 2) * 0.07 * k, y - k, 1, 1);
      }
    }
    palm(W * 0.11, 4.3, 9);
    palm(W * 0.165, 3.3, -7);
    palm(W * 0.95, 3.6, -10);
    ([[0.07, 14], [0.27, 12], [0.34, 9], [0.905, 12]] as Array<[number, number]>).forEach(([u, s]) => agave(u * W, at(edge(u * W)) + 2, s));
  });
  t.magFilter = THREE.NearestFilter;
  return t;
};

/** The view, seen through a wall of glass at z = `Z`, from `x0` to `x1` and `y0` to `y1` (one per pane run). */
export function* cityView(kit: RoomKit, Z: number, runs: Array<[number, number]>, y0: number, y1: number, deckY: number): Generator<void> {
  const { add, roomTicks, room } = kit;
  const { day, night } = cityTex();
  const mat = new THREE.ShaderMaterial({
    depthWrite: false, // the terrace's things stand behind it (moodPatio.ts)
    uniforms: { t: { value: 0 }, day: { value: day }, night: { value: night }, garden: { value: gardenTex() } },
    vertexShader: `varying vec3 vP; varying vec3 vEye;
      void main(){
        vP = position;
        vEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `uniform float t; uniform sampler2D day; uniform sampler2D night; uniform sampler2D garden;
      varying vec3 vP; varying vec3 vEye;
      const float Z = ${Z.toFixed(3)};
      const float DECK = ${deckY.toFixed(3)};
      const float ROOF = ${(y1 + 0.14).toFixed(3)};
      const vec4 SHADE[${PATIO_SHADE.length}] = vec4[${PATIO_SHADE.length}](${PATIO_SHADE.map((q) => `vec4(${q.map((n) => n.toFixed(2)).join(', ')})`).join(', ')});
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      vec3 city(vec2 p){
        // (looking out, left is +x)
        vec2 uv = vec2(0.5 - p.x / ${CITY.w.toFixed(1)}, (p.y - (${CITY.y0.toFixed(1)})) / ${(CITY.y1 - CITY.y0).toFixed(1)});
        uv = clamp(uv, 0.002, 0.998);
        vec2 cell = floor(uv * vec2(560.0, 230.0));
        float tw = 0.82 + 0.18 * sin(t * (0.5 + hash(cell)) + hash(cell + 3.0) * 6.28);
        vec3 c = texture2D(day, uv).rgb + texture2D(night, uv).rgb * tw * 1.7;
        // planes lined up on their way in to land, one behind the other
        for (int i = 0; i < 3; i++) {
          float k = fract(t * 0.006 + float(i) * 0.31);
          vec2 at = vec2(mix(0.2, 0.66, k), mix(0.72, 0.505, k));
          vec2 d = abs(uv - at) * vec2(560.0, 230.0);
          c += vec3(1.0, 0.95, 0.8) * step(max(d.x, d.y), 0.55) * smoothstep(0.0, 0.06, k) * smoothstep(1.0, 0.94, k);
        }
        return c;
      }
      void main(){
        vec3 dir = normalize(vP - vEye);
        float per = 1.0 / max(dir.z, 0.05);
        vec3 far = vP + dir * per * ${CITY.d.toFixed(2)};
        vec3 col = city(far.xy);
        // the garden's edge
        vec2 g = (vP + dir * per * ${GARDEN.d.toFixed(2)}).xy;
        vec2 gu = vec2(0.5 - g.x / ${GARDEN.w.toFixed(1)}, (g.y - (${GARDEN.y0.toFixed(1)})) / ${(GARDEN.y1 - GARDEN.y0).toFixed(1)});
        if (gu.x > 0.0 && gu.x < 1.0 && gu.y < 1.0) {
          vec4 gc = texture2D(garden, vec2(gu.x, max(gu.y, 0.01)));
          if (gc.a > 0.5) col = gc.rgb;
        }
        // down: the terrace and the pool, lying along the edge
        if (dir.y < -0.001) {
          vec3 p = vP + dir * ((DECK - vP.y) / dir.y);
          float out1 = p.z - Z;
          bool pool = out1 > ${POOL.near.toFixed(2)} && out1 < ${POOL.far.toFixed(2)} && p.x < ${POOL.x1.toFixed(2)} && p.x > ${POOL.x0.toFixed(2)};
          bool rim = out1 > 0.95 && out1 < 5.45 && p.x < 1.75 && p.x > -10.75;
          if (pool) {
            vec2 q = floor(p.xz * 14.0) / 14.0;
            float rip = sin(q.x * 5.0 + t * 0.7) * sin(q.y * 7.0 - t * 0.5) + 0.5 * sin((q.x + q.y) * 11.0 + t * 0.9);
            vec3 up = vec3(dir.x, -dir.y, dir.z);
            vec3 m = p + up / max(up.z, 0.05) * 12.0;
            vec3 sky = city(vec2(m.x + rip * 0.25, max(m.y, ${HORIZON.toFixed(1)}) + 0.25 + rip * 0.18));
            // the wall along the far side stands in the water upside down, tiles and all
            float high = (${POOL.far.toFixed(2)} - out1) * up.y / max(up.z, 0.05) + rip * 0.03;
            sky = mix(sky, high < 0.2 ? vec3(0.10, 0.34, 0.36) : vec3(0.36, 0.22, 0.17), 0.7 * smoothstep(${(POOL.wall + 0.16).toFixed(2)}, 0.1, high));
            float f = pow(1.0 - clamp(-dir.y, 0.0, 1.0), 3.0);
            float line = step(0.72, rip);
            col = mix(vec3(0.02, 0.33, 0.36) + line * vec3(0.05, 0.16, 0.15), sky, 0.18 + 0.72 * f);
          } else if (rim) col = vec3(0.44, 0.27, 0.19);
          else if (out1 < 0.95 || (out1 < ${PATIO.out.toFixed(2)} && p.x >= ${PATIO.x0.toFixed(2)} && p.x < ${PATIO.x1.toFixed(2)})) {
            // big pale slabs, no two quite the same, dark joints between them
            vec2 slab = vec2(p.x / 1.4, out1 / 0.95);
            float seam = step(0.985, fract(slab.x)) + step(0.97, fract(slab.y));
            col = vec3(0.30, 0.18, 0.14) * (0.9 + 0.22 * hash(floor(slab)) + 0.05 * hash(floor(p.xz * 22.0))) * (1.0 - 0.3 * min(1.0, seam));
            // the rug under the seats: flat-woven bands, one inside the next, with a fringe at each end
            vec2 rq = vec2(p.x, out1) - vec2(${PATIO.fire.map((n) => n.toFixed(2)).join(', ')});
            vec2 rh = vec2(${PATIO.rug.map((n) => n.toFixed(2)).join(', ')});
            float ends = abs(rq.x) - rh.x;
            if (abs(rq.y) < rh.y && ends < 0.1) {
              vec2 thread = floor(rq * vec2(42.0, 60.0));
              float knot = 0.86 + 0.2 * hash(thread) + 0.06 * mod(thread.x + thread.y, 2.0);
              if (ends > 0.0) { if (fract(rq.y * 14.0) < 0.55) col = vec3(0.42, 0.29, 0.19) * knot; }
              else {
                float in1 = min(rh.x - abs(rq.x), rh.y - abs(rq.y));
                float round1 = length(max(vec2(0.55) - (rh - abs(rq)), 0.0));
                float band = floor((round1 > 0.0 ? 0.55 - round1 : in1) / 0.13);
                float k1 = mod(band, 5.0);
                vec3 dye = band < 0.0 ? vec3(0.13, 0.05, 0.03) : k1 < 1.0 ? vec3(0.20, 0.07, 0.035) : k1 < 2.0 ? vec3(0.42, 0.15, 0.04) : k1 < 3.0 ? vec3(0.45, 0.27, 0.08) : k1 < 4.0 ? vec3(0.44, 0.31, 0.20) : vec3(0.05, 0.16, 0.15);
                col = dye * knot;
              }
            }
            for (int i = 0; i < ${PATIO_SHADE.length}; i++) {
              vec2 q = (vec2(p.x + 0.12, out1 + 0.1) - SHADE[i].xy) / SHADE[i].zw;
              col *= 1.0 - 0.5 * smoothstep(1.25, 0.45, max(length(q), 0.72 * max(abs(q.x), abs(q.y)) + 0.28));
            }
            // light on it: the room behind you, and the fire
            col *= 1.0 + 0.55 * exp(-out1 / 1.6);
            float f = length(vec2(p.x, out1) - vec2(${PATIO.fire.map((n) => n.toFixed(2)).join(', ')}));
            col += vec3(0.50, 0.19, 0.05) * (0.9 + 0.1 * sin(t * 7.0) * sin(t * 4.3)) * smoothstep(0.35, 0.8, f) * exp(-f / 0.95);
          }
        }
        // up: the roof runs on out past the glass, ribbed steel with a pale edge, the low sun on its underside
        if (dir.y > 0.001) {
          vec3 p = vP + dir * ((ROOF - vP.y) / dir.y);
          float o = p.z - Z;
          if (o < 2.3) col = mix(vec3(0.20, 0.10, 0.08), vec3(0.62, 0.30, 0.16), o / 2.3) * (0.72 + 0.28 * step(0.3, fract(p.x / 0.32)));
          else if (o < 2.42) col = vec3(0.85, 0.62, 0.46);
        }
        // the glass itself: a faint warm sheen low down, from the room behind you
        col = mix(col, vec3(0.30, 0.12, 0.05), 0.05);
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  runs.forEach(([a, b]) => {
    // (corners in the room's own coordinates, so the shader's lines of sight are too)
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([b, y0, Z, a, y0, Z, a, y1, Z, b, y1, Z], 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.computeVertexNormals();
    add(geo, mat as unknown as THREE.Material, 0, 0, 0).renderOrder = -10;
  });
  yield;
  yield* moodPatio(kit, Z, deckY, y1 + 0.14);
  roomTicks.push({ room, tick: (_dt, t) => void (mat.uniforms.t.value = t) });
}

/** Low sun lying across a floor or up a wall (a shape in the room's coordinates, lifted by `y`), striped by the window's posts: it brightens what's under it. */
export function sunOnFloor(kit: RoomKit, geo: THREE.BufferGeometry, y: number, Z: number, posts: number[], solid: [number, number], strength: number) {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
    uniforms: { posts: { value: posts }, k: { value: strength } },
    vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float posts[${posts.length}]; uniform float k; varying vec3 vP;
      void main(){
        float d = ${Z.toFixed(2)} - vP.z;
        // the sun's off to the right, so its light leans to the left as it comes in
        float x = vP.x - d * 0.34;
        float s = 1.0;
        float soft = 0.04 + d * 0.02;
        for (int i = 0; i < ${posts.length}; i++) s *= 1.0 - (1.0 - smoothstep(0.06, 0.06 + soft, abs(x - posts[i]))) * 0.8;
        s *= 1.0 - smoothstep(${solid[0].toFixed(2)} - soft, ${solid[0].toFixed(2)}, x) * (1.0 - smoothstep(${solid[1].toFixed(2)}, ${solid[1].toFixed(2)} + soft, x));
        s *= smoothstep(${(-Math.abs(posts[0])).toFixed(2)} - soft, ${(-Math.abs(posts[0])).toFixed(2)} + soft, x);
        s *= 1.0 - smoothstep(2.2, 3.1, vP.y);
        gl_FragColor = vec4(vec3(1.0, 0.55, 0.26) * s * k * exp(-d / 9.0), 1.0);
      }`,
  });
  const m = kit.add(geo, mat as unknown as THREE.Material, 0, y, 0);
  m.renderOrder = 1;
  return m;
}
