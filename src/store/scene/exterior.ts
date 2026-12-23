import * as THREE from 'three';
import { disposeScene, HI_RES_LAYER, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, labelTexture, px } from '../engine/textures';
import { phaseFor, prefersReducedMotion, type Phase } from '../engine/timeOfDay';
import { neonOpenTexture, neonWordTexture } from '../engine/neon';
import { neonFlicker } from '../engine/sfx';
import { loadProp } from '../engine/props';
import { gradeCardTexture } from '../engine/gradeCard';
import type { DustGrade } from '../lib/dustGrade';
import { assetUrl } from '../engine/assets';
import { windowLettering } from '../lib/visit';
import {
  asphaltTexture,
  bulkheadTileTexture,
  concreteTexture,
  neighborGlassTexture,
  securityGateTexture,
  stuccoTexture,
} from '../engine/exteriorSurfaces';
import { buildHatchback, buildLotLife, buildPuddle, type LotCreature } from './lotLife';
import { buildStoreThroughGlass } from './storeThroughGlass';

const BASE = import.meta.env.BASE_URL;
const PROPS = {
  trash: `${BASE}models/props/outdoortrash.glb`,
  dropbox: `${BASE}models/props/returnboxoutside.glb`,
  news: `${BASE}models/props/newspaper.glb`,
};
/** Sam's window posters (AI-made), shrunk and sun-faded offline so the detail smears out. */
const WINDOW_POSTERS = [1, 2, 4, 3].map((n) => `${BASE}textures/posters/poster${n}.png`);
/** The lot under each light: a multiplier on the asphalt texture. */
const LOT_TINT: Record<Phase, number> = { night: 0x7a7898, dawn: 0xc8c0cc, day: 0xffffff, dusk: 0x948aa4 };

/**
 * The strip-mall storefront. Two letters of the UNPLAYED sign flicker; the sky, lamps and window
 * glow follow the player's clock unless a phase is forced.
 */
export interface ExteriorOptions {
  /** The library's dust grade: the inspection card goes on the pillar left of the door. */
  dustGrade?: DustGrade;
  phase?: Phase | 'auto';
  onPhase?: (phase: Phase, auto: boolean) => void;
  /** Fires once the walk to the door finishes. */
  onEntered?: () => void;
  /** Someone else's store: the right-hand window's vinyl reads ROSA'S LOCATION · STORE #2070 instead of NEW ARRIVALS WEEKLY (it pulses; click = their card). */
  placard?: { name: string; number: string | null; since: string | null };
}

export interface ExteriorStage extends Stage {
  enter(): void;
  setPhase(phase: Phase | 'auto'): void;
  setDustGrade(grade: DustGrade | undefined): void;
  /** Hit-test at normalized device coords. */
  hit(ndc: THREE.Vector2): 'door' | 'placard' | LotCreature | null;
  /** Click on the cat, or the birds. */
  greet(who: LotCreature): void;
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
  const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number) => add(new THREE.BoxGeometry(w, h, d), mat, x, y, z);
  const label = (text: string, w: number, h: number, bg: string, fg: string, size: number, x: number, y: number, z: number, lit = true) => {
    const t = labelTexture(text, size, bg, fg);
    return add(new THREE.PlaneGeometry(w, h), lit ? new THREE.MeshBasicMaterial({ map: t }) : lam(0xffffff, { map: t }), x, y, z);
  };

  let alive = true;
  // a sky dome: horizon (the fog color) up to the zenith, so the sky isn't one flat color
  const skyGeo = new THREE.SphereGeometry(70, 16, 12);
  const skyCols = new Float32Array(skyGeo.attributes.position.count * 3);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(skyCols, 3));
  const skyDome = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  scene.add(skyDome);
  const paintSky = (zenith: number, horizon: number) => {
    const top = new THREE.Color(zenith);
    const low = new THREE.Color(horizon);
    const c = new THREE.Color();
    const pos = skyGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const k = Math.max(0, Math.min(1, pos.getY(i) / 70 / 0.45));
      c.copy(low).lerp(top, Math.pow(k, 0.7));
      skyCols.set([c.r, c.g, c.b], i * 3);
    }
    skyGeo.attributes.color.needsUpdate = true;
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
  const lotMat = lam(0xffffff, { map: asphaltTexture(20, 10) });
  add(new THREE.PlaneGeometry(80, 40), lotMat, 0, 0, 10).rotation.x = -Math.PI / 2;
  box(40, 0.18, 3, lam(0xffffff, { map: concreteTexture(40 / 1.5, 2) }), 0, 0.09, 1.5);
  box(40, 0.2, 0.25, lam(0x7a7886), 0, 0.1, 3.1);
  const paint = lam(0xc8c6cf);
  for (let x = -15; x <= 15; x += 3) box(0.12, 0.012, 4.2, paint, x, 0.01, 6.4);
  box(30, 0.012, 0.12, paint, 0, 0.01, 8.5);
  // concrete wheel stops, one per stall, a couple knocked crooked
  const stopM = lam(0x8a8894);
  for (let x = -13.5; x <= 13.5; x += 3) {
    const w = box(1.6, 0.12, 0.2, stopM, x, 0.06, 4.75);
    w.rotation.y = Math.abs(x - 4.5) < 0.1 ? 0.12 : Math.abs(x + 10.5) < 0.1 ? -0.08 : 0;
  }

  // strip mall: the neighbors (open by day, gated after dark) and the store
  const stucco = lam(0xffffff, { map: stuccoTexture('#6f6c80') });
  const trim = lam(0x3b3848);
  // the front wall, in pieces round the store's two windows and its door (so you can see in); each piece carries on
  // the same stucco, one tile to 2 m
  const WALL = 0.3;
  const wall = (x0: number, x1: number, y0: number, y1: number) => {
    const geo = new THREE.BoxGeometry(x1 - x0, y1 - y0, WALL);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const across = Math.floor(i / 4) < 2 ? pos.getZ(i) : pos.getX(i) + (x0 + x1) / 2;
      uv.setXY(i, across / 2, (pos.getY(i) + (y0 + y1) / 2) / 2);
    }
    add(geo, stucco, (x0 + x1) / 2, (y0 + y1) / 2, -WALL / 2);
  };
  wall(-18, -6.2, 0, 4.6);
  wall(6.2, 18, 0, 4.6);
  wall(-6.2, 6.2, 2.7, 4.6);
  for (const s of [-1, 1]) {
    wall(s < 0 ? -1.6 : 1, s < 0 ? -1 : 1.6, 0, 2.7);
    wall(s < 0 ? -6.2 : 1.6, s < 0 ? -1.6 : 6.2, 0, 0.3);
  }
  box(36, 0.5, 6.2, trim, 0, 4.85, -3);
  const neighbors = ([
    [-10.5, 'laundry', 'COIN LAUNDRY', '#2a6f9a', '#f6f3ea', ['dawn', 'day']],
    [10.5, 'pawn', 'PAWN & GOLD', '#ffd866', '#5a1420', ['day']],
  ] as const).map(([x, kind, name, bg, fg, hours]) => {
    const gate = securityGateTexture();
    gate.wrapS = gate.wrapT = THREE.RepeatWrapping;
    gate.repeat.set(3, 3);
    // (pictures on the front only: squeezed round the edges, they sparkle beside the store's pillars)
    const faced = (front: THREE.Material) => [trim, trim, trim, trim, front, trim];
    const gateMesh = box(7, 2.4, 0.1, faced(lam(0xffffff, { map: gate })), x, 1.4, 0.02);
    const glassM = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const glass = box(7, 2.4, 0.08, faced(glassM), x, 1.4, 0.01);
    box(7.2, 0.22, 0.3, trim, x, 2.72, 0.1); // the rolled-up gate's drum housing
    const signOn = label(name, 5, 0.7, bg, fg, 26, x, 3.6, 0.03, false);
    const signOff = label(name, 5, 0.7, '#2a2834', '#4a4858', 26, x, 3.6, 0.031, false);
    const closed = label('CLOSED', 1.2, 0.3, '#1c1b26', '#5a2a2a', 18, x + 2.4, 1.9, 0.08, false);
    const open = label('OPEN', 0.9, 0.3, '#f6f3ea', '#d7392f', 22, x + 2.6, 1.9, 0.06, false);
    const tex = new Map<Phase, THREE.CanvasTexture>();
    return {
      set(phase: Phase) {
        const isOpen = (hours as readonly Phase[]).includes(phase);
        gateMesh.visible = closed.visible = signOff.visible = !isOpen;
        glass.visible = open.visible = signOn.visible = isOpen;
        if (isOpen) {
          if (!tex.has(phase)) tex.set(phase, neighborGlassTexture(phase, kind));
          glassM.map = tex.get(phase)!;
          glassM.needsUpdate = true;
        }
      },
      dispose: () => tex.forEach((t) => t.dispose()),
    };
  });
  const pilaster = lam(0xffffff, { map: stuccoTexture('#7c788e', 0.3, 2.3) });
  [-6.6, 6.6].forEach((x) => box(0.34, 4.6, 0.34, pilaster, x, 2.3, 0.07));

  // windows, posters, vinyl lettering, OPEN neon, hours card
  const tile = lam(0xffffff, { map: bulkheadTileTexture(4.8) });
  // striped canvas awnings over the two windows, sloping out over the walk
  const awningTex = canvasTexture(48, 24, (g, w, h) => {
    for (let x = 0; x < w; x += 4) px(g, (x / 4) % 2 ? '#e8e0cc' : '#2a8f86', x, 0, 4, h);
    for (let x = 0; x < w; x += 6) px(g, 'rgba(0,0,0,0)', x, h - 3, 3, 3);
  });
  const awningM = lam(0xffffff, { map: awningTex, side: THREE.DoubleSide, alphaTest: 0.5, transparent: true });
  [-3.9, 3.9].forEach((x) => {
    box(4.8, 0.12, 0.2, trim, x, 2.75, 0.05);
    box(4.8, 0.3, 0.2, tile, x, 0.15, 0.05);
    const slope = add(new THREE.PlaneGeometry(4.9, 1.25), awningM, x, 2.66, 0.72);
    slope.rotation.x = -Math.PI / 2 + 0.33;
    const valance = add(new THREE.PlaneGeometry(4.9, 0.2), awningM, x, 2.4, 1.31);
    valance.rotation.x = 0;
    box(0.04, 0.04, 1.2, trim, x - 2.42, 2.66, 0.72).rotation.x = 0.33; // the frame's side arms
    box(0.04, 0.04, 1.2, trim, x + 2.42, 2.66, 0.72).rotation.x = 0.33;
  });
  const posterLoader = new THREE.TextureLoader();
  WINDOW_POSTERS.forEach((url, i) => {
    const m = new THREE.MeshBasicMaterial({ color: 0xb8bcc4 });
    const plane = add(new THREE.PlaneGeometry(0.75, 1.05), m, [-5.4, -4.4, 4.4, 5.4][i], 1.35 + (i % 2 ? -0.04 : 0.03), 0.05);
    plane.rotation.z = [0.015, -0.02, 0.01, -0.012][i];
    posterLoader.load(assetUrl(url), (t) => {
      if (!alive) return t.dispose();
      t.magFilter = t.minFilter = THREE.NearestFilter;
      t.generateMipmaps = false;
      t.colorSpace = THREE.SRGBColorSpace;
      m.map = t;
      m.color.setHex(0xffffff);
      m.needsUpdate = true;
    });
  });
  // vinyl lettering on the glass, just under the awnings; the text shrinks to fit rather than run off the glass
  const vinyl = (text: string, color: string, x: number) =>
    add(
      new THREE.PlaneGeometry(4.2, 0.32),
      new THREE.MeshBasicMaterial({
        transparent: true,
        alphaTest: 0.5,
        map: canvasTexture(256, 20, (g, w) => {
          g.fillStyle = color;
          g.textAlign = 'center';
          let size = 14;
          g.font = `bold ${size}px monospace`;
          while (size > 8 && g.measureText(text).width > w - 6) g.font = `bold ${--size}px monospace`;
          g.textBaseline = 'middle';
          g.fillText(text, w / 2, 10);
        }),
      }),
      x,
      2.12,
      0.052,
    );
  vinyl('NOW RENTING · PC GAMES', '#ef5dff', -3.9);
  // a visit: the right window names whose location this is, in the yellow of anything you can click
  const p = opts.placard;
  const lettering = p ? vinyl(windowLettering(p.name, p.number), '#ffd866', 3.9) : (vinyl('NEW ARRIVALS WEEKLY', '#f6f3ea', 3.9), null);
  const openSign = add(new THREE.PlaneGeometry(1.3, 0.57), new THREE.MeshBasicMaterial({ map: neonOpenTexture(), transparent: true, depthWrite: false }), -2.3, 1.8, 0.07);
  const hrs = canvasTexture(32, 40, (g) => {
    px(g, '#f6f3ea', 0, 0, 32, 40);
    g.fillStyle = '#1b1c22';
    g.font = '5px monospace';
    ['HOURS', 'MON-SUN', 'WHENEVER', '', 'NO LATE', 'FEES*', '*LIES'].forEach((l, i) => g.fillText(l, 3, 7 + i * 5));
  });
  add(new THREE.PlaneGeometry(0.32, 0.4), new THREE.MeshBasicMaterial({ map: hrs }), 1.25, 1.3, 0.06);
  // the dust inspection grade, posted where the health department would put it (once the library's in)
  const gradeM = new THREE.MeshBasicMaterial();
  const gradeCard = add(new THREE.PlaneGeometry(0.3, 0.4), gradeM, -1.3, 1.27, 0.06);
  gradeCard.rotation.z = 0.06; // taped up crooked, not quite centered on the pillar
  const setDustGrade = (g: DustGrade | undefined) => {
    gradeCard.visible = !!g;
    if (!g) return;
    gradeM.map?.dispose();
    gradeM.map = gradeCardTexture(g);
    gradeM.needsUpdate = true;
  };
  setDustGrade(opts.dustGrade);

  // glass door
  const door = box(1.9, 2.6, 0.05, trim, 0, 1.3, 0.02);
  door.visible = false; // the doorway, for clicks: the doors themselves swing (storeThroughGlass)
  box(0.12, 2.7, 0.18, trim, -0.98, 1.35, 0.05);
  box(0.12, 2.7, 0.18, trim, 0.98, 1.35, 0.05);
  box(2.1, 0.14, 0.18, trim, 0, 2.7, 0.05);
  const chrome = lam(0xd7d9de);
  const inside = buildStoreThroughGlass(scene, trim, chrome);
  const spill = [-3.9, 0, 3.9].map((x) => {
    const l = new THREE.PointLight(0xbfe8ff, 6, 6);
    l.position.set(x, 1.6, 1.2);
    scene.add(l);
    return l;
  });

  // the sign: UNPLAYED in neon tube on a raceway, with P and E on their last legs (engine/neon)
  box(8.6, 1.35, 0.5, lam(0xffffff, { map: stuccoTexture('#645f76', 4.3, 0.7) }), 0, 3.6, 0.1); // fascia, same stucco family as the building
  box(8.8, 0.08, 0.55, lam(0xa3f7bf), 0, 2.9, 0.12);
  box(7.4, 0.07, 0.06, lam(0x4a4658), 0, 3.32, 0.38); // raceway the letters mount on, tucked under them
  const word = 'UNPLAYED';
  const on = new THREE.Color(1, 1, 1); // brightness only: the tubes carry their own color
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
  // Sam's return box (its stand-in until it loads), a trash can by the door
  // the return box stands just right of the door, against the right-hand window, where you'd see it walking up
  const DROP = { x: 2.0, z: 0.75 };
  const dropStandIn = [box(0.8, 1.2, 0.7, lam(0x2c4a8a), DROP.x, 0.78, DROP.z), box(0.55, 0.06, 0.1, lam(0x0b0b0b), DROP.x, 1.15, DROP.z + 0.36)];
  const prop = (url: string, x: number, z: number, height: number, rotateY: number, then?: () => void) =>
    loadProp(url, { place: { at: [x, z], height, rotateY, y: 0.18 }, tint: 0xffffff, dither: false }).then((m) => {
      if (!m) return;
      if (!alive) return disposeScene(m);
      scene.add(m);
      then?.();
    });
  prop(PROPS.dropbox, DROP.x, DROP.z, 1.25, 0, () => dropStandIn.forEach((m) => (m.visible = false)));
  prop(PROPS.trash, -1.6, 2.45, 0.95, 0.4);
  prop(PROPS.news, -4.4, 2.55, 1.05, 0.04); // Sam's row of newspaper boxes at the curb, facing the lot
  // a payphone on the left pilaster: back plate, housing, handset, the blue PHONE topper
  const steel = lam(0x9a9ca6);
  box(0.5, 1.1, 0.05, steel, -6.6, 1.45, 0.27);
  box(0.36, 0.5, 0.16, lam(0x6e7280), -6.6, 1.35, 0.36);
  box(0.06, 0.26, 0.07, lam(0x1b1c22), -6.79, 1.38, 0.42);
  box(0.16, 0.14, 0.02, lam(0xc8ccd4), -6.6, 1.42, 0.45); // keypad
  label('PHONE', 0.46, 0.12, '#1d4f9a', '#f6f3ea', 18, -6.6, 2.07, 0.3, false);
  // power poles and sagging lines behind the roof: they're what makes it a strip mall at the edge of town
  const poleM = lam(0x2a2630);
  const poles = [-22, -9, 4, 17].map((x) => {
    box(0.26, 12, 0.26, poleM, x, 6, -11);
    box(2.4, 0.14, 0.14, poleM, x, 11.4, -11);
    return x;
  });
  const wireM = new THREE.LineBasicMaterial({ color: 0x1a1820 });
  [-1, 0, 1].forEach((k) => {
    for (let i = 0; i < poles.length - 1; i++) {
      const pts: THREE.Vector3[] = [];
      for (let s = 0; s <= 12; s++) {
        const u = s / 12;
        pts.push(new THREE.Vector3(poles[i] + (poles[i + 1] - poles[i]) * u, 11.5 - Math.sin(u * Math.PI) * 0.9, -11 + k * 0.01));
      }
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireM);
      line.position.x = k * 0.9;
      scene.add(line);
    }
  });
  box(0.14, 5.2, 0.14, trim, -6.8, 2.6, 4.2);
  box(1.2, 0.1, 0.12, trim, -6.3, 5.15, 4.2);
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffb35a });
  box(0.5, 0.14, 0.3, bulbMat, -5.8, 5.05, 4.2);
  const lamp = new THREE.PointLight(0xffa040, 18, 12);
  lamp.position.set(-5.8, 4.6, 4.2);
  scene.add(lamp);
  const car = buildHatchback();
  car.position.set(7.5, 0, 6.8);
  car.rotation.y = -0.05;
  scene.add(car);

  // the lot's own life: a puddle by the walk with the sign in it, birds, moths, and Miles on the newspaper boxes
  const reduce = prefersReducedMotion();
  const puddle = buildPuddle(neonWordTexture(word, tubeStyle, { w: 512, h: 96 }), { x: 0, y: 3.62, w: 8, h: 1.5, z: 0.44 });
  puddle.mesh.position.set(0.2, 0.02, 6.2);
  scene.add(puddle.mesh);
  const wireY = (x: number) => {
    const i = Math.max(0, poles.findIndex((p, k) => x >= p && x < (poles[k + 1] ?? Infinity)));
    return 11.5 - Math.sin(((x - poles[i]) / (poles[i + 1] - poles[i])) * Math.PI) * 0.9;
  };
  const life = buildLotLife(
    { cat: [-5.13, 1.2, 2.5], birds: [-5.4, -4.9, -3.7, -2.2, -1.8].map((x) => [x, wireY(x) - 0.02, -11]), lamp: [-5.8, 5.05, 4.2] },
    reduce,
  );
  scene.add(life.group);

  // SAM is drawn at full resolution, on her own layer: the street's light has to reach her there too
  scene.traverse((o) => {
    if (o instanceof THREE.Light) o.layers.enable(HI_RES_LAYER);
  });

  // time of day
  let forced: Phase | 'auto' = opts.phase ?? 'auto';
  let current: Phase | '' = '';
  const apply = (k: Phase) => {
    if (k === current) return;
    current = k;
    const c = LOOKS[k];
    (scene.background as THREE.Color).setHex(c.sky);
    paintSky(c.sky, c.fog);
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
    inside.setPhase(k);
    life.setPhase(k);
    puddle.look({ sky: c.fog, wall: new THREE.Color(0x4a4658).multiplyScalar(k === 'day' ? 0.9 : k === 'night' ? 0.12 : 0.4), lot: c.lot, sign: c.sign, glow: new THREE.Color(0xc8b890).multiplyScalar(k === 'day' ? 0.12 : 0.3) });
    lotMat.color.setHex(LOT_TINT[k]);
    neighbors.forEach((n) => n.set(k));
    on.setScalar(c.sign >= 0.8 ? 1 : c.sign >= 0.5 ? 0.85 : 0.6); // washed out by daylight
    signBoost = c.sign;
    spill.forEach((l) => (l.intensity = c.spill));
    opts.onPhase?.(k, forced === 'auto');
  };
  const tick = () => apply(forced === 'auto' ? phaseFor(new Date()) : forced);
  tick();
  const clock = window.setInterval(tick, 60_000);

  const camera = new THREE.PerspectiveCamera(55, 1, 0.1, 80);
  const flickState = flick.map(() => ({ next: 0, until: 0 }));
  let walk = 0;
  let entering = false;
  let entered = false;
  let t0 = -1;
  let staffed = false;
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
          neonFlicker(); // the hum may crackle with it
        }
        const dark = !reduce && now < s.until && Math.sin(now * 0.09 + k) > -0.3;
        const l = letters[idx];
        l.mesh.material.map = dark ? l.unlit : l.lit;
      });
      letters.forEach((l) => l.mesh.material.color.copy(on));
      const lit = letters.filter((l) => l.mesh.material.map === l.lit).length;
      signLight.intensity = (6 + lit * 0.6) * signBoost;
      openSign.material.color.setScalar(Math.sin((t - t0) * 1.3) > 0.985 ? 0.4 : 1);
      if (lettering) lettering.material.color.setScalar(reduce ? 1 : 0.72 + 0.28 * (0.5 + 0.5 * Math.sin((t - t0) * 2.6)));
      // SAM's model started downloading as you pulled up; bring her in while you're only looking
      if (!staffed && !entering && t - t0 > 2.5) {
        staffed = true;
        inside.staff();
      }
      inside.update(dt, t);
      life.update(dt, t);
      puddle.update(reduce ? 0 : t);
      const goal = entering ? 1 : 0;
      walk += (goal - walk) * Math.min(1, dt * (reduce ? 8 : 2.4));
      if (entering && !entered && walk > 0.97) {
        entered = true;
        opts.onEntered?.();
      }
      const sway = reduce ? 0 : Math.sin((t - t0) * 0.25) * 0.35;
      // up to the doors, which swing in ahead of you, and over the sill
      const swing = Math.min(1, Math.max(0, (walk - 0.55) / 0.3));
      inside.setDoors(swing * swing * (3 - 2 * swing), life.door);
      camera.position.set((0.4 + sway) * (1 - walk), 1.7, 11.5 - walk * 11.4);
      camera.lookAt(0, 2.15 - walk * 0.6, -walk * 5);
    },
    enter() {
      entering = true;
    },
    setDustGrade,
    setPhase(k) {
      forced = k;
      current = '';
      tick();
    },
    hit(ndc) {
      raycaster.setFromCamera(ndc, camera);
      if (lettering && raycaster.intersectObject(lettering, false).length) return 'placard';
      return life.hit(raycaster) ?? (raycaster.intersectObject(door, false).length ? 'door' : null);
    },
    greet: (who) => life.greet(who, camera.position),
    dispose() {
      alive = false;
      window.clearInterval(clock);
      inside.dispose();
      neighbors.forEach((n) => n.dispose());
      disposeScene(scene);
    },
  };
}
