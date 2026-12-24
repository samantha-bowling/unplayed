import * as THREE from 'three';
import { afterAll, describe, expect, it } from 'vitest';
import { quickPointing } from './pointing';

const slow = THREE.Mesh.prototype.raycast;
const slowSkinned = THREE.SkinnedMesh.prototype.raycast;

describe('pointing', () => {
  afterAll(() => {
    THREE.Mesh.prototype.raycast = slow;
    THREE.SkinnedMesh.prototype.raycast = slowSkinned;
  });

  it('finds the same places on a prop as trying every triangle', () => {
    const shapes = [new THREE.TorusKnotGeometry(1, 0.3, 160, 16), new THREE.TorusKnotGeometry(1, 0.3, 160, 16).toNonIndexed()];
    for (const g of shapes) {
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      m.position.set(0.3, 0.1, -4);
      m.rotation.set(0.4, 0.7, 0);
      m.scale.set(1, 1.4, 0.8);
      m.updateMatrixWorld();
      const rc = new THREE.Raycaster();
      let hit = 0;
      for (let i = 0; i < 80; i++) {
        rc.set(new THREE.Vector3(), new THREE.Vector3((i % 10) * 0.08 - 0.36, Math.floor(i / 10) * 0.1 - 0.35, -1).normalize());
        const [a, b]: THREE.Intersection[][] = [[], []];
        THREE.Mesh.prototype.raycast = slow;
        rc.intersectObject(m, false, a);
        quickPointing();
        rc.intersectObject(m, false, b);
        expect(b.map((h) => [h.faceIndex, h.distance])).toEqual(a.map((h) => [h.faceIndex, h.distance]));
        hit += a.length ? 1 : 0;
      }
      expect(hit).toBeGreaterThan(20);
      expect(g.drawRange).toEqual({ start: 0, count: Infinity });
    }
  });

  it('notices when a shape has moved its points', () => {
    quickPointing();
    const g = new THREE.SphereGeometry(1, 40, 30);
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
    const rc = new THREE.Raycaster(new THREE.Vector3(0, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(rc.intersectObject(m).length).toBe(1);
    g.translate(5, 0, 0);
    expect(rc.intersectObject(m).length).toBe(0);
  });

  it('finds a clerk by the bones, and not the air beside them', () => {
    quickPointing();
    const bones = ['Hips', 'Spine', 'Neck', 'Head'].map((name, i) => {
      const b = new THREE.Bone();
      b.name = `mixamorig${name}`;
      b.position.y = i ? 0.25 : 0.95;
      return b;
    });
    bones.slice(1).forEach((b, i) => bones[i].add(b));
    const clerk = new THREE.SkinnedMesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
    clerk.add(bones[0]);
    clerk.bind(new THREE.Skeleton(bones));
    clerk.updateMatrixWorld(true);
    const at = (x: number, y: number) => new THREE.Raycaster(new THREE.Vector3(x, y, 3), new THREE.Vector3(0, 0, -1)).intersectObject(clerk);
    expect(at(0, 1.1)[0].distance).toBeCloseTo(2.81, 1);
    expect(at(0.1, 1.8).length).toBe(1);
    expect(at(0.3, 1.1).length).toBe(0);
  });
});
