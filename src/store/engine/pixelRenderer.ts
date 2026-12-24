import * as THREE from 'three';
import { quickPointing } from './pointing';

quickPointing();

/**
 * One WebGL context for the whole store. Scenes ("stages") render into a low-res target that is
 * upscaled with nearest filtering: that's the Pixel 3D look. Swap stages (exterior -> interior)
 * without creating a new context.
 *
 * Objects on HI_RES_LAYER (SAM's full model) skip the low-res pass and are drawn afterwards at full
 * screen resolution, hidden where the low-res scene is in front of them (see hiResUniforms).
 */
export const HI_RES_LAYER = 1;

/** Shared by full-resolution materials: the low-res scene's depth, and the screen size to sample it. */
export const hiResUniforms = {
  uSceneDepth: { value: null as THREE.Texture | null },
  uScreen: { value: new THREE.Vector2(1, 1) },
};

/** Put an object (and its children) on the full-resolution layer only. */
export function setHiResLayer(root: THREE.Object3D) {
  root.traverse((o) => o.layers.set(HI_RES_LAYER));
}

const plainUpdate = THREE.Object3D.prototype.updateMatrixWorld;
/**
 * Place everything that's in view: three's own scene.updateMatrixWorld(), minus the branches that are hidden. The
 * Backlog holds some 13,000 objects and hides most of them, and placing those was three quarters of a frame.
 * A hidden thing is placed again on the frame it's shown. Code that needs one's place while it's hidden asks for it
 * (getWorldPosition, worldToLocal and updateWorldMatrix all work it out on the spot).
 */
export function placeVisible(o: THREE.Object3D, moved = false) {
  if (o.updateMatrixWorld !== plainUpdate) return o.updateMatrixWorld(moved); // a skinned mesh or a camera has more to do
  if (o.matrixAutoUpdate) o.updateMatrix();
  if (o.matrixWorldNeedsUpdate || moved) {
    if (o.matrixWorldAutoUpdate) {
      if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix);
      else o.matrixWorld.copy(o.matrix);
    }
    o.matrixWorldNeedsUpdate = false;
    moved = true;
  }
  const { children } = o;
  for (let i = 0; i < children.length; i++) {
    if (children[i].visible) placeVisible(children[i], moved);
    else if (moved) children[i].matrixWorldNeedsUpdate = true;
  }
}

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(dt: number, t: number): void;
  dispose(): void;
}

export interface PixelRendererOptions {
  /** Rows of the low-res image, roughly: the pixel size is the whole number closest to this. */
  rows?: number;
}

/** Default chunkiness: rows of the low-res image (it used to be a third of the window, ~250 on a laptop). */
export const PIXEL_ROWS = 380;
let defaultRows = PIXEL_ROWS;
/** Override the default (the dev preview's ?rows=, for tuning by eye). */
export function setPixelRows(rows: number) {
  defaultRows = rows;
}

let glitchFrom = 0;
let glitchUntil = 0;
/** A quick VHS tracking glitch over the whole picture (the Backlog's fold doors: changing channels). */
export function vhsGlitch(ms = 450) {
  glitchFrom = performance.now();
  glitchUntil = glitchFrom + ms;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

/** How many things' shaders prepare() asks for in one step. */
const COMPILE_AT_ONCE = 6;

export class PixelRenderer {
  readonly renderer: THREE.WebGLRenderer;
  private target: THREE.WebGLRenderTarget;
  private blitScene = new THREE.Scene();
  private blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private blit: THREE.ShaderMaterial | null = null;
  private stage: Stage | null = null;
  private raf = 0;
  private sender: { scene: THREE.Scene; mesh: THREE.Mesh; blank: THREE.BufferGeometry; target: THREE.WebGLRenderTarget } | null = null;
  private last = 0;
  private ro: ResizeObserver | null = null;
  /** The canvas's shape, for whichever camera is drawing (a stage can swap cameras: sales floor, back of house). */
  private aspect = 1;
  private rows: number;
  private onVis = () => {
    // Don't accumulate a huge dt while the tab was hidden.
    this.last = performance.now();
  };

  constructor(private canvas: HTMLCanvasElement, opts: PixelRendererOptions = {}) {
    this.rows = opts.rows ?? defaultRows;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    // render at the screen's real resolution, so the final upscale is a whole number of device pixels
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthTexture: new THREE.DepthTexture(2, 2),
    });
    hiResUniforms.uSceneDepth.value = this.target.depthTexture;
    const blit = new THREE.ShaderMaterial({
      uniforms: { t: { value: this.target.texture }, g: { value: 0 }, tm: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader:
        // g > 0: a VHS tracking glitch (rows shove sideways, color splits, static and scanlines)
        'uniform sampler2D t; uniform float g; uniform float tm; varying vec2 vUv;' +
        'float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }' +
        'void main(){ vec2 uv = vUv; vec3 c;' +
        ' if (g > 0.0) { float row = floor(uv.y * 90.0); uv.x += (h(vec2(row, floor(tm * 30.0))) - 0.5) * 0.09 * g;' +
        '  c = vec3(texture2D(t, uv + vec2(0.006 * g, 0.0)).r, texture2D(t, uv).g, texture2D(t, uv - vec2(0.006 * g, 0.0)).b);' +
        '  c = mix(c, vec3(h(floor(vUv * vec2(160.0, 120.0)) + tm)), 0.45 * g); c *= 1.0 - 0.3 * g * step(0.5, fract(vUv.y * 120.0)); }' +
        ' else c = texture2D(t, uv).rgb;' +
        ' gl_FragColor = vec4(linearToOutputTexel(vec4(c, 1.0)).rgb, 1.0); }',
      depthTest: false,
      depthWrite: false,
    });
    this.blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blit));
    this.blit = blit;
    this.resize();
    if (typeof ResizeObserver !== 'undefined') {
      this.ro = new ResizeObserver(() => this.resize());
      this.ro.observe(canvas);
    }
    document.addEventListener('visibilitychange', this.onVis);
  }

  setStage(stage: Stage | null) {
    if (this.stage && this.stage !== stage) this.stage.dispose();
    this.stage = stage;
    this.resize();
  }

  /**
   * Get a scene ready to draw: shaders compiled, textures uploaded. A shader is made for the target it draws into, so
   * the low-res scene's are compiled for the low-res target and the full-resolution layer's for the screen; the wrong
   * one would only be compiled again on the first frame.
   */
  warm(scene: THREE.Scene, camera: THREE.Camera) {
    this.renderer.setRenderTarget(this.target);
    this.renderer.compile(scene, camera);
    this.renderer.setRenderTarget(null);
    const hiRes: THREE.Object3D[] = [];
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m && o.layers.isEnabled(HI_RES_LAYER)) hiRes.push(o);
      (Array.isArray(m) ? m : m ? [m] : []).forEach((mat) => {
        for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) this.renderer.initTexture(v as THREE.Texture);
      });
    });
    hiRes.forEach((o) => this.renderer.compile(o, camera, scene));
  }

  /**
   * warm() for a few things at a time, spread over as many frames as it takes: each step is a few shaders, one texture
   * or about a megabyte of shapes. For what's built or arrives while you're walking about; it can all be hidden still.
   */
  *prepare(roots: THREE.Object3D[], scene: THREE.Scene, camera: THREE.Camera): Generator<void> {
    const textures = new Set<THREE.Texture>();
    const shapes = new Set<THREE.BufferGeometry>();
    // where each copy of a many-at-once thing stands: megabytes, for the library's books
    const crowds = new Set<THREE.InstancedMesh>();
    // one thing for each shader it could need: the same material drawn the same way needs making ready only once
    const low = new Map<string, THREE.Object3D>();
    const high = new Map<string, THREE.Object3D>();
    for (const root of roots)
      root.traverse((o) => {
        const mesh = o as THREE.InstancedMesh;
        const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
        if (!mats.length) return;
        if (mesh.geometry?.attributes.position && !Object.keys(mesh.geometry.morphAttributes).length) shapes.add(mesh.geometry);
        if (mesh.isInstancedMesh) crowds.add(mesh);
        const kind = [o.type, mesh.isInstancedMesh, !!mesh.instanceColor, !!mesh.geometry?.morphAttributes.position, mats.map((m) => m.uuid)].join();
        low.set(kind, o);
        if (o.layers.isEnabled(HI_RES_LAYER)) high.set(kind, o);
        mats.forEach((mat) => {
          for (const v of Object.values(mat)) if ((v as THREE.Texture)?.isTexture) textures.add(v as THREE.Texture);
        });
      });
    for (const [things, target] of [[[...low.values()], this.target], [[...high.values()], null]] as const)
      for (let i = 0; i < things.length; i += COMPILE_AT_ONCE) {
        const few = new THREE.Object3D();
        few.traverse = (visit) => things.slice(i, i + COMPILE_AT_ONCE).forEach(visit);
        this.renderer.setRenderTarget(target);
        this.renderer.compile(few, camera, scene);
        this.renderer.setRenderTarget(null);
        yield;
      }
    for (const t of textures) {
      this.renderer.initTexture(t);
      yield;
    }
    let bytes = 0;
    for (const g of shapes) {
      this.sendShape(g);
      for (const at of Object.values(g.attributes)) bytes += at.array?.byteLength ?? 0;
      if (bytes < 1e6) continue;
      bytes = 0;
      yield;
    }
    for (const c of crowds) {
      this.sendCrowd(c);
      bytes += c.instanceMatrix.array.byteLength + (c.instanceColor?.array.byteLength ?? 0);
      if (bytes < 1e6) continue;
      bytes = 0;
      yield;
    }
    // and what each shader asks for, which three.js looks up the first time it draws with one: a wait for each, all at
    // once as a door opens. Only the ones the card has finished with (the rest would stop everything until it had)
    for (const p of [...(this.renderer.info.programs ?? [])] as unknown as Array<{ isReady(): boolean; getUniforms(): unknown; getAttributes(): unknown }>) {
      for (let wait = 0; wait < 60 && !p.isReady(); wait++) yield;
      if (!p.isReady()) continue;
      const t = performance.now();
      p.getUniforms();
      p.getAttributes();
      if (performance.now() - t > 1) yield;
    }
  }

  /** Sends a shape to the graphics card. three.js only does that as it draws, so it's drawn once, too small to see. */
  private sendShape(g: THREE.BufferGeometry) {
    const { mesh, blank } = this.readySender();
    mesh.geometry = g;
    this.send(mesh);
    mesh.geometry = blank; // (don't hold on to it)
  }

  /** The same for where every copy of a many-at-once thing stands, and its colors. */
  private sendCrowd(c: THREE.InstancedMesh) {
    const { mesh, blank } = this.readySender();
    const probe = new THREE.InstancedMesh(blank, mesh.material, 0);
    probe.instanceMatrix = c.instanceMatrix;
    probe.instanceColor = c.instanceColor;
    probe.frustumCulled = false;
    this.send(probe);
  }

  private readySender() {
    if (!this.sender) {
      const scene = new THREE.Scene();
      const mesh = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial());
      mesh.frustumCulled = false;
      mesh.scale.setScalar(0);
      this.sender = { scene, mesh, blank: mesh.geometry, target: new THREE.WebGLRenderTarget(1, 1) };
    }
    return this.sender;
  }

  private send(o: THREE.Object3D) {
    const { scene, target } = this.readySender();
    scene.add(o);
    this.renderer.setRenderTarget(target);
    this.renderer.render(scene, this.blitCam);
    this.renderer.setRenderTarget(null);
    o.removeFromParent();
  }

  start() {
    if (this.raf) return;
    this.last = performance.now();
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame);
      if (document.hidden || !this.stage) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.stage.update(dt, now / 1000);
      if (this.blit) {
        const left = glitchUntil - now;
        this.blit.uniforms.g.value = left > 0 ? Math.min(1, left / Math.max(1, glitchUntil - glitchFrom) + 0.25) : 0;
        this.blit.uniforms.tm.value = now / 1000;
      }
      const { scene, camera } = this.stage;
      // a stage that swapped cameras since the last resize (walking back out of the back of house after the
      // window changed size) would draw stretched: every camera gets the canvas's shape before it draws
      if (camera.aspect !== this.aspect) {
        camera.aspect = this.aspect;
        camera.updateProjectionMatrix();
      }
      // placed once here, for both passes below (each would place the whole scene again)
      placeVisible(scene);
      scene.matrixWorldAutoUpdate = false;
      camera.layers.set(0);
      this.renderer.setRenderTarget(this.target);
      this.renderer.render(scene, camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.blitScene, this.blitCam);
      // full-resolution pass: only HI_RES_LAYER objects, over the upscaled image
      // (a color background would force a clear and wipe the upscaled image, so lift it for this pass)
      const bg = scene.background;
      scene.background = null;
      camera.layers.set(HI_RES_LAYER);
      this.renderer.autoClear = false;
      this.renderer.clearDepth();
      this.renderer.render(scene, camera);
      this.renderer.autoClear = true;
      scene.matrixWorldAutoUpdate = true;
      camera.layers.set(0);
      scene.background = bg;
    };
    this.raf = requestAnimationFrame(frame);
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  resize() {
    const w = Math.max(2, this.canvas.clientWidth);
    const h = Math.max(2, this.canvas.clientHeight);
    this.renderer.setSize(w, h, false);
    const buf = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    hiResUniforms.uScreen.value.copy(buf);
    // a whole-number pixel size near the target row count: every pixel is the same size, and the
    // look holds from a laptop to a 4K screen instead of always being a third of the window
    const px = Math.max(1, Math.round(buf.y / this.rows));
    this.target.setSize(Math.max(2, Math.round(buf.x / px)), Math.max(2, Math.round(buf.y / px)));
    this.aspect = w / h;
    if (this.stage) {
      this.stage.camera.aspect = w / h;
      this.stage.camera.updateProjectionMatrix();
    }
  }

  dispose() {
    this.stop();
    this.stage?.dispose();
    this.sender?.target.dispose();
    this.stage = null;
    this.ro?.disconnect();
    document.removeEventListener('visibilitychange', this.onVis);
    this.target.dispose();
    this.blitScene.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
    this.renderer.dispose();
  }
}

/** Free every geometry, material and texture under a scene. */
export function disposeScene(scene: THREE.Object3D) {
  const textures = new Set<THREE.Texture>();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mats = m.material ? (Array.isArray(m.material) ? m.material : [m.material]) : [];
    mats.forEach((mat) => {
      Object.values(mat).forEach((v) => {
        if (v instanceof THREE.Texture) textures.add(v);
      });
      const uniforms = (mat as THREE.ShaderMaterial).uniforms;
      if (uniforms)
        Object.values(uniforms).forEach((u) => {
          if (u.value instanceof THREE.Texture) textures.add(u.value);
        });
      mat.dispose();
    });
  });
  textures.forEach((t) => t.dispose());
}
