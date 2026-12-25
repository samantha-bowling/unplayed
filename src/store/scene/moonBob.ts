import * as THREE from 'three';
import { hideBehindScene } from '../engine/ps1Material';
import { setHiResLayer } from '../engine/pixelRenderer';
import { canvasTexture, px } from '../engine/textures';
import { wornOn } from './clerkRig';
import { EARTH_AT, EARTH_Y } from './moonSet';

/**
 * Bob, floating up by the planetarium's ceiling once you've found every constellation (Sam's idea, 2026-12-25). He's in
 * his ordinary clothes and a space helmet: that's all of his space gear, and its hose isn't plugged into anything.
 *
 * It's the one and only Bob (backroom.ts brings him down here from wherever he was). This is where he drifts, how he
 * comes out from behind the Earth the first time, what he says, and the helmet.
 */

/** His middle, up from his feet. */
export const BOB_MID = 0.95;
/** Seconds from behind the Earth to up by the ceiling. */
export const OUT_SECONDS = 11;

/**
 * Where he's drifted to, in the set's own terms (x ahead of you off the stairs, y over the floor, z to the right): to
 * and fro over the lander, in the dark band of sky between the stairs and the hole in the ceiling, clear of the orrery.
 */
const floatAt = (t: number, into: THREE.Vector3) => into.set(1.95 + 0.35 * Math.sin(t * 0.19), 5.75 + 0.2 * Math.sin(t * 0.43), 1.5 + 1.3 * Math.sin(t * 0.085));

// behind it; sideways round its edge; in past the string; and up (how far out, how far round, how high)
const [EARTH_R, EARTH_ROUND] = EARTH_AT;
const WAY_OUT = new THREE.CatmullRomCurve3(
  (
    [
      [EARTH_R + 1.0, EARTH_ROUND, EARTH_Y - 0.1],
      [EARTH_R + 0.95, EARTH_ROUND + 0.16, EARTH_Y],
      [EARTH_R + 0.1, EARTH_ROUND + 0.4, EARTH_Y + 0.3],
      [5.8, EARTH_ROUND + 0.38, EARTH_Y + 1.1],
      [3.6, EARTH_ROUND + 0.1, 5.7],
    ] as Array<[number, number, number]>
  ).map(([r, a, y]) => new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)),
  false,
  'centripetal',
);
const smooth = (k: number) => k * k * (3 - 2 * k);
const clamp01 = (k: number) => Math.max(0, Math.min(1, k));

/** His middle in the set's own terms (x ahead, y up, z to the right), `out` seconds after he set off from behind the Earth. */
export function bobInSpace(t: number, out = Infinity, into = new THREE.Vector3()): THREE.Vector3 {
  floatAt(t, into);
  if (out >= OUT_SECONDS) return into;
  // he peeps out first, and then comes the rest of the way
  const k = clamp01(out / OUT_SECONDS);
  const along = k < 0.3 ? 0.2 * smooth(k / 0.3) : 0.2 + 0.8 * smooth((k - 0.3) / 0.7);
  return into.lerp(WAY_OUT.getPointAt(along), 1 - smooth(clamp01((k - 0.65) / 0.35)));
}

/** As he comes out. */
export const BOB_SPACE_OUT = ['You found all of them! Look! Behind the Earth! It was me!', "I've been back there for hours!"];
/** The same, for somebody who'd rather things didn't fly about: he's just there. */
export const BOB_SPACE_THERE = "You found all of them! Look up! I'm in space!";
/** You've come down again, and he's still up there. */
export const BOB_SPACE_HELLO = ["Up here! I'm still in space!", 'You came to space! I live here now!', "Look up! It's me! From the ground!"];
export const BOB_SPACE_LINES = [
  "It's just the helmet! The rest of me is holding its breath!",
  "The hose doesn't go to anything! I looked!",
  "I can see my chair from up here! It's got my name on it!",
  "Nobody's told me how to get down! So I'm up!",
  'I let go of a sandwich earlier! It should be back around soon.',
  "One small step for Bob! I haven't found where to put it.",
  'I tried waving at the Earth! You waved back! Great planet.',
];

export interface SpaceHelmet {
  /** For the clerk's wear(). */
  costume: THREE.Group;
  update(t: number): void;
  dispose(): void;
}

/** A goldfish bowl on a steel collar, with a loose hose. Drawn at full resolution, like him, so his face shows through the glass. */
export function buildSpaceHelmet(): SpaceHelmet {
  const costume = new THREE.Group();
  const head = wornOn(costume, 'head');
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = head) => {
    geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const solid = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return hideBehindScene(m);
  };
  // (the set lights itself, so there's hardly a lamp down there: these bring a little of their own)
  const lit = (color: number) => solid(new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.35 }));
  const white = lit(0xf0f1f6);
  const steel = lit(0x9aa0b4);
  const orange = lit(0xf07a2a);
  const brass = lit(0xe0b040);

  // ---- the collar
  const COLLAR = -0.045;
  const R = 0.236;
  const MID = 0.15;
  const mouth = Math.sqrt(R * R - (MID - COLLAR - 0.02) ** 2);
  add(new THREE.CylinderGeometry(mouth + 0.014, mouth + 0.026, 0.05, 28, 1, true), white, 0, COLLAR, 0);
  add(new THREE.TorusGeometry(mouth + 0.01, 0.014, 8, 32).rotateX(Math.PI / 2), steel, 0, COLLAR + 0.027, 0);
  add(new THREE.TorusGeometry(mouth + 0.022, 0.012, 8, 32).rotateX(Math.PI / 2), orange, 0, COLLAR - 0.024, 0);
  [-1, 1].forEach((s) => add(new THREE.BoxGeometry(0.03, 0.05, 0.05), steel, s * (mouth + 0.028), COLLAR, 0));
  // his name, on a strip of tape
  const tape = canvasTexture(48, 16, (g, w, h) => {
    px(g, '#f4ecd0', 0, 0, w, h);
    g.fillStyle = '#23242f';
    g.font = 'bold 15px monospace';
    g.textAlign = 'center';
    g.fillText('BOB', w / 2, 13);
  });
  const tapeG = new THREE.CylinderGeometry(mouth + 0.024, mouth + 0.03, 0.04, 8, 1, true, -0.32, 0.64);
  add(tapeG, solid(new THREE.MeshBasicMaterial({ map: tape })), 0, COLLAR + 0.001, 0);
  // a light that's on, so it must be working
  const lamp = solid(new THREE.MeshBasicMaterial({ color: 0xff3030, fog: false }));
  add(new THREE.SphereGeometry(0.013, 8, 6), lamp, Math.sin(0.62) * (mouth + 0.026), COLLAR, Math.cos(0.62) * (mouth + 0.026));

  // ---- the bowl: clear in the middle, bright at the edge, a window's shine on one side
  const glass = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = projectionMatrix * mv; }',
    fragmentShader: `#include <common>
varying vec3 vN; varying vec3 vV;
void main() {
  #include <clipping_planes_fragment>
  vec3 n = normalize(vN);
  float edge = pow(1.0 - abs(dot(n, normalize(vV))), 2.2);
  // the shine: a tall curved pane up on the left, and a small one low on the right
  float pane = smoothstep(0.62, 0.55, abs(n.x + 0.98) / 0.62) * smoothstep(0.42, 0.36, abs(n.y - 0.3));
  pane *= step(-0.84, n.x) * step(n.x, -0.6);
  float spot = smoothstep(0.1, 0.06, length(n.xy - vec2(0.62, -0.38)));
  float a = 0.06 + edge * 0.62 + pane * 0.5 + spot * 0.4;
  gl_FragColor = vec4(mix(vec3(0.62, 0.84, 1.0), vec3(1.0), max(pane, spot)), min(a, 0.85));
  #include <colorspace_fragment>
}`,
  });
  solid(glass);
  const bowl = add(new THREE.SphereGeometry(R, 32, 20, 0, Math.PI * 2, 0, Math.PI - Math.asin(mouth / R)), glass, 0, MID, 0);
  bowl.renderOrder = 5;

  // ---- the hose: out of the back of the collar, round, and away to nowhere
  const hose = new THREE.Group();
  hose.position.set(-0.09, COLLAR, -mouth - 0.01);
  head.add(hose);
  const run = new THREE.CatmullRomCurve3(
    [
      [0, 0, 0],
      [-0.03, -0.02, -0.1],
      [-0.16, 0.02, -0.2],
      [-0.32, 0.14, -0.16],
      [-0.4, 0.32, -0.06],
      [-0.36, 0.5, -0.08],
      [-0.46, 0.62, -0.04],
    ].map(([x, y, z]) => new THREE.Vector3(x, y, z)),
  );
  // ribbed: every other ring of it a little fatter
  const RINGS = 72;
  const tube = new THREE.TubeGeometry(run, RINGS, 0.019, 8);
  {
    const P = tube.getAttribute('position') as THREE.BufferAttribute;
    const c = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i <= RINGS; i++) {
      run.getPointAt(i / RINGS, c);
      for (let j = 0; j <= 8; j++) {
        v.fromBufferAttribute(P, i * 9 + j).sub(c).multiplyScalar(i % 2 ? 1.16 : 0.88).add(c);
        P.setXYZ(i * 9 + j, v.x, v.y, v.z);
      }
    }
    tube.computeVertexNormals();
  }
  add(tube, white, 0, 0, 0, hose);
  const end = add(new THREE.CylinderGeometry(0.026, 0.026, 0.055, 10), brass, 0, 0, 0, hose);
  end.position.copy(run.getPointAt(1));
  end.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), run.getTangentAt(1));
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10).rotateX(Math.PI / 2), brass, 0, 0, 0, hose);

  setHiResLayer(costume);
  return {
    costume,
    update(t) {
      hose.rotation.set(0.12 * Math.sin(t * 0.9), 0.14 * Math.sin(t * 0.7 + 1), 0.12 * Math.sin(t * 1.1 + 2));
      lamp.color.setHex(t % 1.6 < 0.8 ? 0xff3030 : 0x5a1010);
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      tape.dispose();
    },
  };
}
