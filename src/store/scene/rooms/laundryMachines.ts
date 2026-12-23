import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sfx } from '../../engine/sfx';
import { canvasTexture } from '../../engine/textures';
import { seeded } from '../campArt';
import { boxP, canP, part } from './garageClutter';
import { litSign } from './laundryRows';
import { glowTex } from './partyCake';
import type { RoomKit } from './kit';

/**
 * The laundromat's odd machines (Sam, 2026-12-22: "have different machines do different things"): soap for sale,
 * change that's only ever buttons, a press that irons your numbers onto a shirt, and a rack looking for sock pairs.
 */
const CLOTH = [0xc9584a, 0x4a86a8, 0xe9e4d6, 0xd9b44a, 0x6ab87a, 0xe89ab8];
const css = (hex: number) => '#' + hex.toString(16).padStart(6, '0');

export function buildLaundryMachines(kit: RoomKit) {
  const { L, add, block, box, group, heroToys, items, room, roomTicks } = kit;
  const vc = L(0xffffff, { vertexColors: true });
  const halo = glowTex();
  const hitM = new THREE.MeshBasicMaterial({ visible: false });
  const glow = (hex: number, opacity: number, to: THREE.Object3D, x: number, y: number, z: number, s: number) => {
    const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: halo, color: hex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, opacity }));
    m.position.set(x, y, z);
    m.scale.setScalar(s);
    to.add(m);
    return m;
  };
  /** A machine you click: its label changes with what it's just done. */
  const toy = (g: THREE.Object3D, size: [number, number, number], label: string, act: () => void) => {
    const hit = { kind: 'note' as const, label, lines: [] as string[] };
    heroToys.push({ obj: add(new THREE.BoxGeometry(...size), hitM, 0, size[1] / 2, 0, 0, g), hit, act });
    return hit;
  };

  // ---- soap: a wall of little boxes; one drops, and it's never one you've heard of
  kit.prop('soap-machine', 'soap machine', () => {
    const [x, z] = [-3.1, 17.24];
    const g = group(x, 0, z, Math.PI);
    const r = seeded(31);
    const HEX = [0xd9b44a, 0x4a86a8, 0xe9e4d6, 0x6ab87a];
    const bits = [
      boxP(1.0, 1.82, 0.56, 0x9c3f3a, 0, 0.08, 0),
      boxP(0.94, 0.08, 0.5, 0x23292c, 0, 0, 0),
      boxP(1.03, 0.04, 0.59, 0x7a2f2c, 0, 1.9, 0),
      // the slot, the coin box and its return
      boxP(0.14, 0.62, 0.02, 0xb9c2c4, 0.4, 0.78, 0.285),
      boxP(0.07, 0.012, 0.012, 0x14181a, 0.4, 1.3, 0.297),
      canP(0.026, 0.02, 0xd8dde0, 0.4, 1.16, 0.3),
      boxP(0.08, 0.07, 0.012, 0x14181a, 0.4, 0.83, 0.297),
      boxP(0.66, 0.2, 0.02, 0x7a2f2c, -0.08, 0.24, 0.285),
      boxP(0.6, 0.15, 0.012, 0x14181a, -0.08, 0.265, 0.293),
    ];
    for (let j = 0; j < 4; j++) {
      bits.push(boxP(0.76, 0.02, 0.07, 0xb9c2c4, -0.09, 0.55 + j * 0.25, 0.3));
      for (let i = 0; i < 4; i++) {
        const [u, y] = [-0.37 + i * 0.187, 0.57 + j * 0.25];
        const hex = HEX[Math.floor(r() * 4)];
        bits.push(boxP(0.17, 0.215, 0.012, 0x14181a, u, y, 0.283), boxP(0.115, 0.16, 0.045, hex, u, y, 0.305), boxP(0.08, 0.05, 0.004, 0xf6f2e6, u, y + 0.07, 0.329), boxP(0.05, 0.02, 0.004, 0x23292c, u, y + 0.03, 0.329));
      }
    }
    add(mergeGeometries(bits)!, vc, 0, 0, 0, 0, g);
    add(new THREE.PlaneGeometry(0.9, 0.24), litSign(['SOAP'], 0.9, 0.24, '#ffe9c4', '#9c3f3a'), 0, 1.75, 0.284, 0, g);
    glow(0xffd9a0, 0.22, g, 0, 1.75, 0.4, 1.3);
    block(x, z, 0.52, 0.3);
    const SOAPS: Array<[string[], number]> = [
      [['NEW', 'GAME', 'SMELL'], 0x4a86a8],
      [['LEMON', 'LAG'], 0xd9b44a],
      [['PATCH', 'DAY', 'FRESH'], 0x6ab87a],
      [['ONE', 'MORE', 'LOAD'], 0xc9584a],
      [['SPRING', 'SAVE'], 0x4a86a8],
    ];
    const boxes = SOAPS.map(([lines, hex]) => {
      const b = new THREE.Group();
      box(0.3, 0.4, 0.12, L(hex), 0, 0, 0, 0, b);
      add(new THREE.PlaneGeometry(0.26, 0.26), litSign(lines, 0.26, 0.26, '#f6f2e6', css(hex)), 0, 0.02, 0.062, 0, b);
      b.visible = false;
      g.add(b);
      return b;
    });
    let k = -1;
    let at = 99;
    const hit = toy(g, [1.05, 1.95, 0.7], 'Buy some soap', () => {
      if (at < 1) return;
      if (k >= 0) boxes[k].visible = false;
      k = (k + 1) % boxes.length;
      at = 0;
      sfx.coin();
      sfx.vend();
      hit.label = 'Another box';
    });
    roomTicks.push({
      room,
      tick: (dt, t) => {
        if (k < 0 || at > 8) return;
        at += Math.min(dt, 0.1);
        const b = boxes[k];
        // it drops in the tray, then it's held up for a look, then it's gone
        const e = Math.min(1, Math.max(0, (at - 0.7) / 0.5));
        const up = e * e * (3 - 2 * e);
        const end = Math.min(1, Math.max(0, (at - 6.5) / 0.4));
        b.visible = at > 0.6 && end < 1;
        b.position.set(-0.08, 0.34 + up * 0.92, 0.32 + up * 0.36);
        b.rotation.set(-1.2 * (1 - up), Math.sin(t * 0.9) * 0.2 * up, 0);
        b.scale.setScalar((0.35 + 0.65 * up) * (1 - end) + 0.001);
      },
    });
  });

  // ---- change: buttons, every time
  kit.prop('change-machine', 'change machine', () => {
    const [x, z] = [1.72, 17.2];
    const g = group(x, 0, z, Math.PI);
    const bits = [
      boxP(0.6, 1.44, 0.42, 0x3f6f96, 0, 0.08, 0),
      boxP(0.54, 0.08, 0.36, 0x23292c, 0, 0, 0),
      boxP(0.63, 0.03, 0.45, 0x2f5676, 0, 1.52, 0),
      boxP(0.3, 0.12, 0.02, 0xb9c2c4, 0, 1.02, 0.215),
      boxP(0.2, 0.014, 0.012, 0x14181a, 0, 1.08, 0.227),
      boxP(0.4, 0.2, 0.03, 0xb9c2c4, 0, 0.56, 0.215),
      boxP(0.32, 0.13, 0.012, 0x14181a, 0, 0.6, 0.229),
      boxP(0.36, 0.025, 0.1, 0xb9c2c4, 0, 0.55, 0.26),
      canP(0.02, 0.02, 0xd8dde0, 0.22, 0.86, 0.215),
    ];
    const BTN = [0xc9584a, 0x4a86a8, 0xe9e4d6, 0xd9b44a, 0x6ab87a];
    const button = (hex: number) => {
      const ring = part(new THREE.CylinderGeometry(0.036, 0.036, 0.012, 12), hex, 0, 0, 0);
      const holes = [-1, 1].flatMap((a) => [-1, 1].map((b) => boxP(0.009, 0.002, 0.009, 0x23292c, a * 0.011, 0.0055, b * 0.011)));
      return mergeGeometries([ring, ...holes])!;
    };
    const geos = BTN.map(button);
    const r = seeded(8);
    for (let i = 0; i < 16; i++) {
      const a = r() * Math.PI;
      const d = 0.3 + r() * 0.45;
      bits.push(geos[i % 5].clone().rotateY(r() * 3).translate(Math.cos(a) * d, 0.012 + (i % 2) * 0.004, 0.2 + Math.sin(a) * d * 0.7));
    }
    add(mergeGeometries(bits)!, vc, 0, 0, 0, 0, g);
    add(new THREE.PlaneGeometry(0.52, 0.18), litSign(['CHANGE'], 0.52, 0.18, '#0a1214', '#ffd23f'), 0, 1.36, 0.213, 0, g);
    glow(0xffd23f, 0.22, g, 0, 1.36, 0.32, 0.9);
    block(x, z, 0.32, 0.23);
    // paid out: over the lip of the tray and across the floor, where they stay till they're wanted again
    const coins = Array.from({ length: 15 }, (_, i) => {
      const m = add(geos[i % 5], vc, 0, 0, 0, 0, g);
      m.visible = false;
      return { m, t: -1, vx: 0, vz: 0, r: 0 };
    });
    let next = 0;
    const SAYS = ['More change', 'Still buttons', 'All buttons', 'It only has buttons'];
    let goes = 0;
    const hit = toy(g, [0.66, 1.6, 0.56], 'Get some change', () => {
      sfx.coin();
      sfx.basket();
      for (let i = 0; i < 5; i++) {
        const c = coins[next++ % coins.length];
        Object.assign(c, { t: -i * 0.09, vx: (Math.random() - 0.5) * 0.9, vz: 0.35 + Math.random() * 0.6, r: Math.random() * 6 });
        c.m.visible = false;
      }
      hit.label = SAYS[Math.min(goes++, SAYS.length - 1)];
    });
    const FALL = Math.sqrt((2 * 0.56) / 6);
    roomTicks.push({
      room,
      tick: (dt) =>
        coins.forEach((c) => {
          if (!c.m.visible && c.t === -1) return;
          if (c.t > 1.2) return;
          c.t += Math.min(dt, 0.1);
          if (c.t < 0) return;
          c.m.visible = true;
          const roll = Math.min(c.t, 0.95);
          const y = c.t < FALL ? 0.58 - 3 * c.t * c.t : 0.016 + Math.abs(Math.sin((c.t - FALL) * 14)) * 0.09 * Math.max(0, 1 - (c.t - FALL) * 2.4);
          c.m.position.set(c.vx * roll, y, 0.27 + c.vz * roll);
          c.m.rotation.set(c.t < 0.95 ? (0.95 - c.t) * 9 : 0, c.r, 0);
        }),
    });
  });

  // ---- the steam press: it takes the shirt down off its hook and irons a new line onto it
  kit.prop('steam-press', 'steam press', () => {
    const [x, z, ry] = [4.2, 23.3, Math.PI + 0.6];
    const g = group(x, 0, z, ry);
    const TEAL = 0x4a7f86;
    add(
      mergeGeometries([
        boxP(0.5, 0.74, 0.46, TEAL, 0, 0.06, -0.1),
        boxP(0.64, 0.06, 0.64, 0x23292c, 0, 0, -0.05),
        boxP(0.3, 0.03, 0.18, 0xb9c2c4, 0, 0.07, 0.36),
        boxP(0.06, 0.04, 0.24, 0x6a7276, 0, 0.05, 0.22),
        boxP(1.46, 0.05, 0.58, 0xb9c2c4, 0, 0.79, 0.05),
        boxP(1.4, 0.06, 0.52, 0xe9e4d6, 0, 0.84, 0.05),
        // the gauge, and the pipe up the back to the shirt's hook
        part(new THREE.CylinderGeometry(0.07, 0.07, 0.03, 16).rotateX(Math.PI / 2), 0xf2f2ee, 0, 0.6, 0.14),
        boxP(0.008, 0.05, 0.004, 0xc9584a, 0, 0.6, 0.158),
        canP(0.022, 1.68, 0xb9c2c4, 0, 0.8, -0.34, 8),
        boxP(0.03, 0.03, 0.3, 0xb9c2c4, 0, 2.46, -0.2),
      ])!,
      vc,
      0,
      0,
      0,
      0,
      g,
    );
    const arm = new THREE.Group();
    arm.position.set(0, 1.0, -0.3);
    g.add(arm);
    add(mergeGeometries([boxP(1.38, 0.08, 0.5, 0xb9c2c4, 0, -0.06, 0.35), boxP(1.3, 0.07, 0.42, TEAL, 0, 0.02, 0.35), boxP(0.7, 0.04, 0.05, 0xc9584a, 0, 0.0, 0.64), boxP(0.1, 0.1, 0.14, 0x6a7276, 0, -0.04, 0.05), ...Array.from({ length: 27 }, (_, i) => boxP(0.03, 0.006, 0.03, 0x4a5256, -0.56 + (i % 9) * 0.14, -0.064, 0.22 + Math.floor(i / 9) * 0.13))])!, vc, 0, 0, 0, 0, arm);
    const minutes = items.reduce((n, it) => n + it.playtimeMinutes, 0);
    const hours = Math.max(1, Math.round(minutes / 60));
    const games = `${items.length} ${items.length === 1 ? 'GAME' : 'GAMES'}`;
    const shirts = [['I GAVE', games, 'A GO'], [`${hours} ${hours === 1 ? 'HOUR' : 'HOURS'}`, 'ALL', 'TOLD'], ['WORN', 'ONCE'], ['I MEANT', 'TO GO', 'BACK']].map(
      (lines, i) =>
        new THREE.MeshLambertMaterial({
          alphaTest: 0.5,
          side: THREE.DoubleSide,
          map: canvasTexture(96, 96, (c) => {
            c.clearRect(0, 0, 96, 96);
            const hex = css([0x86a9c4, 0xe9e4d6, 0xc9584a, 0xd9b44a][i]);
            c.fillStyle = hex;
            c.beginPath();
            [[30, 6], [66, 6], [94, 24], [84, 42], [74, 36], [74, 92], [22, 92], [22, 36], [12, 42], [2, 24]].forEach(([u, v], k) => (k ? c.lineTo(u, v) : c.moveTo(u, v)));
            c.fill();
            c.fillStyle = 'rgba(0,0,0,0.28)';
            c.beginPath();
            c.ellipse(48, 6, 12, 7, 0, 0, Math.PI);
            c.fill();
            c.fillRect(22, 34, 1, 58);
            c.fillRect(73, 34, 1, 58);
            c.fillStyle = i === 2 ? '#f6f2e6' : '#23292c';
            c.textAlign = 'center';
            lines.forEach((t, k) => {
              c.font = `bold ${Math.min(14, Math.floor(72 / t.length))}px monospace`;
              c.fillText(t, 48, 40 + k * 16);
            });
          }),
        }),
    );
    const shirt = add(new THREE.PlaneGeometry(0.8, 0.8), shirts[0], 0, 0, 0, 0, g);
    const puffs = Array.from({ length: 10 }, (_, i) => ({ s: glow(0xcfe4e8, 0, g, 0, 1, 0, 0.6), i }));
    block(x, z, 0.76, 0.42, ry);
    let n = 0;
    let run = -1;
    const hit = toy(g, [1.5, 1.5, 0.8], 'Press a shirt', () => {
      if (run >= 0) return;
      run = 0;
      sfx.clunk();
      hit.label = 'Press it again';
    });
    const ease = (a: number, b: number, v: number) => {
      const k = Math.min(1, Math.max(0, (v - a) / (b - a)));
      return k * k * (3 - 2 * k);
    };
    roomTicks.push({
      room,
      tick: (dt, t) => {
        const was = run;
        if (run >= 0) run += Math.min(dt, 0.1);
        const r = run;
        const hits = (at: number) => was >= 0 && was < at && r >= at;
        if (hits(1.2)) sfx.thump();
        if (hits(1.4)) sfx.slice();
        if (hits(1.8)) shirt.material = shirts[(n = (n + 1) % shirts.length)];
        if (hits(2.7)) sfx.slice();
        // down to the board, the plate over it, up it comes again
        const flat = r < 0 ? 0 : ease(0, 0.7, r) - ease(3.2, 4.2, r);
        const closed = r < 0 ? 0 : ease(0.8, 1.2, r) - ease(2.7, 3.2, r);
        arm.rotation.x = -1.25 * (1 - closed);
        shirt.position.set(0, 2.05 - flat * 1.14, -0.05 + flat * 0.1);
        shirt.rotation.set((-Math.PI / 2) * flat, 0, Math.sin(t * 0.8) * 0.03 * (1 - flat));
        shirt.scale.y = 1 - flat * 0.4;
        puffs.forEach(({ s, i }) => {
          const q = r < 0 ? 0 : Math.max(0, (r - (i % 2 ? 1.35 : 2.7) - i * 0.03) / 1.6);
          s.position.set(-0.65 + (i / 9) * 1.3, 0.95 + q * 1.2, 0.15 + (i % 3) * 0.12);
          s.scale.setScalar(0.4 + q * 1.1);
          s.material.opacity = q > 0 && q < 1 ? 0.4 * (1 - q) : 0;
        });
        if (r > 4.5) run = -1;
      },
    });
  });

  // ---- the sock rack: odd socks going round, looking for the other one
  kit.prop('sock-rack', 'sock rack', () => {
    const [x, z] = [-4.8, 23.4];
    const g = group(x, 0, z, 0);
    /** A sock on its peg, hung from y 0: a leg, a heel and a toe, with the cuff, heel and toe in `trim`. */
    const outline = new THREE.Shape();
    outline.moveTo(-0.05, -0.05);
    outline.lineTo(0.05, -0.05);
    outline.lineTo(0.052, -0.27);
    outline.quadraticCurveTo(0.06, -0.31, 0.11, -0.33);
    outline.quadraticCurveTo(0.17, -0.36, 0.155, -0.4);
    outline.quadraticCurveTo(0.13, -0.44, 0.06, -0.43);
    outline.lineTo(-0.01, -0.42);
    outline.quadraticCurveTo(-0.065, -0.4, -0.055, -0.33);
    const sockGeo = (hex: number, trim = 0xf6f2e6) => {
      const body = part(new THREE.ExtrudeGeometry(outline, { depth: 0.022, bevelEnabled: false, curveSegments: 3 }), hex, 0, 0, -0.011);
      const c = body.attributes.color;
      const p = body.attributes.position;
      const end = new THREE.Color(trim);
      // (whole triangles, so the color stops at a clean edge)
      for (let i = 0; i < p.count; i += 3) if (Math.min(p.getX(i), p.getX(i + 1), p.getX(i + 2)) > 0.1) [0, 1, 2].forEach((k) => c.setXYZ(i + k, end.r, end.g, end.b));
      const bits = [body, boxP(0.106, 0.055, 0.03, trim, 0, -0.095, 0), boxP(0.101, 0.018, 0.025, trim, 0, -0.17, 0), boxP(0.022, 0.06, 0.03, 0xd8b98a, 0, -0.055, 0)];
      return mergeGeometries(bits.map((b) => (b.index ? b.toNonIndexed() : b)))!;
    };
    add(
      mergeGeometries([
        canP(0.5, 0.07, 0x23292c, 0, 0, 0, 20),
        canP(0.44, 0.2, 0x4a7f86, 0, 0.07, 0, 20, 0.3),
        canP(0.035, 1.75, 0xb9c2c4, 0, 0.27, 0, 10),
      ])!,
      vc,
      0,
      0,
      0,
      0,
      g,
    );
    const top = new THREE.Group();
    top.position.y = 1.95;
    g.add(top);
    const bits = ([[0.68, 0, 15], [0.46, -0.55, 10]] as const).flatMap(([rad, y, n], j) => [
      part(new THREE.TorusGeometry(rad, 0.016, 5, 32).rotateX(Math.PI / 2), 0xd8dde0, 0, y, 0),
      ...[0, 1, 2].map((k) => part(new THREE.BoxGeometry(rad * 2, 0.02, 0.02), 0xb9c2c4, 0, y, 0, [0, (k * Math.PI) / 3, 0])),
      ...Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2;
        return sockGeo(CLOTH[(i * 5 + j) % 6], CLOTH[(i * 2 + 3) % 6]).rotateY(-a + Math.PI / 2).translate(Math.cos(a) * rad, y, Math.sin(a) * rad);
      }),
    ]);
    add(mergeGeometries(bits.map((b) => (b.index ? b.toNonIndexed() : b)))!, vc, 0, 0, 0, 0, top);
    // the two it picks, held up over the top
    const geos = CLOTH.map((c) => sockGeo(c));
    const held = new THREE.Group();
    held.rotation.y = Math.PI;
    g.add(held);
    const pair = [-0.13, 0.13].map((u) => add(geos[0], vc, u, 0.2, 0, 0, held));
    held.visible = false;
    block(x, z, 0.55, 0.55);
    let turn = 0;
    let speed = 0.3;
    let run = -1;
    let shown = 0;
    let match = false;
    const hit = toy(g, [1.4, 2.0, 1.4], 'Look for a pair', () => {
      if (run >= 0) return;
      run = 0;
      shown = 0;
      sfx.spin();
    });
    roomTicks.push({
      room,
      tick: (dt, t) => {
        const s = Math.min(dt, 0.1);
        speed += ((run >= 0 && run < 1.6 ? 6 : 0.3) - speed) * Math.min(1, s * 3);
        top.rotation.y = turn += speed * s;
        if (run >= 0 && (run += s) > 2.4) {
          run = -1;
          shown = 6;
          match = Math.random() < 0.25;
          const a = Math.floor(Math.random() * 6);
          pair[0].geometry = geos[a];
          pair[1].geometry = geos[match ? a : (a + 1 + Math.floor(Math.random() * 5)) % 6];
          hit.label = match ? 'A pair! Go again' : 'Not a pair. Try again';
          if (match) sfx.twinkle();
          else sfx.thump();
        }
        shown = Math.max(0, shown - s);
        const k = Math.min(1, (6 - shown) / 0.35, shown / 0.35);
        held.visible = shown > 0;
        held.scale.setScalar(Math.max(0.001, k) * 1.3);
        held.position.y = 2.4 + Math.sin(t * 2) * 0.015;
        held.rotation.z = match ? Math.sin(t * 5) * 0.12 : 0;
      },
    });
  });
}
