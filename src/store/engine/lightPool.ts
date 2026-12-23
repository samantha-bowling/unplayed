import * as THREE from 'three';

/**
 * A few real lights standing in for many. Every light in a scene is worked out for every pixel of every lit thing,
 * even one that's off or at the far end of the building, and the Backlog has over thirty. The place's own lights
 * stay as they are for the code that runs them (their strength, color and position), but the renderer doesn't see
 * them: each frame the ones that matter most where you are lend their settings to a fixed set of real ones, and any
 * left over go into one soft fill. The set never changes size, so nothing is recompiled as rooms and their lamps come and go.
 */
export interface LightPool {
  /** Take over the point lights under `root`. `group`: only lit while this is in view (it hangs somewhere else). */
  adopt(root: THREE.Object3D, group?: THREE.Object3D): void;
  /** Once a frame, after the lights' own code has run. */
  update(x: number, y: number, z: number): void;
  /** How many wanted a light last frame (tests, tuning). */
  readonly wanted: number;
}

const shown = (o: THREE.Object3D | null) => {
  for (; o; o = o.parent) if (!o.visible) return false;
  return true;
};

/**
 * How much a light matters from (x, y, z): its strength on what's near it (one hung high is weaker by the time it's
 * down here), less the further you are outside its reach.
 */
export function lightWeight(l: THREE.PointLight, at: THREE.Vector3, x: number, y: number, z: number): number {
  const strength = l.intensity / Math.pow(Math.max(1, Math.abs(at.y - y) * 0.6), l.decay);
  const past = l.distance > 0 ? Math.hypot(at.x - x, at.y - y, at.z - z) - l.distance : 0;
  return past > 0 ? strength / (1 + past) ** 2 : strength;
}

/** How bright a light is at a distance, the way three works it out. */
export function lightAt(l: THREE.PointLight, d: number): number {
  const fade = l.distance > 0 ? Math.pow(Math.max(0, Math.min(1, 1 - Math.pow(d / l.distance, 4))), 2) : 1;
  return (l.intensity * fade) / Math.max(0.01, Math.pow(d, l.decay));
}

export function createLightPool(scene: THREE.Scene, size: number): LightPool {
  const real = Array.from({ length: size }, () => {
    const l = new THREE.PointLight(0xffffff, 0);
    scene.add(l);
    return l;
  });
  const fill = new THREE.AmbientLight(0x000000, 1);
  scene.add(fill);
  const c = new THREE.Color();
  const own: Array<{ l: THREE.PointLight; group?: THREE.Object3D; at: THREE.Vector3; w: number }> = [];
  let wanted = 0;
  const lit: typeof own = [];
  return {
    get wanted() {
      return wanted;
    },
    adopt(root, group) {
      root.traverse((o) => {
        const l = o as THREE.PointLight;
        if (!l.isPointLight || real.includes(l) || own.some((e) => e.l === l)) return;
        l.layers.disableAll();
        own.push({ l, group, at: new THREE.Vector3(), w: 0 });
      });
    },
    update(x, y, z) {
      lit.length = 0;
      for (const e of own) {
        if (e.l.intensity <= 0 || (e.group && !e.group.visible) || !shown(e.l)) continue;
        e.l.getWorldPosition(e.at);
        e.w = lightWeight(e.l, e.at, x, y, z);
        lit.push(e);
      }
      wanted = lit.length;
      if (lit.length > size) lit.sort((a, b) => b.w - a.w);
      real.forEach((r, i) => {
        const e = lit[i];
        if (!e) return void (r.intensity = 0);
        r.position.copy(e.at);
        r.color.copy(e.l.color);
        r.intensity = e.l.intensity;
        r.distance = e.l.distance;
        r.decay = e.l.decay;
      });
      // (about a third of a light from one side reaches a surface, on average, however it's turned)
      fill.color.setRGB(0, 0, 0);
      for (let i = size; i < lit.length; i++) {
        const { l, at } = lit[i];
        fill.color.add(c.copy(l.color).multiplyScalar(0.35 * lightAt(l, Math.hypot(at.x - x, at.y - y, at.z - z))));
      }
    },
  };
}
