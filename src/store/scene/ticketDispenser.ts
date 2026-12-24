import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../engine/textures';
import { glossy } from './rooms/solid';

/**
 * The Lobby's TAKE A NUMBER machine (Sam, 2026-12-23: "it's just a red cube"): the red snail every deli counter had, a
 * drum of tickets with a beak they come out of, on a steel post with a sign over it. Its beak faces +z; it stands on y = 0.
 */
export function ticketDispenser(number: string) {
  const g = new THREE.Group();
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = g) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    to.add(m);
    return m;
  };
  const red = glossy(0xc8242a, { spec: 0xb0a0a0, shine: 60, glow: 0.16 });
  const steel = glossy(0xaeb4ba, { spec: 0xffffff, shine: 70 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1c1a1c });

  // a weighted foot and the post
  add(new THREE.CylinderGeometry(0.062, 0.07, 0.014, 26), steel, 0, 0.007, -0.012);
  add(new THREE.CylinderGeometry(0.0085, 0.0085, 0.4, 10), steel, 0, 0.21, -0.012);
  add(new THREE.CylinderGeometry(0.016, 0.02, 0.02, 14), steel, 0, 0.022, -0.012);

  // the snail: round at the back, running down to a beak at the front, its edges rolled
  const R = 0.074;
  const DRUM = 0.155; // its middle's height
  const side = new THREE.Shape();
  const tip = [0.128, -0.052];
  const a0 = 0.98; // where the top line leaves the round
  side.moveTo(Math.cos(a0) * R, Math.sin(a0) * R);
  side.absarc(0, 0, R, a0, Math.PI * 1.5, false);
  side.quadraticCurveTo(0.06, -R - 0.002, tip[0], tip[1] - 0.012);
  side.lineTo(tip[0] + 0.004, tip[1] + 0.012);
  side.quadraticCurveTo(0.086, 0.028, Math.cos(a0) * R, Math.sin(a0) * R);
  const W = 0.062;
  const shell = new THREE.ExtrudeGeometry(side, { depth: W, bevelEnabled: true, bevelSize: 0.009, bevelThickness: 0.011, bevelSegments: 4, curveSegments: 20 });
  shell.translate(0, 0, -W / 2).rotateY(-Math.PI / 2);
  add(shell, red, 0, DRUM, 0);

  // both cheeks: the roundel with the arrow round it
  const cheek = canvasTexture(128, 128, (c, w) => {
    c.clearRect(0, 0, w, w);
    const m = w / 2;
    const round = (r: number, hex: string) => {
      c.fillStyle = hex;
      c.beginPath();
      c.arc(m, m, r, 0, 7);
      c.fill();
    };
    round(63, '#f6efd8');
    round(58, '#c8242a');
    round(54, '#f6efd8');
    c.fillStyle = '#c8242a';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = 'bold 21px sans-serif';
    c.fillText('TAKE A', m, 42);
    c.font = 'bold 22px sans-serif';
    c.fillText('NUMBER', m, 65);
    // an arrow under it, to the beak
    px(c, '#c8242a', 38, 84, 36, 9);
    c.beginPath();
    c.moveTo(72, 76);
    c.lineTo(92, 88.5);
    c.lineTo(72, 101);
    c.fill();
  });
  // (turned over for the other side, so its arrow still points to the beak)
  const mirrored = canvasTexture(128, 128, (c, w) => {
    c.clearRect(0, 0, w, w);
    c.drawImage(cheek.image as HTMLCanvasElement, 0, 0);
    px(c, '#f6efd8', 34, 74, 62, 29);
    px(c, '#c8242a', 54, 84, 36, 9);
    c.fillStyle = '#c8242a';
    c.beginPath();
    c.moveTo(56, 76);
    c.lineTo(36, 88.5);
    c.lineTo(56, 101);
    c.fill();
  });
  [1, -1].forEach((s) => {
    const m = add(new THREE.CircleGeometry(0.057, 30), new THREE.MeshLambertMaterial({ map: s > 0 ? mirrored : cheek, transparent: true, emissive: 0x2a2620 }), s * (W / 2 + 0.0125), DRUM, 0);
    m.rotation.y = (s * Math.PI) / 2;
  });

  // the beak: a steel lip round a dark slot, the next ticket's end always in it
  const beak = new THREE.Group();
  beak.position.set(0, DRUM + tip[1], tip[0]);
  beak.rotation.x = -0.15;
  g.add(beak);
  add(new THREE.BoxGeometry(W + 0.014, 0.03, 0.008), steel, 0, 0, 0.004, beak);
  add(new THREE.BoxGeometry(W - 0.004, 0.011, 0.002), dark, 0, 0.001, 0.0085, beak);
  const paper = (text: string) =>
    new THREE.MeshLambertMaterial({
      side: THREE.DoubleSide,
      transparent: true,
      alphaTest: 0.5,
      emissive: 0x24211a,
      map: canvasTexture(64, 96, (c, w, h) => {
        c.clearRect(0, 0, w, h);
        c.fillStyle = '#f8f0d8';
        c.beginPath();
        // a ticket: straight at the tear, round at the tip, a bite out of each side
        c.moveTo(3, 0);
        c.lineTo(w - 3, 0);
        c.lineTo(w - 3, h - 26);
        c.quadraticCurveTo(w - 4, h - 1, w / 2, h - 1);
        c.quadraticCurveTo(4, h - 1, 3, h - 26);
        c.fill();
        c.globalCompositeOperation = 'destination-out';
        [0, w].forEach((x) => {
          c.beginPath();
          c.arc(x, 15, 7, 0, 7);
          c.fill();
        });
        c.globalCompositeOperation = 'source-over';
        c.strokeStyle = '#c8242a';
        c.lineWidth = 2.5;
        c.strokeRect(11, 27, w - 22, 44);
        c.fillStyle = '#c8242a';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = 'bold 34px monospace';
        c.fillText(text, w / 2, 51);
      }),
    });
  /** A strip of paper curling out and down, `l` long. */
  const strip = (l: number) => {
    const geo = new THREE.PlaneGeometry(W - 0.012, l, 1, 8);
    const at = geo.attributes.position;
    for (let i = 0; i < at.count; i++) {
      const d = (l / 2 - at.getY(i)) / 0.085; // how far from the slot
      at.setXYZ(i, at.getX(i), -0.085 * d * d * 0.62, 0.008 + 0.085 * (d - 0.32 * d * d) * 0.8);
    }
    geo.computeVertexNormals();
    return geo;
  };
  add(strip(0.016), new THREE.MeshLambertMaterial({ color: 0xf8f0d8, side: THREE.DoubleSide }), 0, 0, 0, beak);
  const ticket = add(strip(0.085), paper(number), 0, 0.0006, 0.0006, beak);
  ticket.visible = false;

  // the sign on top of the post, both faces
  const sign = canvasTexture(160, 104, (c, w, h) => {
    px(c, '#c8242a', 0, 0, w, h);
    px(c, '#f8f0d8', 5, 5, w - 10, h - 10);
    px(c, '#c8242a', 9, 9, w - 18, 30);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#f8f0d8';
    c.font = 'bold 21px sans-serif';
    c.fillText('PLEASE', w / 2, 25);
    c.fillStyle = '#c8242a';
    c.font = 'bold 25px sans-serif';
    c.fillText('TAKE A', w / 2, 57);
    c.fillText('NUMBER', w / 2, 82);
  });
  const face = new THREE.MeshLambertMaterial({ map: sign, emissive: 0x2a2620 });
  const frame: THREE.BufferGeometry[] = [new THREE.BoxGeometry(0.172, 0.006, 0.01).translate(0, 0.056, 0), new THREE.BoxGeometry(0.172, 0.006, 0.01).translate(0, -0.056, 0)];
  [-1, 1].forEach((s) => frame.push(new THREE.BoxGeometry(0.006, 0.118, 0.01).translate(s * 0.086, 0, 0)));
  add(mergeGeometries(frame)!, steel, 0, 0.355, -0.004);
  [0, 1].forEach((back) => (add(new THREE.PlaneGeometry(0.166, 0.108), face, 0, 0.355, back ? -0.007 : -0.001).rotation.y = back * Math.PI));

  return { group: g, ticket };
}
