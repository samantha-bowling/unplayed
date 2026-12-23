import * as THREE from 'three';

/**
 * Where the sunbeams from the ocean dome land on the Rotunda's floor: light through water. Each pool is a bright web of
 * ripples that slides about and fades out well before its edge, so there's no rim to see. One draw for all of them.
 */
export interface SunPool {
  x: number;
  z: number;
  color: THREE.ColorRepresentation;
  phase: number;
}

const R = 2.3;

export function sunPools(pools: SunPool[], still: boolean) {
  const geo = new THREE.PlaneGeometry(R * 2, R * 2).rotateX(-Math.PI / 2);
  geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(new Float32Array(pools.map((p) => p.phase)), 1));
  const uT = { value: 0 };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    // light over a little shade: on pale marble, light alone has nowhere brighter to go
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { uT },
    vertexShader: /* glsl */ `
      attribute float aPhase;
      varying vec2 vAt;
      varying vec2 vFloor;
      varying vec3 vCol;
      varying float vPhase;
      void main() {
        vAt = position.xz / ${R.toFixed(2)};
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vFloor = w.xz;
        vCol = instanceColor;
        vPhase = aPhase;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uT;
      varying vec2 vAt;
      varying vec2 vFloor;
      varying vec3 vCol;
      varying float vPhase;
      // the bright web on the bottom of a pool: a few waves bent by each other, sharp where they cross
      float web(vec2 p, float t) {
        vec2 i = p;
        float c = 1.0;
        for (int n = 0; n < 4; n++) {
          float s = t * (1.0 - 3.0 / float(n + 2));
          i = p + vec2(cos(s - i.x) + sin(s + i.y), sin(s - i.y) + cos(s + i.x));
          c += 1.0 / length(vec2(p.x / (sin(i.x + s) / 0.005), p.y / (cos(i.y + s) / 0.005)));
        }
        c = 1.17 - pow(c / 4.0, 1.4);
        return clamp(pow(abs(c), 8.0), 0.0, 1.0);
      }
      void main() {
        float r = length(vAt);
        // the pool's own outline sways a little, like the water over it
        r += 0.05 * sin(atan(vAt.y, vAt.x) * 3.0 + uT * 0.5 + vPhase);
        float fall = 1.0 - smoothstep(0.25, 0.95, r);
        if (fall <= 0.0) discard;
        float w = web(mod(vFloor * 2.1 + vPhase * 9.0, 6.2831853) - 250.0, uT * 0.45 + 23.0);
        float breathe = 0.85 + 0.15 * sin(uT * 0.7 + vPhase);
        vec3 water = vCol * vec3(0.55, 0.78, 0.82);
        gl_FragColor = vec4((water * 0.27 + vCol * 0.75 * w) * fall * breathe, 0.36 * fall);
      }`,
  });
  const mesh = new THREE.InstancedMesh(geo, mat, pools.length);
  const m = new THREE.Matrix4();
  pools.forEach((p, i) => {
    mesh.setMatrixAt(i, m.makeTranslation(p.x, 0.02, p.z));
    mesh.setColorAt(i, new THREE.Color(p.color));
  });
  mesh.frustumCulled = false; // one mesh for the whole room
  mesh.raycast = () => undefined;
  return {
    mesh,
    update: (t: number) => {
      if (!still) uT.value = t;
    },
    dispose: () => {
      geo.dispose();
      mat.dispose();
      mesh.dispose();
    },
  };
}
