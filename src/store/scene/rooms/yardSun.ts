import * as THREE from 'three';
import type { RoomKit } from './kit';

/**
 * The sun on the garage sale's yard: real shadows on the ground, of exactly what stands on it and where Sam has put
 * it, without a shadow-casting lamp. The yard is drawn once in silhouette from where the sun is, and that picture is
 * laid on the ground as shade. It's redrawn only when something has arrived or moved.
 */
export function yardSun(kit: Pick<RoomKit, 'room' | 'roomTicks' | 'add'>, ground: THREE.BufferGeometry, look: { from: [number, number, number]; shade: number; strength: number }) {
  const { room, roomTicks, add } = kit;
  /** What was in the room before its yard was built: walls and ceiling, which are sky and throw no shade. */
  const walls = new Set(room.children);
  const skip = new Set<THREE.Object3D>();
  const LAYER = 7;
  const rt = new THREE.WebGLRenderTarget(1400, 1400, { depthBuffer: false });
  const geo = ground.clone();
  const mat = new THREE.MeshBasicMaterial({ color: look.shade, alphaMap: rt.texture, transparent: true, opacity: look.strength, depthWrite: false, fog: false });
  const shade = add(geo, mat, 0, 0.0115, 0);
  shade.renderOrder = 1;
  const white = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, fog: false });
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
  cam.layers.set(LAYER);
  let stale = true;
  let seen = '';
  /** Changes when a model arrives or something is moved. */
  const state = () => {
    let n = 0;
    let at = 0;
    room.children.forEach((c) => {
      if (walls.has(c) || skip.has(c)) return;
      c.traverse(() => n++);
      if (c.type === 'Group') at += c.position.x * 3 + c.position.z + c.rotation.y + c.scale.x;
    });
    return `${n} ${at.toFixed(2)}`;
  };
  const aim = () => {
    room.updateWorldMatrix(true, true);
    const dir = new THREE.Vector3(...look.from).normalize();
    const mid = new THREE.Vector3(0, 0, 20);
    cam.position.copy(room.localToWorld(mid.clone().addScaledVector(dir, 40)));
    cam.up.set(0, 1, 0);
    cam.lookAt(room.localToWorld(mid.clone()));
    cam.updateMatrixWorld();
    const p = geo.attributes.position;
    const v = new THREE.Vector3();
    const pts = Array.from({ length: p.count }, (_, i) => room.localToWorld(v.fromBufferAttribute(p, i)).applyMatrix4(cam.matrixWorldInverse).clone());
    const b = new THREE.Box3().setFromPoints(pts);
    [cam.left, cam.right, cam.bottom, cam.top] = [b.min.x, b.max.x, b.min.y, b.max.y];
    cam.updateProjectionMatrix();
    pts.forEach((q, i) => geo.attributes.uv.setXY(i, (q.x - b.min.x) / (b.max.x - b.min.x), (q.y - b.min.y) / (b.max.y - b.min.y)));
    geo.attributes.uv.needsUpdate = true;
  };
  shade.onBeforeRender = (renderer, scene) => {
    if (!stale) return;
    stale = false;
    aim();
    room.children.forEach((c) => {
      if (walls.has(c) || skip.has(c)) return;
      c.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | undefined;
        if (m && !Array.isArray(m) && m.transparent) return;
        o.layers.enable(LAYER);
      });
    });
    const sc = scene as THREE.Scene;
    const was = { rt: renderer.getRenderTarget(), bg: sc.background, over: sc.overrideMaterial, auto: renderer.autoClear, a: renderer.getClearAlpha(), c: renderer.getClearColor(new THREE.Color()) };
    sc.background = null;
    sc.overrideMaterial = white;
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(sc, cam);
    sc.background = was.bg;
    sc.overrideMaterial = was.over;
    renderer.setRenderTarget(was.rt);
    renderer.setClearColor(was.c, was.a);
  };
  let next = 0;
  roomTicks.push({
    room,
    tick: (_d, t) => {
      if (t < next) return;
      next = t + 0.7;
      const s = state();
      if (s !== seen) stale = true;
      seen = s;
    },
  });
  return { shade, skip };
}
