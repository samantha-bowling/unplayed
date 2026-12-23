import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { BOX_MINT } from './mailGate';
import { boxP, part } from './garageClutter';
import { css, MAIL } from './mailPaint';
import type { RoomKit } from './kit';

/**
 * The mail room's small portal to the 70s room: a parcel drop out of the same family as the entrance's collection box,
 * with something far too big wedged in its drawer. Its service hatch is the way through, static behind it.
 * `hatch` is half the opening's width and its height; returns the hatch door, hinged on its left.
 */
export function parcelDrop({ L, add, box }: Pick<RoomKit, 'L' | 'add' | 'box'>, face: THREE.Object3D, [hw, hh]: [number, number], D: number) {
  const vc = L(0xffffff, { vertexColors: true });
  const flat = (bits: THREE.BufferGeometry[]) => mergeGeometries(bits.map((b) => (b.index ? b.toNonIndexed() : b)))!;
  const W = 0.5;
  const Y = 1.12;
  const sh = new THREE.Shape();
  sh.moveTo(-W, 0);
  sh.lineTo(-W, Y);
  sh.absarc(0, Y, W, Math.PI, 0, true);
  sh.lineTo(W, 0);
  const hole = new THREE.Path([new THREE.Vector2(-hw, 0.02), new THREE.Vector2(-hw, hh), new THREE.Vector2(hw, hh), new THREE.Vector2(hw, 0.02)]);
  sh.holes.push(hole);
  add(new THREE.ExtrudeGeometry(sh, { depth: D, bevelEnabled: false, curveSegments: 14 }), L(BOX_MINT), 0, 0, 0, 0, face);
  // a rolled edge, rivets, feet, and a frame round the hatch
  const rim = [new THREE.Vector3(-W + 0.02, 0.03, D), new THREE.Vector3(-W + 0.02, Y * 0.5, D)];
  for (let k = 0; k <= 12; k++) rim.push(new THREE.Vector3(-Math.cos((k / 12) * Math.PI) * (W - 0.02), Y + Math.sin((k / 12) * Math.PI) * (W - 0.02), D));
  rim.push(new THREE.Vector3(W - 0.02, Y * 0.5, D), new THREE.Vector3(W - 0.02, 0.03, D));
  add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, false, 'centripetal'), 40, 0.026, 6), L(MAIL.cream), 0, 0, 0, 0, face);
  const bits = [
    ...[-1, 1].flatMap((s) => [boxP(0.1, 0.07, D + 0.06, MAIL.plum, s * (W - 0.05), 0, D / 2), boxP(0.035, hh + 0.05, 0.03, MAIL.cream, s * (hw + 0.03), 0.02, D)]),
    boxP(hw * 2 + 0.095, 0.035, 0.03, MAIL.cream, 0, hh + 0.02, D),
    ...Array.from({ length: 7 }, (_, k) => part(new THREE.SphereGeometry(0.014, 5, 4), MAIL.cream, -Math.cos(((k + 0.5) / 7) * Math.PI) * (W - 0.09), Y + Math.sin(((k + 0.5) / 7) * Math.PI) * (W - 0.09), D)),
    // the drawer's mouth, its hood, and the drawer hanging open
    boxP(0.7, 0.24, 0.01, 0x24202a, 0, 1.02, D + 0.002),
    boxP(0.78, 0.05, 0.12, MAIL.cream, 0, 1.27, D + 0.05),
    part(new THREE.BoxGeometry(0.72, 0.22, 0.03).rotateX(0.55), MAIL.foam, 0, 1.02, D + 0.09),
    part(new THREE.BoxGeometry(0.34, 0.03, 0.04).rotateX(0.55), MAIL.butter, 0, 1.06, D + 0.14),
    // what somebody tried to post
    part(new THREE.BoxGeometry(0.42, 0.26, 0.3).rotateZ(0.16).rotateX(-0.3), MAIL.kraft, 0.04, 1.2, D + 0.1),
    part(new THREE.BoxGeometry(0.426, 0.05, 0.306).rotateZ(0.16).rotateX(-0.3), MAIL.pink, 0.04, 1.2, D + 0.1),
  ];
  add(flat(bits), vc, 0, 0, 0, 0, face);
  const sign = canvasTexture(120, 26, (g, w, h) => {
    px(g, css(MAIL.pink), 0, 0, w, h);
    g.fillStyle = '#fffaf0';
    g.font = 'bold 14px monospace';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('SMALL PARCELS', w / 2, h / 2 + 1);
  });
  add(new THREE.PlaneGeometry(0.62, 0.134), new THREE.MeshBasicMaterial({ map: sign, fog: false }), 0, 0.76, D + 0.006, 0, face);
  const hatch = new THREE.Group();
  hatch.position.set(-hw - 0.01, 0.03, D + 0.02);
  face.add(hatch);
  box(hw * 2 + 0.02, hh - 0.02, 0.025, L(MAIL.butter), hw + 0.01, hh / 2 - 0.01, 0, 0, hatch);
  for (let k = 0; k < 4; k++) box(hw * 1.3, 0.018, 0.012, L(0xc09a30), hw, hh - 0.12 - k * 0.045, 0.014, 0, hatch);
  box(0.03, 0.09, 0.03, L(MAIL.plum), hw * 2 - 0.04, hh / 2 - 0.04, 0.025, 0, hatch);
  // the tell: a letter caught in it
  box(0.15, 0.1, 0.006, L(MAIL.rose), hw * 2 + 0.02, 0.2, -0.004, 0, hatch).rotation.z = 0.3;
  return hatch;
}
