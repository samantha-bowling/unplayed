import * as THREE from 'three';
import { canvasTexture, px } from '../engine/textures';
import { sfx } from '../engine/sfx';

/**
 * Three things in the back of house that answer a click: the restroom mirror, the stockroom's safety board, and the
 * time clock. hall.ts puts them in; each `play` starts a run and hands back a step to call every frame until it
 * returns false.
 */
export type Step = (dt: number) => boolean;

// ---- the safety board: it thinks you just played something, then checks

const ZERO = 0.5;
const CHECK = 2;
const BACK = 3.4;
/** What the board reads `t` seconds after a click: down to nothing, a hopeful pause, then back up to the truth. */
export function boardAt(days: number | null, t: number): { text: string; turning: boolean } {
  const real = days === null ? '---' : String(days).padStart(3, '0').slice(-4);
  if (t >= BACK) return { text: real, turning: false };
  const show = (n: number) => String(Math.round(n)).padStart(real.length, '0');
  const n = days ?? 0;
  const reset = n === 0 && days !== null ? 1 : 0; // you played today: it's already at nothing, so it slips a day instead
  if (t < ZERO) return { text: t <= 0 ? real : show(n + (reset - n) * (t / ZERO)), turning: true };
  if (t < CHECK) return { text: show(reset), turning: false };
  if (days === null) return { text: real, turning: true };
  const k = 1 - Math.pow(1 - (t - CHECK) / (BACK - CHECK), 3);
  return { text: show(reset + (n - reset) * k), turning: true };
}

/** A run of the board. `show` draws it; the flaps only turn when what they say changes. */
export function playBoard(days: number | null, show: (text: string, turning: boolean) => void, reduce: boolean): Step {
  let t = 0;
  let was = '';
  let frame = 0;
  let checked = false;
  sfx.flaps(ZERO);
  return (dt) => {
    t += dt;
    if (t >= CHECK && !checked) {
      checked = true;
      sfx.flaps(BACK - CHECK);
    }
    // the flaps turn 14 times a second, not every frame
    const f = Math.floor(t * 14);
    if (f === frame && t < BACK) return true;
    frame = f;
    const now = boardAt(days, reduce && t < ZERO ? ZERO : reduce && t >= CHECK ? BACK : t);
    const key = now.text + (now.turning && f % 2);
    if (key !== was) show(now.text, !reduce && now.turning && f % 2 === 1);
    was = key;
    return t < BACK;
  };
}

// ---- the time card: up out of the rack, into the clock, stamped, and back

/** The rows on your card: today's punches first, then the days you actually played. */
export const cardRows = (punches: string[], plays: string[]) => {
  const rows = [...punches.slice(-4).reverse(), ...plays].slice(0, 5);
  return rows.length ? rows : ['-'];
};
export const punchRow = (n: number, at: Date) => `${n % 2 ? 'OUT' : 'IN '}${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;

const UP = 0.55;
const STAMP = 0.85;
const HOLD = 1.35;
const HOME = 2;
/** The card's way there and back: `k` 0 in the rack, 1 all the way into the clock. */
export const cardAt = (t: number) => {
  const s = (x: number) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
  return t < HOLD ? s(t / UP) : 1 - s((t - HOLD) / (HOME - HOLD));
};
export function playCard(card: THREE.Object3D, clock: { y: number; z: number }, stamp: () => void, reduce: boolean, done: () => void): Step {
  const from = card.position.clone();
  let t = 0;
  let stamped = false;
  sfx.tick(0.6);
  return (dt) => {
    t += dt;
    const k = reduce ? 0 : cardAt(t);
    // across first and then up, so it goes in at the bottom of the clock and not through its side
    const across = Math.min(1, k / 0.45);
    const up = Math.max(0, (k - 0.35) / 0.65);
    card.position.set(from.x - Math.min(1, k * 8) * 0.008, from.y + Math.min(1, k * 6) * 0.03 + (clock.y - from.y - 0.03) * up, from.z + (clock.z - from.z) * across);
    if (t >= STAMP && !stamped) {
      stamped = true;
      sfx.clunk();
      stamp();
    }
    if (t < HOME) return true;
    card.position.copy(from);
    sfx.tick(0.4);
    done();
    return false;
  };
}

// ---- the mirror: reflections come on, badly, until something turns them off again

/**
 * The view out of a mirror in a wall that faces -z: from the eye's reflection behind the glass, through exactly the
 * glass, so the picture fits it edge to edge. Null from behind.
 */
export function mirrorView(eye: { x: number; y: number; z: number }, glass: { x: number; y: number; z: number; w: number; h: number }) {
  const d = glass.z - eye.z;
  if (d < 0.05) return null;
  const near = d + 0.012; // just past the glass, and the note stuck on it
  const k = near / d;
  return {
    at: [eye.x, eye.y, glass.z + d] as const,
    near,
    left: (glass.x - glass.w / 2 - eye.x) * k,
    right: (glass.x + glass.w / 2 - eye.x) * k,
    bottom: (glass.y - glass.h / 2 - eye.y) * k,
    top: (glass.y + glass.h / 2 - eye.y) * k,
  };
}

const FPS = 6;
const CRASH = 2.9;
const OFF = 4.7;

/** The reflection for a mirror at `glass` (world space, facing -z). `group` goes on the glass; it's hidden while off. */
export function mirrorReflection(scene: THREE.Scene, glass: { x: number; y: number; z: number; w: number; h: number }) {
  const rt = new THREE.WebGLRenderTarget(84, 114, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  // a mirror flips left and right; the picture was taken from behind the glass, so it's turned here
  rt.texture.repeat.x = -1;
  rt.texture.offset.x = 1;
  const group = new THREE.Group();
  group.visible = false;
  const image = new THREE.Mesh(new THREE.PlaneGeometry(glass.w, glass.h), new THREE.MeshBasicMaterial({ map: rt.texture }));
  group.add(image);

  // the player has no model, and this is what an engine draws when there isn't one
  const you = new THREE.Mesh(
    new THREE.PlaneGeometry(0.62, 1.24),
    new THREE.MeshBasicMaterial({
      alphaTest: 0.5,
      map: canvasTexture(62, 124, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        for (let x = 0; x < w; x += 8) for (let y = 0; y < h; y += 8) px(g, (x + y) % 16 ? '#0a0a0a' : '#ff2bd6', x, y, 8, 8);
        g.globalCompositeOperation = 'destination-in';
        g.beginPath();
        g.ellipse(w / 2, 17, 12, 15, 0, 0, Math.PI * 2);
        g.rect(w / 2 - 5, 28, 10, 12);
        g.roundRect(5, 37, w - 10, h, 13);
        g.fill();
        g.globalCompositeOperation = 'source-over';
      }),
    }),
  );
  you.visible = false;
  you.raycast = () => undefined; // it's left standing where you stood: clicks go through it
  scene.add(you);

  const box = new THREE.Mesh(
    new THREE.PlaneGeometry(0.46, 0.23),
    new THREE.MeshBasicMaterial({
      map: canvasTexture(138, 69, (g, w, h) => {
        px(g, '#1b1c22', 0, 0, w, h);
        px(g, '#c9c5b8', 1, 1, w - 2, h - 2);
        px(g, '#1f2a7a', 3, 3, w - 6, 13);
        g.fillStyle = '#ffffff';
        g.font = 'bold 9px monospace';
        g.textBaseline = 'middle';
        g.fillText('mirror.exe', 7, 10);
        g.fillStyle = '#1b1c22';
        g.textAlign = 'center';
        g.fillText('Reflections have', w / 2, 26);
        g.fillText('stopped responding.', w / 2, 37);
        px(g, '#1b1c22', w / 2 - 20, 47, 40, 15);
        px(g, '#e6e2d6', w / 2 - 19, 48, 38, 13);
        g.fillStyle = '#1b1c22';
        g.fillText('OK', w / 2, 55);
      }),
    }),
  );
  box.position.set(0, 0.05, 0.004);
  group.add(box);

  const cam = new THREE.PerspectiveCamera();
  const eye = new THREE.Vector3();
  let due = false;
  image.onBeforeRender = (renderer, _scene, camera) => {
    if (!due) return;
    due = false;
    eye.setFromMatrixPosition(camera.matrixWorld);
    const v = mirrorView(eye, glass);
    if (!v) return;
    cam.position.set(...v.at);
    cam.projectionMatrix.makePerspective(v.left, v.right, v.top, v.bottom, v.near, v.near + 12);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    // off to one side you wouldn't see yourself at all: it stands wherever it can still be seen near the middle
    const across = Math.min(glass.x + 0.12, Math.max(glass.x - 0.12, eye.x));
    you.position.set(2 * across - eye.x, eye.y + 0.17 - 0.62, eye.z);
    const target = renderer.getRenderTarget();
    you.visible = true;
    group.visible = false;
    renderer.setRenderTarget(rt);
    renderer.render(scene, cam);
    renderer.setRenderTarget(target);
    you.visible = false;
    group.visible = true;
  };

  const play = (reduce: boolean, done: () => void): Step => {
    let t = 0;
    let shot = -1;
    let crashed = false;
    box.visible = false;
    sfx.flicker();
    return (dt) => {
      t += dt;
      // it catches like a tube light, runs at six frames a second, and freezes when it crashes
      group.visible = reduce || t > 0.4 || (t > 0.1 && t < 0.18) || (t > 0.25 && t < 0.31);
      const n = Math.floor(t * FPS);
      if (n !== shot && t < CRASH) {
        shot = n;
        due = true;
      }
      if (t >= CRASH && !crashed) {
        crashed = box.visible = true;
        sfx.buzz();
      }
      if (t < OFF) return true;
      group.visible = false;
      sfx.powerDown();
      done();
      return false;
    };
  };
  return { group, play, dispose: () => rt.dispose() };
}
