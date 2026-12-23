import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, hex, px } from '../engine/textures';

/**
 * The shelf ends, as a rental store had them in the nineties: white slatwall between two white posts edged in the
 * genre's color, sloped ledges of cases facing out, and a header card over them. The front of the store stays an
 * ordinary store: the odd things start in the back.
 */
export const END = { w: 0.92, h: 2.15, deep: 0.05 };
/** The front ledges, bottom to top: how high each is. */
export const LEDGES = [0.3, 0.69, 1.08, 1.47];
/** Where a case stands on a ledge: over it, and out from the end panel. */
export const CASE_ON_LEDGE = { up: 0.137, out: 0.118, lean: -0.16 };
/** The ledges on the back end. */
export const BACK_LEDGES = [0.42, 0.78];

export interface EndSide {
  genre: string;
  color: number;
  /** Middle of this genre's half of the end, and how wide the half is. */
  x: number;
  w: number;
}

const WHITE = 0xe6e2d6;
const GROOVE = 0x8d897f;
const c = new THREE.Color();

/** One end of a shelf run, facing +z with the run behind z = 0. */
export function buildShelfEnd(o: { sides: EndSide[]; header?: (side: EndSide) => string; ledges: number[] }) {
  const group = new THREE.Group();
  const parts: THREE.BufferGeometry[] = [];
  const add = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0) => {
    const f = g.toNonIndexed();
    g.dispose();
    f.deleteAttribute('uv');
    if (rx) f.rotateX(rx);
    f.translate(x, y, z);
    c.set(color);
    const n = f.getAttribute('position').count;
    const cs = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cs.set([c.r, c.g, c.b], i * 3);
    f.setAttribute('color', new THREE.BufferAttribute(cs, 3));
    parts.push(f);
  };
  const box = (w: number, h: number, d: number, color: number, x: number, y: number, z: number, rx = 0) => add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx);

  // the slatwall: boards with a dark slot between them
  const y0 = 0.16;
  const y1 = END.h - 0.03;
  box(END.w - 0.02, END.h - 0.02, 0.02, GROOVE, 0, END.h / 2, 0.01);
  const boards = 16;
  const pitch = (y1 - y0) / boards;
  for (let i = 0; i < boards; i++) box(END.w - 0.1, pitch - 0.018, 0.03, WHITE, 0, y0 + pitch * (i + 0.5), 0.02);
  // posts, rounded at the corner, and the plastic edging down each in its genre's color
  [-1, 1].forEach((s) => {
    const side = o.sides.find((q) => q.x * s > 0) ?? o.sides[0];
    box(0.05, END.h, END.deep, WHITE, s * (END.w / 2 - 0.025), END.h / 2, END.deep / 2);
    add(new THREE.CylinderGeometry(0.013, 0.013, END.h, 8), side.color, s * (END.w / 2 - 0.006), END.h / 2, END.deep - 0.004);
  });
  box(END.w, 0.03, END.deep + 0.01, WHITE, 0, END.h - 0.01, END.deep / 2);
  o.sides.forEach((side) => {
    // a kick plate in the genre's color, scuffs and all
    box(side.w, 0.14, END.deep + 0.012, side.color, side.x, 0.07, (END.deep + 0.012) / 2);
    box(side.w, 0.012, END.deep + 0.02, 0x2a2832, side.x, 0.006, (END.deep + 0.02) / 2);
    o.ledges.forEach((y) => {
      // each ledge slopes back a little so the cases lean, with a lip in front and a bracket in the slot at each end
      box(side.w - 0.05, 0.014, 0.13, WHITE, side.x, y + 0.004, END.deep + 0.062, 0.12);
      box(side.w - 0.05, 0.034, 0.008, side.color, side.x, y + 0.008, END.deep + 0.127);
      [-1, 1].forEach((s) => box(0.008, 0.05, 0.1, 0xb9bcc4, side.x + s * (side.w / 2 - 0.028), y - 0.012, END.deep + 0.045));
    });
  });
  const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshLambertMaterial({ vertexColors: true }));
  parts.forEach((p) => p.dispose());
  group.add(mesh);

  // the header card over the top ledge
  o.sides.forEach((side) => {
    if (!o.header) return;
    const text = o.header(side);
    const wide = side.w > 0.6 ? 0.8 : 0.41;
    const tex = canvasTexture(Math.round(wide * 300), 36, (g, w, h) => {
      px(g, hex(side.color), 0, 0, w, h);
      px(g, '#f6f3ea', 3, 3, w - 6, h - 6);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#0b0c0b';
      g.font = 'bold 17px monospace';
      g.fillText(text, w / 2, h / 2 + 1, w - 12);
    });
    const card = new THREE.Mesh(new THREE.PlaneGeometry(wide, 0.12), new THREE.MeshLambertMaterial({ map: tex }));
    card.position.set(side.x, 1.96, END.deep + 0.02);
    group.add(card);
  });
  return group;
}
