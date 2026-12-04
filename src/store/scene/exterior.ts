import * as THREE from 'three';
import { disposeScene, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, labelTexture, px } from '../engine/textures';
import { phaseFor, prefersReducedMotion, type Phase } from '../engine/timeOfDay';
import { neonOpenTexture, neonWordTexture } from '../engine/neon';

/**
 * The strip-mall storefront. Two letters of the UNPLAYED sign flicker; the sky, lamps and window
 * glow follow the player's clock unless a phase is forced.
 */
export interface ExteriorOptions {
  phase?: Phase | 'auto';
  onPhase?: (phase: Phase, auto: boolean) => void;
  /** Fires once the walk to the door finishes. */
  onEntered?: () => void;
}

export interface ExteriorStage extends Stage {
  enter(): void;
  setPhase(phase: Phase | 'auto'): void;
  /** Hit-test at normalized device coords. */
  hit(ndc: THREE.Vector2): 'door' | null;
}

type PhaseLook = {
  sky: number; fog: number; amb: [number, number]; dir: [number, number, number, number, number];
  stars: boolean; clouds: boolean; orb: [number, number, number, number]; lamp: number; bulb: number;
  win: number; door: number; lot: number; sign: number; spill: number;
};

const LOOKS: Record<Phase, PhaseLook> = {
  night: { sky: 0x0d0b1e, fog: 0x0d0b1e, amb: [0x5a5a9a, 0.9], dir: [0x9fb0ff, 0.5, -6, 10, 8], stars: true, clouds: false, orb: [0xf2ecc8, -12, 15, -30], lamp: 18, bulb: 0xffb35a, win: 0x86b4c6, door: 0xb8e0e8, lot: 0x24222c, sign: 1, spill: 6 },
  dawn: { sky: 0x9fb4e0, fog: 0xd8b4c0, amb: [0xb8b0d0, 1.05], dir: [0xffc8a0, 1.1, 12, 3, 6], stars: false, clouds: true, orb: [0xffd0a0, 16, 4, -30], lamp: 4, bulb: 0xffc070, win: 0x9ab8c8, door: 0xa8c8d4, lot: 0x34323c, sign: 0.5, spill: 2 },
  day: { sky: 0x7ec8f0, fog: 0xa8d8f0, amb: [0xe8eef6, 1.7], dir: [0xfff4dc, 2.4, 6, 12, 10], stars: false, clouds: true, orb: [0xfff6d0, 9, 16, -30], lamp: 0, bulb: 0x6a604c, win: 0x4f7282, door: 0x5f8494, lot: 0x403e48, sign: 0.15, spill: 0.4 },
  dusk: { sky: 0x4a2f62, fog: 0x8a5070, amb: [0x9a7aa8, 1.0], dir: [0xff9a6a, 1.0, -12, 3, 6], stars: false, clouds: true, orb: [0xff8a50, -16, 3.5, -30], lamp: 12, bulb: 0xffb35a, win: 0x92b6c6, door: 0xb0d4dc, lot: 0x2e2a36, sign: 0.8, spill: 4 },
};

const POSTERS: Array<[string, string, string, (g: CanvasRenderingContext2D) => void]> = [
  ['DUST|KNIGHT', '#2b1e4a', '#ffd866', (g) => { px(g, '#c9d1c9', 22, 22, 4, 26); px(g, '#ffd866', 18, 44, 12, 3); px(g, '#8a5a2b', 22, 47, 4, 8); }],
  ['BACKLOG|BLASTER', '#0e2a3a', '#a3f7bf', (g) => { px(g, '#a3f7bf', 20, 30, 8, 14); px(g, '#ef5dff', 14, 40, 20, 4); px(g, '#ffd866', 22, 46, 4, 6); }],
  ['TUTORIAL|ISLAND', '#1d4e5a', '#ffd866', (g) => { px(g, '#e9c46a', 10, 46, 28, 6); px(g, '#8a5a2b', 22, 30, 3, 16); px(g, '#2ed3b7', 14, 26, 20, 5); }],
  ["SALE|SEASON '97", '#5a1420', '#f6f3ea', (g) => { px(g, '#ffd866', 14, 26, 20, 16); px(g, '#f6f3ea', 22, 44, 4, 8); }],
];

export function buildExterior(opts: ExteriorOptions = {}): ExteriorStage {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(LOOKS.night.sky);
  scene.fog = new THREE.Fog(LOOKS.night.fog, 16, 40);
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });
  const add = <T extends THREE.Material | THREE.Material[]>(geo: THREE.BufferGeometry, mat: T, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    scene.add(m);
    return m;
  };
  const box = (w: number, h: number, d: number, mat: THREE.Material, x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const label = (text: string, w: number, h: number, bg: string, fg: string, size: number, x: number, y: number, z: number, lit = true) => {
    const t = labelTexture(text, size, bg, fg);
    return add(new THREE.PlaneGeometry(w, h), lit ? new THREE.MeshBasicMaterial({ map: t }) : lam(0xffffff, { map: t }), x, y, z);
  };

  const amb = new THREE.AmbientLight(0x5a5a9a, 0.9);
  scene.add(amb);
  const sun = new THREE.DirectionalLight(0x9fb0ff, 0.5);
  scene.add(sun);
  const orb = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), new THREE.MeshBasicMaterial({ color: 0xf2ecc8, fog: false }));
  scene.add(orb);
  const clouds = new THREE.Group();
  scene.add(clouds);
  [[-14, 11, -24, 6], [4, 13, -28, 8], [16, 10, -22, 5]].forEach(([x, y, z, w]) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.9, 1), new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false }));
    m.position.set(x, y, z);
    clouds.add(m);
    const m2 = m.clone();
    m2.scale.set(0.6, 1, 1);
    m2.position.y += 0.7;
    m2.position.x += 0.6;
    clouds.add(m2);
  });
  const starPos: number[] = [];
  for (let i = 0; i < 160; i++) starPos.push(-40 + ((i * 37) % 80), 8 + ((i * 13) % 14), -20 - ((i * 7) % 10));
  const sg = new THREE.BufferGeometry();
  sg.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: 0xd8dcff, size: 2, sizeAttenuation: false, fog: false }));
  scene.add(stars);

  // lot, sidewalk, curb, stalls
  const lotMat = lam(0x24222c);
  add(new THREE.PlaneGeometry(80, 40), lotMat, 0, 0, 10).rotation.x = -Math.PI / 2;
  box(40, 0.18, 3, lam(0x4a4858), 0, 0.09, 1.5);
  box(40, 0.2, 0.25, lam(0x6a6878), 0, 0.1, 3.1);
  const paint = lam(0xd8d6e0);
  for (let x = -15; x <= 15; x += 3) box(0.12, 0.01, 4.2, paint, x, 0.01, 6.4);
  box(30, 0.01, 0.12, paint, 0, 0.01, 8.5);

  // strip mall: closed neighbours and the store
  const stucco = lam(0x6d6a7a);
  const trim = lam(0x3b3848);
  box(36, 4.6, 6, stucco, 0, 2.3, -3);
  box(36, 0.5, 6.2, trim, 0, 4.85, -3);
  [-10.5, 10.5].forEach((x, i) => {
    box(7, 2.4, 0.1, lam(0x1c1b26), x, 1.4, 0.02);
    label(i ? 'PAWN & GOLD' : 'COIN LAUNDRY', 5, 0.7, '#2a2834', '#4a4858', 26, x, 3.6, 0.03, false);
    label('CLOSED', 1.2, 0.3, '#1c1b26', '#5a2a2a', 18, x + 2.4, 1.9, 0.05, false);
  });
  [-6.6, 6.6].forEach((x) => box(0.3, 4.6, 0.3, trim, x, 2.3, 0.05));

  // windows, posters, vinyl lettering, OPEN neon, hours card
  const win = new THREE.MeshBasicMaterial({ color: 0x86b4c6 });
  [-3.9, 3.9].forEach((x) => {
    box(4.6, 2.5, 0.05, win, x, 1.45, 0.02);
    box(4.8, 0.12, 0.2, trim, x, 2.75, 0.05);
    box(4.8, 0.3, 0.2, trim, x, 0.15, 0.05);
  });
  POSTERS.forEach(([title, bg, fg, draw], i) => {
    const t = canvasTexture(48, 68, (g, w, h) => {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      draw(g);
      g.fillStyle = fg;
      g.font = 'bold 7px monospace';
      g.textAlign = 'center';
      title.split('|').forEach((l, k) => g.fillText(l, w / 2, 9 + k * 8));
    });
    add(new THREE.PlaneGeometry(0.75, 1.05), new THREE.MeshBasicMaterial({ map: t }), [-5.4, -4.4, 4.4, 5.4][i], 1.35, 0.05);
  });
  label('NOW RENTING · PC GAMES', 4.2, 0.32, '#9fc8d8', '#ef5dff', 20, -3.9, 2.42, 0.05);
  label('NEW ARRIVALS WEEKLY', 4.2, 0.32, '#9fc8d8', '#2b1e4a', 20, 3.9, 2.42, 0.05);
  const openSign = add(new THREE.PlaneGeometry(1.3, 0.57), new THREE.MeshBasicMaterial({ map: neonOpenTexture(), transparent: true, depthWrite: false }), -2.3, 1.8, 0.07);
  const hrs = canvasTexture(32, 40, (g) => {
    px(g, '#f6f3ea', 0, 0, 32, 40);
    g.fillStyle = '#1b1c22';
    g.font = '5px monospace';
    ['HOURS', 'MON-SUN', 'WHENEVER', '', 'NO LATE', 'FEES*', '*LIES'].forEach((l, i) => g.fillText(l, 3, 7 + i * 5));
  });
  add(new THREE.PlaneGeometry(0.32, 0.4), new THREE.MeshBasicMaterial({ map: hrs }), 1.25, 1.3, 0.06);

  // glass door
  const doorMat = new THREE.MeshBasicMaterial({ color: 0xb8e0e8 });
  const door = box(1.9, 2.6, 0.05, doorMat, 0, 1.3, 0.02);
  box(0.12, 2.7, 0.18, trim, -0.98, 1.35, 0.05);
  box(0.12, 2.7, 0.18, trim, 0.98, 1.35, 0.05);
  box(2.1, 0.14, 0.18, trim, 0, 2.7, 0.05);
  box(0.04, 2.5, 0.06, trim, 0, 1.3, 0.06);
  const chrome = lam(0xd7d9de);
  box(0.06, 0.4, 0.06, chrome, -0.15, 1.2, 0.12);
  box(0.06, 0.4, 0.06, chrome, 0.15, 1.2, 0.12);
  const spill = [-3.9, 0, 3.9].map((x) => {
    const l = new THREE.PointLight(0xbfe8ff, 6, 6);
    l.position.set(x, 1.6, 1.2);
    scene.add(l);
    return l;
  });

  // the sign: UNPLAYED in neon tube on a raceway, with P and E on their last legs (engine/neon)
  box(8.6, 1.35, 0.5, lam(0x625f72), 0, 3.6, 0.1); // fascia, same stucco family as the building
  box(8.8, 0.08, 0.55, lam(0xa3f7bf), 0, 2.9, 0.12);
  box(7.4, 0.07, 0.06, lam(0x4a4658), 0, 3.32, 0.38); // raceway the letters mount on, tucked under them
  const word = 'UNPLAYED';
  const on = new THREE.Color(1, 1, 1); // brightness only: the tubes carry their own colour
  const tubeStyle = { color: 'rgba(255,107,255,0.95)', core: '#ffe4ff', width: 9 };
  const letters = [...word].map((ch, i) => {
    const lit = neonWordTexture(ch, tubeStyle, { w: 128, h: 160 });
    const unlit = neonWordTexture(ch, tubeStyle, { w: 128, h: 160, lit: false });
    const mesh = add(new THREE.PlaneGeometry(0.96, 1.2), new THREE.MeshBasicMaterial({ map: lit, transparent: true, depthWrite: false }), -3.5 + i, 3.62, 0.44);
    return { mesh, lit, unlit };
  });
  const signLight = new THREE.PointLight(0xef5dff, 10, 9);
  signLight.position.set(0, 3.4, 1.6);
  scene.add(signLight);
  const flick = [2, 6];
  let signBoost = 1;

  // night drop, street lamp, a parked hatchback
  box(0.8, 1.2, 0.7, lam(0x2c4a8a), 5.6, 0.78, 2.2);
  box(0.55, 0.06, 0.1, lam(0x0b0b0b), 5.6, 1.15, 2.56);
  label('GAME RETURNS', 0.7, 0.16, '#2c4a8a', '#f6f3ea', 14, 5.6, 0.85, 2.56, false);
  box(0.14, 5.2, 0.14, trim, -6.8, 2.6, 4.2);
  box(1.2, 0.1, 0.12, trim, -6.3, 5.15, 4.2);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffb35a });
  box(0.5, 0.14, 0.3, bulbMat, -5.8, 5.05, 4.2);
  const lamp = new THREE.PointLight(0xffa040, 18, 12);
  lamp.position.set(-5.8, 4.6, 4.2);
  scene.add(lamp);
  const car = new THREE.Group();
  car.position.set(7.6, 0, 6.4);
  car.rotation.y = -0.12;
  scene.add(car);
  const body = lam(0x2ed3b7);
  const tyre = lam(0x10141c);
  const glass = lam(0x1b2a3a);
  ([[2.0, 0.6, 3.8, 0, 0.55, 0, body], [1.8, 0.55, 2.0, 0, 1.1, 0.3, body], [1.82, 0.42, 1.6, 0, 1.12, 0.35, glass]] as const).forEach(([w, h, d, x, y, z, m]) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    car.add(mesh);
  });
  [[-0.9, -1.2], [0.9, -1.2], [-0.9, 1.2], [0.9, 1.2]].forEach(([x, z]) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.25, 8), tyre);
    m.rotation.z = Math.PI / 2;
    m.position.set(x, 0.33, z);
    car.add(m);
  });

  // time of day
  let forced: Phase | 'auto' = opts.phase ?? 'auto';
  let current: Phase | '' = '';
  const apply = (k: Phase) => {
    if (k === current) return;
    current = k;
    const c = LOOKS[k];
    (scene.background as THREE.Color).setHex(c.sky);
    (scene.fog as THREE.Fog).color.setHex(c.fog);
    amb.color.setHex(c.amb[0]);
    amb.intensity = c.amb[1];
    sun.color.setHex(c.dir[0]);
    sun.intensity = c.dir[1];
    sun.position.set(c.dir[2], c.dir[3], c.dir[4]);
    stars.visible = c.stars;
    clouds.visible = c.clouds;
    orb.material.color.setHex(c.orb[0]);
    orb.position.set(c.orb[1], c.orb[2], c.orb[3]);
    lamp.intensity = c.lamp;
    bulbMat.color.setHex(c.bulb);
    win.color.setHex(c.win);
    doorMat.color.setHex(c.door);
    lotMat.color.setHex(c.lot);
    on.setScalar(c.sign >= 0.8 ? 1 : c.sign >= 0.5 ? 0.85 : 0.6); // washed out by daylight
    signBoost = c.sign;
    spill.forEach((l) => (l.intensity = c.spill));
    opts.onPhase?.(k, forced === 'auto');
  };
  const tick = () => apply(forced === 'auto' ? phaseFor(new Date()) : forced);
  tick();
  const clock = window.setInterval(tick, 60_000);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
  const reduce = prefersReducedMotion();
  const flickState = flick.map(() => ({ next: 0, until: 0 }));
  let walk = 0;
  let entering = false;
  let entered = false;
  let t0 = -1;
  const raycaster = new THREE.Raycaster();

  return {
    scene,
    camera,
    update(dt, t) {
      if (t0 < 0) t0 = t;
      const now = t * 1000;
      flick.forEach((idx, k) => {
        const s = flickState[k];
        if (!reduce && now > s.next) {
          s.until = now + 60 + Math.random() * 380;
          s.next = now + 600 + Math.random() * (k ? 3200 : 2200);
        }
        const dark = !reduce && now < s.until && Math.sin(now * 0.09 + k) > -0.3;
        const l = letters[idx];
        l.mesh.material.map = dark ? l.unlit : l.lit;
      });
      letters.forEach((l) => l.mesh.material.color.copy(on));
      const lit = letters.filter((l) => l.mesh.material.map === l.lit).length;
      signLight.intensity = (6 + lit * 0.6) * signBoost;
      openSign.material.color.setScalar(Math.sin((t - t0) * 1.3) > 0.985 ? 0.4 : 1);
      const goal = entering ? 1 : 0;
      walk += (goal - walk) * Math.min(1, dt * (reduce ? 8 : 2.4));
      if (entering && !entered && walk > 0.97) {
        entered = true;
        opts.onEntered?.();
      }
      const sway = reduce ? 0 : Math.sin((t - t0) * 0.25) * 0.35;
      camera.position.set(0.4 + sway * (1 - walk), 1.7, 11.5 - walk * 10);
      camera.lookAt(0, 2.15 - walk * 0.7, 0);
    },
    enter() {
      entering = true;
    },
    setPhase(k) {
      forced = k;
      current = '';
      tick();
    },
    hit(ndc) {
      raycaster.setFromCamera(ndc, camera);
      return raycaster.intersectObject(door, false).length ? 'door' : null;
    },
    dispose() {
      window.clearInterval(clock);
      disposeScene(scene);
    },
  };
}
