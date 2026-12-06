import * as THREE from 'three';
import { disposeScene, type Stage } from '../engine/pixelRenderer';
import { canvasTexture, coverTexture, px } from '../engine/textures';
import { aisleSignTexture, carpetTexture, laminateTexture, pegboardTexture, repeatOf, wainscotTexture, wallPaintTexture } from '../engine/surfaces';
import { loadCover } from '../engine/shelfArt';
import { loadProp } from '../engine/props';
import { sfx } from '../engine/sfx';
import { seeded } from '../lib/picker';
import { dustGrade } from '../lib/dustGrade';
import type { Inventory, StoreItem } from '../data/inventory';
import { addBacklogToys, type Toy } from './backlogToys';

/**
 * The Backlog: past the hall's emergency exit, the store again, gone on too long. A chain of rooms, one
 * per release year of the player's unopened games, newest first; each doorway in the far wall leads to
 * an older year. The look is the store's own motif (teal paint, pink stripe, wood wainscot, confetti
 * carpet, pegboard gondolas) repeated past reason, and it fades the deeper you go: colour drains toward
 * a grey-lilac dust, the haze thickens, motes hang in the light, tubes start to die. How far it fades
 * comes from the player's dust grade (an A library keeps some colour at the back; an F goes grey).
 *
 * It has no time of day: the Backlog looks the same whenever you come.
 *
 * Rooms run down -z, each BACKLOG_ROOM.d deep; room 0 starts at z = 0, where you come in.
 */
export interface BacklogOptions {
  inventory: Inventory;
  seed?: number;
  /** The store walks you around (camera, keys) instead of the preview's slow look. */
  controlled?: boolean;
  /** At most this many rooms; years are sampled newest to oldest so the oldest is always last. */
  maxRooms?: number;
}

/** [x0, x1, z0, z1] on the floor. */
type Rect = [number, number, number, number];

export const BACKLOG_ROOM = { w: 9, d: 11, h: 2.7 };
const ROOM = BACKLOG_ROOM;
/** Depth of the non-descript Liminal Lobby between the Employee Hall exit and Room 0. */
export const BACKLOG_LOBBY_D = 6.2;
const LOBBY_W = 7.6;
/** Where you come in: the doorway in the Lobby wall behind you, back to the hall. */
export const BACKLOG_ENTRY: [number, number] = [-0.6, -0.85];
/** Where Bob works: by the pallet at the far end of the first room. Nothing gets stacked here. */
export const BACKLOG_BOB: [number, number] = [0.7, -8.5];
/**
 * Where Bob can turn up in any room (room-local x, z): by the pallet, in the right-hand aisle, just
 * inside the doorway you came through, by the return slots, in the front corners either side of you,
 * between the gondolas. Kept clear of the floor towers.
 */
export const BACKLOG_BOB_SPOTS: Array<[number, number]> = [BACKLOG_BOB, [3.4, -3.0], [-0.4, -2.2], [3.6, -7.2], [-3.4, -9.6], [-3.3, -1.1], [3.9, -1.1], [-0.35, -6.4]];
/** Each room's shrink-wrapped pallet, by the far wall: in the first room, the one Bob tends. */
export const BACKLOG_PALLET: [number, number] = [1.4, -ROOM.d + 1.1];
/** The doorway through every far wall, on to the next (older) room. */
const DOOR_X = -1.2;
const DOOR_W = 1.3;

export interface BacklogStage extends Stage {
  /** The first room's year (the newest). */
  year: string;
  /** Every room's year, front to back. */
  years: string[];
  bounds: Rect;
  /** Everything you'd walk into, as floor rectangles, including the walls between rooms. */
  obstacles: Rect[];
  /** Click any of these to go back out to the hall. */
  exits: THREE.Object3D[];
  /** The inchworm, the fortune machine, the dome, the viewer and the planetarium's EXIT. */
  toys: Toy[];
  /** Walk into this (the planetarium's EXIT) and you're out the front of the store. */
  exitPoint: THREE.Vector2;
  /** Where the viewer is (z), so only the nearby rooms draw. */
  focus(z: number): void;
}

const DUST = new THREE.Color(0xa49fb2);

export function buildBacklog(opts: BacklogOptions): BacklogStage {
  const rnd = seeded(opts.seed ?? Date.now());
  const all = [...opts.inventory.shelved, ...opts.inventory.stockroom].filter((i) => !i.extra);
  const byYear = new Map<string, StoreItem[]>();
  all.forEach((i) => {
    // rooms are release years: acquisition_date is the import time (randomised by the old importer),
    // so it can't place a game in the year it was bought
    const y = i.releaseDate?.slice(0, 4);
    if (y) byYear.set(y, [...(byYear.get(y) ?? []), i]);
  });
  // the years with unopened games, newest first (any years at all if nothing's sealed)
  let years = [...byYear.entries()].filter(([, items]) => items.some((i) => !i.played)).map(([y]) => y);
  if (!years.length) years = [...byYear.keys()];
  if (!years.length) years = ['1997'];
  years.sort((a, b) => b.localeCompare(a));
  const cap = Math.max(1, opts.maxRooms ?? 6);
  if (years.length > cap) years = Array.from({ length: cap }, (_, i) => years[Math.round((i * (years.length - 1)) / (cap - 1))]);
  const N = years.length;
  // how grey the back room gets: the dustier the library, the further the colour drains
  const grade = opts.inventory.total ? dustGrade(opts.inventory) : null;
  const maxFade = { A: 0.55, B: 0.65, C: 0.75, D: 0.85, F: 0.95 }[grade?.grade ?? 'C'];
  const avgDust = Math.round(grade?.average ?? 0);

  const scene = new THREE.Scene();
  const hazeCol = 0xb3aebf;
  scene.background = new THREE.Color(hazeCol);
  scene.fog = new THREE.Fog(hazeCol, 8, 26);
  const lam = (color: number, extra: THREE.MeshLambertMaterialParameters = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...extra });

  // fading: colours lose saturation and lean lilac; textures are redrawn desaturated with a lilac wash
  const fc = (hex: number, f: number) => {
    const c = new THREE.Color(hex);
    const hsl = { h: 0, s: 0, l: 0 };
    c.getHSL(hsl);
    c.setHSL(hsl.h, hsl.s * Math.max(0, 1 - f * 1.15), hsl.l);
    return c.lerp(DUST, f * 0.5).getHex();
  };
  const ft = (src: THREE.CanvasTexture, f: number) => {
    if (f < 0.02) return src;
    const img = src.image as HTMLCanvasElement;
    const t = canvasTexture(img.width, img.height, (g, w, h) => {
      g.filter = `saturate(${Math.max(0, 1 - f * 1.15)}) brightness(${1 + f * 0.2}) contrast(${1 - f * 0.25})`;
      g.drawImage(img, 0, 0);
      g.filter = 'none';
      g.globalAlpha = f * 0.5;
      g.fillStyle = '#a49fb2';
      g.fillRect(0, 0, w, h);
    });
    t.wrapS = src.wrapS;
    t.wrapT = src.wrapT;
    t.repeat.copy(src.repeat);
    return t;
  };

  const baseCarpet = carpetTexture(ROOM.w, ROOM.d);
  const basePaint = wallPaintTexture();
  const baseWains = wainscotTexture();
  const basePeg = pegboardTexture();
  const baseLam = laminateTexture();
  const baseCeil = canvasTexture(32, 32, (g, w, h) => {
    px(g, '#d0cbb8', 0, 0, w, h);
    for (let i = 0; i < 160; i++) px(g, '#c2bda8', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    px(g, '#a8a290', 0, 0, w, 1);
    px(g, '#a8a290', 0, 0, 1, h);
  });
  baseCeil.wrapS = baseCeil.wrapT = THREE.RepeatWrapping;
  baseCeil.repeat.set(ROOM.w / 0.6, ROOM.d / 0.6);

  const obstacles: Rect[] = [];
  const exits: THREE.Object3D[] = [];
  const rooms: THREE.Group[] = [];
  const roomEras: Array<'receiving' | 'clearance' | 'archive'> = [];
  const roomGenreColors: number[] = [];
  const aisleColorByGenre = new Map(opts.inventory.aisles.map((a) => [a.genre, a.color]));
  const motes: Array<{ pts: THREE.Points; base: Float32Array }> = [];
  const flickers: Array<{ mat: THREE.MeshBasicMaterial; on: number; off: number; room: THREE.Group; phase: number; rate: number; harsh: boolean }> = [];
  const heroStands: Array<{ box: THREE.Object3D; room: THREE.Group; baseY: number; phase: number }> = [];
  const heroToys: Toy[] = [];
  const pedestalSlots: Array<{ group: THREE.Group; fallback: THREE.Group }> = [];
  const covers = new Map<string, THREE.MeshLambertMaterial>();
  let alive = true;
  const WAINSCOT = 0.95;

  // Shared geometry cache: reuses identical Box/Plane/Cone/Icosahedron buffers across all rooms
  const boxGeos = new Map<string, THREE.BoxGeometry>();
  const planeGeos = new Map<string, THREE.PlaneGeometry>();
  const boxGeo = (w: number, h: number, d: number) => {
    const key = `${w.toFixed(3)}x${h.toFixed(3)}x${d.toFixed(3)}`;
    let g = boxGeos.get(key);
    if (!g) {
      g = new THREE.BoxGeometry(w, h, d);
      boxGeos.set(key, g);
    }
    return g;
  };
  const planeGeo = (w: number, h: number) => {
    const key = `${w.toFixed(3)}x${h.toFixed(3)}`;
    let g = planeGeos.get(key);
    if (!g) {
      g = new THREE.PlaneGeometry(w, h);
      planeGeos.set(key, g);
    }
    return g;
  };
  const sharedFlagGeo = new THREE.ConeGeometry(0.14, 0.28, 3);
  const sharedBunnyGeo = new THREE.IcosahedronGeometry(1, 0);

  // Shared procedural cobweb texture for deep archive rooms
  const cobwebTex = canvasTexture(96, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(224,220,234,0.62)';
    g.lineWidth = 1.2;
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * (Math.PI / 2);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(a) * w, Math.sin(a) * h);
      g.stroke();
    }
    for (let r = 16; r < w; r += 16) {
      g.beginPath();
      for (let i = 0; i <= 6; i++) {
        const a = (i / 6) * (Math.PI / 2);
        const sag = i % 2 === 1 ? r * 0.88 : r;
        const x = Math.cos(a) * sag;
        const y = Math.sin(a) * sag;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke();
    }
  });
  const cobwebMat = new THREE.MeshBasicMaterial({ map: cobwebTex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
  const hazardTex = canvasTexture(64, 16, (g, w, h) => {
    px(g, '#f2c738', 0, 0, w, h);
    g.fillStyle = '#1b1c22';
    for (let x = -16; x < w + 16; x += 16) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x + 8, 0);
      g.lineTo(x + 2, h);
      g.lineTo(x - 6, h);
      g.closePath();
      g.fill();
    }
  });
  hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping;

  // ---- Non-descript 90s Liminal Lobby (z = 0 to -BACKLOG_LOBBY_D): waiting room & home of Madame Poussière
  const lobby = new THREE.Group();
  scene.add(lobby);
  {
    const lAdd = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      lobby.add(m);
      return m;
    };
    const lFloorTex = canvasTexture(64, 64, (g, w, h) => {
      px(g, '#cfc6b2', 0, 0, w, h);
      for (let i = 0; i < 180; i++) {
        const c = ['#bfb59e', '#ddd5c2', '#a89f8c', '#9c927e'][i % 4];
        px(g, c, Math.floor(rnd() * w), Math.floor(rnd() * h), 2, 2);
      }
      px(g, '#b6ac98', 0, 0, w, 1);
      px(g, '#b6ac98', 0, 0, 1, h);
    });
    lFloorTex.wrapS = lFloorTex.wrapT = THREE.RepeatWrapping;
    lFloorTex.repeat.set(LOBBY_W / 0.55, BACKLOG_LOBBY_D / 0.55);

    const lWallTex = canvasTexture(64, 64, (g, w, h) => {
      px(g, '#ddd4be', 0, 0, w, h);
      for (let x = 0; x < w; x += 8) px(g, '#d5cbb4', x, 0, 2, h);
      for (let i = 0; i < 90; i++) px(g, '#cbc1aa', Math.floor(rnd() * w), Math.floor(rnd() * h), 1, 1);
    });
    lWallTex.wrapS = lWallTex.wrapT = THREE.RepeatWrapping;
    const lPaintM = (len: number, h: number) => lam(0xffffff, { map: repeatOf(lWallTex, len / 0.9, h / 0.9) });
    const lWainsM = (len: number) => lam(0xc8b8a4, { map: repeatOf(baseWains, len / 0.4, 1) });
    const lRailM = lam(0x8e794c);

    const lf = lAdd(planeGeo(LOBBY_W, BACKLOG_LOBBY_D), lam(0xffffff, { map: lFloorTex }), 0, 0, -BACKLOG_LOBBY_D / 2);
    lf.rotation.x = -Math.PI / 2;
    const lc = lAdd(planeGeo(LOBBY_W, BACKLOG_LOBBY_D), lam(0xffffff, { map: repeatOf(baseCeil, LOBBY_W / 0.6, BACKLOG_LOBBY_D / 0.6) }), 0, ROOM.h, -BACKLOG_LOBBY_D / 2);
    lc.rotation.x = Math.PI / 2;

    const lWallSeg = (len: number, cx: number, cz: number, ry: number) => {
      if (len <= 0.01) return;
      lAdd(planeGeo(len, ROOM.h - WAINSCOT - 0.05), lPaintM(len, ROOM.h - WAINSCOT), cx, WAINSCOT + 0.05 + (ROOM.h - WAINSCOT - 0.05) / 2, cz, ry);
      lAdd(planeGeo(len, 0.05), lRailM, cx, WAINSCOT + 0.025, cz, ry);
      lAdd(planeGeo(len, WAINSCOT), lWainsM(len), cx, WAINSCOT / 2, cz, ry);
    };
    const lWall = (w: number, x: number, z: number, ry: number, gapAt?: number, gapW = DOOR_W, beyond: number | null = null) => {
      const dir = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
      if (gapAt === undefined) {
        lWallSeg(w, x, z, ry);
        return null;
      }
      const left = w / 2 + gapAt - gapW / 2;
      const right = w / 2 - gapAt - gapW / 2;
      lWallSeg(left, x + dir.x * (-w / 2 + left / 2), z + dir.z * (-w / 2 + left / 2), ry);
      lWallSeg(right, x + dir.x * (w / 2 - right / 2), z + dir.z * (w / 2 - right / 2), ry);
      lAdd(planeGeo(gapW, ROOM.h - 2.1), lPaintM(gapW, ROOM.h - 2.1), x + dir.x * gapAt, 2.1 + (ROOM.h - 2.1) / 2, z + dir.z * gapAt, ry);
      if (beyond === null) return null;
      const through = lAdd(planeGeo(gapW, 2.1), new THREE.MeshBasicMaterial({ color: beyond }), 0, 1.05, 0, ry);
      through.position.set(x + dir.x * gapAt + Math.sin(ry) * -2.5, 1.05, z + dir.z * gapAt + Math.cos(ry) * -2.5);
      return through;
    };

    // Left wall (solid)
    lWall(BACKLOG_LOBBY_D, -LOBBY_W / 2, -BACKLOG_LOBBY_D / 2, Math.PI / 2);
    // Right wall: split around the recessed Doctor's-Office / Admin Reception sliding glass window (z = -1.5..-3.7, y = 0.95..2.05)
    const rx = LOBBY_W / 2;
    const winZ0 = -1.5;
    const winZ1 = -3.7;
    const winZc = (winZ0 + winZ1) / 2; // -2.6
    const winW = winZ0 - winZ1; // 2.2
    lWallSeg(Math.abs(winZ0), rx, winZ0 / 2, -Math.PI / 2); // front segment (0..-1.5)
    lWallSeg(BACKLOG_LOBBY_D - Math.abs(winZ1), rx, (winZ1 - BACKLOG_LOBBY_D) / 2, -Math.PI / 2); // back segment (-3.7..-6.2)
    // Below & above the reception window opening
    lAdd(planeGeo(winW, WAINSCOT), lWainsM(winW), rx, WAINSCOT / 2, winZc, -Math.PI / 2);
    lAdd(planeGeo(winW, ROOM.h - 2.05), lPaintM(winW, ROOM.h - 2.05), rx, 2.05 + (ROOM.h - 2.05) / 2, winZc, -Math.PI / 2);

    // ---- Recessed 90s Admin / Doctor's-Office Reception Area behind the sliding glass window
    {
      const offD = 1.65; // depth behind right wall (x = 3.8..5.45)
      const offW = 2.6;
      const offWallM = lam(0xc8c0ae);
      const offDarkM = lam(0x7d7668);
      // Office interior enclosure (back wall, side walls, floor, ceiling)
      lAdd(planeGeo(offW, 2.55), offWallM, rx + offD, 1.275, winZc, -Math.PI / 2);
      lAdd(planeGeo(offD, 2.55), offWallM, rx + offD / 2, 1.275, winZc + offW / 2, Math.PI);
      lAdd(planeGeo(offD, 2.55), offWallM, rx + offD / 2, 1.275, winZc - offW / 2, 0);
      const oFloor = lAdd(planeGeo(offD, offW), offDarkM, rx + offD / 2, 0.01, winZc);
      oFloor.rotation.x = -Math.PI / 2;
      const oCeil = lAdd(planeGeo(offD, offW), lam(0x9a9484), rx + offD / 2, 2.55, winZc);
      oCeil.rotation.x = Math.PI / 2;

      // Dim warm desk lamp glow inside the abandoned admin office
      const offLight = new THREE.PointLight(0xffe0a8, 2.4, 3.8);
      offLight.position.set(rx + 0.78, 1.75, winZc);
      lobby.add(offLight);

      // Office desk & beige filing cabinet behind the glass
      lAdd(boxGeo(0.72, 0.05, 1.9), lam(0x7c6248), rx + 0.56, 0.76, winZc);
      lAdd(boxGeo(0.68, 0.74, 0.42), lam(0x634d38), rx + 0.56, 0.37, winZc - 0.68);
      lAdd(boxGeo(0.48, 1.32, 0.42), lam(0x7d8078), rx + 1.28, 0.66, winZc + 0.82); // metal filing cabinet
      // Glowing green CRT monitor screen inside the office (plus real crt.glb)
      lAdd(planeGeo(0.32, 0.24), new THREE.MeshBasicMaterial({ color: 0x3ef08a, fog: false }), rx + 0.55, 1.04, winZc - 0.15, -Math.PI / 2);
      loadProp(`${import.meta.env.BASE_URL}models/props/crt.glb`, { place: { at: [rx + 0.7, winZc - 0.15], height: 0.42, rotateY: -Math.PI / 2, y: 0.78 }, tint: 0xeae4d6 }).then((m) => {
        if (!m || !alive) return;
        lobby.add(m);
      });

      // Projecting laminate check-in counter ledge + brushed aluminum sliding window frame
      const alum = lam(0xb8bec6);
      const ledgeM = lam(0x8a6d4f);
      lAdd(boxGeo(0.38, 0.05, winW + 0.14), ledgeM, rx - 0.08, 0.945, winZc);
      obstacles.push([rx - 0.32, ROOM.w / 2, winZ1 - 0.1, winZ0 + 0.1]);
      lAdd(boxGeo(0.08, 0.04, winW + 0.04), alum, rx, 2.05, winZc); // top track
      lAdd(boxGeo(0.08, 0.03, winW + 0.04), alum, rx, 0.975, winZc); // bottom track
      lAdd(boxGeo(0.08, 1.1, 0.04), alum, rx, 1.51, winZ0); // front jamb
      lAdd(boxGeo(0.08, 1.1, 0.04), alum, rx, 1.51, winZ1); // back jamb

      // Two overlapping sliding glass panes — right pane slid slightly ajar!
      const glassM = new THREE.MeshLambertMaterial({ color: 0xd8ece6, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide });
      const paneW = winW * 0.52;
      lAdd(planeGeo(paneW, 1.04), glassM, rx - 0.015, 1.51, winZ0 - paneW / 2, -Math.PI / 2); // closed left/front pane
      lAdd(boxGeo(0.015, 1.04, 0.025), alum, rx - 0.015, 1.51, winZ0 - paneW, 0); // vertical aluminum stile
      lAdd(planeGeo(paneW, 1.04), glassM, rx + 0.015, 1.51, winZ1 + paneW / 2 + 0.28, -Math.PI / 2); // slid-ajar pane!
      lAdd(boxGeo(0.015, 1.04, 0.025), alum, rx + 0.015, 1.51, winZ1 + 0.28, 0);
      lAdd(boxGeo(0.02, 0.14, 0.025), alum, rx - 0.01, 1.48, winZ1 + 0.34); // sliding pull handle

      // "RECEPTION / BACK IN 5 MIN" laminated sign taped to the glass + brass call bell on the ledge
      const recSignTex = canvasTexture(112, 64, (g, w, h) => {
        px(g, '#f4efd8', 0, 0, w, h);
        px(g, '#283645', 0, 0, w, 18);
        g.fillStyle = '#fffdf5';
        g.font = 'bold 10px monospace';
        g.textAlign = 'center';
        g.fillText('ARCHIVES DESK', w / 2, 13);
        g.fillStyle = '#a32624';
        g.font = 'bold 12px monospace';
        g.fillText('BACK IN 5 MIN', w / 2, 36);
        g.fillStyle = '#2b2a26';
        g.font = 'bold 9px monospace';
        g.fillText('RING BELL FOR BOB', w / 2, 54);
      });
      lAdd(planeGeo(0.46, 0.26), lam(0xffffff, { map: recSignTex }), rx - 0.03, 1.48, winZ0 - 0.52, -Math.PI / 2);

      // Tiny brass desk call bell on the check-in counter ledge (clickable!)
      const bellGroup = new THREE.Group();
      bellGroup.position.set(rx - 0.16, 0.97, winZ1 + 0.22);
      lobby.add(bellGroup);
      const brassM = lam(0xd9a73e);
      const bellBase = new THREE.Mesh(boxGeo(0.11, 0.02, 0.11), lam(0x222328));
      bellBase.position.y = 0.01;
      bellGroup.add(bellBase);
      const bellDome = new THREE.Mesh(new THREE.SphereGeometry(0.048, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), brassM);
      bellDome.position.y = 0.02;
      bellGroup.add(bellDome);
      const bellPin = new THREE.Mesh(boxGeo(0.018, 0.018, 0.018), brassM);
      bellPin.position.y = 0.072;
      bellGroup.add(bellPin);
      // Invisible generous click target covering the bell & check-in window
      const recHit = new THREE.Mesh(boxGeo(0.4, 1.15, winW), new THREE.MeshBasicMaterial({ visible: false }));
      recHit.position.set(rx - 0.12, 1.48, winZc);
      lobby.add(recHit);
      heroToys.push({
        obj: recHit,
        hit: {
          kind: 'note',
          label: 'Reception desk bell',
          lines: [
            '*DING!*',
            'Behind the sliding glass, a beige CRT hums quietly. Nobody comes.',
            'A yellowed sticky note on the window reads: "BACK IN 5 MIN (1998)."',
          ],
        },
        act: () => sfx.knock(),
      });
    }

    obstacles.push([-ROOM.w / 2, -LOBBY_W / 2 + 0.05, -BACKLOG_LOBBY_D, 0.1]);
    obstacles.push([LOBBY_W / 2 - 0.05, ROOM.w / 2, -BACKLOG_LOBBY_D, 0.1]);

    // Front wall: return doorway back to the Employee Hall + green EXIT sign
    const hallBack = lWall(LOBBY_W, 0, 0, Math.PI, -BACKLOG_ENTRY[0], 1.0, 0xd9d6cc);
    if (hallBack) exits.push(hallBack);
    const exitTex = canvasTexture(48, 16, (g, w, h) => {
      px(g, '#0b1b0e', 0, 0, w, h);
      g.fillStyle = '#46ff8a';
      g.font = 'bold 12px monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('EXIT', w / 2, h / 2 + 1);
    });
    exits.push(lAdd(planeGeo(0.46, 0.16), new THREE.MeshBasicMaterial({ map: exitTex, fog: false }), BACKLOG_ENTRY[0], 2.3, -0.02, Math.PI));

    // Far wall: open archway into the Backlog year rooms at DOOR_X = -1.2
    lWall(LOBBY_W, 0, -BACKLOG_LOBBY_D, 0, DOOR_X, DOOR_W, null);
    obstacles.push([-ROOM.w / 2, DOOR_X - DOOR_W / 2 + 0.05, -BACKLOG_LOBBY_D - 0.06, -BACKLOG_LOBBY_D + 0.06]);
    obstacles.push([DOOR_X + DOOR_W / 2 - 0.05, ROOM.w / 2, -BACKLOG_LOBBY_D - 0.06, -BACKLOG_LOBBY_D + 0.06]);

    // Two quiet warm fluorescent ceiling panels
    const lobbyTube = new THREE.MeshBasicMaterial({ color: 0xfef8e6, fog: false });
    [-2.0, -4.4].forEach((tz) => {
      const t = lAdd(planeGeo(1.4, 0.6), lobbyTube, 0, ROOM.h - 0.01, tz);
      t.rotation.x = Math.PI / 2;
    });

    // 90s Black-Felt Letterboard Directory beside the archway ("THE ARCHIVES · DIRECTORY")
    const dirTex = canvasTexture(180, 220, (g, w, h) => {
      px(g, '#523b26', 0, 0, w, h); // wood frame
      px(g, '#16171a', 8, 8, w - 16, h - 16); // grooved black felt
      for (let y = 14; y < h - 12; y += 6) px(g, '#1f2126', 10, y, w - 20, 1);
      g.fillStyle = '#ffd866';
      g.font = 'bold 13px monospace';
      g.textAlign = 'center';
      g.fillText('THE ARCHIVES', w / 2, 28);
      g.fillStyle = '#d4cfc2';
      g.font = 'bold 9px monospace';
      g.fillText('DIRECTORY', w / 2, 42);
      px(g, '#8e794c', 18, 49, w - 36, 2);
      g.textAlign = 'left';
      g.font = 'bold 9.5px monospace';
      const rows: Array<[string, string]> = [
        ['MADAME POUSSIERE', 'LOBBY'],
        ...years.map((y, idx) => [`AISLE ${y}`, idx === 0 ? 'RECV' : idx < Math.ceil(N * 0.65) ? 'CLRN' : 'VAULT'] as [string, string]),
        ['PLANETARIUM', 'END'],
      ];
      rows.slice(0, 8).forEach(([l, r], i) => {
        const yy = 68 + i * 17;
        g.fillStyle = i === 0 ? '#a3f7bf' : i === rows.length - 1 ? '#5ac8fa' : '#f2efe6';
        g.fillText(l, 16, yy);
        g.textAlign = 'right';
        g.fillStyle = '#b9b2a0';
        g.fillText(r, w - 16, yy);
        g.textAlign = 'left';
      });
    });
    lAdd(planeGeo(1.05, 1.28), lam(0xffffff, { map: dirTex }), 1.05, 1.56, -BACKLOG_LOBBY_D + 0.02);

    // Over-archway plaque ("THE BACKLOG")
    const archTex = canvasTexture(128, 24, (g, w, h) => {
      px(g, '#2e241b', 0, 0, w, h);
      g.strokeStyle = '#b89b5e';
      g.lineWidth = 2;
      g.strokeRect(2, 2, w - 4, h - 4);
      g.fillStyle = '#f2ead4';
      g.font = 'bold 12px monospace';
      g.textAlign = 'center';
      g.fillText('THE BACKLOG', w / 2, 16);
    });
    lAdd(planeGeo(1.05, 0.2), lam(0xffffff, { map: archTex }), DOOR_X, 2.34, -BACKLOG_LOBBY_D + 0.02);

    // Real 3D waiting-room props reused from public/models/props/
    const placeLobbyProp = (file: string, x: number, z: number, height: number, rotateY = 0, y = 0, rect?: Rect) => {
      if (rect) obstacles.push(rect);
      loadProp(`${import.meta.env.BASE_URL}models/props/${file}.glb`, { place: { at: [x, z], height, rotateY, y }, tint: 0xeee8dc }).then((m) => {
        if (!m || !alive) return;
        lobby.add(m);
      });
    };
    placeLobbyProp('ficus', -3.05, -1.15, 1.75, 0.4, 0, [-3.65, -2.5, -1.7, -0.6]);
    placeLobbyProp('chair', -3.15, -2.55, 0.86, Math.PI / 2, 0, [-3.75, -2.65, -2.95, -2.15]);
    placeLobbyProp('table', -3.15, -3.5, 0.56, 0, 0, [-3.7, -2.65, -3.9, -3.1]);
    placeLobbyProp('newspaper', -3.12, -3.48, 0.05, 0.35, 0.56);
    placeLobbyProp('chair', -3.15, -4.45, 0.86, Math.PI / 2, 0, [-3.75, -2.65, -4.85, -4.05]);
    placeLobbyProp('watercooler', -3.15, -5.5, 1.12, Math.PI / 2, 0, [-3.75, -2.7, -5.95, -5.05]);
    placeLobbyProp('trashcan', 3.2, -0.8, 0.68, 0, 0, [2.8, 3.75, -1.2, -0.4]);
  }

  const buildRoom = (ri: number) => {
    const year = years[ri];
    const depth = N > 1 ? ri / (N - 1) : 0;
    const era: 'receiving' | 'clearance' | 'archive' = depth < 0.25 ? 'receiving' : depth < 0.65 ? 'clearance' : 'archive';
    roomEras.push(era);
    const f = N > 1 ? (maxFade * ri) / (N - 1) : 0;
    const oz = -BACKLOG_LOBBY_D - ri * ROOM.d;
    const room = new THREE.Group();
    room.position.z = oz;
    scene.add(room);
    rooms.push(room);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.rotation.y = ry;
      room.add(m);
      return m;
    };
    const box = (w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, ry = 0) =>
      add(boxGeo(w, h, d), mat, x, y, z, ry);
    const block = (r: Rect) => obstacles.push([r[0], r[1], r[2] + oz, r[3] + oz]);

    const bought = byYear.get(year) ?? [];
    const sealed = bought.filter((i) => !i.played);
    const stock = sealed.length ? sealed : all.filter((i) => !i.played).slice(0, 24);
    if (!stock.length) stock.push(...all.slice(0, 24));

    // Dominant genre of this year's unplayed stock drives the room's accent stripe, aisle sign & light cast
    const genreCounts = new Map<string, number>();
    (sealed.length ? sealed : bought).forEach((item) => {
      const g = item.genre?.trim();
      if (g) genreCounts.set(g, (genreCounts.get(g) ?? 0) + 1);
    });
    const topGenre = [...genreCounts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'Mixed';
    const genreHex = aisleColorByGenre.get(topGenre) ?? 0xef5dff;
    const genreCol = new THREE.Color(genreHex);
    const genreTintAmt = 0.28 * (1 - f * 0.35);
    roomGenreColors.push(genreHex);

    // ---- surfaces
    const floor = add(planeGeo(ROOM.w, ROOM.d), lam(0xffffff, { map: ft(baseCarpet, f) }), 0, 0, -ROOM.d / 2);
    floor.rotation.x = -Math.PI / 2;
    const ceil = add(planeGeo(ROOM.w, ROOM.d), lam(0xffffff, { map: ft(baseCeil, f) }), 0, ROOM.h, -ROOM.d / 2);
    ceil.rotation.x = Math.PI / 2;
    const paint = ft(basePaint, f);
    const wains = ft(baseWains, f);
    const stripeM = lam(fc(genreHex, f * 0.85));
    const paintM = (len: number, h: number) => lam(0xffffff, { map: repeatOf(paint, len / 1.2, h / 1.2) });

    // a wall: teal paint over a genre-tinted stripe over wood wainscot
    const wallSeg = (len: number, cx: number, cz: number, ry: number) => {
      if (len <= 0.01) return;
      add(planeGeo(len, ROOM.h - WAINSCOT - 0.06), paintM(len, ROOM.h - WAINSCOT), cx, WAINSCOT + 0.06 + (ROOM.h - WAINSCOT - 0.06) / 2, cz, ry);
      add(planeGeo(len, 0.06), stripeM, cx, WAINSCOT + 0.03, cz, ry);
      add(planeGeo(len, WAINSCOT), lam(0xffffff, { map: repeatOf(wains, len / 0.4, 1) }), cx, WAINSCOT / 2, cz, ry);
    };
    /** A wall with a doorway at gapAt along it; `beyond` paints what's through it (null: really open). */
    const wall = (w: number, x: number, z: number, ry: number, gapAt?: number, gapW = DOOR_W, beyond: number | null = null) => {
      const dir = new THREE.Vector3(Math.cos(ry), 0, -Math.sin(ry));
      if (gapAt === undefined) {
        wallSeg(w, x, z, ry);
        return null;
      }
      const left = w / 2 + gapAt - gapW / 2;
      const right = w / 2 - gapAt - gapW / 2;
      wallSeg(left, x + dir.x * (-w / 2 + left / 2), z + dir.z * (-w / 2 + left / 2), ry);
      wallSeg(right, x + dir.x * (w / 2 - right / 2), z + dir.z * (w / 2 - right / 2), ry);
      add(planeGeo(gapW, ROOM.h - 2.1), paintM(gapW, ROOM.h - 2.1), x + dir.x * gapAt, 2.1 + (ROOM.h - 2.1) / 2, z + dir.z * gapAt, ry);
      if (beyond === null) return null;
      const through = add(planeGeo(gapW, 2.1), new THREE.MeshBasicMaterial({ color: beyond }), 0, 1.05, 0, ry);
      through.position.set(x + dir.x * gapAt + Math.sin(ry) * -2.5, 1.05, z + dir.z * gapAt + Math.cos(ry) * -2.5);
      return through;
    };
    wall(ROOM.d, -ROOM.w / 2, -ROOM.d / 2, Math.PI / 2); // left: the wall of return slots
    wall(ROOM.d, ROOM.w / 2, -ROOM.d / 2, -Math.PI / 2); // right: solid (the side doorway onto a painted panel read as a glitch)
    // far: the way on to an older year; the last room's doorway opens onto haze
    wall(ROOM.w, 0, -ROOM.d, 0, DOOR_X, DOOR_W, null); // the last room's opens on the planetarium
    // front: every year room connects cleanly at DOOR_X (room 0 connects to the Liminal Lobby)
    wall(ROOM.w, 0, 0, Math.PI, -DOOR_X, DOOR_W, null);
    if (ri > 0) {
      // the wall between this room and the last: solid either side of the doorway
      block([-ROOM.w / 2, DOOR_X - DOOR_W / 2 + 0.05, -0.06, 0.06]);
      block([DOOR_X + DOOR_W / 2 - 0.05, ROOM.w / 2, -0.06, 0.06]);
    }
    // over the far doorway: SAM's hand-lettered sign for the next year back
    if (ri < N - 1) {
      const nt = canvasTexture(48, 16, (g, w, h) => {
        px(g, '#b08a58', 0, 0, w, h);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText(`${years[ri + 1]} >`, w / 2, 12);
      });
      add(planeGeo(0.62, 0.2), lam(fc(0xffffff, f), { map: nt }), DOOR_X, 2.3, -ROOM.d + 0.02);
    }

    // ---- lights: a grid of troffers; receiving is crisp, clearance has a lazy flicker, archive sputters
    const tubeOnHex = new THREE.Color(0xfffbf0).lerp(new THREE.Color(0xe9e4f2), f).lerp(genreCol, genreTintAmt * 0.65).getHex();
    const tubeOffHex = fc(0xb8b4a0, f);
    const tubeOn = new THREE.MeshBasicMaterial({ color: tubeOnHex, fog: false });
    const tubeOff = new THREE.MeshBasicMaterial({ color: tubeOffHex });
    const deadChance = era === 'receiving' ? 0.04 : era === 'clearance' ? 0.16 + f * 0.2 : 0.32 + f * 0.35;
    let flickCount = 0;
    const maxFlick = era === 'receiving' ? 0 : era === 'clearance' ? 1 : 2;
    for (let x = -3; x <= 3; x += 3)
      for (let z = -1.8; z >= -ROOM.d + 1; z -= 3) {
        let mat: THREE.MeshBasicMaterial;
        if (rnd() < deadChance) {
          mat = tubeOff;
        } else if (flickCount < maxFlick && rnd() < (era === 'archive' ? 0.28 : 0.14)) {
          flickCount++;
          mat = new THREE.MeshBasicMaterial({ color: tubeOnHex, fog: false });
          flickers.push({ mat, on: tubeOnHex, off: tubeOffHex, room, phase: rnd() * 20, rate: era === 'archive' ? 7.5 : 3.2, harsh: era === 'archive' });
        } else {
          mat = tubeOn;
        }
        const t = add(planeGeo(1.2, 0.6), mat, x, ROOM.h - 0.01, z);
        t.rotation.x = Math.PI / 2;
      }
    // Archive rooms: one acoustic ceiling tile pushed ajar into the dark plenum above
    if (era === 'archive') {
      const hole = add(planeGeo(0.62, 0.62), new THREE.MeshBasicMaterial({ color: 0x0c0b12 }), -1.5, ROOM.h - 0.004, -5.8);
      hole.rotation.x = Math.PI / 2;
      const ajar = box(0.6, 0.025, 0.6, lam(fc(0xcac4b2, f)), -1.42, ROOM.h - 0.03, -5.72, 0.28);
      ajar.rotation.z = 0.16;
    }

    // ---- the stock: covers on game boxes, real art when it loads, faded with the room
    const caseM = lam(fc(0x3a3644, f));
    const coverTint = new THREE.Color(0xffffff).lerp(new THREE.Color(0xc4bdd0), f * 0.85).getHex();
    const gameBox = (item: StoreItem, x: number, y: number, z: number, ry: number, scale = 1) => {
      const key = `${item.appId}:${ri}`;
      let face = covers.get(key);
      if (!face) {
        const made = lam(coverTint, { map: ft(coverTexture(item, 0x6d6a7a), f) });
        face = made;
        covers.set(key, made);
        loadCover(item, 40, 60).then((img) => {
          if (!img || !alive) return;
          made.map = canvasTexture(40, 60, (g) => {
            g.filter = `saturate(${Math.max(0, 1 - f * 1.1)}) brightness(${1 + f * 0.15})`;
            g.drawImage(img, 0, 0, 40, 60);
          });
          made.needsUpdate = true;
        });
      }
      const mats = [caseM, caseM, caseM, caseM, face, caseM];
      return box(0.17 * scale, 0.24 * scale, 0.04 * scale, mats, x, y + 0.12 * scale, z, ry);
    };
    // shipping cartons stamped with the year
    const cartonTex = canvasTexture(32, 24, (g, w) => {
      px(g, '#b08a58', 0, 0, w, 24);
      px(g, '#c8a46a', 0, 10, w, 4); // tape
      g.fillStyle = '#3a2614';
      g.font = 'bold 8px monospace';
      g.fillText(year, 6, 22);
    });
    const cartonM = lam(fc(0xffffff, f * 0.8), { map: ft(cartonTex, f) });
    const carton = (x: number, y: number, z: number, ry: number) => box(0.5, 0.36, 0.4, cartonM, x, y + 0.18, z, ry);

    // ---- Era-specific gondola & architectural floorplans (keeping DOOR_X inchworm lane, Bob spots & Madame Poussière clear)
    const peg = ft(basePeg, f);
    const lamTex = ft(baseLam, f);
    let k = 0;
    const placeGondola = (gx: number, zc: number, ry = 0, tiers = 5, L = 2.4) => {
      const H = 0.2 + tiers * 0.36 - 0.1;
      const g = new THREE.Group();
      g.position.set(gx, 0, zc);
      g.rotation.y = ry;
      room.add(g);
      const gMesh = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x: number, y: number, z: number, rY = 0) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        m.rotation.y = rY;
        g.add(m);
        return m;
      };
      gMesh(boxGeo(0.5, H, L), lam(0xffffff, { map: repeatOf(peg, L / 0.5, H / 0.5) }), 0, H / 2, 0);
      gMesh(boxGeo(0.92, H + 0.05, 0.06), lam(fc(0x5d5a68, f)), 0, (H + 0.05) / 2, L / 2 + 0.03);
      // Conservative AABB collision footprint for straight or angled gondolas
      const hw = 0.47 * Math.abs(Math.cos(ry)) + (L / 2 + 0.05) * Math.abs(Math.sin(ry));
      const hd = 0.47 * Math.abs(Math.sin(ry)) + (L / 2 + 0.05) * Math.abs(Math.cos(ry));
      block([gx - hw, gx + hw, zc - hd, zc + hd]);
      for (let sh = 0; sh < tiers; sh++) {
        const y = 0.2 + sh * 0.36;
        gMesh(boxGeo(0.9, 0.03, L), lam(0xffffff, { map: repeatOf(lamTex, 1, L / 0.6) }), 0, y, 0);
        [-1, 1].forEach((side) => {
          for (let b = 0; b < 11; b++) {
            if (rnd() < 0.1 + f * 0.35) continue;
            const item = stock[k++ % stock.length];
            const bz = -L / 2 + 0.12 + b * 0.21;
            const m = gameBox(item, 0, 0, 0, side > 0 ? Math.PI / 2 : -Math.PI / 2);
            room.remove(m);
            m.position.set(side * 0.4, y + 0.015 + 0.12, bz);
            g.add(m);
          }
        });
      }
      return g;
    };

    const signHex = '#' + genreCol.getHexString();
    const SZ = -2.6 - 2.4 - 0.25;
    if (era === 'receiving') {
      // Open Staging Floor: front-left gondola removed for an angled unloading pallet staging bay
      placeGondola(-2.7, -6.7, 0, 5);
      placeGondola(1.9, -3.8, 0, 5);
      placeGondola(1.9, -6.7, 0, 5);
      // Angled staging pallet in the open front-left bay (clear of Hero Pedestal, return slots & inchworm lane)
      const sx = -2.8;
      const sz = -4.1;
      const sry = 0.28;
      block([sx - 0.62, sx + 0.62, sz - 0.62, sz + 0.62]);
      box(1.1, 0.12, 1.0, lam(fc(0x9a7a52, f)), sx, 0.06, sz, sry);
      for (let i = 0; i < 2; i++) {
        carton(sx - 0.22 * Math.cos(sry), 0.12 + i * 0.36, sz + 0.22 * Math.sin(sry), sry);
        carton(sx + 0.24 * Math.cos(sry), 0.12 + i * 0.36, sz - 0.24 * Math.sin(sry), sry + 0.08);
      }
      box(1.12, 0.76, 0.86, new THREE.MeshLambertMaterial({ color: 0xe8f0f4, transparent: true, opacity: 0.3, depthWrite: false }), sx, 0.5, sz, sry);
      [-2.7, 1.9].forEach((gx) => {
        const sign = add(planeGeo(1.1, 0.4), new THREE.MeshBasicMaterial({ map: ft(aisleSignTexture(`AISLE ${year}`, signHex), f * 0.85) }), gx, 2.2, SZ);
        sign.rotation.z = f * 0.12 * (gx < 0 ? 1 : -1);
        [-0.42, 0.42].forEach((dx) => box(0.012, ROOM.h - 2.4, 0.012, lam(0x8a8794), gx + dx, (2.4 + ROOM.h) / 2, SZ));
      });
    } else if (era === 'clearance') {
      // Cross-Aisle & Angled Clearance Islands: staggered liquidation floor
      placeGondola(-2.95, -3.85, 0.12, 5, 2.2);
      placeGondola(-2.75, -6.95, -0.18, 5, 2.2);
      placeGondola(2.0, -3.85, -0.16, 5, 2.2);
      placeGondola(1.9, -6.95, 0.14, 5, 2.2);
      [-2.85, 1.95].forEach((gx) => {
        const sign = add(planeGeo(1.1, 0.4), new THREE.MeshBasicMaterial({ map: ft(aisleSignTexture(`AISLE ${year}`, signHex), f * 0.85) }), gx, 2.2, SZ);
        sign.rotation.z = f * 0.12 * (gx < 0 ? 1 : -1);
        [-0.42, 0.42].forEach((dx) => box(0.012, ROOM.h - 2.4, 0.012, lam(0x8a8794), gx + dx, (2.4 + ROOM.h) / 2, SZ));
      });
    } else {
      // Archive Vault: taller 6-tier high-stack gondolas pulled slightly inward + structural concrete pilasters & steel ceiling crossbeams
      [-2.55, 1.65].forEach((gx) => {
        placeGondola(gx, -3.8, 0, 6);
        placeGondola(gx, -6.7, 0, 6);
        const sign = add(planeGeo(1.1, 0.4), new THREE.MeshBasicMaterial({ map: ft(aisleSignTexture(`AISLE ${year}`, signHex), f * 0.85) }), gx, 2.38, SZ);
        sign.rotation.z = f * 0.14 * (gx < 0 ? 1 : -1);
        [-0.42, 0.42].forEach((dx) => box(0.012, ROOM.h - 2.55, 0.012, lam(0x8a8794), gx + dx, (2.55 + ROOM.h) / 2, SZ));
      });
      const concrete = lam(fc(0x8a8690, f));
      const steelBeam = lam(fc(0x4a4852, f));
      // Pilasters at z = -2.85 and -7.85: clear of return slots (-1.9/-4.2/-6.5/-8.8), Madame Poussière (-3.9/-5.2/-9.6) & posters (-2.15)
      [-2.85, -7.85].forEach((pz) => {
        box(0.34, ROOM.h, 0.34, concrete, -ROOM.w / 2 + 0.17, ROOM.h / 2, pz);
        box(0.34, ROOM.h, 0.34, concrete, ROOM.w / 2 - 0.17, ROOM.h / 2, pz);
        block([-ROOM.w / 2, -ROOM.w / 2 + 0.36, pz - 0.19, pz + 0.19]);
        block([ROOM.w / 2 - 0.36, ROOM.w / 2, pz - 0.19, pz + 0.19]);
        // Exposed overhead steel I-beam framing the vault ceiling
        box(ROOM.w - 0.68, 0.24, 0.22, steelBeam, 0, ROOM.h - 0.12, pz);
        box(ROOM.w - 0.68, 0.04, 0.3, steelBeam, 0, ROOM.h - 0.24, pz);
      });
    }

    // the return-slot wall: brushed-steel drops set into the left wall, every one of them full;
    // what came back piles up under each slot and nobody reshelved it
    const steel = lam(fc(0xb8bcc4, f));
    const slotLabel = ft(
      canvasTexture(32, 8, (g, w, h) => {
        px(g, '#ffd866', 0, 0, w, h);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 7px monospace';
        g.fillText('RETURNS', 2, 7);
      }),
      f,
    );
    for (let r = 0; r < 4; r++) {
      const z = -1.9 - r * 2.3;
      block([-ROOM.w / 2, -ROOM.w / 2 + 0.65, z - 0.45, z + 0.45]);
      box(0.04, 0.34, 0.62, steel, -ROOM.w / 2 + 0.02, 1.15, z);
      box(0.05, 0.07, 0.48, lam(0x0b0b0b), -ROOM.w / 2 + 0.03, 1.2, z);
      add(planeGeo(0.36, 0.09), lam(fc(0xffffff, f), { map: slotLabel }), -ROOM.w / 2 + 0.05, 1.42, z, Math.PI / 2);
      const pile = 4 + Math.floor(rnd() * 6);
      for (let i = 0; i < pile; i++) {
        const m = gameBox(stock[k++ % stock.length], -ROOM.w / 2 + 0.25 + rnd() * 0.3, 0, z + (rnd() - 0.5) * 0.6, rnd() * Math.PI, 1.5);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.03 + i * 0.04;
      }
    }

    // a shrink-wrapped pallet of the year's boxes, waiting since delivery
    // (in the first room it's Bob's; it sits right of the doorway on, so the way through stays clear)
    const palletZ = -ROOM.d + 1.1;
    const px0 = BACKLOG_PALLET[0];
    box(1.1, 0.12, 1.0, lam(fc(0x9a7a52, f)), px0, 0.06, palletZ);
    block([px0 - 0.58, px0 + 0.58, palletZ - 0.52, palletZ + 0.52]);
    for (let i = 0; i < 3; i++) for (let c = 0; c < 2; c++) carton(px0 - 0.26 + c * 0.52, 0.12 + i * 0.36, palletZ, 0);
    box(1.12, 1.12, 0.84, new THREE.MeshLambertMaterial({ color: 0xe8f0f4, transparent: true, opacity: 0.32, depthWrite: false }), px0, 0.12 + 0.56, palletZ);

    // towers on the floor: cartons stacked 1-3 high with the year's boxes leaning on them, face out,
    // and a flat stack beside; crooked, and one fallen. Deeper back: dustier, fewer, more fallen.
    const towers = 3 + Math.floor(rnd() * 2);
    for (let t = 0; t < towers; t++) {
      const tx = -1.6 + rnd() * 2.4;
      const tz = -3.4 - rnd() * 5.6;
      const ry = (rnd() - 0.5) * 0.5;
      // Bob's spots stay clear (he turns up in any room), and so does the way through to the next room
      if (BACKLOG_BOB_SPOTS.some(([bx, bz]) => Math.hypot(tx + 0.15 - bx, tz + 0.25 - bz) < 1.5)) continue;
      if (Math.abs(tx - DOOR_X) < 1.2 && tz < -ROOM.d + 2.6) continue;
      // nor the inchworm's lane, down the line of doorways
      if (tx - 0.4 < DOOR_X + 0.5 && tx + 0.7 > DOOR_X - 0.5) continue;
      block([tx - 0.4, tx + 0.7, tz - 0.3, tz + 0.75]);
      const high = 1 + Math.floor(rnd() * 3);
      for (let i = 0; i < high; i++) carton(tx + (rnd() - 0.5) * 0.08, i * 0.36, tz, ry + (rnd() - 0.5) * 0.25);
      const lean = 2 + Math.floor(rnd() * 3);
      for (let i = 0; i < lean; i++) {
        const m = gameBox(stock[k++ % stock.length], tx - 0.18 + i * 0.19, 0, tz + 0.24, ry, 1.5);
        m.rotation.x = -0.18;
        m.position.y = 0.18;
      }
      const flat = 3 + Math.floor(rnd() * 6);
      for (let i = 0; i < flat; i++) {
        const m = gameBox(stock[k++ % stock.length], tx + 0.5, 0, tz + 0.05, ry + (rnd() - 0.5) * 0.3, 1.5);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.035 + i * 0.062;
      }
      if (rnd() < 0.6 + f * 0.3) {
        const m = gameBox(stock[k++ % stock.length], tx + 0.2, 0, tz + 0.6, rnd() * 3, 1.5);
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.03;
      }
    }

    // ---- notes taped to the wall: the year's real numbers. Further back, the dust starts writing them.
    const unopenedCents = sealed.reduce((t, i) => t + (i.priceCents ?? 0), 0);
    const oldest = [...sealed].filter((i) => i.releaseDate).sort((a, b) => a.releaseDate!.localeCompare(b.releaseDate!))[0];
    const days = oldest ? Math.floor((Date.now() - new Date(oldest.releaseDate!).getTime()) / 86_400_000) : 0;
    const front = [
      [`${year}:`, 'THE YEAR OF', 'THE BUNDLE'],
      [`${bought.length} FROM ${year}.`, `${sealed.length} NEVER`, 'OPENED.'],
      ['IF FOUND', 'PLEASE PLAY'],
      ['DO NOT STACK', 'MORE THAN 6', '(WE DID)'],
      [`$${Math.round(unopenedCents / 100)} OF`, 'SHRINKWRAP', '(TODAY $)'],
    ];
    const deep = [
      [`${year}.`, `${sealed.length} STILL`, 'SEALED.'],
      ['LAST DUSTED:', 'NEVER'],
      [`AVG DUST`, `${avgDust}%`, 'AND RISING'],
      oldest ? [oldest.title.split(':')[0].slice(0, 13).toUpperCase(), 'CAME OUT', `${days} DAYS AGO`] : ['IT WAITED'],
      ['IT GETS', 'QUIETER', 'FURTHER IN'],
    ];
    const lines = f < 0.3 ? front : f < 0.6 ? [front[1], deep[1], front[2], deep[3], deep[2]] : deep;
    // a lined index card, bigger than it was, every line sized to fit (no more clipped words)
    const note = (ls: string[], x: number, y: number, z: number, ry: number) => {
      const t = canvasTexture(120, 96, (g, w, h) => {
        px(g, '#f4efd8', 0, 0, w, h);
        px(g, '#e8dcae', 0, 0, w, 8);
        for (let yy = 30; yy < h; yy += 20) px(g, '#d9d3bd', 4, yy + 4, w - 8, 1);
        px(g, '#c8a46a', w / 2 - 10, 0, 20, 6); // tape
        g.fillStyle = '#2a2a6a';
        ls.forEach((l, i) => {
          let size = 18;
          g.font = `bold ${size}px monospace`;
          while (size > 9 && g.measureText(l).width > w - 12) g.font = `bold ${--size}px monospace`;
          g.fillText(l, 6, 30 + i * 20);
        });
      });
      const m = add(planeGeo(0.82, 0.66), lam(fc(0xffffff, f * 0.7), { map: t }), x, y, z, ry);
      m.rotation.z = (rnd() - 0.5) * (0.12 + f * 0.2);
    };
    // writing on the walls: a stencilled band up top (the room's numbers, painted by the store), and
    // further back, marker on the paint (by someone who isn't the store)
    const paintText = (text: string, x: number, y: number, z: number, ry: number, width: number, height: number, style: 'stencil' | 'marker', color: string) => {
      const W = Math.round(width * 100);
      const H = Math.round(height * 100);
      const t = canvasTexture(W, H, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = color;
        g.textBaseline = 'middle';
        if (style === 'stencil') {
          let size = h * 0.8;
          g.font = `bold ${size}px monospace`;
          while (size > 8 && g.measureText(text).width > w * 0.96) g.font = `bold ${--size}px monospace`;
          g.textAlign = 'center';
          // stencil bridges: thin gaps through the letters
          g.fillText(text, w / 2, h / 2);
          g.globalCompositeOperation = 'destination-out';
          for (let xx = 0; xx < w; xx += size * 0.6) g.fillRect(xx + size * 0.28, 0, Math.max(1, size * 0.06), h);
          g.globalCompositeOperation = 'source-over';
        } else {
          let size = h * 0.7;
          g.font = `italic bold ${size}px monospace`;
          while (size > 8 && g.measureText(text).width > w * 0.94) g.font = `italic bold ${--size}px monospace`;
          g.save();
          g.translate(w * 0.03, h / 2);
          g.rotate(-0.04);
          g.fillText(text, 0, 0);
          g.restore();
        }
      });
      const m = add(planeGeo(width, height), new THREE.MeshLambertMaterial({ map: t, transparent: true, alphaTest: 0.25, opacity: style === 'stencil' ? 0.85 - f * 0.4 : 0.9 }), x, y, z, ry);
      return m;
    };
    const ink = '#' + new THREE.Color(fc(0x2a3f3c, f)).getHexString();
    paintText(`AISLE ${year}`, ROOM.w / 2 - 0.012, 2.32, -ROOM.d / 2, -Math.PI / 2, 5.4, 0.42, 'stencil', ink);
    paintText(`${sealed.length} SEALED · ${bought.length - sealed.length} OPENED`, -ROOM.w / 2 + 0.012, 2.32, -ROOM.d / 2, Math.PI / 2, 5.4, 0.36, 'stencil', ink);
    if (f > 0.25) {
      const scrawls = [
        'PLAY ME',
        oldest ? `${oldest.title.split(':')[0].toUpperCase().slice(0, 22)} WAS HERE` : 'SOMEONE WAS HERE',
        'WHO STACKED THIS',
        `${year} NEVER ENDED`,
        'BOB WAS HERE',
        'IT GETS QUIETER',
        'STILL IN THE WRAP',
      ];
      const pickS = () => scrawls.splice(Math.floor(rnd() * scrawls.length), 1)[0];
      const marker = ['#c2321e', '#2a2a6a', '#3a3a3a'][Math.floor(rnd() * 3)];
      // the far wall, either side of the doorway, above the notes; and low on the right wall
      paintText(pickS(), -3.4, 2.05, -ROOM.d + 0.012, 0, 1.9, 0.34, 'marker', marker);
      if (f > 0.45) paintText(pickS(), 2.2, 2.08, -ROOM.d + 0.012, 0, 2.0, 0.34, 'marker', marker);
      if (f > 0.6) paintText(pickS(), ROOM.w / 2 - 0.012, 1.2, -2.6, -Math.PI / 2, 1.6, 0.3, 'marker', marker);
    }
    const spots: Array<[number, number, number, number]> = [
      [1.2, 1.45, -ROOM.d + 0.01, 0],
      [3.0, 1.6, -ROOM.d + 0.01, 0],
      [ROOM.w / 2 - 0.01, 1.5, -6.6, -Math.PI / 2], // clear of the fortune machine's spots
      [-2.8, 1.55, -ROOM.d + 0.01, 0],
      [ROOM.w / 2 - 0.01, 1.4, -8.6, -Math.PI / 2],
    ];
    lines.forEach((ls, i) => spots[i] && note(ls, ...spots[i]));

    // SAM's hand-lettered year sign, hanging on two strings; the further back, the more it's slipped
    const yearTex = canvasTexture(64, 28, (g, w, h) => {
      px(g, '#b08a58', 0, 0, w, h);
      g.fillStyle = '#1b1c22';
      g.font = 'bold 18px monospace';
      g.textAlign = 'center';
      g.fillText(year, w / 2, 21);
    });
    const yearSign = add(planeGeo(0.9, 0.4), lam(0xffffff, { map: ft(yearTex, f), side: THREE.DoubleSide }), 0.6, 2.15, -4.2);
    yearSign.rotation.z = f * 0.35;
    [-0.35, 0.35].forEach((dx, i) => box(0.01, ROOM.h - 2.35 + (i ? f * 0.3 : 0), 0.01, lam(0x2a2a2a), 0.6 + dx, (2.35 + ROOM.h) / 2, -4.2));

    // ---- Era-specific personality props & retro Class-of-{year} wall poster
    const crown =
      [...sealed].filter((i) => i.metacritic).sort((a, b) => (b.metacritic ?? 0) - (a.metacritic ?? 0))[0] ??
      oldest ??
      stock[0];

    // Right-wall "CLASS OF {year}" poster (z = -2.15: clear of Madame Poussière, notes, and Bob)
    {
      const posterTex = canvasTexture(160, 210, (g, w, h) => {
        const bg = era === 'receiving' ? '#132436' : era === 'clearance' ? '#fff2b8' : '#e5ddc4';
        const border = era === 'receiving' ? '#46ff8a' : era === 'clearance' ? '#c92a2a' : '#5e5648';
        const headCol = era === 'receiving' ? '#ffd866' : era === 'clearance' ? '#c92a2a' : '#2f2b26';
        const bodyCol = era === 'receiving' ? '#f4f0e4' : '#1f1d1a';
        px(g, bg, 0, 0, w, h);
        g.strokeStyle = border;
        g.lineWidth = 6;
        g.strokeRect(5, 5, w - 10, h - 10);
        if (era === 'archive') {
          // subtle coffee/water ring stain
          g.strokeStyle = 'rgba(130,104,68,0.28)';
          g.lineWidth = 4;
          g.beginPath();
          g.arc(w - 34, h - 42, 22, 0, Math.PI * 2);
          g.stroke();
        }
        g.fillStyle = border;
        g.fillRect(10, 12, w - 20, 22);
        g.fillStyle = era === 'receiving' ? '#0e1b28' : '#fffdf5';
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        const tag = era === 'receiving' ? 'NEW ARRIVALS' : era === 'clearance' ? 'CLEARANCE ANNEX' : 'ARCHIVE VAULT';
        g.fillText(tag, w / 2, 27);

        g.fillStyle = headCol;
        g.font = 'bold 34px monospace';
        g.fillText(year, w / 2, 70);

        g.fillStyle = bodyCol;
        g.font = 'bold 10px monospace';
        g.fillText(`TOP: ${topGenre.toUpperCase().slice(0, 14)}`, w / 2, 96);
        g.fillText(`${sealed.length} SEALED / ${bought.length} TOTAL`, w / 2, 116);
        g.fillText(`$${Math.round(unopenedCents / 100)} UNOPENED`, w / 2, 136);

        g.strokeStyle = border;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(16, 150);
        g.lineTo(w - 16, 150);
        g.stroke();

        g.fillStyle = headCol;
        g.font = 'bold 9px monospace';
        g.fillText(era === 'archive' ? 'OLDEST RELIC:' : 'CROWN JEWEL:', w / 2, 168);
        g.fillStyle = bodyCol;
        g.font = 'bold 10px monospace';
        g.fillText((crown?.title.split(':')[0] ?? 'MYSTERY BOX').toUpperCase().slice(0, 17), w / 2, 186);
      });
      const poster = add(
        planeGeo(0.92, 1.2),
        lam(fc(0xffffff, f * 0.65), { map: ft(posterTex, f * 0.8) }),
        ROOM.w / 2 - 0.014,
        1.58,
        -2.15,
        -Math.PI / 2,
      );
      if (era === 'archive') poster.rotation.z = 0.09;
    }

    // Era 1: RECEIVING BAY — overhead 90s pennant banner + hazard tape around pallet + "JUST UNBOXED" starburst
    if (era === 'receiving') {
      const penZ = -1.9;
      box(ROOM.w - 0.4, 0.012, 0.012, lam(0x2a2a30), 0, 2.42, penZ);
      const cols = [0x46ff8a, 0xffd866, 0xef5dff, 0x5ad7ff];
      for (let i = 0; i < 14; i++) {
        const x = -3.9 + i * 0.6;
        const flag = add(sharedFlagGeo, lam(fc(cols[i % cols.length], f)), x, 2.27, penZ);
        flag.rotation.x = Math.PI;
        flag.rotation.z = Math.sin(i) * 0.06;
      }
      // Hazard tape box on the floor around the delivery pallet
      const hMat = lam(0xffffff, { map: repeatOf(hazardTex, 4, 1) });
      const tape = (w: number, d: number, x: number, z: number) => {
        const m = add(planeGeo(w, d), hMat, x, 0.006, z);
        m.rotation.x = -Math.PI / 2;
      };
      tape(1.42, 0.07, px0, palletZ + 0.62);
      tape(1.42, 0.07, px0, palletZ - 0.62);
      tape(0.07, 1.3, px0 - 0.68, palletZ);
      tape(0.07, 1.3, px0 + 0.68, palletZ);

      const burstTex = canvasTexture(96, 48, (g, w, h) => {
        px(g, '#ffd866', 0, 0, w, h);
        g.strokeStyle = '#ef5dff';
        g.lineWidth = 4;
        g.strokeRect(3, 3, w - 6, h - 6);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 13px monospace';
        g.textAlign = 'center';
        g.fillText('JUST UNBOXED!', w / 2, 22);
        g.font = 'bold 11px monospace';
        g.fillText(`FRESH ${year}`, w / 2, 38);
      });
      add(planeGeo(0.76, 0.38), lam(0xffffff, { map: burstTex }), 1.9, 1.48, -2.56);
    }

    // Era 2: CLEARANCE ANNEX — red/yellow sale endcap signs + open Bargain Dump Bin in front of right gondola
    if (era === 'clearance') {
      const saleTex = canvasTexture(96, 56, (g, w, h) => {
        px(g, '#ffd866', 0, 0, w, h);
        px(g, '#c92a2a', 0, 0, w, 20);
        g.fillStyle = '#fffdf5';
        g.font = 'bold 12px monospace';
        g.textAlign = 'center';
        g.fillText('CLEARANCE', w / 2, 14);
        g.fillStyle = '#c92a2a';
        g.font = 'bold 18px monospace';
        g.fillText('80% OFF!', w / 2, 39);
        g.fillStyle = '#1b1c22';
        g.font = 'bold 9px monospace';
        g.fillText(`ALL ${year} STOCK`, w / 2, 51);
      });
      const saleMat = lam(fc(0xffffff, f * 0.6), { map: ft(saleTex, f * 0.7) });
      // Hang the two clearance banners cleanly from the ceiling above the front angled islands
      [[-2.95, 0.12], [2.0, -0.16]].forEach(([gx, ry]) => {
        const m = add(planeGeo(0.76, 0.44), saleMat, gx, 2.28, -2.55, ry);
        m.rotation.z = (gx < 0 ? -1 : 1) * 0.05;
      });
      // Open cardboard Bargain Dump Bin right in front of the right gondola (clear of Bob & doorway)
      const bx = 1.9;
      const bz = -1.75;
      block([bx - 0.5, bx + 0.5, bz - 0.38, bz + 0.38]);
      const binCarton = lam(fc(0xb08a58, f));
      const binRim = lam(fc(0xc92a2a, f));
      box(0.92, 0.58, 0.04, binCarton, bx, 0.29, bz + 0.32);
      box(0.92, 0.58, 0.04, binCarton, bx, 0.29, bz - 0.32);
      box(0.04, 0.58, 0.64, binCarton, bx - 0.44, 0.29, bz);
      box(0.04, 0.58, 0.64, binCarton, bx + 0.44, 0.29, bz);
      box(0.96, 0.06, 0.68, binRim, bx, 0.59, bz);
      box(0.86, 0.36, 0.58, lam(fc(0x524538, f)), bx, 0.2, bz);
      for (let i = 0; i < 7; i++) {
        const m = gameBox(stock[k++ % stock.length], bx - 0.3 + (i % 4) * 0.19, 0.44, bz - 0.14 + Math.floor(i / 4) * 0.26, (rnd() - 0.5) * 1.4, 1.15);
        m.rotation.x = -0.55 + (rnd() - 0.5) * 0.4;
      }
    }

    // Era 3: ARCHIVE VAULT — corner cobwebs, dust bunny clusters, and "LONG-TERM STORAGE" doorway plaque
    if (era === 'archive') {
      const webSpots: Array<[number, number, number, number]> = [
        [-ROOM.w / 2 + 0.03, ROOM.h - 0.34, -0.34, Math.PI / 2],
        [ROOM.w / 2 - 0.03, ROOM.h - 0.34, -0.34, -Math.PI / 2],
        [-ROOM.w / 2 + 0.03, ROOM.h - 0.34, -ROOM.d + 0.34, Math.PI / 2],
        [ROOM.w / 2 - 0.03, ROOM.h - 0.34, -ROOM.d + 0.34, -Math.PI / 2],
      ];
      webSpots.forEach(([wx, wy, wz, ry]) => {
        const w = add(planeGeo(0.68, 0.68), cobwebMat, wx, wy, wz, ry);
        if (wz < -ROOM.d / 2) w.rotation.z = Math.PI / 2;
      });
      // Dust bunny clusters tucked along baseboard corners
      const bunnyMat = lam(fc(0xb8b2c4, f));
      const bunnySpots: Array<[number, number]> = [
        [-ROOM.w / 2 + 0.22, -0.45],
        [ROOM.w / 2 - 0.24, -0.6],
        [-ROOM.w / 2 + 0.28, -5.1],
        [ROOM.w / 2 - 0.25, -7.4],
        [ROOM.w / 2 - 0.25, -10.4],
      ];
      bunnySpots.forEach(([dx, dz]) => {
        for (let p = 0; p < 3; p++) {
          const r = 0.045 + rnd() * 0.035;
          const puff = add(sharedBunnyGeo, bunnyMat, dx + (rnd() - 0.5) * 0.14, r * 0.7, dz + (rnd() - 0.5) * 0.14);
          puff.scale.setScalar(r);
        }
      });
      const plaqueTex = canvasTexture(128, 24, (g, w, h) => {
        px(g, '#4a3d30', 0, 0, w, h);
        g.strokeStyle = '#9c8a70';
        g.lineWidth = 2;
        g.strokeRect(2, 2, w - 4, h - 4);
        g.fillStyle = '#dcd4c0';
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText('LONG-TERM STORAGE', w / 2, 16);
      });
      add(planeGeo(1.05, 0.2), lam(fc(0xffffff, f * 0.6), { map: plaqueTex }), DOOR_X, 2.52, -ROOM.d + 0.025);
    }

    // ---- Clickable "Hero Rescue" display pedestal in front of the left gondola
    if (crown) {
      const hx = -2.7;
      const hz = -1.75;
      block([hx - 0.28, hx + 0.28, hz - 0.28, hz + 0.28]);
      const plinth = lam(fc(0x262430, f * 0.7));
      const trimCol = new THREE.Color(genreHex).lerp(DUST, f * 0.45).getHex();
      const trimGlow = new THREE.MeshBasicMaterial({ color: trimCol, fog: false });
      const standGroup = new THREE.Group();
      standGroup.position.set(hx, 0, hz);
      room.add(standGroup);

      // Procedural stand-in plinth, swapped out seamlessly once /models/props/pedestal.glb loads
      const fallback = new THREE.Group();
      standGroup.add(fallback);
      const fbPart = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        fallback.add(m);
        return m;
      };
      fbPart(boxGeo(0.48, 0.08, 0.48), plinth, 0, 0.04, 0);
      fbPart(boxGeo(0.38, 0.82, 0.38), plinth, 0, 0.49, 0);
      fbPart(boxGeo(0.4, 0.03, 0.4), lam(fc(0x4b1d2f, f * 0.6)), 0, 0.945, 0);
      pedestalSlots.push({ group: standGroup, fallback });

      // Glowing genre-tinted accent ring on top & front "RESCUE ME" placard
      const part = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
        const m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        standGroup.add(m);
        return m;
      };
      part(boxGeo(0.42, 0.025, 0.42), trimGlow, 0, 0.945, 0);

      // Front "RESCUE ME" placard on the pedestal
      const badgeTex = canvasTexture(96, 64, (g, w, h) => {
        px(g, '#16171f', 0, 0, w, h);
        g.strokeStyle = '#' + new THREE.Color(trimCol).getHexString();
        g.lineWidth = 4;
        g.strokeRect(3, 3, w - 6, h - 6);
        g.fillStyle = '#' + new THREE.Color(trimCol).getHexString();
        g.font = 'bold 11px monospace';
        g.textAlign = 'center';
        g.fillText('RESCUE ME', w / 2, 19);
        g.fillStyle = '#f4f0e4';
        g.font = 'bold 10px monospace';
        const sub = crown.metacritic ? `SCORE ${crown.metacritic}` : era === 'archive' ? 'OLDEST SEALED' : `TOP ${year}`;
        g.fillText(sub, w / 2, 36);
        g.fillStyle = '#ffd866';
        g.font = 'bold 9px monospace';
        g.fillText('CLICK TO PICK', w / 2, 53);
      });
      part(planeGeo(0.3, 0.2), new THREE.MeshBasicMaterial({ map: badgeTex }), 0, 0.56, 0.215);

      // Floating, slowly rotating oversized Hero Game Box (clickable!)
      const heroBox = gameBox(crown, hx, 0, hz, 0, 1.85);
      heroBox.position.set(0, 1.24, 0);
      room.remove(heroBox);
      standGroup.add(heroBox);
      heroStands.push({ box: heroBox, room, baseY: 1.24, phase: ri * 1.3 });
      heroToys.push({ obj: standGroup, hit: { kind: 'item', item: crown } });
    }

    // ---- dust in the air: motes hanging in the light, thicker the further back
    const n = Math.floor(f * 260);
    if (n > 0) {
      const p = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        p[i * 3] = (rnd() - 0.5) * (ROOM.w - 0.6);
        p[i * 3 + 1] = 0.3 + rnd() * (ROOM.h - 0.5);
        p[i * 3 + 2] = -0.3 - rnd() * (ROOM.d - 0.6);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(p.slice(), 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xe6e1ee, size: 0.014, transparent: true, opacity: 0.55, depthWrite: false }));
      room.add(pts);
      motes.push({ pts, base: p });
    }
  };
  for (let i = 0; i < N; i++) buildRoom(i);
  if (pedestalSlots.length) {
    loadProp('/models/props/pedestal.glb', { place: { at: [0, 0], height: 0.94 }, tint: 0xf4f0e8 }).then((model) => {
      if (!model || !alive) return;
      pedestalSlots.forEach(({ group, fallback }, idx) => {
        fallback.visible = false;
        group.add(idx === 0 ? model : model.clone());
      });
    });
  }
  const toyBox = addBacklogToys({
    inventory: opts.inventory,
    rooms,
    roomDepth: ROOM.d,
    fade: (ri) => (N > 1 ? (maxFade * ri) / (N - 1) : 0),
    dusty: fc,
    rnd,
    obstacles,
    zOffset: -BACKLOG_LOBBY_D,
    lane: { x: DOOR_X, z0: -BACKLOG_LOBBY_D - 1.6, z1: -BACKLOG_LOBBY_D - N * ROOM.d + 1.2 },
    fortunePlacement: {
      parent: lobby,
      x: 2.85,
      z: -5.2,
      ry: -Math.PI / 4,
      blockRect: [2.35, 3.55, -5.8, -4.6],
    },
  });

  // ---- light: one ambient for the whole chain, three ceiling lights that follow you room to room
  // (a fixed count, so walking between rooms never changes the light setup)
  scene.add(new THREE.AmbientLight(0xfff6e8, 1.25));
  const pools = [0, 1, 2].map(() => {
    const l = new THREE.PointLight(0xfff4e0, 6, 10);
    scene.add(l);
    return l;
  });
  let shown = -2;
  const focus = (z: number) => {
    const inLobby = z > -BACKLOG_LOBBY_D;
    const at = inLobby ? -1 : Math.max(0, Math.min(N - 1, Math.floor((-z - BACKLOG_LOBBY_D) / ROOM.d)));
    if (at === shown) return;
    shown = at;
    toyBox.focus(Math.max(0, at));
    lobby.visible = at <= 0;
    // only this room and its neighbours draw; the haze hides the rest, and thickens further back
    rooms.forEach((r, i) => (r.visible = Math.abs(i - at) <= 1));
    const fh = at < 0 ? 0 : N > 1 ? (maxFade * at) / (N - 1) : 0;
    const fog = scene.fog as THREE.Fog;
    fog.near = 8 - fh * 6;
    fog.far = 26 - fh * 12;
    [at - 1, at, at + 1].forEach((ri, j) => {
      const l = pools[j];
      if (ri === -1) {
        l.intensity = 5.5;
        l.color.setHex(0xf6edd8);
        l.position.set(0, ROOM.h - 0.3, -BACKLOG_LOBBY_D / 2);
        return;
      }
      const ok = ri >= 0 && ri < N;
      l.intensity = ok ? 6 : 0;
      const f = N > 1 ? (maxFade * Math.max(0, ri)) / (N - 1) : 0;
      const gCol = new THREE.Color(roomGenreColors[Math.max(0, Math.min(N - 1, ri))] ?? 0xef5dff);
      l.color
        .setHex(0xfff4e0)
        .lerp(new THREE.Color(0xe9e4f2), f)
        .lerp(gCol, 0.28 * (1 - f * 0.35));
      l.position.set(0, ROOM.h - 0.3, -BACKLOG_LOBBY_D - Math.max(0, ri) * ROOM.d - ROOM.d / 2);
    });
  };
  focus(BACKLOG_ENTRY[1]);

  // ---- camera: standing just inside the Lobby doorway, facing Madame Poussière & the Directory
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 40);
  camera.position.set(BACKLOG_ENTRY[0], 1.6, BACKLOG_ENTRY[1]);
  camera.lookAt(0.4, 1.35, -BACKLOG_LOBBY_D + 0.5);
  return {
    scene,
    camera,
    year: years[0],
    years,
    bounds: [-ROOM.w / 2, ROOM.w / 2, -BACKLOG_LOBBY_D - N * ROOM.d - toyBox.extraDepth, 0],
    exitPoint: toyBox.exitPoint,
    obstacles,
    exits,
    toys: [...toyBox.toys, ...heroToys],
    focus,
    update(dt, t) {
      toyBox.update(dt, t);
      if (!opts.controlled) {
        const sway = Math.sin(t * 0.2) * 0.25;
        camera.lookAt(-0.2 + sway * 3, 1.25, -ROOM.d + 1);
      }
      // floating Hero Rescue game boxes gently spin & bob above their pedestals
      for (let i = 0; i < heroStands.length; i++) {
        const hs = heroStands[i];
        if (!hs.room.visible) continue;
        hs.box.rotation.y = t * 0.75 + hs.phase;
        hs.box.position.y = hs.baseY + Math.sin(t * 2.1 + hs.phase) * 0.035;
      }
      // flickering ceiling troffers in clearance & archive rooms
      for (let i = 0; i < flickers.length; i++) {
        const fl = flickers[i];
        if (!fl.room.visible) continue;
        const wave = Math.sin(t * fl.rate + fl.phase) * Math.sin(t * (fl.rate * 2.37) + fl.phase * 1.7);
        const dim = fl.harsh ? wave > 0.35 : wave > 0.72;
        fl.mat.color.setHex(dim ? fl.off : fl.on);
      }
      // subtle overhead pool flutter when standing inside an archive room
      if (shown >= 0 && roomEras[shown] === 'archive') {
        const pulse = Math.sin(t * 7.5) * Math.sin(t * 17.3) > 0.62 ? 0.68 : 1;
        pools[1].intensity = 6 * pulse;
      }
      // the motes drift, very slowly
      motes.forEach(({ pts, base }, j) => {
        if (!pts.parent?.visible) return;
        const a = pts.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = a.array as Float32Array;
        for (let i = 0; i < arr.length; i += 3) {
          arr[i] = base[i] + Math.sin(t * 0.15 + i + j) * 0.08;
          arr[i + 1] = base[i + 1] + Math.sin(t * 0.11 + i * 0.7) * 0.06;
        }
        a.needsUpdate = true;
      });
    },
    dispose() {
      alive = false;
      toyBox.dispose();
      sharedFlagGeo.dispose();
      sharedBunnyGeo.dispose();
      boxGeos.forEach((g) => g.dispose());
      planeGeos.forEach((g) => g.dispose());
      disposeScene(scene);
    },
  };
}
