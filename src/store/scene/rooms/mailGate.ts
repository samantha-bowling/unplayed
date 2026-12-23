import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { sfx } from '../../engine/sfx';
import { seeded } from '../campArt';
import { boxP, part } from './garageClutter';
import { css, MAIL, TRIO } from './mailPaint';
import type { RoomKit } from './kit';

/**
 * The way in to the mail room: the whole arch is one collection box, crammed past its drop (2026-12-22, over a hungry
 * face and a giant open letter; Sam wants an entrance's top to be part of the entrance). Its lower half is the letter
 * you walk in under. From the Rotunda you see its front; from the room, its back, with the lock and the pickup card.
 */
type Kit = Pick<RoomKit, 'L' | 'add' | 'box' | 'group' | 'heroToys' | 'room' | 'roomTicks' | 'SHOP_Z'>;
export const BOX_MINT = 0x4ab09a;
const DARK = 0x3a9080;
const PALE = 0x5ac0a8;

export function buildMailGate(kit: Kit, o: { archTop: (u: number) => number; archHalf: number; openW: number; openH: number }) {
  const { L, add, box, group, heroToys, room, roomTicks, SHOP_Z } = kit;
  const vc = L(0xffffff, { vertexColors: true });
  const flat = (bits: THREE.BufferGeometry[]) => mergeGeometries(bits.map((b) => (b.index ? b.toNonIndexed() : b)))!;
  /** The arch, a hair over the grand doorway all round. */
  const W = o.archHalf + 0.2;
  const top = (x: number) => o.archTop(Math.max(-1, Math.min(1, x / W))) + 0.12;
  const [HW, HH] = [o.openW / 2, o.openH];
  const archPts = (inset = 0) => {
    const pts = [new THREE.Vector2(-W + inset, 0)];
    for (let k = 0; k <= 44; k++) {
      const x = -W + (2 * W * k) / 44;
      pts.push(new THREE.Vector2(x * (1 - inset / W), top(x) - inset));
    }
    pts.push(new THREE.Vector2(W - inset, 0));
    return pts;
  };
  // painted steel that's stood in the rain: runs, chips, a scuffed foot
  const steel = canvasTexture(128, 180, (g, w, h) => {
    const r = seeded(31);
    px(g, css(BOX_MINT), 0, 0, w, h);
    for (let i = 0; i < 420; i++) px(g, r() < 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(20,70,60,0.1)', Math.floor(r() * w), Math.floor(r() * h), 1 + Math.floor(r() * 2), 3 + Math.floor(r() * 10));
    for (let i = 0; i < 14; i++) px(g, '#c8dcd0', r() < 0.5 ? 4 + r() * 6 : w - 10 + r() * 6, r() * h, 2, 1 + r() * 2);
  });
  steel.wrapS = steel.wrapT = THREE.RepeatWrapping;
  steel.repeat.set(1 / (2 * W), 1 / top(0));
  steel.offset.x = 0.5;
  const body = L(0xffffff, { map: steel });

  /** One side of it: the arch with the letter's slot cut out, a rolled edge, a row of rivets, a sill. */
  const shell = (to: THREE.Object3D) => {
    const p = [new THREE.Vector2(-HW, 0), ...archPts(), new THREE.Vector2(HW, 0), new THREE.Vector2(HW, HH), new THREE.Vector2(-HW, HH)];
    add(new THREE.ShapeGeometry(new THREE.Shape(p)), body, 0, 0, 0, 0, to);
    const edge = archPts(0.1).map((q) => new THREE.Vector3(q.x, q.y, 0.015));
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, false, 'centripetal'), edge.length * 2, 0.045, 6), L(MAIL.cream), 0, 0, 0, 0, to);
    const studs = archPts(0.24).filter((q, i) => q.y > 2.6 && i % 3 === 1);
    add(flat(studs.map((q) => part(new THREE.SphereGeometry(0.03, 6, 5), MAIL.cream, q.x, q.y, 0.005))), vc, 0, 0, 0, 0, to);
    box(2 * W - 0.24, 0.05, 0.05, L(DARK), 0, 2.98, 0.015, 0, to);
  };
  const plate = (lines: string[], w: number, h: number, bg: string, fg: string) =>
    new THREE.MeshBasicMaterial({
      fog: false,
      map: canvasTexture(Math.round(w * 130), Math.round(h * 130), (g, cw, ch) => {
        px(g, bg, 0, 0, cw, ch);
        g.fillStyle = fg;
        const longest = Math.max(...lines.map((s) => s.length));
        const lh = ch / lines.length;
        g.font = `bold ${Math.floor(Math.min(lh * 0.7, (cw * 1.5) / longest))}px monospace`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        lines.forEach((s, i) => g.fillText(s, cw / 2, lh * (i + 0.5) + 1));
      }),
    });

  // ---- the Rotunda's side
  const out = group(0, 0, SHOP_Z - 0.14, Math.PI);
  shell(out);
  // the drop: a dark mouth under a hood, and the drawer tipped open, crammed
  box(2.0, 0.62, 0.02, L(0x24202a), 0, 3.56, 0.012, 0, out);
  add(new THREE.CylinderGeometry(0.3, 0.3, 2.12, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), L(BOX_MINT), 0, 3.86, 0, 0, out);
  add(flat([-1, 1].map((s) => part(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), MAIL.cream, s * 1.06, 3.86, 0))), vc, 0, 0, 0, 0, out);
  const r = seeded(5);
  const post = Array.from({ length: 11 }, (_, i) => {
    const [w, h] = [0.4 + r() * 0.24, 0.3 + r() * 0.12];
    const m = add(
      flat([boxP(w, h, 0.015, [MAIL.cream, 0xfffaf0, 0xf8d0dc, 0xc8f0e4][i % 4], 0, -h / 2, 0), boxP(0.08, 0.09, 0.02, TRIO[i % 3], w / 2 - 0.08, h / 2 - 0.12, 0)]),
      vc,
      ((i + 0.5) / 11 - 0.5) * 1.6,
      3.62 + r() * 0.16,
      0.07 + (i % 3) * 0.03,
      0,
      out,
    );
    m.rotation.z = (r() - 0.5) * 0.9;
    return { m, y: m.position.y, tilt: m.rotation.z, a: r() };
  });
  const tray = new THREE.Group();
  tray.position.set(0, 3.16, 0.06);
  tray.rotation.x = 0.42;
  out.add(tray);
  box(2.0, 0.5, 0.05, L(PALE), 0, 0.25, 0, 0, tray);
  box(2.06, 0.05, 0.07, L(MAIL.cream), 0, 0.5, 0, 0, tray);
  box(0.9, 0.05, 0.05, L(MAIL.butter), 0, 0.34, 0.1, 0, tray);
  [-0.4, 0.4].forEach((x) => box(0.05, 0.05, 0.1, L(MAIL.butter), x, 0.34, 0.05, 0, tray));
  box(1.86, 0.32, 0.03, L(MAIL.cream), 0, 2.7, 0.01, 0, out);
  add(new THREE.PlaneGeometry(1.78, 0.24), plate(['LAST PICKUP: WHENEVER'], 1.78, 0.24, css(MAIL.pink), '#fffaf0'), 0, 2.7, 0.03, 0, out);
  // give the drawer a pull: everything in it jumps, nothing more fits
  const hit = { kind: 'note' as const, label: 'Post a letter', lines: [] as string[] };
  const SAYS = ['No room', 'Still no room', 'Try pushing', 'Somebody should empty this'];
  let says = 0;
  let pull = 9;
  heroToys.push({
    obj: add(new THREE.BoxGeometry(2.2, 1.1, 0.5), new THREE.MeshBasicMaterial({ visible: false }), 0, 3.6, 0.2, 0, out),
    hit,
    reach: 6,
    act: () => {
      if (pull < 1.4) return;
      pull = 0;
      hit.label = SAYS[says++ % SAYS.length];
      sfx.clunk();
      sfx.rustle();
    },
  });
  roomTicks.push({
    room,
    tick: (dt) => {
      if (pull > 2) return;
      pull += Math.min(dt, 0.1);
      const k = Math.max(0, 1 - pull / 1.4);
      tray.rotation.x = 0.42 - Math.sin(pull * 16) * 0.2 * k;
      post.forEach((q) => {
        q.m.position.y = q.y + Math.abs(Math.sin(pull * (7 + q.a * 4))) * (0.08 + q.a * 0.14) * k;
        q.m.rotation.z = q.tilt + Math.sin(pull * 13 + q.a * 6) * 0.25 * k;
      });
    },
  });

  // ---- the room's side: its back, all flat (the letter folds up against it), with the door nobody has the key to
  const ins = group(0, 0, SHOP_Z + 0.128, 0);
  shell(ins);
  box(1.7, 0.86, 0.03, L(DARK), 0, 3.5, 0, 0, ins);
  box(1.62, 0.78, 0.04, L(PALE), 0, 3.5, 0.006, 0, ins);
  add(flat([-1, 1].flatMap((s) => [boxP(0.05, 0.2, 0.05, MAIL.cream, -0.84, 3.5 + s * 0.24 - 0.1, 0.02)])), vc, 0, 0, 0, 0, ins);
  add(new THREE.CylinderGeometry(0.09, 0.09, 0.03, 18).rotateX(Math.PI / 2), L(MAIL.butter), 0.62, 3.5, 0.035, 0, ins);
  box(0.02, 0.07, 0.01, L(MAIL.plum), 0.62, 3.49, 0.052, 0, ins);
  add(new THREE.PlaneGeometry(0.72, 0.5), plate(['PICKUPS', 'MON  NO', 'TUE  NO', 'WED  MAYBE'], 0.72, 0.5, '#faf0dc', css(MAIL.plum)), -0.18, 3.5, 0.03, 0, ins);
  box(1.86, 0.32, 0.03, L(MAIL.cream), 0, 2.7, 0, 0, ins);
  add(new THREE.PlaneGeometry(1.78, 0.24), plate(['BACK TO THE ROTUNDA'], 1.78, 0.24, css(MAIL.pink), '#fffaf0'), 0, 2.7, 0.02, 0, ins);
}
