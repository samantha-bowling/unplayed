import * as THREE from 'three';
import { hideBehindScene } from '../engine/ps1Material';
import { setHiResLayer } from '../engine/pixelRenderer';
import { canvasTexture, px } from '../engine/textures';
import { wornOn } from './clerkRig';
import { offBody, strap, strapTex } from './rooms/bobGear';
import { EARTH_AT, EARTH_Y } from './moonSet';

/**
 * Bob, floating up by the planetarium's ceiling once you've found every constellation (Sam's idea, 2026-12-25). He's in
 * his ordinary clothes, a space helmet and the oxygen on his back it's plugged into: that's all of his space gear.
 *
 * It's the one and only Bob (backroom.ts brings him down here from wherever he was). This is where he drifts, how he
 * comes out from behind the Earth the first time, what he says, and what he's got on.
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
  "It's just the helmet and the tanks! The rest of me is holding its breath!",
  "The gauge says FULL! It's always said FULL! Great tanks.",
  "I can see my chair from up here! It's got my name on it!",
  "Nobody's told me how to get down! So I'm up!",
  'I let go of a sandwich earlier! It should be back around soon.',
  "One small step for Bob! I haven't found where to put it.",
  'I tried waving at the Earth! You waved back! Great planet.',
];

export interface SpaceGear {
  /** For the clerk's wear(). */
  costume: THREE.Group;
  update(t: number): void;
  dispose(): void;
}

/** A goldfish bowl on a steel collar, and the oxygen it's plugged into, on his back. Drawn at full resolution, like him, so his face shows through the glass. */
export function buildSpaceGear(): SpaceGear {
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

  // ---- the pack: a tray against his back, two bottles strapped to it, and the regulator between their necks
  const back = wornOn(costume, 'back');
  const pack = new THREE.Group();
  pack.position.set(0, -0.09, -0.2);
  back.add(pack);
  add(new THREE.BoxGeometry(0.34, 0.4, 0.045), white, 0, 0, 0, pack);
  add(new THREE.BoxGeometry(0.36, 0.03, 0.055), steel, 0, 0.2, 0, pack);
  add(new THREE.BoxGeometry(0.36, 0.03, 0.055), steel, 0, -0.2, 0, pack);
  const label = canvasTexture(32, 64, (g, w, h) => {
    px(g, '#3f8fe0', 0, 0, w, h);
    px(g, '#f4ecd0', 0, 6, w, 3);
    px(g, '#f4ecd0', 0, h - 9, w, 3);
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.font = 'bold 21px sans-serif';
    g.fillText('O', w / 2 - 4, 38);
    g.font = 'bold 13px sans-serif';
    g.fillText('2', w / 2 + 8, 43);
  });
  const wrap = solid(new THREE.MeshLambertMaterial({ map: label, emissive: 0x16385e }));
  const BOTTLE = 0.072;
  const BOTTLE_Z = -0.092;
  [-1, 1].forEach((s) => {
    const x = s * 0.088;
    add(new THREE.CapsuleGeometry(BOTTLE, 0.27, 8, 20), lit(0x3f8fe0), x, -0.02, BOTTLE_Z, pack);
    // (the picture's middle faces straight out behind him)
    add(new THREE.CylinderGeometry(BOTTLE + 0.0015, BOTTLE + 0.0015, 0.2, 20, 1, true, Math.PI - 0.75, 1.5), wrap, x, -0.02, BOTTLE_Z, pack);
    [0.1, -0.14].forEach((y) => add(new THREE.TorusGeometry(BOTTLE + 0.002, 0.007, 6, 24).rotateX(Math.PI / 2), steel, x, y, BOTTLE_Z, pack));
    // its neck, and the pipe across to the regulator
    add(new THREE.CylinderGeometry(0.018, 0.026, 0.04, 10), brass, x, 0.2, BOTTLE_Z, pack);
    add(new THREE.CylinderGeometry(0.009, 0.009, 0.09, 8).rotateZ(Math.PI / 2), brass, s * 0.045, 0.212, BOTTLE_Z, pack);
  });
  const REG: [number, number, number] = [0, 0.212, BOTTLE_Z];
  add(new THREE.BoxGeometry(0.05, 0.045, 0.05), steel, ...REG, pack);
  // the gauge: it says FULL
  const dial = canvasTexture(32, 32, (g) => {
    g.fillStyle = '#f7f4e6';
    g.fillRect(0, 0, 32, 32);
    g.lineWidth = 4;
    [['#d6452a', Math.PI, Math.PI * 1.35], ['#3aa05a', Math.PI * 1.35, Math.PI * 2]].forEach(([c, a, b]) => {
      g.strokeStyle = c as string;
      g.beginPath();
      g.arc(16, 18, 10, a as number, b as number);
      g.stroke();
    });
    g.strokeStyle = '#23242f';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(16, 18);
    g.lineTo(24, 14);
    g.stroke();
  });
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.014, 16).rotateX(Math.PI / 2), brass, REG[0], REG[1], REG[2] - 0.032, pack);
  add(new THREE.CircleGeometry(0.025, 16).rotateY(Math.PI), solid(new THREE.MeshBasicMaterial({ map: dial })), REG[0], REG[1], REG[2] - 0.0395, pack);
  // straps: over each shoulder, down his chest and back under the arm (no lower: his waist bends away from them), with a buckled belt across
  const web = strapTex('#e8e9ee', '#c2c5d2', '#f07a2a', 5);
  const webbing = solid(new THREE.MeshLambertMaterial({ map: web, emissive: 0x3a3b42 }));
  [-1, 1].forEach((s) => {
    const run: Array<[number, number, number]> = [
      [s * 0.12, 0.09, -0.18],
      [s * 0.12, 0.17, -0.12],
      [s * 0.127, 0.212, -0.02],
      [s * 0.13, 0.17, 0.09],
      [s * 0.128, 0.08, 0.135],
      [s * 0.125, -0.04, 0.168],
      [s * 0.14, -0.13, 0.172],
      [s * 0.175, -0.2, 0.14],
      [s * 0.218, -0.23, 0.06],
      [s * 0.212, -0.24, -0.07],
      [s * 0.15, -0.24, -0.18],
    ];
    add(strap(run, 0.045, 0.012, offBody), webbing, 0, 0, 0, back);
  });
  add(strap([[-0.12, -0.06, 0.174], [-0.06, -0.06, 0.182], [0, -0.06, 0.18], [0.06, -0.06, 0.182], [0.12, -0.06, 0.174]], 0.03, 0.009, offBody), webbing, 0, 0, 0, back);
  add(new THREE.BoxGeometry(0.055, 0.042, 0.016), orange, 0, -0.06, 0.194, back);

  // ---- the hose: up out of the regulator, over his left shoulder and into the side of the bowl. His head turns and
  // the pack doesn't, so it's bent to fit every frame
  const PORT = 1.2; // how far round from the front
  const portOut = new THREE.Vector3(Math.sin(PORT), -0.38, Math.cos(PORT)).normalize();
  const port = portOut.clone().multiplyScalar(R + 0.008);
  port.y += MID;
  const plug = add(new THREE.CylinderGeometry(0.025, 0.034, 0.035, 14), brass);
  plug.position.copy(port);
  plug.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), portOut);
  const from = new THREE.Vector3(REG[0] + 0.035, REG[1], REG[2]).add(pack.position);
  add(new THREE.CylinderGeometry(0.022, 0.022, 0.03, 12).rotateZ(Math.PI / 2), brass, from.x - 0.005, from.y, from.z, back);
  const RINGS = 64;
  const SIDES = 8;
  const run = new THREE.CatmullRomCurve3(Array.from({ length: 6 }, () => new THREE.Vector3()), false, 'centripetal');
  const tube = new THREE.TubeGeometry(new THREE.LineCurve3(from, port), RINGS, 0.017, SIDES);
  const hose = add(tube, white, 0, 0, 0, back);
  hose.frustumCulled = false;
  const mid = new THREE.Vector3();
  const along = new THREE.Vector3();
  const sideways = new THREE.Vector3();
  const over = new THREE.Vector3();
  const spoke = new THREE.Vector3();
  const bendHose = (t: number) => {
    back.updateWorldMatrix(true, false);
    head.updateWorldMatrix(true, false);
    const p = run.points;
    const bowlAt = (v: THREE.Vector3) => back.worldToLocal(head.localToWorld(v));
    p[0].copy(from);
    p[1].set(from.x + 0.09, from.y + 0.03, from.z);
    p[2].set(0.21, 0.2 + 0.012 * Math.sin(t * 0.9), -0.2);
    p[3].set(0.31, 0.27 + 0.015 * Math.sin(t * 0.9 + 0.6), -0.08);
    bowlAt(p[4].copy(port).addScaledVector(portOut, 0.07));
    bowlAt(p[5].copy(port));
    const P = tube.getAttribute('position') as THREE.BufferAttribute;
    const normals = tube.getAttribute('normal') as THREE.BufferAttribute;
    for (let i = 0; i <= RINGS; i++) {
      run.getPoint(i / RINGS, mid);
      run.getTangent(i / RINGS, along);
      sideways.set(-0.3, 1, 0.1).cross(along).normalize();
      over.crossVectors(along, sideways);
      // ribbed: every other ring of it a little fatter
      const r = i % 2 ? 0.0215 : 0.015;
      for (let k = 0; k <= SIDES; k++) {
        const a = (k / SIDES) * Math.PI * 2;
        spoke.copy(sideways).multiplyScalar(Math.cos(a)).addScaledVector(over, Math.sin(a));
        const n = i * (SIDES + 1) + k;
        normals.setXYZ(n, spoke.x, spoke.y, spoke.z);
        P.setXYZ(n, mid.x + spoke.x * r, mid.y + spoke.y * r, mid.z + spoke.z * r);
      }
    }
    P.needsUpdate = normals.needsUpdate = true;
  };

  setHiResLayer(costume);
  return {
    costume,
    update(t) {
      bendHose(t);
      lamp.color.setHex(t % 1.6 < 0.8 ? 0xff3030 : 0x5a1010);
    },
    dispose() {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      [tape, label, dial, web].forEach((x) => x.dispose());
    },
  };
}
