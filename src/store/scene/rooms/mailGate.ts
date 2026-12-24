import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvasTexture, px } from '../../engine/textures';
import { sfx } from '../../engine/sfx';
import { seeded } from '../campArt';
import { boxP, part } from './garageClutter';
import { css, MAIL, repaint, TRIO } from './mailPaint';
import type { OwnDoor, RoomKit } from './kit';

/**
 * The way in to the mail room: one enormous, overstuffed collection box, top to bottom (Sam, 2026-12-22: the entire
 * door, over a mailbox with a letter for a door). The Rotunda gets its rounded side, filling the arch, with a pair of
 * doors in it. The room gets its front: Sam's own drop box, the same one that's lined up either side, grown to the
 * ceiling, and the doors are cut out of its front.
 */
type Kit = Pick<RoomKit, 'L' | 'add' | 'box' | 'block' | 'dress' | 'group' | 'heroToys' | 'room' | 'roomTicks' | 'SHOP_Z'>;
export const BOX_MINT = 0x4ab09a;
const DARK = 0x3a9080;
const PALE = 0x5ac0a8;

export function buildMailGate(kit: Kit, o: { archTop: (u: number) => number; archHalf: number; openW: number; openH: number }): OwnDoor {
  const { L, add, block, box, dress, group, heroToys, room, roomTicks, SHOP_Z } = kit;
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
  /** The drop, its sill at y0: a dark mouth under a hood, and the drawer tipped open, crammed. */
  const stuff = (to: THREE.Object3D, y0: number, seed: number) => {
    box(2.0, 0.62, 0.02, L(0x24202a), 0, y0 + 0.4, 0.012, 0, to);
    add(new THREE.CylinderGeometry(0.3, 0.3, 2.12, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), L(BOX_MINT), 0, y0 + 0.7, 0, 0, to);
    add(flat([-1, 1].map((s) => part(new THREE.CylinderGeometry(0.33, 0.33, 0.05, 18, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), MAIL.cream, s * 1.06, y0 + 0.7, 0))), vc, 0, 0, 0, 0, to);
    const r = seeded(seed);
    const post = Array.from({ length: 11 }, (_, i) => {
      const [w, h] = [0.4 + r() * 0.24, 0.3 + r() * 0.12];
      const m = add(
        flat([boxP(w, h, 0.015, [MAIL.cream, 0xfffaf0, 0xf8d0dc, 0xc8f0e4][i % 4], 0, -h / 2, 0), boxP(0.08, 0.09, 0.02, TRIO[i % 3], w / 2 - 0.08, h / 2 - 0.12, 0)]),
        vc,
        ((i + 0.5) / 11 - 0.5) * 1.6,
        y0 + 0.46 + r() * 0.16,
        0.07 + (i % 3) * 0.03,
        0,
        to,
      );
      m.rotation.z = (r() - 0.5) * 0.9;
      return { m, y: m.position.y, tilt: m.rotation.z, a: r() };
    });
    const tray = new THREE.Group();
    tray.position.set(0, y0, 0.06);
    tray.rotation.x = 0.42;
    to.add(tray);
    box(2.0, 0.5, 0.05, L(PALE), 0, 0.25, 0, 0, tray);
    box(2.06, 0.05, 0.07, L(MAIL.cream), 0, 0.5, 0, 0, tray);
    box(0.9, 0.05, 0.05, L(MAIL.butter), 0, 0.34, 0.1, 0, tray);
    [-0.4, 0.4].forEach((x) => box(0.05, 0.05, 0.1, L(MAIL.butter), x, 0.34, 0.05, 0, tray));
    // give the drawer a pull: everything in it jumps, nothing more fits
    const hit = { kind: 'note' as const, label: 'Post a letter', lines: [] as string[] };
    const SAYS = ['No room', 'Still no room', 'Try pushing', 'Somebody should empty this'];
    let says = 0;
    let pull = 9;
    heroToys.push({
      obj: add(new THREE.BoxGeometry(2.2, 1.1, 0.5), new THREE.MeshBasicMaterial({ visible: false }), 0, y0 + 0.44, 0.2, 0, to),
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

  };
  stuff(out, 3.16, 5);
  box(1.86, 0.32, 0.03, L(MAIL.cream), 0, 2.7, 0.01, 0, out);
  add(new THREE.PlaneGeometry(1.78, 0.24), plate(['LAST PICKUP: WHENEVER'], 1.78, 0.24, css(MAIL.pink), '#fffaf0'), 0, 2.7, 0.03, 0, out);

  // the doors: the box's own steel, an envelope painted across the pair
  const painted = canvasTexture(208, 184, (g, w, h) => {
    const r2 = seeded(8);
    px(g, css(PALE), 0, 0, w, h);
    for (let i = 0; i < 300; i++) px(g, r2() < 0.5 ? 'rgba(255,255,255,0.1)' : 'rgba(20,70,60,0.1)', Math.floor(r2() * w), Math.floor(r2() * h), 1 + Math.floor(r2() * 2), 3 + Math.floor(r2() * 9));
    g.strokeStyle = css(MAIL.cream);
    g.lineWidth = 5;
    g.lineJoin = 'round';
    g.strokeRect(34, 46, w - 68, 88);
    g.beginPath();
    g.moveTo(36, 48);
    g.lineTo(w / 2, 100);
    g.lineTo(w - 36, 48);
    g.stroke();
    g.fillStyle = css(MAIL.pink);
    g.beginPath();
    g.arc(w / 2, 100, 13, 0, Math.PI * 2);
    g.fill();
    for (let i = 0; i < 60; i++) px(g, css(PALE), 30 + r2() * (w - 60), 42 + r2() * 96, 3, 1);
    g.strokeStyle = css(DARK);
    g.lineWidth = 2;
    [2, w / 2 + 2].forEach((x) => g.strokeRect(x + 5, 8, w / 2 - 14, h - 16));
  });
  const leaves: Array<{ pivot: THREE.Object3D; s: number; max: number }> = [];
  /** What you can click on them: plain slabs (Sam's box is a whole box, cut, and would catch clicks where it isn't). */
  const slabs: THREE.Object3D[] = [];
  /** One door of a pair, hinged on the outside: `s` the side it's on, looking from the room. */
  const leaf = (s: number, z: number, max: number) => {
    const pivot = group(s * HW, 0, z, 0);
    leaves.push({ pivot, s, max });
    return pivot;
  };
  [-1, 1].forEach((s) => {
    const p = leaf(s, SHOP_Z - 0.09, 1.52);
    const g = new THREE.PlaneGeometry(HW - 0.02, HH - 0.04);
    // (seen from the Rotunda, so the room's +x is the picture's left)
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / 2 + (s > 0 ? 0 : 0.5));
    slabs.push(box(HW - 0.02, HH - 0.04, 0.05, L(PALE), (-s * HW) / 2, HH / 2, 0, 0, p));
    add(g, L(0xffffff, { map: painted }), (-s * HW) / 2, HH / 2, -0.028, Math.PI, p);
    box(0.06, 0.42, 0.07, L(MAIL.butter), -s * (HW - 0.14), 1.0, -0.08, 0, p);
    [0.35, 1.95].forEach((y) => box(0.08, 0.2, 0.05, L(MAIL.cream), -s * 0.05, y, -0.04, 0, p));
  });

  // ---- the room's side: Sam's drop box, its front to the room. Its feet go through the floor a way, so its belly
  // hangs a hand off the ground like the others' do
  const [BW, BH, BD, SINK] = [3.16, 5.05, 1.0, 0.9];
  const FRONT = SHOP_Z + 0.12 + BD;
  const giant = group(0, 0, 0, 0);
  /** Draw a model only where it's inside (or outside) a box, in this gate's meters: doors cut clean out of it. */
  const cut = (wrap: THREE.Object3D, lo: THREE.Vector3, hi: THREE.Vector3, keep: boolean) => {
    wrap.updateMatrixWorld(true);
    const home = new THREE.Matrix4().copy(giant.matrixWorld).invert();
    wrap.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const m = (mesh.material as THREE.MeshLambertMaterial).clone();
      const before = (mesh.material as THREE.Material).onBeforeCompile;
      const at = new THREE.Matrix4().multiplyMatrices(home, mesh.matrixWorld);
      m.onBeforeCompile = (sh, renderer) => {
        before.call(m, sh, renderer);
        Object.assign(sh.uniforms, { cutAt: { value: at }, cutLo: { value: lo }, cutHi: { value: hi } });
        sh.vertexShader = 'uniform mat4 cutAt; varying vec3 vCut;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCut = (cutAt * vec4(position, 1.0)).xyz;');
        const inside = 'all(greaterThan(vCut, cutLo)) && all(lessThan(vCut, cutHi))';
        sh.fragmentShader = 'uniform vec3 cutLo; uniform vec3 cutHi; varying vec3 vCut;\n' + sh.fragmentShader.replace('void main() {', `void main() {\n  if (${keep ? '!' : ''}(${inside})) discard;`);
      };
      m.customProgramCacheKey = () => `mail-cut-${keep}`;
      m.side = THREE.DoubleSide;
      mesh.material = m;
    });
  };
  const place = (onModel: (w: THREE.Object3D) => void) =>
    dress('dropbox', giant, [BD, BH, BW], [0, -SINK, SHOP_Z + 0.12 + BD / 2], -Math.PI / 2, [], {
      onModel: (w) => {
        repaint(w, MAIL.mint);
        onModel(w);
      },
    });
  place((w) => cut(w, new THREE.Vector3(-HW, -9, -99), new THREE.Vector3(HW, HH, 99), false));
  [-1, 1].forEach((s) => {
    const p = leaf(s, FRONT, 1.85);
    place((w) => {
      cut(w, new THREE.Vector3(s > 0 ? 0.012 : -HW, -9, FRONT - 0.12), new THREE.Vector3(s > 0 ? HW : -0.012, HH, 99), true);
      // (measured where it stood, then hung on its hinge: put the hinge home first, in case it's already open)
      const turn = p.rotation.y;
      p.rotation.y = 0;
      p.updateMatrixWorld(true);
      p.attach(w);
      p.rotation.y = turn;
    });
    box(0.07, 0.4, 0.08, L(MAIL.butter), -s * (HW - 0.14), 1.15, 0.05, 0, p);
    slabs.push(box(HW - 0.02, HH - 0.04, 0.1, new THREE.MeshBasicMaterial({ visible: false }), (-s * HW) / 2, HH / 2, 0, 0, p));
  });
  // the way through it: steel sides and a ceiling
  [-1, 1].forEach((s) => {
    box(0.06, HH, BD - 0.06, L(DARK), s * (HW + 0.03), HH / 2, SHOP_Z + 0.12 + BD / 2, 0);
    block(s * (HW + 0.14), SHOP_Z + 0.12 + BD / 2, 0.14, BD / 2);
  });
  box(2 * HW + 0.12, 0.06, BD - 0.06, L(DARK), 0, HH + 0.03, SHOP_Z + 0.12 + BD / 2);
  const ins = group(0, 0, FRONT, 0);
  box(1.86, 0.3, 0.03, L(MAIL.cream), 0, 2.62, 0.03, 0, ins);
  add(new THREE.PlaneGeometry(1.78, 0.22), plate(['BACK TO THE ROTUNDA'], 1.78, 0.22, css(MAIL.pink), '#fffaf0'), 0, 2.62, 0.05, 0, ins);
  // its drop, jammed open with post
  stuff(ins, 2.94, 41);

  return {
    at: [SHOP_Z, FRONT],
    hits: slabs,
    apply: (e) => leaves.forEach(({ pivot, s, max }) => (pivot.rotation.y = s * max * e)),
    sound: () => {
      sfx.clunk();
      window.setTimeout(() => sfx.knock(), 380);
    },
  };
}
