import * as THREE from 'three';
import type { RoomKit } from './kit';
import { glossy, joinStill } from './solid';

/** Where the tripod's poles cross, and the triangle hangs from. */
export const APEX = 1.95;

/**
 * The campground's dinner triangle (Sam, 2026-12-23: "it says ring the triangle but there isn't a triangle"; its bars
 * had come out as a loose Z): one steel rod bent round two corners and left open at the third, on a chain from three
 * lashed poles, its striker hanging in the middle. The poles go in `tripod`; returns what swings, its origin the apex.
 */
export function buildCampTriangle(tripod: THREE.Group, L: RoomKit['L'], wood: THREE.Material, striker: THREE.Group): THREE.Group {
  const v = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z);
  const between = (to: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number, mat: THREE.Material) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rb, ra, a.distanceTo(b), 9), mat);
    m.position.copy(a).lerp(b, 0.5);
    m.quaternion.setFromUnitVectors(v(0, 1), b.clone().sub(a).normalize());
    to.add(m);
    return m;
  };
  const poles = new THREE.Group();
  tripod.add(poles);
  // the poles cross at the lashing and stick out a little past it
  [0, 2.1, 4.2].forEach((a) => {
    const foot = v(Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5);
    const cross = v(Math.sin(a) * 0.028, APEX, Math.cos(a) * 0.028);
    between(poles, foot, foot.clone().lerp(cross, 1.13), 0.036, 0.026, wood);
  });
  const rope = L(0xcdb27a, { emissive: 0x2a2414 });
  for (let k = 0; k < 5; k++) {
    const wrap = new THREE.Mesh(new THREE.TorusGeometry(0.064 + (k % 2) * 0.004, 0.011, 5, 14), rope);
    wrap.position.y = APEX - 0.045 + k * 0.02;
    wrap.rotation.set(Math.PI / 2 + (k % 2 ? 0.1 : -0.1), 0, 0);
    poles.add(wrap);
  }
  joinStill(poles);

  // everything from here hangs from the apex and swings about it
  const swing = new THREE.Group();
  const steel = glossy(0xc9d0d6, { spec: 0xffffff, shine: 70, glow: 0.22 });
  const iron = L(0x5a5f66, { emissive: 0x14161a });
  const LINKS = 6;
  const PITCH = 0.052;
  for (let k = 0; k < LINKS; k++) {
    const link = new THREE.Mesh(new THREE.TorusGeometry(0.02, 0.006, 6, 12), iron);
    link.scale.y = 1.55;
    link.position.y = -0.05 - k * PITCH;
    link.rotation.y = k % 2 ? Math.PI / 2 : 0;
    swing.add(link);
  }
  // the rod: from its open corner along the bottom, up the far side, over the top, and back down
  const TOP = -0.05 - LINKS * PITCH + 0.012;
  const SIDE = 0.52;
  const H = (SIDE * Math.sqrt(3)) / 2;
  const top = v(0, TOP);
  const left = v(-SIDE / 2, TOP - H);
  const right = v(SIDE / 2, TOP - H);
  const R = 0.055;
  const along = (a: THREE.Vector3, b: THREE.Vector3, d: number) => a.clone().add(b.clone().sub(a).setLength(d));
  const path = new THREE.CurvePath<THREE.Vector3>();
  const start = along(right, left, 0.035);
  const end = along(right, top, 0.075);
  path.add(new THREE.LineCurve3(start, along(left, right, R)));
  path.add(new THREE.QuadraticBezierCurve3(along(left, right, R), left, along(left, top, R)));
  path.add(new THREE.LineCurve3(along(left, top, R), along(top, left, R)));
  path.add(new THREE.QuadraticBezierCurve3(along(top, left, R), top, along(top, right, R)));
  path.add(new THREE.LineCurve3(along(top, right, R), end));
  swing.add(new THREE.Mesh(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, 90, 0.0145, 8), steel));
  [start, end].forEach((p) => {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.0145, 8, 6), steel);
    cap.position.copy(p);
    swing.add(cap);
  });
  joinStill(swing);
  // the striker, on a cord from the top corner: it rings against both sides
  striker.position.set(0, TOP - R * 0.45, 0);
  swing.add(striker);
  between(striker, v(0, 0), v(0, -0.13), 0.005, 0.005, rope);
  between(striker, v(0, -0.12), v(0, -0.38), 0.013, 0.013, steel);
  between(striker, v(0, -0.3), v(0, -0.38), 0.019, 0.019, wood);
  return swing;
}
