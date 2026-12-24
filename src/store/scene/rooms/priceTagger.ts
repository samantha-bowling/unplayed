import * as THREE from 'three';
import { sfx } from '../../engine/sfx';
import { speak } from '../../engine/speech';
import { canvasTexture, px } from '../../engine/textures';
import type { ToyHit } from '../backlogToys';
import { STICKERS, stickerTex } from '../garageArt';
import type { RoomKit } from './kit';
import { glossy, joinStill, solids } from './solid';

/** What it prints. Never a real price. */
const PRICES = ['PRICELESS', '3 FOR $1', 'OR BEST OFFER', 'ASK BOB', '25¢', 'MAKE AN OFFER', 'FREE-ISH', 'A HUG', '2¢', 'NOT FOR SALE', 'AS IS', '50¢'];
/** As many stickers as the yard holds before the oldest peels off. */
const MOST = 40;
/** How near the tagger in your hand a click has to be to put it down (radians): all of it, and a little round it. */
const GRAB = 0.24;
/** How far it shoots, meters. */
const RANGE = 9;

/** The tagger itself, nose to +z: a molded orange body, a hooked grip with its lever, the roll of labels on top. */
function tagger() {
  const g = new THREE.Group();
  const { round, box, cyl, add } = solids(g);
  const orange = glossy(0xf07a1e, { spec: 0xffffff, shine: 60, glow: 0.22 });
  const dark = glossy(0x2a2622, { glow: 0.3 });
  const steel = glossy(0xc4c8cc, { spec: 0xffffff, shine: 80, glow: 0.2 });
  const paper = new THREE.MeshLambertMaterial({ color: 0xfffaf0, emissive: 0x4a4844 });
  round(0.062, 0.075, 0.2, 0.018, orange, 0, 0, 0);
  // the nose, stepped in, with a label halfway out of it
  round(0.05, 0.045, 0.06, 0.01, dark, 0, -0.012, 0.115);
  box(0.034, 0.003, 0.03, paper, 0, -0.034, 0.152).rotation.x = 0.25;
  // the grip, raked back, and the lever you squeeze in front of it
  round(0.046, 0.15, 0.052, 0.016, orange, 0, -0.095, -0.075).rotation.x = 0.24;
  round(0.034, 0.12, 0.018, 0.008, dark, 0, -0.085, -0.008).rotation.x = -0.12;
  // the roll between two cheeks, its strip running down to the nose
  cyl(0.052, 0.052, 0.036, paper, 0, 0.075, -0.02, undefined, 'x');
  cyl(0.02, 0.02, 0.04, orange, 0, 0.075, -0.02, undefined, 'x');
  [-1, 1].forEach((s) => add(new THREE.CylinderGeometry(0.03, 0.036, 0.006, 20).rotateZ(Math.PI / 2), dark, s * 0.024, 0.07, -0.02));
  box(0.03, 0.002, 0.11, paper, 0, 0.066, 0.068).rotation.x = 0.52;
  // the dials you set the price with, in a little window on each side
  [-1, 1].forEach((s) => {
    box(0.003, 0.026, 0.074, paper, s * 0.0315, 0.008, 0.03);
    for (let i = 0; i < 3; i++) box(0.005, 0.018, 0.012, dark, s * 0.032, 0.008, 0.008 + i * 0.022);
  });
  add(new THREE.CylinderGeometry(0.008, 0.008, 0.07, 10).rotateZ(Math.PI / 2), steel, 0, -0.03, -0.02);
  joinStill(g);
  return g;
}

/** The card by it: what it's for. */
const cardTex = () =>
  canvasTexture(192, 128, (g) => {
    px(g, '#fff27a', 0, 0, 192, 128);
    px(g, '#e8d85a', 0, 0, 192, 5);
    g.fillStyle = '#b3261e';
    g.textAlign = 'center';
    g.font = 'bold 36px "Comic Sans MS", "Marker Felt", sans-serif';
    g.fillText('PRICE', 96, 42);
    g.fillText('ANYTHING!', 96, 78, 176);
    g.fillStyle = '#26211c';
    g.font = 'bold 18px "Comic Sans MS", "Marker Felt", sans-serif';
    g.fillText('take the tagger', 96, 108);
  });

/**
 * The price tagger (Sam, 2026-12-23: it hung on the SALE sign's post, where it was always missed; put it somewhere
 * obvious, and pick it up like the marshmallow stick). It lies on the haggle wheel's table with a card by it. With it
 * in your hand, a click sticks a made-up price on whatever you're looking at. Click the tagger to put it back.
 */
export function buildTagger(kit: RoomKit, table: THREE.Object3D, at: [number, number, number]) {
  const { room, heroToys } = kit;
  const stand = new THREE.Group();
  stand.position.set(...at);
  stand.scale.setScalar(1.25);
  table.add(stand);
  // lying on its side, nose to the gate; the card stood up behind it (the table's front is -z)
  const lying = tagger();
  lying.position.set(0, 0.045, 0);
  lying.rotation.set(0, Math.PI - 0.95, Math.PI / 2, 'YXZ');
  stand.add(lying);
  const card = new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.18), new THREE.MeshLambertMaterial({ map: cardTex(), emissive: 0x3a361c, side: THREE.DoubleSide }));
  card.position.set(0, 0.13, 0.14);
  card.rotation.set(0.22, Math.PI, 0, 'YXZ');
  stand.add(card);
  // on a wire, so it reads over the tagger lying in front
  const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.1, 6), new THREE.MeshLambertMaterial({ color: 0x8a8478 }));
  wire.position.set(0, 0.04, 0.145);
  stand.add(wire);
  const grab = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.26, 0.4), new THREE.MeshBasicMaterial({ visible: false }));
  grab.position.set(0, 0.12, 0.02);
  stand.add(grab);

  const hand = tagger();
  hand.visible = false;
  // all round your head while you hold it, so a click anywhere is a sticker
  const aim = new THREE.Mesh(new THREE.SphereGeometry(0.4, 12, 8), new THREE.MeshBasicMaterial({ visible: false, side: THREE.BackSide }));

  let held = false;
  let kick = 0;
  let shots = 0;
  let told = false;
  const eye = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const q = new THREE.Quaternion();
  const ray = new THREE.Raycaster();
  const v = new THREE.Vector3();
  const geo = new THREE.CircleGeometry(0.16, 24);
  const stuck: Array<{ m: THREE.Mesh; t: number; from: THREE.Vector3; to: THREE.Vector3; on: THREE.Object3D | null }> = [];
  const say = (...lines: string[]) => kit.bobHere() && speak(lines, 'bob');
  const nose = () => {
    const g = held ? hand : lying;
    g.updateWorldMatrix(true, false);
    return room.worldToLocal(g.localToWorld(new THREE.Vector3(0, 0, 0.15)));
  };

  const putBack = () => {
    held = false;
    hand.visible = false;
    lying.visible = true;
  };
  heroToys.push({
    obj: stand,
    hit: { kind: 'note', label: 'Pick up the price tagger', lines: [] },
    active: () => !held,
    act: () => {
      held = true;
      // (not while building: until the table's done, what's added goes to the table)
      room.add(hand, aim);
      lying.visible = false;
      sfx.tick(0.8);
      if (told || !kit.bobHere()) return;
      told = true;
      say("The tagger! Price anything you like! I did the hedge once. Nobody's made an offer.", "All done? It goes back on the pink table! Right where I left it.");
    },
  });

  /** What's in front of it, out of everything you can see in the room. */
  const target = () => {
    ray.far = RANGE;
    return ray.intersectObject(room, true).find((h) => {
      if (!h.face || (h.object as unknown as THREE.Sprite).isSprite) return false;
      const mat = (h.object as THREE.Mesh).material;
      if ([mat].flat().some((m) => !m.visible || (m.transparent && m.opacity < 0.2))) return false;
      for (let o: THREE.Object3D | null = h.object; o && o !== room; o = o.parent) if (!o.visible || o === hand) return false;
      return true;
    });
  };
  const shoot = () => {
    kick = 1;
    const h = target();
    sfx.tick(1.7);
    if (!h) return;
    window.setTimeout(() => sfx.tick(0.7), 60);
    const text = PRICES[shots % PRICES.length];
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: stickerTex(text, STICKERS[shots % STICKERS.length]), transparent: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    // flat on what it hit, facing out, the right way up
    const face = h.face!.normal.clone().transformDirection(h.object.matrixWorld);
    if (face.dot(ray.ray.direction) > 0) face.negate();
    const spot = h.point.clone().addScaledVector(face, 0.012);
    const up = Math.abs(face.y) > 0.9 ? v.copy(ray.ray.direction).setY(0).multiplyScalar(face.y) : v.set(0, 1, 0);
    const world = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(face, new THREE.Vector3(), up));
    m.quaternion.copy(room.getWorldQuaternion(q).invert()).multiply(world);
    m.rotateZ(Math.sin(shots * 2.4) * 0.3);
    // (a sticker isn't clicked, so what it's on still is)
    m.raycast = () => undefined;
    const to = room.worldToLocal(spot);
    const from = nose();
    m.position.copy(from);
    room.add(m);
    stuck.push({ m, t: 0, from, to, on: (h.object as THREE.InstancedMesh).isInstancedMesh ? null : h.object });
    if (stuck.length > MOST) {
      const old = stuck.shift()!.m;
      old.removeFromParent();
      (old.material as THREE.Material).dispose();
    }
    shots++;
    if (shots === 5) say('Great prices! I would buy all of it. I already own all of it.');
    if (shots === 14) say("You're a natural! Do the car! ...Is the car for sale? Don't do the car!");
  };

  const firing = { kind: 'note' as const, label: 'Stick a price on it · right click: put it back', lines: [] as string[], act: shoot };
  const putting = { kind: 'note' as const, label: 'Put the tagger back', lines: [] as string[], act: () => (putBack(), sfx.tick(0.8)) };
  heroToys.push({
    obj: aim,
    hit: firing,
    active: () => held,
    hitAt: (h): ToyHit | null => {
      const dir = v.setFromMatrixPosition(aim.matrixWorld).negate().add(h.point).normalize().clone();
      ray.set(eye.setFromMatrixPosition(aim.matrixWorld), dir);
      // the tagger in your hand, or its place on the table: put it down
      if (dir.angleTo(hand.getWorldPosition(v).sub(eye)) < GRAB) return putting;
      ray.far = 4;
      if (ray.intersectObject(grab, false).length) return putting;
      // looking back at the way out: the doors work as ever
      const a = room.worldToLocal(eye.clone());
      const b = room.worldToLocal(eye.clone().add(dir)).sub(a);
      const k = b.z < 0 ? (kit.SHOP_Z + 0.4 - a.z) / b.z : -1;
      if (k > 0 && k < 6 && Math.abs(a.x + b.x * k) < 1.7) return null;
      return firing;
    },
  });

  const base = new THREE.Quaternion();
  kit.inHand((camera, dt) => {
    if (!held) return;
    if (camera) ray.camera = camera;
    // you've left the garage sale: it stays there
    if (!camera) return putBack();
    hand.visible = true;
    kick = Math.max(0, kick - dt * 6);
    room.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld));
    turn.copy(room.getWorldQuaternion(base).invert()).multiply(camera.getWorldQuaternion(q));
    aim.position.copy(eye);
    // (a tall phone screen is narrow: it's held further in, so it's still there to tap)
    const half = camera instanceof THREE.PerspectiveCamera ? Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * camera.aspect : 1;
    hand.position.set(Math.min(0.27, half * 0.5 * 0.68), -0.23 + kick * 0.012, -0.5 + kick * 0.03).applyQuaternion(turn).add(eye);
    // its nose is +z and you look along -z; toed in a little toward where you're looking
    hand.quaternion.copy(turn).multiply(q.setFromEuler(new THREE.Euler(-0.06 - kick * 0.16, Math.PI + 0.2, 0)));
    aim.updateMatrixWorld();
    hand.updateMatrixWorld();
  }, () => held && (putBack(), sfx.tick(0.8), true));

  return {
    /** Where its next sticker comes out, in the room. */
    nose,
    tick: (d: number) => {
      stuck.forEach((s) => {
        if (s.t >= 1) return;
        s.t = Math.min(1, s.t + d * 5);
        s.m.position.lerpVectors(s.from, s.to, s.t);
        s.m.scale.setScalar(0.4 + s.t * 0.6);
        // it goes where the thing it's on goes
        if (s.t >= 1 && s.on?.parent) s.on.attach(s.m);
      });
    },
  };
}
