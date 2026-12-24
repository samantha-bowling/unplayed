import * as THREE from 'three';
import { sfx } from '../../engine/sfx';
import { speak } from '../../engine/speech';
import { canvasTexture, px } from '../../engine/textures';
import type { RoomKit } from './kit';
import { glowTex } from './partyCake';
import { glossy, joinStill, solids } from './solid';

/** How it looks as it toasts: seconds over the fire, white through gold to charcoal. */
const TOAST: Array<[number, THREE.Color]> = (
  [
    [0, 0xfff6e8],
    [2.5, 0xf8e6b8],
    [4.5, 0xe6ae58],
    [7, 0xb8702c],
    [9.5, 0x4a2c18],
  ] as Array<[number, number]>
).map(([t, c]) => [t, new THREE.Color(c)]);
const CATCH = 9.5;
/** On fire this long and it's gone. */
const LOST = 9;
const CHAR = new THREE.Color(0x1c1410);

/** What you've got, by how long it's been over the fire, and what Bob makes of it when you eat it. */
const DONE: Array<{ until: number; label: string; bob: string[] }> = [
  { until: 0.4, label: 'Raw', bob: ['Straight off the stick! Bold. No notes.'] },
  { until: 2.5, label: 'Barely warm', bob: ["That's a marshmallow with a tan line. Still counts!", 'Warm on the outside, brave on the inside.'] },
  { until: 4.5, label: 'Nearly golden', bob: ['Ooh, so close to golden. I would eat ten of those.'] },
  { until: 7, label: 'Golden', bob: ["Golden! That's the one. That's the one they put on the bag.", 'Perfect. I got a little emotional.'] },
  { until: CATCH, label: 'Well done', bob: ['Crispy! My favorite. They are all my favorite.'] },
];
const pick = <T,>(a: T[], n: number) => a[n % a.length];
const ease = (k: number) => {
  const c = Math.min(1, Math.max(0, k));
  return c * c * (3 - 2 * c);
};

/**
 * Marshmallows (Sam, 2026-12-23: take a stick from the picnic table, hold it over the fire, and if you leave it too
 * long it catches fire and Bob freaks out). The makings are laid out on the picnic table's `table` group. With a stick
 * in your hand, look at the fire from near it and it reaches out over the flames; look away and it comes back. Click
 * the marshmallow to eat it, or to blow it out when it's burning; take a toasted one back to the table for a s'more.
 */
export function buildRoast(kit: RoomKit, table: THREE.Group, top: number, fire: [number, number], onDrop: () => void) {
  const { room, heroToys } = kit;
  const wood = new THREE.MeshLambertMaterial({ color: 0xb98a54, emissive: 0x2a1c0e });
  const white = new THREE.MeshLambertMaterial({ color: 0xfff6e8, emissive: 0x4a453c });

  // ---- on the table: a mug of sticks, an open bag of marshmallows, crackers and chocolate, a plate for the s'mores
  const spread = new THREE.Group();
  spread.position.y = top;
  table.add(spread);
  const plate = new THREE.Group();
  const smores: THREE.Group[] = [];
  const cracker = new THREE.MeshLambertMaterial({ color: 0xc98a44, emissive: 0x2a1a08 });
  const choc = glossy(0x4a2614, { spec: 0x9a7050, shine: 40, glow: 0.2 });
  const spare = new THREE.Group();
  {
    const { round, box, cyl, group, add } = solids(spread);
    const cloth = canvasTexture(64, 64, (c) => {
      px(c, '#e9dcc0', 0, 0, 64, 64);
      for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) if ((x + y) % 2 === 0) px(c, x % 2 ? '#a83a2c' : '#c4564a', x * 8, y * 8, 8, 8);
    });
    box(1.05, 0.012, 0.56, new THREE.MeshLambertMaterial({ map: cloth, emissive: 0x241814 }), 0, 0.006, 0);
    // an enamel mug, blue with a white rim, the sticks standing in it
    const mug = group(0.36, 0.012, -0.05);
    const blue = glossy(0x2f5f9a, { spec: 0xffffff, shine: 60, glow: 0.2 });
    cyl(0.075, 0.068, 0.15, blue, 0, 0.075, 0, mug);
    add(new THREE.TorusGeometry(0.075, 0.008, 6, 24), glossy(0xf4f0e4), 0, 0.15, 0, mug).rotation.x = Math.PI / 2;
    add(new THREE.TorusGeometry(0.045, 0.01, 6, 16), blue, 0.09, 0.08, 0, mug);
    const dark = new THREE.MeshBasicMaterial({ color: 0x1a120c });
    cyl(0.066, 0.066, 0.004, dark, 0, 0.149, 0, mug);
    spare.position.set(0.36, 0.05, -0.05);
    spread.add(spare);
    (
      [
        [0.34, 0.1],
        [-0.28, 0.24],
        [0.05, -0.32],
      ] as Array<[number, number]>
    ).forEach(([rx, rz], i) => {
      const s = group(0, 0, 0, spare);
      s.rotation.set(rx, 0, rz);
      cyl(0.008, 0.01, 0.56 + i * 0.03, wood, 0, 0.28, 0, s);
      cyl(0.036, 0.036, 0.062, white, 0, 0.57 + i * 0.03, 0, s);
    });
    // the bag: paper, rolled open at the top, a few spilled out
    const sack = canvasTexture(64, 64, (c) => {
      px(c, '#f2efe6', 0, 0, 64, 64);
      px(c, '#3f8fc4', 0, 16, 64, 30);
      c.fillStyle = '#fffaf0';
      c.font = 'bold 15px monospace';
      c.textAlign = 'center';
      c.fillText('MALLOWS', 32, 30);
      c.font = 'bold 8px monospace';
      c.fillText('EXTRA PUFFY', 32, 41);
    });
    const bagM = new THREE.MeshLambertMaterial({ map: sack, emissive: 0x2a2a28 });
    const bag = group(-0.02, 0.012, 0.06);
    bag.rotation.y = 0.2;
    round(0.25, 0.25, 0.13, 0.03, bagM, 0, 0.125, 0, bag);
    for (let i = 0; i < 7; i++) {
      const m = cyl(0.033, 0.033, 0.05, white, -0.08 + (i % 4) * 0.053, 0.262 + (i > 3 ? 0.03 : 0), (i % 2) * 0.05 - 0.025, bag);
      m.rotation.set(i, i * 2, i * 0.7);
    }
    (
      [
        [0.18, 0.2],
        [0.12, -0.16],
        [-0.17, 0.2],
      ] as Array<[number, number]>
    ).forEach(([x, z], i) => (cyl(0.035, 0.035, 0.05, white, x, 0.045, z, undefined, i % 2 ? 'x' : 'z').rotation.y = i));
    // crackers in a stack, a bar of chocolate with a row gone
    [0, 1, 2, 3].forEach((i) => (round(0.15, 0.016, 0.15, 0.006, cracker, -0.42, 0.021 + i * 0.018, 0.13).rotation.y = i * 0.12));
    const bar = group(-0.24, 0.018, -0.15);
    bar.rotation.y = -0.35;
    box(0.24, 0.008, 0.13, glossy(0xc9ccd0, { spec: 0xffffff }), -0.03, -0.002, 0, bar);
    for (let i = 0; i < 8; i++) if (i !== 7) round(0.044, 0.018, 0.05, 0.005, choc, -0.09 + (i % 4) * 0.05, 0.011, i < 4 ? -0.028 : 0.028, bar);
    joinStill(spread, [spare]);
    joinStill(spare);
    // the plate, for what you make
    plate.position.set(-0.43, 0.012, -0.13);
    spread.add(plate);
    const p = solids(plate);
    p.cyl(0.13, 0.09, 0.016, glossy(0xf4f0e4, { spec: 0xffffff, glow: 0.2 }), 0, 0.008, 0);
    for (let i = 0; i < 3; i++) {
      const s = p.group(i === 1 ? 0.045 : i === 2 ? 0 : -0.045, i === 2 ? 0.094 : 0.018, i === 2 ? 0 : i * 0.03 - 0.015);
      s.rotation.y = i * 0.9;
      s.visible = false;
      p.round(0.095, 0.014, 0.095, 0.005, cracker, 0, 0.007, 0, s);
      p.round(0.08, 0.012, 0.08, 0.004, choc, 0, 0.02, 0, s);
      p.cyl(0.042, 0.05, 0.03, new THREE.MeshLambertMaterial({ color: 0xf0c987, emissive: 0x3a2a14 }), 0, 0.04, 0, s);
      p.round(0.095, 0.014, 0.095, 0.005, cracker, 0, 0.062, 0, s).rotation.set(0.06, 0.2, 0);
      smores.push(s);
    }
    // something easy to click: the whole spread
    box(1.1, 0.45, 0.6, new THREE.MeshBasicMaterial({ visible: false }), 0, 0.22, 0);
  }

  // ---- in your hand: a long stick, and what's on the end of it
  const hand = new THREE.Group();
  hand.visible = false;
  room.add(hand);
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.0065, 0.011, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5), wood);
  hand.add(rod);
  const tip = new THREE.Group();
  hand.add(tip);
  const puffM = new THREE.MeshLambertMaterial({ color: 0xfff6e8, emissive: 0x3a362e });
  const puff = new THREE.Mesh(
    // a soft marshmallow: a short drum with its edges rounded
    new THREE.LatheGeometry(
      [[0, -0.038], [0.028, -0.038], [0.037, -0.03], [0.041, 0], [0.037, 0.03], [0.028, 0.038], [0, 0.038]].map(([r, y]) => new THREE.Vector2(r, y)),
      14,
    ).rotateX(Math.PI / 2),
    puffM,
  );
  tip.add(puff);
  // a dark edge, or a golden one is lost against golden flames
  const edge = new THREE.Mesh(puff.geometry, new THREE.MeshBasicMaterial({ color: 0x3a1c0c, side: THREE.BackSide, fog: false }));
  edge.scale.setScalar(1.2);
  puff.add(edge);
  const grab = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
  tip.add(grab);
  // the flames when it catches: they stand straight up whichever way the stick points
  const blaze = new THREE.Group();
  room.add(blaze);
  blaze.visible = false;
  // teardrops one inside the next, seen from the inside, so each shows round the one in front and the marshmallow in the middle
  const tongues = (
    [
      [0, 0.34, 0.085, 0xf0561a],
      [-0.045, 0.22, 0.045, 0xf0561a],
      [0.05, 0.19, 0.04, 0xf0561a],
      [0.004, 0.24, 0.066, 0xffa42a],
      [0.036, 0.13, 0.032, 0xffa42a],
      [-0.004, 0.15, 0.048, 0xffe68a],
    ] as Array<[number, number, number, number]>
  ).map(([x, h, r, hex]) => {
    const drop = [[0, -0.16], [0.7, -0.08], [1, 0.12], [0.86, 0.34], [0.42, 0.66], [0, 1]].map(([a, b]) => new THREE.Vector2(a * r, b * h));
    const m = new THREE.Mesh(new THREE.LatheGeometry(drop, 9), new THREE.MeshBasicMaterial({ color: hex, side: THREE.BackSide, fog: false }));
    m.position.x = x;
    blaze.add(m);
    return m;
  });
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xff8020, transparent: true, opacity: 0.35, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  flash.position.y = 0.06;
  blaze.add(flash);
  // and the smoke after
  const smokes = Array.from({ length: 6 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xb8b4ac, transparent: true, opacity: 0, depthWrite: false }));
    s.userData.k = i / 6;
    s.visible = false;
    room.add(s);
    return s;
  });

  /** The stick's in your hand; what's on it: seconds toasted, seconds burning (-1: it isn't), burnt black. */
  let held = false;
  let on = false;
  let toast = 0;
  let burn = -1;
  let burnt = false;
  let over = 0; // 0 carried .. 1 out over the flames
  let smoke = 0;
  let hiss = 0;
  let eaten = 0;
  let made = 0;
  let told = false;
  const say = (...lines: string[]) => kit.bobHere() && speak(lines, 'bob');
  const how = () => (burnt ? 'Charcoal' : (DONE.find((d) => toast < d.until) ?? DONE[DONE.length - 1]).label);
  const load = () => {
    on = true;
    toast = 0;
    burn = -1;
    burnt = false;
    smoke = 0;
    sfx.rustle();
  };
  const putBack = () => {
    held = on = false;
    burn = -1;
    over = smoke = 0;
    hand.visible = blaze.visible = false;
  };

  const kitHit = { kind: 'note' as const, label: '', lines: [] as string[] };
  heroToys.push({
    obj: spread,
    hit: kitHit,
    active: () => burn < 0,
    act: () => {
      if (!held) {
        held = true;
        load();
        if (!told) say('Hold it over the fire! Golden is the goal. On fire is not the goal.');
        told = true;
      } else if (!on) load();
      else if (toast < 0.4 && !burnt) {
        putBack();
        sfx.tick(0.8);
      } else {
        // crackers, chocolate, and whatever that is
        on = false;
        smores[Math.min(made, smores.length - 1)].visible = true;
        made++;
        sfx.crinkle();
        window.setTimeout(sfx.twinkle, 260);
        if (burnt) say("A s'more with a smoky finish! Very fancy. Very black.");
        else say(pick(["You made a s'more! In a store! I love it here.", "That one's going on the plate. The plate is a trophy case now.", "Another one! We're basically a restaurant."], made - 1));
      }
    },
  });
  const tipHit = { kind: 'note' as const, label: '', lines: [] as string[] };
  heroToys.push({
    obj: tip,
    hit: tipHit,
    active: () => held && on,
    act: () => {
      if (burn >= 0) {
        // blow it out
        burn = -1;
        burnt = true;
        smoke = 3;
        sfx.puff();
        say('Okay. Okay! Everybody is okay.', "It's a little crunchy. I'd still eat it.");
        return;
      }
      on = false;
      sfx.crunch();
      const got = DONE.find((d) => toast < d.until) ?? DONE[DONE.length - 1];
      if (burnt) say(pick(['You ate the whole campfire. Respect.', "Charcoal! It's good for you. Probably. Don't look it up."], eaten++));
      else {
        if (got.label === 'Golden') sfx.twinkle();
        say(pick(got.bob, eaten++));
      }
    },
  });

  // ---- where it is: in your hand, low on the right, out over the fire while you look at it from close by
  const eye = new THREE.Vector3();
  const turn = new THREE.Quaternion();
  const base = new THREE.Quaternion();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  const flames = new THREE.Vector3();
  const seen = new THREE.Vector3();
  let sway = 0;
  kit.inHand((camera, dt) => {
    if (!held) return;
    // you've gone somewhere else: the stick stays in camp
    if (!camera) return putBack();
    const d = Math.min(dt, 0.1);
    sway += d;
    hand.visible = true;
    room.worldToLocal(eye.setFromMatrixPosition(camera.matrixWorld));
    turn.copy(room.getWorldQuaternion(base).invert()).multiply(camera.getWorldQuaternion(new THREE.Quaternion()));
    // the near side of the flames, about knee high
    const flat = Math.max(0.01, Math.hypot(eye.x - fire[0], eye.z - fire[1]));
    flames.set(fire[0] + ((eye.x - fire[0]) / flat) * 0.3, 0.92, fire[1] + ((eye.z - fire[1]) / flat) * 0.3);
    seen.copy(flames).sub(eye);
    const away = seen.length();
    const facing = seen.normalize().dot(to.set(0, 0, -1).applyQuaternion(turn));
    const reach = on && flat < 2.7 && away < 3 && facing > (over > 0.5 ? 0.86 : 0.9);
    over = Math.min(1, Math.max(0, over + (reach ? 2.2 : -2.8) * d));
    const e = ease(over);
    from.set(0.3, -0.34, -0.5).applyQuaternion(turn).add(eye);
    to.set(0.27 + Math.sin(sway * 1.1) * 0.006, -0.1 + Math.sin(sway * 1.7) * 0.006, -1.05).applyQuaternion(turn).add(eye);
    flames.y += Math.sin(sway * 1.3) * 0.02;
    to.lerp(flames, e);
    hand.position.copy(from);
    // (lookAt wants world space)
    hand.lookAt(room.localToWorld(seen.copy(to)));
    const len = from.distanceTo(to);
    rod.scale.set(1 + e * 0.5, 1 + e * 0.5, len + (on ? 0.02 : 0));
    tip.position.z = len;
    tip.rotation.z = e * sway * 0.8;
    // easier to click the further out it is
    grab.scale.setScalar(0.07 + e * 0.1);
    blaze.position.copy(to);
    blaze.rotation.y = Math.atan2(eye.x - to.x, eye.z - to.z);
    // (not while it's on fire: that's to blow out)
  }, () => held && burn < 0 && (putBack(), sfx.tick(0.8), true));

  const tick = (d: number, t: number) => {
    spare.visible = !held;
    tip.visible = on;
    kitHit.label = !held ? 'Roast a marshmallow' : !on ? 'Take another marshmallow' : toast < 0.4 && !burnt ? 'Put the stick back' : "Make a s'more";
    tipHit.label = burn >= 0 ? 'Blow it out!' : toast < 0.4 && !burnt ? 'Eat it raw' : `${how()}: eat it`;
    if (held && on && over > 0.85 && burn < 0 && !burnt) {
      const was = toast;
      toast += d;
      if ((hiss -= d) <= 0) {
        hiss = 0.4;
        sfx.sizzle();
      }
      // a small tell when it turns golden
      if (was < 4.5 && toast >= 4.5) sfx.tick(1.3);
      if (toast >= CATCH) {
        burn = 0;
        sfx.ignite();
        say("FIRE! It's on FIRE! The marshmallow is ON FIRE!", 'Blow on it! BLOW ON IT! Not toward the tent!');
      }
    }
    if (burn >= 0) {
      const was = burn;
      burn += d;
      if (was < 4.5 && burn >= 4.5) say("It's still going! Why is it still going! What's IN those!");
      if (burn >= LOST) {
        // nothing left to hold on to
        burn = -1;
        on = false;
        onDrop();
        sfx.thump();
        say("It's gone. It was so young.", "There's more in the bag! Take your time.");
      }
    }
    const i = Math.max(1, TOAST.findIndex(([at]) => at > toast));
    const [[t0, c0], [t1, c1]] = [TOAST[i - 1], TOAST[i]];
    puffM.color.copy(c0).lerp(c1, Math.min(1, (toast - t0) / (t1 - t0)));
    if (burnt || burn >= 0) puffM.color.lerp(CHAR, burnt ? 1 : Math.min(1, burn / 2));
    puffM.emissive.copy(puffM.color).multiplyScalar(0.22);
    // it puffs up as it toasts, and shrivels once it's burnt
    puff.scale.setScalar((burnt ? 0.92 : 1 + Math.min(0.3, toast * 0.04)) * (1 + over * 0.25));
    edge.visible = over > 0.4;
    blaze.visible = burn >= 0 && on;
    if (blaze.visible) {
      const up = Math.min(1, burn * 3);
      tongues.forEach((m, k) => m.scale.set(up, up * (1 + Math.sin(t * (6 + k * 1.3) + k * 2) * 0.16), up));
      tongues.forEach((m, k) => (m.rotation.z = Math.sin(t * (3 + k * 0.7) + k) * 0.12));
      flash.scale.setScalar(0.7 * up + Math.sin(t * 7) * 0.05);
    }
    smoke = Math.max(0, smoke - d);
    smokes.forEach((s) => {
      s.visible = smoke > 0 && on;
      if (!s.visible) return;
      s.userData.k = (s.userData.k + d * 0.6) % 1;
      const k = s.userData.k as number;
      s.position.set(blaze.position.x + Math.sin(k * 7 + t) * 0.03, blaze.position.y + 0.04 + k * 0.4, blaze.position.z);
      s.scale.setScalar(0.06 + k * 0.16);
      s.material.opacity = Math.min(1, smoke) * 0.55 * (1 - k);
    });
  };
  return { tick, burning: () => burn >= 0 };
}
