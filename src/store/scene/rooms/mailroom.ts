import * as THREE from 'three';
import type { StoreItem } from '../../data/inventory';
import { type CrowdCounts, libraryCounts } from '../../data/libraryCounts';
import type { Readable } from '../../engine/readable';
import { sfx } from '../../engine/sfx';
import { canvasTexture, px } from '../../engine/textures';
import { pedestalPick, WHY_ROOMS } from '../../lib/backlogRooms';
import { drawBlankEnvelope, drawPostageLabel, inkMark, neonTex, poDoorTex, type PostageInfo, postmarkWallTex, scaleDialTex, STAMPS } from '../mailroomArt';
import { mailOutfit } from './bobGear';
import { buildHamper, buildMailMachine, buildSack, CABINET, FACE, machineRoute } from './mailMachine';
import { beltTex, css, MAIL, poWallTex, TRIO } from './mailPaint';
import { buildMailParcel } from './mailParcel';
import { seeded } from '../campArt';
import type { RoomKit } from './kit';

/** The mail room (The freebie): built into its wedge by backlog.ts's buildWhyRoom. */
export function buildMailRoom(kit: RoomKit) {
  const { APOTHEM_OUT, DOOR_SIZE, L, SHOP_Z, T8, WEDGE_H, add, aisleColorByGenre, beats, block, box, boxGeo, def, dress, f, fc, flapBoard, gameBox, group, halfAt, heroToys, inward, items, mood, pedGate, planeGeo, pool, purposeRows, real, ri, rnd, roman, room, roomTicks, tmpO, toWorld } = kit;
  // MAIL ROOM: pigeonholes down both walls, and THE SORTING MACHINE (Sam: big, obnoxious, Rube
  // Goldberg). Every freebie is a piece of mail. It drops from the pneumatic tubes into a hopper,
  // switchbacks along a belt at waist height, climbs to the ceiling, crosses the whole room over your
  // head, gets franked by a stamp press, and spirals down a chute three stories tall into RETURN TO
  // SENDER, where the tubes suck it back up to the start.
  // 2026-12-22 (Sam): the softer playhouse, in pink, butter and mint only (mailPaint.ts), and the machine rebuilt as a
  // hungry face with the belts winding either side of the way in (mailMachine.ts).
  kit.lampLit({ depth: 0.12, dark: 0xf4d8d0, house: 0xfff0e0 });
  const wood = L(0xe8dcc0);
  const CAB = 1.92;
  const PITCH = (CAB - 0.08) / 6;
  const envM = L(0xf3ead2);
  const envGeo = boxGeo(0.24, 0.16, 0.02);
  const filed: THREE.Matrix4[] = [];
  // ---- P.O. boxes (Sam, 2026-12-09: every room gets a machine, a way to browse, a toy and a readout).
  // Each of the room's games gets a cubby in the pigeonholes with a painted door and a brass number (its
  // place on the Great Library's shelves, once the library has counted it). Open a door, the game slides
  // half out, take it. A to Z, from the cabinets nearest the way in, chest height first, the two walls taking
  // turns, so a small room's boxes are easy to find and a big one's run on down the walls.
  const CAB_Z = [16.8, 18.65, 20.5, 22.35, 24.2];
  const ROW_PREF = [2, 3, 1, 4];
  const COL_PREF = [1, 4, 2, 3, 0, 5];
  const slotsInOrder: Array<[number, number]> = []; // [cabinet, cubby]
  CAB_Z.forEach((_, zi) => ROW_PREF.forEach((r) => COL_PREF.forEach((c) => [0, 1].forEach((si) => slotsInOrder.push([si * CAB_Z.length + zi, r * 6 + c])))));
  const boxed = [...items].sort((a, b) => a.title.localeCompare(b.title)).slice(0, slotsInOrder.length);
  const doorAt = new Map<number, number>(); // cabinet * 100 + cubby -> index in boxed
  boxed.forEach((_, i) => doorAt.set(slotsInOrder[i][0] * 100 + slotsInOrder[i][1], i));
  const DOOR_HEX = TRIO.map(css);
  const poBoxes: Array<{ pivot: THREE.Object3D; game: THREE.Object3D; z0: number; t: number; open: boolean; since: number; label: (no: string) => void; hit: { label: string }; item: StoreItem }> = [];
  const cab = (x: number, z: number, ry: number, ci: number) => {
    const g = group(x, 0, z, ry);
    const stand: THREE.Object3D[] = [box(CAB + 0.02, CAB, 0.04, L(0x5a4430), 0, CAB / 2, -0.19, 0, g)];
    for (let c = 0; c <= 6; c++) stand.push(box(0.03, CAB, 0.4, wood, -CAB / 2 + 0.04 + c * PITCH, CAB / 2, 0, 0, g));
    for (let r = 0; r <= 6; r++) stand.push(box(CAB, 0.03, 0.4, wood, 0, 0.04 + r * PITCH, 0, 0, g));
    dress('pigeonholecabinet', g, [CAB, CAB, 0.4], [0, 0, 0], 0, stand, { tint: 0xf4e8d0 });
    block(x, z, CAB / 2 + 0.02, 0.22, ry);
    // undelivered post in the cubbies
    room.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(room.matrixWorld).invert().multiply(g.matrixWorld);
    for (let r = 0; r < 6; r++)
      for (let c = 0; c < 6; c++) {
        const bi = doorAt.get(ci * 100 + r * 6 + c);
        if (bi !== undefined) {
          const item = boxed[bi];
          const D = PITCH - 0.03;
          const cx = -CAB / 2 + 0.04 + (c + 0.5) * PITCH;
          const art = poDoorTex(DOOR_HEX[bi % DOOR_HEX.length]);
          art.number(String(bi + 1));
          const painted = L(new THREE.Color(DOOR_HEX[bi % DOOR_HEX.length]).getHex());
          // hinged on its left edge, on the cubby's front
          const pivot = new THREE.Group();
          pivot.position.set(cx - D / 2, 0.04 + r * PITCH + 0.015 + D / 2, 0.215);
          g.add(pivot);
          const door = box(D, D, 0.015, [painted, painted, painted, painted, new THREE.MeshLambertMaterial({ map: art.tex }), painted], D / 2, 0, 0, 0, pivot);
          const game = gameBox(item, cx, 0.04 + r * PITCH + 0.015, 0, 0, 1, g);
          const hit = { kind: 'note' as const, label: `P.O. box ${bi + 1}`, lines: [] as string[] };
          const b = { pivot, game, z0: 0, t: 0, open: false, since: 0, label: art.number, hit, item };
          poBoxes.push(b);
          heroToys.push({
            obj: door,
            hit,
            act: () => {
              b.open = !b.open;
              b.since = 0;
              if (b.open) sfx.drawer();
              else sfx.knock();
            },
          });
          heroToys.push({ obj: game, hit: { kind: 'item', item }, active: () => b.t > 0.8 });
          continue;
        }
        if (rnd() < 0.45) {
          tmpO.position.set(-CAB / 2 + 0.04 + (c + 0.5) * PITCH, 0.13 + r * PITCH, 0.05);
          tmpO.rotation.set(0, 0, (rnd() - 0.5) * 0.3);
          tmpO.updateMatrix();
          filed.push(new THREE.Matrix4().copy(inv).multiply(tmpO.matrix));
        }
      }
  };
  [-1, 1].forEach((sd, si) => CAB_Z.forEach((z, zi) => cab(sd * (z * T8 - 0.22 / Math.cos(Math.PI / 8)), z, inward(sd), si * CAB_Z.length + zi)));
  roomTicks.push({
    room,
    tick: (dt) => {
      const d = Math.min(dt, 0.1);
      poBoxes.forEach((b) => {
        if (b.open && (b.since += d) > 20) b.open = false; // it shuts itself after a while
        b.t = Math.max(0, Math.min(1, b.t + (b.open ? d : -d) / 0.45));
        const e = b.t * b.t * (3 - 2 * b.t);
        b.pivot.rotation.y = -1.9 * e;
        // the game slides half out once the door's out of the way
        b.game.position.z = b.z0 + 0.22 * Math.max(0, (e - 0.4) / 0.6);
      });
    },
  });
  // a pair of drop boxes by the way in
  // the drop boxes start the machine: post a letter and the whole room runs, then a game turns up on the pedestal
  // eight drop boxes, four either side of the door, each painted its own color (Sam). Her model (one box of
  // her pair) has its arch on the sides (Sam's photo of a real one: the arch is the side profile), and its +x
  // face is the front (the top of it is set back for the chute), so it's turned a quarter to face the room.
  // Its texture is dark navy, so each one's texture is repainted in its color, keeping the shading.
  const dropBoxes = group(0, 0, 0, 0);
  {
    const DZ = SHOP_Z + 0.12 + 0.31;
    const paint = (wrap: THREE.Object3D, hex: number) =>
      wrap.traverse((o) => {
        const mesh = o as THREE.Mesh;
        const src = mesh.isMesh ? (mesh.material as THREE.MeshLambertMaterial) : null;
        const img = src?.map?.image as CanvasImageSource & { width: number; height: number } | undefined;
        if (!src || !img) return;
        const cv = document.createElement('canvas');
        cv.width = img.width;
        cv.height = img.height;
        const g = cv.getContext('2d')!;
        g.drawImage(img, 0, 0);
        const d = g.getImageData(0, 0, cv.width, cv.height);
        let mean = 0;
        for (let i = 0; i < d.data.length; i += 4) mean += d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11;
        mean = Math.max(1, mean / (d.data.length / 4));
        // the swatch in sRGB, as the texture is (THREE.Color would hand back linear values)
        const c = { r: ((hex >> 16) & 255) / 255, g: ((hex >> 8) & 255) / 255, b: (hex & 255) / 255 };
        for (let i = 0; i < d.data.length; i += 4) {
          const lum = (d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11) / mean;
          const k = Math.min(1.2, Math.max(0.45, 0.95 + 0.3 * (lum - 1)));
          d.data[i] = Math.min(255, c.r * 255 * k);
          d.data[i + 1] = Math.min(255, c.g * 255 * k);
          d.data[i + 2] = Math.min(255, c.b * 255 * k);
        }
        g.putImageData(d, 0, 0);
        const tex = new THREE.CanvasTexture(cv);
        tex.flipY = src.map!.flipY;
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = src.map!.magFilter;
        tex.minFilter = THREE.NearestFilter;
        tex.generateMipmaps = false;
        const m = src.clone();
        m.map = tex;
        mesh.material = m;
      });
    const colors = Array.from({ length: 8 }, (_, k) => TRIO[k % 3]);
    [-3.9, -3.25, -2.6, -1.95, 1.95, 2.6, 3.25, 3.9].forEach((x, k) => {
      const stand = box(0.5, 1.15, 0.58, L(colors[k]), x, 0.575, DZ, 0, dropBoxes);
      dress('dropbox', dropBoxes, [0.58, 1.15, 0.5], [x, 0, DZ], -Math.PI / 2, [stand], { uniform: true, onModel: (w) => paint(w, colors[k]) });
      add(boxGeo(0.56, 1.25, 0.64), new THREE.MeshBasicMaterial({ visible: false }), x, 0.62, DZ, 0, dropBoxes);
    });
    [-1, 1].forEach((sd) => block(sd * 2.925, DZ, 1.25, 0.3));
  }
  pedGate.on = true;
  // somebody who works here (Sam's model: a distraught man with a bunch of letters) has burst through the front wall
  // over the drop boxes, post pouring out after him, and the postmark's
  // cancellation lines sweep out of its hole right across the wall over the door (Sam: front wall mural C,
  // the stamps stay on the sides)
  {
    const WX = -3.55;
    // he and his hole sit 0.4 m lower than the mural's lines start (Sam), still clear of the drop boxes
    const WY = 1.95;
    const WZ = SHOP_Z + 0.12;
    const ragged = (cx: number, cy: number, rx: number, ry: number, n: number, jag: number) => {
      const sh = new THREE.Shape();
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const k = 1 + (i % 2 ? -jag : jag * 0.4) + (rnd() - 0.5) * jag;
        const x = cx + Math.cos(a) * rx * k;
        const y = cy + Math.sin(a) * ry * k;
        if (i === 0) sh.moveTo(x, y);
        else sh.lineTo(x, y);
      }
      return new THREE.ShapeGeometry(sh);
    };
    // broken plaster round the hole, then the dark inside
    add(ragged(WX, WY + 0.8, 1.6, 1.3, 26, 0.14), L(0xfff0d8), 0, 0, WZ + 0.004);
    add(ragged(WX, WY + 0.8, 1.4, 1.12, 22, 0.1), L(0x2a1e14), 0, 0, WZ + 0.008);
    const stand = box(2.2, 2.0, 0.8, L(MAIL.pink), WX, WY + 0.7, WZ + 0.32, 0);
    // pushed into the wall and its foot tipped back so it sits flush, bursting out rather than hanging off it
    // (Sam: its bottom was floating; clipping into the wall is fine)
    const him = group(WX, 1.6, WZ + 0.2, 0);
    him.attach(stand);
    dress('mailworm', him, [2.6, 2.32, 0.97], [0, 0, 0], 0, [stand], { uniform: true, onModel: (w) => (w.rotation.x = 0.14) });
    buildSpill(kit, him, [WX, WY + 0.5, WZ + 0.55]);
    // the front wall's mural (Sam: C, postmark swoosh), one canvas over the whole wall with the door cut out
    const fw = halfAt(SHOP_Z) * 2;
    const T = 0.16;
    const wallShape = new THREE.Shape();
    wallShape.moveTo(-fw / 2, 0);
    wallShape.lineTo(fw / 2, 0);
    wallShape.lineTo(fw / 2, WEDGE_H);
    wallShape.lineTo(-fw / 2, WEDGE_H);
    wallShape.closePath();
    const doorHole = new THREE.Path();
    const dw = DOOR_SIZE.free[0] / 2 + T;
    const dh = DOOR_SIZE.free[1] + T;
    doorHole.moveTo(-dw, 0);
    doorHole.lineTo(-dw, dh);
    doorHole.lineTo(dw, dh);
    doorHole.lineTo(dw, 0);
    doorHole.closePath();
    wallShape.holes.push(doorHole);
    const mural = postmarkWallTex(fw, WEDGE_H, WX, WY + 1.2, dw, dh, '#f8ccd6');
    // ShapeGeometry's UVs are its x, y in meters: map x -fw/2..fw/2 and y 0..H onto the canvas
    mural.repeat.set(1 / fw, 1 / WEDGE_H);
    mural.offset.set(0.5, 0);
    add(new THREE.ShapeGeometry(wallShape), L(0xfff2ea, { map: mural }), 0, 0, WZ + 0.002);
  }
  // canvas hampers of parcels, pushed out of the way of the belts, and a couple of sacks
  ([
    [7.2, 20.6, -1.2],
    [-6.7, 21.4, 1.15],
  ] as Array<[number, number, number]>).forEach(([x, z, ry], i) => kit.prop(`mail-cart-${i + 1}`, `parcel hamper ${i + 1}`, () => buildHamper(kit, x, z, ry, 20 + i)));
  kit.prop('mail-sacks', 'mail sacks', () => {
    buildSack(kit, -7.4, 22.6, 1.1);
    buildSack(kit, -8.1, 23.3, 0.9);
  });
  // sorting tables, piled with bundles of letters (Sam's models); the left end of one holds the postal
  // scale, the other the rubber stamps (below)
  const tables: THREE.Group[] = [];
  ([
    [-4.4, 23.2, 0.3],
    [2.9, 23.3, -0.2],
  ] as Array<[number, number, number]>).forEach(([x, z, ry]) => {
    const g = group(x, 0, z, ry);
    const stand = [box(1.5, 0.04, 0.7, L(0xdcd8cc), 0, 0.76, 0, 0, g)];
    dress('foldingtable', g, [1.5, 0.76, 0.7], [0, 0, 0], 0, stand);
    dress('bundleofletters', g, [0.6, 0.17, 0.38], [0.4, 0.76, 0.05], -0.5, [], { uniform: true });
    dress('bundleofletters', g, [0.6, 0.17, 0.38], [0.35, 0.93, 0.0], 1.2, [], { uniform: true });
    block(x, z, 0.78, 0.37, ry);
    tables.push(g);
  });
  // parcels and mail sacks heaped in the back corners, in brown paper
  ([
    [-8.9, 25.9, 0xf0e0c8],
    [4.2, 25.8, 0xf0e0c8],
  ] as Array<[number, number, number]>).forEach(([x, z, tint], k) => {
    kit.propStart(`parcels-${k + 1}`, `parcels and sacks ${x < 0 ? '(right corner)' : '(left corner)'}`);
    dress('box-stack', room, [1.44, 1.1, 1.44], [x, 0, z], k * 0.6, [], { uniform: true, tint: tint });
    dress('box', room, [0.69, 0.5, 0.67], [x + (x < 0 ? 1.2 : -1.2), 0, z + 0.4], 0.4, [], { uniform: true, tint: tint });
    [0, 1, 2].forEach((j) => {
      const sack = add(new THREE.SphereGeometry(0.3, 8, 6), L(0xd8c090), x + (x < 0 ? 0.9 : -0.9) + j * 0.25, 0.26, z - 0.9 + j * 0.15);
      sack.scale.set(1, 0.85, 0.8);
    });
    block(x, z, 0.8, 0.8);
    block(x + (x < 0 ? 1.0 : -1.0), z - 0.4, 0.7, 0.9);
    kit.propEnd();
  });

  // ---- everyone's numbers (Sam, 2026-12-09: the store front is yours, the library everyone's, the rooms in
  // between: your games, measured against every member's). Looked up once; until the library has counted
  // (or offline) the scale says so.
  let crowd: CrowdCounts | null = null;
  const byTitle = [...items].sort((a, b) => a.title.localeCompare(b.title));
  const postage = (item: StoreItem): PostageInfo => {
    const c = crowd?.get(item.appId);
    const rare = !!c && c.members === null;
    const most = c?.most ?? null;
    return {
      title: item.title,
      room: `ROOM ${roman(ri + 1)} · ${WHY_ROOMS[ri].name.toUpperCase()}`,
      hours: `${Math.floor(item.playtimeMinutes / 60)} HRS`,
      delivered: c ? (rare ? 'A RARE ONE (UNDER 5)' : `ABOUT ${c.members!.toLocaleString('en-US')} MEMBERS`) : 'NOT COUNTED YET',
      opened: most === 'opened' ? 'MOST OF THEM' : most === 'unopened' ? "MOST HAVEN'T EITHER" : most === 'split' ? 'ABOUT HALF' : c ? 'TOO FEW TO SAY' : '—',
      shelf: c ? `${c.section.toUpperCase()} · NO. ${c.pos.toLocaleString('en-US')}` : '—',
      footer: !c
        ? "The library counts everyone's copies once a day. This one isn't on its shelves yet."
        : rare
          ? 'Only a handful of members own this one.'
          : most === 'opened'
            ? "Most of the members who own it have played it. This one's still in its envelope."
            : most === 'unopened'
              ? "Most members who own it haven't started it either. You're in good company."
              : most === 'split'
                ? 'About half the members who own it have played it.'
                : 'Not enough members own it to say what most of them did.',
    };
  };

  // ---- the postal scale, on the first sorting table: weigh a parcel and a postage label prints
  {
    // turned to face the way in, so the dial and the label read as you walk up
    const t = new THREE.Group();
    t.rotation.y = Math.PI;
    tables[0].add(t);
    const pinkM = L(0xff7ac8);
    const steelM = L(0xd8dde0);
    const X = 0.3;
    const Y = 0.76;
    box(0.34, 0.05, 0.26, pinkM, X, Y + 0.025, 0.02, 0, t);
    box(0.04, 0.05, 0.04, steelM, X, Y + 0.075, 0.02, 0, t);
    const plat = new THREE.Group();
    plat.position.set(X, Y + 0.105, 0.02);
    t.add(plat);
    box(0.3, 0.014, 0.22, steelM, 0, 0, 0, 0, plat);
    // the dial, standing at the back
    box(0.36, 0.4, 0.05, pinkM, X, Y + 0.2, -0.19, 0, t);
    add(planeGeo(0.32, 0.32), new THREE.MeshBasicMaterial({ map: scaleDialTex() }), X, Y + 0.24, -0.164, 0, t);
    const needle = new THREE.Group();
    needle.position.set(X, Y + 0.24, -0.162);
    t.add(needle);
    box(0.01, 0.13, 0.003, new THREE.MeshBasicMaterial({ color: 0xe0306f }), 0, 0.065, 0, 0, needle);
    box(0.026, 0.026, 0.004, new THREE.MeshBasicMaterial({ color: 0x1b1c22 }), 0, 0, 0.001, 0, needle);
    needle.rotation.z = Math.PI / 2;
    // the label printer beside it, and the label it prints (lying on the table, sliding out the front)
    const PX = 0.04;
    box(0.12, 0.08, 0.12, L(MAIL.plum), PX, Y + 0.04, -0.06, 0, t);
    const labelCv = document.createElement('canvas');
    labelCv.width = 100;
    labelCv.height = 115;
    const labelTex = new THREE.CanvasTexture(labelCv);
    labelTex.colorSpace = THREE.SRGBColorSpace;
    const label = add(planeGeo(0.14, 0.161), new THREE.MeshBasicMaterial({ map: labelTex }), PX, Y + 0.05, -0.06, 0, t);
    label.rotation.x = -1.1;
    label.visible = false;
    // the parcel on the platform, and a little pile waiting beside the bundles
    const kraft = L(0xc79a5b);
    const twine = L(0xf3ead2);
    const parcel = new THREE.Group();
    plat.add(parcel);
    box(0.15, 0.09, 0.11, kraft, 0, 0.052, 0, 0, parcel);
    box(0.152, 0.092, 0.012, twine, 0, 0.052, 0, 0, parcel);
    box(0.012, 0.092, 0.112, twine, 0, 0.052, 0, 0, parcel);
    parcel.visible = false;
    const pile = new THREE.Group();
    pile.position.set(0.6, Y, 0.0);
    t.add(pile);
    box(0.16, 0.1, 0.12, kraft, 0, 0.05, 0, 0.2, pile);
    box(0.13, 0.08, 0.1, kraft, 0.02, 0.14, 0, -0.15, pile);
    let k = -1;
    let wt = -1;
    let swing = Math.PI / 2;
    let swingV = 0;
    let aim = Math.PI / 2;
    let printed: Readable | null = null;
    const labelHit = { kind: 'note' as const, label: 'Postage label', lines: [] as string[], read: undefined as Readable | undefined };
    const weigh = () => {
      if (!byTitle.length || (wt >= 0 && wt < 1.4)) return;
      k = (k + 1) % byTitle.length;
      wt = 0;
      label.visible = false;
      labelHit.read = undefined;
      parcel.visible = true;
      sfx.basket();
    };
    const target = () => {
      const c = crowd?.get(byTitle[k].appId);
      const m = c ? (c.members ?? 2) : 0;
      return Math.PI / 2 - (Math.min(m, 400) / 400) * Math.PI;
    };
    [pile, plat].forEach((obj) => heroToys.push({ obj, hit: { kind: 'note', label: 'Weigh a parcel', lines: [] }, act: weigh }));
    heroToys.push({ obj: label, hit: labelHit, active: () => label.visible && !!labelHit.read });
    roomTicks.push({
      room,
      tick: (dt) => {
        const d = Math.min(dt, 0.1);
        // the needle's a spring: it overshoots and settles
        swingV += ((aim - swing) * 60 - swingV * 7) * d;
        swing += swingV * d;
        needle.rotation.z = swing;
        if (wt < 0) return;
        const was = wt;
        wt += d;
        // the parcel drops onto the platform, the platform dips, the needle goes
        parcel.position.y = Math.max(0, 0.25 * (1 - wt / 0.25));
        plat.position.y = Y + 0.105 - (wt > 0.25 ? 0.012 * Math.exp(-(wt - 0.25) * 6) : 0);
        if (was < 0.25 && wt >= 0.25) {
          aim = target();
          sfx.thump();
        }
        if (was < 0.6 && wt >= 0.6) {
          const info = postage(byTitle[k]);
          const g2 = labelCv.getContext('2d')!;
          drawPostageLabel(g2, labelCv.width, labelCv.height, info);
          labelTex.needsUpdate = true;
          printed = { title: 'Postage label', w: 300, h: 345, draw: (g, w, h) => drawPostageLabel(g, w, h, info) };
          label.visible = true;
          sfx.printer(6);
        }
        // out of the printer's front, onto the table
        if (wt >= 0.6) label.position.z = -0.06 + 0.12 * Math.min(1, (wt - 0.6) / 0.8);
        if (was < 1.4 && wt >= 1.4) labelHit.read = printed ?? undefined;
      },
    });
  }

  // ---- the rubber stamps, on the other sorting table: stamp the envelope; every fifth stamp it takes off
  {
    // turned so the rack is at the far side and the envelope reads the right way up from the way in
    const t = new THREE.Group();
    t.rotation.y = Math.PI;
    tables[1].add(t);
    const Y = 0.76;
    const EX = 0.3;
    const EZ = 0.06;
    const EW = 0.44;
    const ED = 0.28;
    const envCv = document.createElement('canvas');
    envCv.width = 192;
    envCv.height = 124;
    const eg = envCv.getContext('2d')!;
    drawBlankEnvelope(eg, envCv.width, envCv.height);
    const envTex = new THREE.CanvasTexture(envCv);
    envTex.colorSpace = THREE.SRGBColorSpace;
    envTex.magFilter = THREE.NearestFilter;
    const env = add(planeGeo(EW, ED), new THREE.MeshLambertMaterial({ map: envTex }), EX, Y + 0.004, EZ, 0, t);
    env.rotation.x = -Math.PI / 2;
    // the rack, along the back edge, four stamps standing in it
    box(0.38, 0.04, 0.08, L(0x8a6a4a), EX, Y + 0.02, -0.25, 0, t);
    const stamps = STAMPS.map((s, i) => {
      const sg = new THREE.Group();
      const home = new THREE.Vector3(EX - 0.135 + i * 0.09, Y + 0.04, -0.25);
      sg.position.copy(home);
      t.add(sg);
      box(0.07, 0.022, 0.045, L(new THREE.Color(s.ink).getHex()), 0, 0.011, 0, 0, sg);
      box(0.075, 0.012, 0.05, L(0x6a4a2a), 0, 0.028, 0, 0, sg);
      add(new THREE.CylinderGeometry(0.014, 0.018, 0.07, 8), L(0x8a5a3a), 0, 0.069, 0, 0, sg);
      add(new THREE.SphereGeometry(0.024, 8, 6), L(0x5a3a2a), 0, 0.11, 0, 0, sg);
      return { sg, home };
    });
    let next = 0;
    let on = 0;
    let st = -1;
    let cur = 0;
    let flyT = -1;
    const spot = new THREE.Vector3();
    let spotRot = 0;
    const stampIt = () => {
      if (st >= 0 || flyT >= 0) return;
      cur = next;
      next = (next + 1) % STAMPS.length;
      st = 0;
      spot.set(EX + (rnd() - 0.5) * (EW - 0.12), Y + 0.004, EZ + (rnd() - 0.5) * (ED - 0.08));
      spotRot = (rnd() - 0.5) * 0.5;
    };
    [env, ...stamps.map((s) => s.sg)].forEach((obj) => heroToys.push({ obj, hit: { kind: 'note', label: 'Stamp it', lines: [] }, act: stampIt }));
    const lerp3 = (a: THREE.Vector3, b: THREE.Vector3, k: number, out: THREE.Object3D) => out.position.copy(a).lerp(b, k * k * (3 - 2 * k));
    const up = new THREE.Vector3();
    const over = new THREE.Vector3();
    roomTicks.push({
      room,
      tick: (dt) => {
        const d = Math.min(dt, 0.1);
        if (st >= 0) {
          const { sg, home } = stamps[cur];
          const was = st;
          st += d;
          up.copy(home).setY(home.y + 0.1);
          over.copy(spot).setY(spot.y + 0.1);
          if (st < 0.15) lerp3(home, up, st / 0.15, sg);
          else if (st < 0.4) lerp3(up, over, (st - 0.15) / 0.25, sg);
          else if (st < 0.5) lerp3(over, spot, (st - 0.4) / 0.1, sg);
          else if (st < 0.62) sg.position.copy(spot);
          else if (st < 0.8) lerp3(spot, over, (st - 0.62) / 0.18, sg);
          else lerp3(over, home, Math.min(1, (st - 0.8) / 0.3), sg);
          sg.rotation.y = st > 0.15 && st < 0.8 ? spotRot : 0;
          sg.scale.y = st >= 0.5 && st < 0.62 ? 0.82 : 1;
          if (was < 0.5 && st >= 0.5) {
            // ink: the stamp's spot on the envelope, in the canvas's pixels (its top is the table's back)
            const cx = ((spot.x - EX) / EW + 0.5) * envCv.width;
            const cy = ((spot.z - EZ) / ED + 0.5) * envCv.height;
            inkMark(eg, cur, cx, cy, -spotRot);
            envTex.needsUpdate = true;
            sfx.thump();
            on++;
          }
          if (st >= 1.1) {
            st = -1;
            sg.position.copy(home);
            if (on >= 5) {
              flyT = 0;
              sfx.whirr();
            }
          }
        }
        if (flyT >= 0) {
          // up it goes, spinning, off to join the planes; a fresh one drops onto the table
          flyT += d;
          if (flyT < 1.2) {
            env.position.set(EX + flyT * 0.4, Y + 0.004 + flyT * flyT * 1.6, EZ);
            env.rotation.z = flyT * 5;
            env.scale.setScalar(1 - flyT * 0.6);
          } else {
            on = 0;
            drawBlankEnvelope(eg, envCv.width, envCv.height);
            envTex.needsUpdate = true;
            const k2 = Math.min(1, (flyT - 1.2) / 0.3);
            env.rotation.z = 0;
            env.scale.setScalar(1);
            env.position.set(EX, Y + 0.004 + 0.2 * (1 - k2), EZ);
            if (k2 >= 1) flyT = -1;
          }
        }
      },
    });
  }

  // ---- the face the tubes drop into
  const HX = FACE.x;
  const HZ = FACE.z;
  const steel = L(MAIL.steel);
  const machine = buildMailMachine(kit);
  // ---- the belt, as one smooth line that never crosses itself (Sam: no overlaps, no sharp zigzags):
  // out of the face's cheek, round-ended switchbacks at waist height over one cabinet, a climb, a long arc over
  // the front of the room, down into matching switchbacks over the other, and up a lift into the top of the chute
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  // the chute: a helix three stories tall, back of the room
  const CX = 7.75;
  const CZ0 = 23.6;
  const beltPts = machineRoute([CX, CZ0]);
  const CR = 1.3;
  const TURNS = 3.2;
  const helixPts: THREE.Vector3[] = [];
  for (let i = 0; i <= 160; i++) {
    const u = i / 160;
    const a = Math.PI / 2 - TURNS * Math.PI * 2 + u * Math.PI * 2 * TURNS;
    helixPts.push(V(CX + Math.cos(a) * CR, 4.35 - u * 3.45, CZ0 + Math.sin(a) * CR));
  }
  beltPts.push(helixPts[0].clone().setY(4.4));
  const beltPath = new THREE.CatmullRomCurve3(beltPts, false, 'centripetal', 0.5);
  const beltLen = beltPath.getLength();
  /** Above this the post rides in hanging pouches instead of on the belt. */
  const HIGH = 3.2;
  // drawn as one continuous surface swept along the curve (Sam: the short pieces left gaps on the bends and
  // the lift): the belt and its side rails where it's low, a single overhead rail where the post hangs.
  // The frame keeps the belt level across the runs; up the steep lift, where "level" stops meaning
  // anything, it carries the last frame along instead (no twist, no flip).
  const NS = Math.ceil(beltLen / 0.04);
  const sP: THREE.Vector3[] = [];
  const sR: THREE.Vector3[] = [];
  const sU: THREE.Vector3[] = [];
  {
    const tv0 = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    let r = new THREE.Vector3(1, 0, 0);
    for (let k = 0; k <= NS; k++) {
      const u = k / NS;
      const p = beltPath.getPointAt(u);
      beltPath.getTangentAt(u, tv0).normalize();
      // carried over from the last step, made square to the new tangent
      const carried = r.clone().sub(tv0.clone().multiplyScalar(tv0.dot(r))).normalize();
      const level = tv0.clone().cross(up);
      const lw = level.length();
      if (k === 0) r = level.normalize();
      else {
        level.normalize();
        if (level.dot(carried) < 0) level.negate();
        const w = Math.min(1, Math.max(0, (lw - 0.15) / 0.35));
        r = carried.multiplyScalar(1 - w).add(level.multiplyScalar(w)).normalize();
      }
      sP.push(p);
      sR.push(r.clone());
      // r = t x up on the level, so r x t is up there, and turns smoothly with r everywhere else
      sU.push(r.clone().cross(tv0).normalize());
    }
  }
  /** A closed profile (across, up; meters) swept from sample a to sample b. */
  const sweep = (a: number, b: number, prof: Array<[number, number]>) => {
    const n = prof.length;
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let k = a; k <= b; k++)
      prof.forEach(([x, y]) => {
        const p = sP[k];
        uv.push(k * 0.05, x > 0 ? 1 : 0);
        pos.push(p.x + sR[k].x * x + sU[k].x * y, p.y + sR[k].y * x + sU[k].y * y, p.z + sR[k].z * x + sU[k].z * y);
      });
    for (let k = 0; k < b - a; k++)
      for (let e = 0; e < n; e++) {
        const i0 = k * n + e;
        const i1 = k * n + ((e + 1) % n);
        idx.push(i0, i0 + n, i1, i1, i0 + n, i1 + n);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const rect = (cx: number, cy: number, w: number, h: number): Array<[number, number]> => [
    [cx - w / 2, cy - h / 2],
    [cx + w / 2, cy - h / 2],
    [cx + w / 2, cy + h / 2],
    [cx - w / 2, cy + h / 2],
  ];
  // the runs: low (belt and rails) and high (overhead rail), overlapping a step where they meet
  const runs: Array<{ high: boolean; a: number; b: number }> = [];
  for (let k = 0; k <= NS; k++) {
    const high = sP[k].y > HIGH;
    const last = runs[runs.length - 1];
    if (last && last.high === high) last.b = k;
    else runs.push({ high, a: Math.max(0, k - 1), b: k });
  }
  const beltM = L(0xffffff, { side: THREE.DoubleSide, map: beltTex() });
  const railM = L(MAIL.pink, { side: THREE.DoubleSide });
  runs.forEach(({ high, a, b }) => {
    if (b - a < 1) return;
    if (high) add(sweep(a, b, rect(0, 0.05, 0.12, 0.14)), railM, 0, 0, 0);
    else {
      add(sweep(a, b, rect(0, 0, 0.62, 0.06)), beltM, 0, 0, 0);
      [-1, 1].forEach((sd) => add(sweep(a, b, rect(sd * 0.33, 0.06, 0.04, 0.16)), railM, 0, 0, 0));
    }
  });
  // legs to the floor where it's low, rods to the ceiling where it's high; the low runs are in the way
  {
    const tv0 = new THREE.Vector3();
    let lastSupport = -9;
    let lastBlock = -9;
    for (let s0 = 0; s0 <= beltLen; s0 += 0.1) {
      const u = s0 / beltLen;
      const p = beltPath.getPointAt(u);
      beltPath.getTangentAt(u, tv0);
      // (the cabinets hold up the belts over them, and stop you walking into them)
      if (p.y < 2.2 && Math.abs(Math.abs(p.x) - CABINET.x) < CABINET.w / 2 + 0.4 && Math.abs(p.z - CABINET.z) < CABINET.d / 2 + 0.3) continue;
      if (s0 - lastSupport > 1.2) {
        lastSupport = s0;
        if (p.y < 2.2) box(0.06, p.y - 0.03, 0.06, steel, p.x, (p.y - 0.03) / 2, p.z);
        else box(0.03, WEDGE_H - p.y, 0.03, steel, p.x, (WEDGE_H + p.y) / 2, p.z);
      }
      if (p.y < 2.2 && s0 - lastBlock > 0.5) {
        lastBlock = s0;
        block(p.x, p.z, 0.36, 0.36, Math.atan2(tv0.x, tv0.z));
      }
    }
  }
  // the stamp press over the middle of the front arc, hammering
  const press = group(0, 4.4, 14.6, Math.PI / 2);
  [-0.45, 0.45].forEach((x) => box(0.12, 0.7, 0.12, L(MAIL.mint), x, 0.35, 0, 0, press));
  box(1.1, 0.14, 0.5, L(MAIL.mint), 0, 0.72, 0, 0, press);
  const ram = box(0.6, 0.28, 0.4, L(MAIL.butter), 0, 0.45, 0, 0, press);
  // the chute itself, see-through, on a mast
  const helix = new THREE.CatmullRomCurve3(helixPts);
  add(new THREE.TubeGeometry(helix, 320, 0.32, 10, false), new THREE.MeshLambertMaterial({ color: MAIL.rose, transparent: true, opacity: 0.42, side: THREE.DoubleSide, depthWrite: false }), 0, 0, 0);
  box(0.14, WEDGE_H, 0.14, steel, CX, WEDGE_H / 2, CZ0);
  // round, near enough: four crossed bars, so there's a way past it on the left
  [0, 1, 2, 3].forEach((k) => block(CX, CZ0, CR + 0.32, 0.67, (k * Math.PI) / 4));
  // RETURN TO SENDER, where the chute lets out
  const end = helixPts[helixPts.length - 1];
  const out = new THREE.Vector3(end.x - CX, 0, end.z - CZ0).normalize();
  const BX = end.x + out.x * 0.9;
  const BZ = end.z + out.z * 0.9;
  const binRy = Math.atan2(out.x, out.z);
  box(1.8, 0.8, 1.2, L(MAIL.mint), BX, 0.4, BZ, binRy);
  block(BX, BZ, 0.95, 0.65, binRy);
  const binSign = group(BX, 0, BZ, binRy);
  // two big neons floating in front of the P.O. boxes either side of the chute (Sam: really big):
  // RETURN TO SENDER in pink script on the right as you face the wall, FIRST CLASS in electric blue on the left
  {
    const NZ = APOTHEM_OUT - 0.42;
    const neon = (tex: THREE.Texture, x: number, y: number, w: number, h: number, glowHex: number) => {
      const m = add(planeGeo(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }), x, y, NZ, Math.PI);
      m.renderOrder = 2;
      // a clear backing and rods to the wall
      add(planeGeo(w - 0.3, h * 0.7), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.06 }), x, y, NZ + 0.02, Math.PI);
      [-0.4, 0, 0.4].forEach((f0) => box(0.035, 0.035, 0.36, steel, x + f0 * w, y + h * 0.25, APOTHEM_OUT - 0.24));
      pool(x, NZ - 1.4, w * 0.35, glowHex, 0.4);
    };
    const rts = neonTex('Return to Sender', "'Cedarville Cursive', 'Brush Script MT', 'Segoe Script', cursive", { glow: '#ff3fa4', tube: '#ff9ad0', core: '#fff0f8' }, 1024, 346);
    // nearer the middle and a size up (Sam), its inner end just behind the chute
    neon(rts, -6.0, 2.95, 8.0, 2.7, 0xff7ac8);
    const fc0 = neonTex('FIRST CLASS', "'Space Grotesk', 'Arial Black', sans-serif", { glow: '#1fb8ff', tube: '#7ae0ff', core: '#effcff' }, 1024, 260);
    neon(fc0, 5.1, 3.05, 6.4, 1.62, 0x5ac8fa);
  }
  for (let i = 0; i < 30; i++) {
    tmpO.position.set((rnd() - 0.5) * 1.5, 0.82 + rnd() * 0.15, (rnd() - 0.5) * 0.9);
    tmpO.rotation.set(Math.PI / 2 + (rnd() - 0.5) * 0.4, 0, rnd() * 6);
    tmpO.updateMatrix();
    filed.push(new THREE.Matrix4().copy(binSign.matrix).multiply(tmpO.matrix));
  }
  // ---- the back wall: floor to ceiling post-office boxes, every door shut until you post a letter. Then
  // they burst open in a wave from the chute outwards, flap while the machine runs, and fling their post
  // across the room into the hopper and the bin; they slam shut in a wave as it winds down.
  /** Called from the machine's tick with the run's clock (`r` < 0 between runs). */
  let poTick: (r: number, t: number) => void = () => {};
  {
    const BWZ = APOTHEM_OUT - 0.06;
    const half = halfAt(APOTHEM_OUT) - 0.5;
    const DW = 0.3;
    const DH = 0.22;
    const boxes: Array<{ x: number; y: number; open: number; shut: number; wide: number; phase: number; rate: number }> = [];
    for (let x = -half; x <= half; x += DW + 0.04)
      for (let y = 0.35; y <= WEDGE_H - 0.5; y += DH + 0.04) {
        // floor to ceiling, edge to edge (Sam: a uniform wall); the bin stands clear of the doors' swing
        const d = Math.hypot(x - CX, (y - 2.2) * 1.4);
        boxes.push({ x, y, open: 1.5 + d * 0.11 + rnd() * 0.35, shut: 8.35 + (10 - Math.min(10, d)) * 0.03 + rnd() * 0.12, wide: 1.0 + rnd() * 0.9, phase: rnd() * 6.28, rate: 6 + rnd() * 6 });
        // post waiting behind about a third of the doors
        if (rnd() < 0.33) {
          tmpO.position.set(x, y, BWZ + 0.015);
          tmpO.rotation.set(0, 0, (rnd() - 0.5) * 0.4);
          tmpO.updateMatrix();
          filed.push(tmpO.matrix.clone());
        }
      }
    const doorInst = new THREE.InstancedMesh(boxGeo(1, 1, 1), L(0xffffff, { map: poWallTex() }), boxes.length);
    doorInst.frustumCulled = false;
    room.add(doorInst);
    const setDoor = (i: number, ang: number) => {
      const b = boxes[i];
      // hinged on the left edge; positive angles swing it out into the room
      tmpO.position.set(b.x - DW / 2 + (Math.cos(ang) * DW) / 2, b.y, BWZ - (Math.sin(ang) * DW) / 2);
      tmpO.rotation.set(0, ang, 0);
      tmpO.scale.set(DW, DH, 0.015);
      tmpO.updateMatrix();
      doorInst.setMatrixAt(i, tmpO.matrix);
    };
    boxes.forEach((_, i) => setDoor(i, 0));
    tmpO.scale.set(1, 1, 1);
    // the dark wall behind them shows in the gaps, like the boxes' insides
    add(planeGeo(half * 2 + 0.4, WEDGE_H - 0.5), L(0x6a4a30), 0, (WEDGE_H - 0.5) / 2 + 0.2, BWZ + 0.03, Math.PI);

    // the post that flies: pastel envelopes thrown out of open boxes on looping arcs into the hopper or the bin
    const FLY = 200;
    const flyInst = new THREE.InstancedMesh(envGeo, new THREE.MeshLambertMaterial({ color: 0xffffff }), FLY);
    const pastel = ([MAIL.cream, 0xf8d0dc, 0xc8f0e4]).map((c) => new THREE.Color(fc(c, f)));
    const hopperMouth = new THREE.Vector3(HX, 3.6, HZ);
    const flights = Array.from({ length: FLY }, (_, k) => {
      const from = boxes[Math.floor(rnd() * boxes.length)];
      const toBin = rnd() < 0.35;
      const loop = new THREE.Vector3((rnd() - 0.5) * 11, 2.0 + rnd() * 2.6, 13.5 + rnd() * 7);
      const p0 = new THREE.Vector3(from.x, from.y, BWZ - 0.2);
      const p1 = new THREE.Vector3(from.x + (rnd() - 0.5) * 3, from.y + 0.8 + rnd() * 1.6, BWZ - 2.5 - rnd() * 3);
      const p3 = toBin ? new THREE.Vector3(BX + (rnd() - 0.5) * 1.0, 0.9, BZ + (rnd() - 0.5) * 0.6) : hopperMouth.clone();
      flyInst.setColorAt(k, pastel[k % pastel.length]);
      return {
        curve: new THREE.CubicBezierCurve3(p0, p1, loop, p3),
        toBin,
        at: Math.max(from.open + 0.15, 1.9 + rnd() * 4.6),
        dur: 1.5 + rnd() * 1.3,
        spin: new THREE.Vector3((rnd() - 0.5) * 14, (rnd() - 0.5) * 10, (rnd() - 0.5) * 14),
      };
    });
    const hide = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let k = 0; k < FLY; k++) flyInst.setMatrixAt(k, hide);
    // it starts with every piece hidden, so its bounds would be empty: never cull it
    flyInst.frustumCulled = false;
    room.add(flyInst);
    const fp = new THREE.Vector3();
    let wasRunning = false;
    poTick = (r, t) => {
      if (r < 0 && !wasRunning) return;
      wasRunning = r >= 0;
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i];
        const k = r < 0 ? 0 : Math.min(1, Math.max(0, (r - b.open) / 0.18)) * (1 - Math.min(1, Math.max(0, (r - b.shut) / 0.1)));
        setDoor(i, k > 0 ? k * (b.wide + Math.sin(t * b.rate + b.phase) * 0.3) : 0);
      }
      doorInst.instanceMatrix.needsUpdate = true;
      for (let k = 0; k < FLY; k++) {
        const fl = flights[k];
        const u = r < 0 ? -1 : (r - fl.at) / fl.dur;
        if (u < 0 || u > 1) {
          flyInst.setMatrixAt(k, hide);
          continue;
        }
        fl.curve.getPoint(u, fp);
        tmpO.position.copy(fp);
        tmpO.rotation.set(fl.spin.x * u, fl.spin.y * u, fl.spin.z * u);
        tmpO.scale.setScalar(2.4);
        tmpO.updateMatrix();
        flyInst.setMatrixAt(k, tmpO.matrix);
      }
      tmpO.scale.set(1, 1, 1);
      flyInst.instanceMatrix.needsUpdate = true;
    };
  }
  const envInst = new THREE.InstancedMesh(envGeo, envM, filed.length);
  filed.forEach((m, i) => envInst.setMatrixAt(i, m));
  room.add(envInst);
  // ---- the pneumatic tubes: from the bin, up, the long way round the ceiling, down into the hopper
  const tubeM = new THREE.MeshLambertMaterial({ color: MAIL.foam, transparent: true, opacity: 0.4, depthWrite: false });
  const capM = L(MAIL.pink);
  // tubes keep to the ceiling (above the belt's highest run) and the walls, so nothing passes through anything
  const tubes = [
    [V(BX - 0.4, 0.8, BZ), V(BX - 0.4, 4.6, BZ + 0.3), V(-1.5, 4.85, 26.0), V(-4.6, 4.85, 24.6), V(HX, 4.85, HZ + 1.6), V(HX, 4.6, HZ), V(HX, 1.75, HZ)],
    [V(BX + 0.4, 0.8, BZ), V(BX + 0.4, 4.6, BZ + 0.3), V(5.0, 4.85, 25.8), V(7.6, 4.85, 21.0), V(7.0, 4.85, 15.8), V(3.6, 4.9, 13.2), V(-3.6, 4.9, 13.2), V(-6.0, 4.85, 15.4), V(-5.4, 4.85, 18.4), V(HX + 0.25, 4.6, HZ), V(HX + 0.25, 1.75, HZ)],
  ].map((pts) => {
    // kept inside the side walls: on its bends one swung out through the wall and showed in the laundromat
    const inside = new THREE.CatmullRomCurve3(pts, false, 'centripetal').getSpacedPoints(80);
    inside.forEach((p) => (p.x = Math.max(-halfAt(p.z) + 0.25, Math.min(halfAt(p.z) - 0.25, p.x))));
    return new THREE.CatmullRomCurve3(inside, false, 'centripetal');
  });
  const caps: Array<{ m: THREE.Mesh; c: THREE.CatmullRomCurve3; u: number; v: number }> = [];
  tubes.forEach((c, k) => {
    add(new THREE.TubeGeometry(c, 240, 0.12, 8, false), tubeM, 0, 0, 0);
    for (let i = 0; i < 5; i++) caps.push({ m: add(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 8), capM, 0, 0, 0), c, u: i / 5 + k * 0.1, v: 3.4 / c.getLength() });
  });

  // ---- the ceiling joins in (Sam: option C): paper planes hang on wires wherever the belt and the tubes
  // leave room, round a ceiling fan whose blades are giant airmail envelopes. They drift between runs;
  // when the machine runs the fan winds up and the planes spin and swing on their wires.
  /** Called from the machine's tick: run clock, belt speed (m/s), time, frame time. */
  let ceilTick: (r: number, v: number, t: number, dt: number) => void = () => {};
  {
    const near: THREE.Vector3[] = [...beltPath.getSpacedPoints(700), ...helixPts, ...tubes.flatMap((c) => c.getSpacedPoints(160))];
    const FAN = new THREE.Vector3(1.5, 4.66, 20.0);
    const FAN_R = 1.35;
    const clear = (p: THREE.Vector3) => near.every((q) => q.distanceToSquared(p) > 0.8 * 0.8) && Math.hypot(p.x - FAN.x, p.z - FAN.z) > FAN_R + 0.6 && Math.hypot(p.x - CX, p.z - CZ0) > CR + 0.6;
    // a dart folded from one sheet: two wings meeting along the keel, nose at +z
    const planeGeo3 = new THREE.BufferGeometry();
    planeGeo3.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.32, -0.22, 0.02, -0.22, 0, -0.06, -0.2, 0, 0, 0.32, 0, -0.06, -0.2, 0.22, 0.02, -0.22], 3));
    planeGeo3.computeVertexNormals();
    const planes: Array<{ x: number; y: number; z: number; yaw: number; ph: number; spin: number; a: number }> = [];
    for (let tries = 0; tries < 900 && planes.length < 40; tries++) {
      const z = 13.4 + rnd() * 13;
      const hw = halfAt(z) - 0.7;
      const p = new THREE.Vector3((rnd() * 2 - 1) * hw, 4.15 + rnd() * 0.55, z);
      if (!clear(p) || planes.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 0.9) || (Math.abs(p.z - 21.6) < 0.9 && Math.abs(p.x) < 2.0)) continue;
      planes.push({ x: p.x, y: p.y, z: p.z, yaw: rnd() * 6.28, ph: rnd() * 6.28, spin: (rnd() < 0.5 ? -1 : 1) * (2 + rnd() * 3), a: 0 });
    }
    const planeInst = new THREE.InstancedMesh(planeGeo3, new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0x6a6a6a, side: THREE.DoubleSide }), planes.length);
    const wireInst = new THREE.InstancedMesh(boxGeo(1, 1, 1), L(0x3a3a3a), planes.length + 1);
    const tints = ([0xffffff, 0xf8b8cc, 0xa8e8d8]).map((c) => new THREE.Color(c));
    planes.forEach((pl, i) => {
      planeInst.setColorAt(i, tints[i % tints.length]);
      tmpO.position.set(pl.x, (WEDGE_H + pl.y) / 2, pl.z);
      tmpO.rotation.set(0, 0, 0);
      tmpO.scale.set(0.012, WEDGE_H - pl.y, 0.012);
      tmpO.updateMatrix();
      wireInst.setMatrixAt(i, tmpO.matrix);
    });
    // the fan's down-rod
    tmpO.position.set(FAN.x, (WEDGE_H + FAN.y) / 2, FAN.z);
    tmpO.scale.set(0.06, WEDGE_H - FAN.y, 0.06);
    tmpO.updateMatrix();
    wireInst.setMatrixAt(planes.length, tmpO.matrix);
    tmpO.scale.set(1, 1, 1);
    room.add(wireInst);
    planeInst.frustumCulled = false;
    room.add(planeInst);
    // the fan: a hub and five envelope blades with airmail borders and a stamp
    const airmail = canvasTexture(64, 40, (g, w, h) => {
      px(g, '#f6eedc', 0, 0, w, h);
      for (let i = -h; i < w + h; i += 8) {
        g.fillStyle = (i / 8) % 2 === 0 ? '#d9343a' : '#2f5fb8';
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i + 4, 0);
        g.lineTo(i + 4 - 3, 3);
        g.lineTo(i - 3, 3);
        g.fill();
        g.beginPath();
        g.moveTo(i, h - 3);
        g.lineTo(i + 4, h - 3);
        g.lineTo(i + 4 - 3, h);
        g.lineTo(i - 3, h);
        g.fill();
      }
      px(g, '#ff7aa8', w - 15, 7, 9, 11);
      px(g, '#ffe14d', w - 13, 9, 5, 7);
      px(g, '#8a8494', 10, 20, 22, 2);
      px(g, '#8a8494', 10, 25, 28, 2);
      px(g, '#8a8494', 10, 30, 18, 2);
    });
    const fan = group(FAN.x, FAN.y, FAN.z, 0);
    add(new THREE.CylinderGeometry(0.26, 0.2, 0.3, 12), L(MAIL.mint), 0, 0, 0, 0, fan);
    const bladeM = new THREE.MeshLambertMaterial({ map: airmail, side: THREE.DoubleSide });
    for (let k = 0; k < 5; k++) {
      const arm = new THREE.Group();
      arm.rotation.y = (k / 5) * Math.PI * 2;
      fan.add(arm);
      const blade = add(new THREE.PlaneGeometry(1.05, 0.62), bladeM, 0, -0.05, 0, 0, arm);
      blade.position.set(0, -0.06, 0.82);
      blade.rotation.set(-Math.PI / 2 + 0.22, 0, 0);
    }
    let fanA = 0;
    let fanW = 0.35;
    ceilTick = (r, v, t, dt) => {
      const run = Math.min(1, v / TOP + (r >= 0 && r < 2.2 ? r / 2.2 : 0) * 0.3);
      fanW += (0.35 + run * 9 - fanW) * Math.min(1, dt * 1.5);
      fanA += fanW * dt;
      fan.rotation.y = fanA;
      for (let i = 0; i < planes.length; i++) {
        const pl = planes[i];
        // drift on the wire between runs; spin and swing hard while it runs
        const swing = 0.08 + run * 0.5;
        pl.a += run * pl.spin * dt;
        tmpO.position.set(pl.x, pl.y, pl.z);
        tmpO.rotation.set(Math.sin(t * 1.7 + pl.ph) * swing, pl.yaw + Math.sin(t * 0.4 + pl.ph) * 0.3 + pl.a, Math.sin(t * 2.3 + pl.ph) * swing * 1.4, 'YXZ');
        tmpO.scale.setScalar(1.05);
        tmpO.updateMatrix();
        planeInst.setMatrixAt(i, tmpO.matrix);
      }
      tmpO.scale.set(1, 1, 1);
      planeInst.instanceMatrix.needsUpdate = true;
    };
  }

  // ---- the post: every game a piece of mail standing on edge; plain envelopes between
  const SAMPLES = 1400;
  const pathPts = [...beltPath.getSpacedPoints(SAMPLES), ...helix.getSpacedPoints(Math.round((SAMPLES * helix.getLength()) / beltLen))];
  const pathLen: number[] = [0];
  for (let i = 1; i < pathPts.length; i++) pathLen.push(pathLen[i - 1] + pathPts[i].distanceTo(pathPts[i - 1]));
  const total = pathLen[pathLen.length - 1];
  const slot = 0.38;
  const slots = Math.max(1, Math.floor(total / slot));
  const onBelt = Math.min(items.length, slots);
  const every = onBelt ? slots / onBelt : Infinity;
  const mail: Array<{ m: THREE.Object3D; pouch: THREE.Object3D; s: number }> = [];
  const pouchMs = ([MAIL.rose, 0xf0d880, MAIL.foam]).map((c) => new THREE.MeshLambertMaterial({ color: c, transparent: true, opacity: 0.7 }));
  const hookM = L(0x333333);
  let gi = 0;
  for (let k = 0; k < slots; k++) {
    const g = new THREE.Group();
    room.add(g);
    // the pouch it hangs in on the overhead run (hidden on the belt and in the chute)
    const pouch = new THREE.Group();
    g.add(pouch);
    box(0.02, 0.55, 0.02, hookM, 0, 0.62, 0, 0, pouch);
    const pouchM = pouchMs[k % pouchMs.length];
    [-1, 1].forEach((sd) => box(0.34, 0.26, 0.012, pouchM, 0, 0.1, sd * 0.05, 0, pouch));
    box(0.34, 0.012, 0.11, pouchM, 0, -0.03, 0, 0, pouch);
    pouch.visible = false;
    if (gi < onBelt && k >= Math.round(gi * every)) {
      const item = items[gi++];
      const m =
        real()
          ? gameBox(item, 0, 0.03, 0, 0, 1.15, g)
          : box(0.2, 0.28, 0.045, L(aisleColorByGenre.get(item.genre?.trim() ?? '') ?? 0x8a8494), 0, 0.17, 0, 0, g);
      heroToys.push({ obj: m, hit: { kind: 'item', item } });
    } else {
      box(0.3, 0.2, 0.012, envM, 0, 0.13, 0, 0, g);
      box(0.06, 0.06, 0.014, L(TRIO[k % 3]), 0.1, 0.18, 0, 0, g);
    }
    mail.push({ m: g, pouch, s: (k / slots) * total });
  }
  // everything the belt can't carry waits in the bin
  items.slice(onBelt, onBelt + 24).forEach((item, i) => {
    const m = gameBox(item, (rnd() - 0.5) * 1.4, 0.82, (rnd() - 0.5) * 0.8, rnd() * 6, 1, binSign);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.84 + i * 0.01;
  });
  const along = (s: number, out: THREE.Vector3, ahead: THREE.Vector3) => {
    const d = ((s % total) + total) % total;
    let lo = 0;
    let hi = pathLen.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (pathLen[mid] <= d) lo = mid;
      else hi = mid;
    }
    const k = (d - pathLen[lo]) / Math.max(1e-6, pathLen[hi] - pathLen[lo]);
    out.copy(pathPts[lo]).lerp(pathPts[hi], k);
    ahead.copy(pathPts[hi]);
  };
  const q0 = new THREE.Vector3();
  const q1 = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  // one run: the tubes whoosh (0-1.4 s), the hopper gulps (1.4-2.2), the belt races (2.2-8.6), the bin thumps
  // and the pedestal pops (9.0). Between runs the machine stands still and only the eyes move.
  const RUN = 9.4;
  const TOP = 2.6;
  let runT = -1;
  // after the first load/run the room never quite stops (Sam): it ticks over at an idle speed
  let everRun = false;
  let shift = 0;
  let capShift = 0;
  let pressT = 0;
  let given: StoreItem | undefined;
  const binBase = binSign.position.y;
  // the room's split-flap board (see flapBoard): FREE, NEVER OPENED / how many. It flaps to NOW SORTING
  // while a run goes, and then names what it sent you.
  const shortT = (t: string) => t.replace(/[^\x20-\x7e]/g, '').toUpperCase();
  // narrower than the others, so the belt's last bend past its end (x −2.3 here) clears it
  const mailRows = purposeRows();
  const mailBoard = flapBoard(mailRows, [0, 4.1, 22.6], { width: 3.2 });
  libraryCounts(items.map((i) => i.appId)).then((counts) => {
    if (!counts.size) return;
    crowd = counts;
    poBoxes.forEach((b) => {
      const c = counts.get(b.item.appId);
      if (!c) return;
      const no = c.pos.toLocaleString('en-US');
      b.label(no);
      b.hit.label = `P.O. box ${no}`;
    });
    // the board's last line: how your mail compares with everyone's copies
    let opened = 0;
    let unopened = 0;
    items.forEach((i) => {
      const m = counts.get(i.appId)?.most;
      if (m === 'opened') opened++;
      else if (m === 'unopened') unopened++;
    });
    if (!opened && !unopened) return;
    const n = items.length;
    const line =
      opened >= unopened
        ? `MOST MEMBERS OPENED ${opened} OF ${n}`.length <= 28
          ? `MOST MEMBERS OPENED ${opened} OF ${n}`
          : `MEMBERS OPENED ${opened} OF ${n}`
        : `${unopened} OF ${n} UNOPENED BY MOST`;
    mailRows[2] = line;
    if (mailBoard.seen) mailBoard.flapTo(mailRows);
  });
  let lastRunFlap = -1;
  const tickFlaps = (r: number) => {
    if (r >= 0 && lastRunFlap < 0) mailBoard.flapTo([WHY_ROOMS[ri].name, 'NOW SORTING. STAND BY', `${items.length} PIECES OF MAIL`]);
    if (r >= 9.0 && lastRunFlap < 9.0 && given) mailBoard.flapTo([WHY_ROOMS[ri].name, 'FREE, NEVER OPENED', `OUT: ${shortT(given.title)}`]);
    lastRunFlap = r;
  };
  const startRun = () => {
    if (runT >= 0) return;
    runT = 0;
    pedGate.sink?.();
    sfx.rustle();
    sfx.whirr();
  };
  heroToys.push({ obj: dropBoxes, hit: { kind: 'note', label: 'Post a letter', lines: [] }, act: startRun });
  pedGate.start = startRun;
  pedGate.stand = buildMailParcel(kit, () => (runT < 0 || runT >= 9 ? 0 : Math.min(1, runT / 2)));
  // Bob's beat: across the front of the room and up between the belts with a sack of post over his shoulder
  {
    const prop = new THREE.Group();
    mailOutfit(kit, prop);
    beats[ri] = {
      path: ([[-3.4, 15.3], [0, 14.6], [3.4, 15.3], [1.0, 16.6], [0.9, 19.0], [-1.0, 19.2], [-1.1, 16.6]] as Array<[number, number]>).map(([x, z]) => toWorld(x, z)),
      prop,
      machine: toWorld(HX, HZ),
      run: () => runT,
      greet: [
        "The mail room! Every game in here was free, and nobody's opened a single one!",
        `${items.length} pieces of free mail. Never launched. Still sealed. I sort it anyway!`,
        'Push the big button. Go on. It does a whole thing!',
      ],
    };
  }
  const beltSpeed = (r: number) => (r < 2.2 ? 0 : r < 3.4 ? ((r - 2.2) / 1.2) * TOP : r < 7.4 ? TOP : r < 8.6 ? ((8.6 - r) / 1.2) * TOP : 0);
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const d0 = Math.min(dt, 0.1);
      const r = runT;
      if (r >= 0) {
        runT += d0;
        if (r < 1.4 && runT >= 1.4) sfx.thump();
        if (r < 2.2 && runT >= 2.2) sfx.rumble();
        if (r < 8.6 && runT >= 8.6) sfx.thump();
        if (r < 9.0 && runT >= 9.0) {
          // the first run hands over the room's own pick, each run after that another of its games
          const others = items.filter((it) => it !== given);
          given = given === undefined ? (pedestalPick(def.id, items, mood) ?? items[0]) : (others[Math.floor(rnd() * others.length)] ?? given);
          if (given) pedGate.reveal?.(given);
          sfx.land();
        }
        if (runT >= RUN) {
          runT = -1;
          everRun = true;
        }
      }
      const v = Math.max(everRun ? 0.5 : 0, r >= 0 ? beltSpeed(r) : 0);
      shift += v * d0;
      capShift += (r >= 0 && r < 2.2 ? 9 : v > 0 ? 1 : 0) * d0;
      if (v > 0) pressT += d0 * (1 + v);
      ram.position.y = 0.45 - Math.max(0, Math.sin(pressT * 4)) * 0.3;
      tickFlaps(r);
      machine.tick(r, v, d0, t);
      binSign.position.y = binBase + (r >= 8.6 && r < 9.0 ? Math.sin(((r - 8.6) / 0.4) * Math.PI) * 0.08 : 0);
      poTick(r, t);
      ceilTick(r, v, t, d0);
      caps.forEach((c) => {
        const u = (((c.u + capShift * c.v) % 1) + 1) % 1;
        c.m.position.copy(c.c.getPointAt(u));
        c.c.getTangentAt(u, q1);
        c.m.quaternion.setFromUnitVectors(UP, q1);
      });
      for (const mm of mail) {
        const d = (((mm.s + shift) % total) + total) % total;
        along(d, q0, q1);
        const hanging = d < beltLen && q0.y > HIGH;
        mm.pouch.visible = hanging;
        mm.m.position.set(q0.x, hanging ? q0.y - 0.72 : q0.y + 0.03, q0.z);
        mm.m.rotation.set(0, Math.atan2(q1.x - q0.x, q1.z - q0.z) + Math.PI / 2, 0);
      }
    },
  });
  roomTicks[roomTicks.length - 1].tick(0, 0);
}

/**
 * The post pouring out of the wall round the man who burst through it: a drift of it on the floor by the drop boxes,
 * a trickle still coming, and a rush of it (and a wobble from him) when you ask how he's doing.
 */
function buildSpill(kit: RoomKit, him: THREE.Group, [x, y, z]: [number, number, number]) {
  const { L, add, box, heroToys, room, roomTicks } = kit;
  const r = seeded(1997);
  const colors = [MAIL.cream, 0xfffaf0, 0xf8d0dc, 0xc8f0e4];
  const letter = (k: number) => {
    const m = box(0.27, 0.18, 0.01, L(colors[k % 4]), 0, 0, 0);
    box(0.05, 0.055, 0.013, L(TRIO[k % 3]), 0.085, 0.04, 0, 0, m);
    return m;
  };
  // (what's landed lies in front of the drop boxes)
  for (let k = 0; k < 44; k++) {
    const m = letter(k);
    m.scale.setScalar(1.25);
    const q = r() * r();
    const a = r() * Math.PI;
    m.position.set(x + 0.5 + Math.cos(a) * q * 2.3, 0.012 + (1 - q) * 0.1 * r(), z + 0.25 + 0.35 + Math.sin(a) * q * 1.7);
    m.rotation.set(-Math.PI / 2 + (r() - 0.5) * 0.25, 0, r() * 6);
  }
  const falling = Array.from({ length: 18 }, (_, k) => ({ m: letter(k), t: 9, dx: (r() - 0.5) * 2.2, dz: 0.5 + r() * 1.1, spin: (r() - 0.5) * 9, up: 0.4 + r() * 1.3 }));
  falling.forEach((o) => (o.m.visible = false));
  const SAYS = ['He says he is fine', 'He is not fine', 'He has been sorting since 1997', 'He just needs a minute', 'He asks if any of these are yours'];
  let says = 0;
  let upset = 9;
  let drip = 3;
  let next = 0;
  const drop = (wait: number) => (falling[next++ % falling.length].t = -wait);
  const hit = { kind: 'note' as const, label: 'Are you okay?', lines: [] as string[] };
  heroToys.push({
    obj: add(new THREE.BoxGeometry(2.4, 2.1, 0.9), new THREE.MeshBasicMaterial({ visible: false }), x, y + 0.2, z - 0.1),
    hit,
    act: () => {
      if (upset < 1.6) return;
      upset = 0;
      for (let k = 0; k < 12; k++) drop(k * 0.06);
      hit.label = SAYS[says++ % SAYS.length];
      sfx.rustle();
    },
  });
  roomTicks.push({
    room,
    tick: (dt, t) => {
      const s = Math.min(dt, 0.1);
      upset += s;
      const k = Math.max(0, 1 - upset / 1.6);
      him.rotation.z = Math.sin(t * 1.1) * 0.012 + Math.sin(t * 22) * 0.035 * k;
      him.rotation.y = Math.sin(t * 0.7) * 0.02;
      if ((drip -= s) < 0) {
        drip = 2.5 + Math.random() * 3;
        drop(0);
      }
      falling.forEach((o) => {
        if (o.t > 3.4) {
          o.m.visible = false;
          return;
        }
        o.t += s;
        if (o.t < 0) return;
        // up and out, then down like paper, rocking; it lies there a moment
        const q = Math.min(1, o.t / 1.7);
        o.m.visible = true;
        o.m.position.set(x + o.dx * q + Math.sin(q * 9) * 0.12 * (1 - q), Math.max(0.02, y + 0.3 + o.up * Math.sin(q * Math.PI) * 0.7 - (y + 0.3) * q * q), z + 0.15 + o.dz * q);
        o.m.rotation.set(-Math.PI / 2 + Math.sin(q * 10) * 0.7 * (1 - q), o.spin * (1 - q), o.spin * q);
        o.m.scale.setScalar(Math.max(0.001, Math.min(1, (3.4 - o.t) * 3)));
      });
    },
  });
}
