import * as THREE from 'three';

/**
 * One WebGL context for the whole store. Scenes ("stages") render into a low-res target that is
 * upscaled with nearest filtering: that's the Pixel 3D look. Swap stages (exterior -> interior)
 * without creating a new context.
 */
export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  update(dt: number, t: number): void;
  dispose(): void;
}

export interface PixelRendererOptions {
  /** Screen pixels per scene pixel, vertically. 3 = Pixel 3D default. */
  divisor?: number;
}

export function webglAvailable(): boolean {
  try {
    const c = document.createElement('canvas');
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

export class PixelRenderer {
  readonly renderer: THREE.WebGLRenderer;
  private target: THREE.WebGLRenderTarget;
  private blitScene = new THREE.Scene();
  private blitCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stage: Stage | null = null;
  private raf = 0;
  private last = 0;
  private ro: ResizeObserver | null = null;
  private divisor: number;
  private onVis = () => {
    // Don't accumulate a huge dt while the tab was hidden.
    this.last = performance.now();
  };

  constructor(private canvas: HTMLCanvasElement, opts: PixelRendererOptions = {}) {
    this.divisor = opts.divisor ?? 3;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(1);
    this.target = new THREE.WebGLRenderTarget(2, 2, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    });
    const blit = new THREE.ShaderMaterial({
      uniforms: { t: { value: this.target.texture }, uScan: { value: 0.14 }, uPeriod: { value: 4 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      // Pixels a character marked (alpha 0, see ps1Material) get CRT scanlines at full screen resolution:
      // SAM's handoff spec, 4 px period at 0.14, on her pixels only.
      fragmentShader: `uniform sampler2D t; uniform float uScan; uniform float uPeriod; varying vec2 vUv;
void main(){
  vec4 c = texture2D(t, vUv);
  vec3 rgb = c.rgb;
  if (c.a < 0.5) rgb *= 1.0 - step(uPeriod * 0.5, mod(floor(gl_FragCoord.y), uPeriod)) * uScan;
  gl_FragColor = vec4(linearToOutputTexel(vec4(rgb, 1.0)).rgb, 1.0);
}`,
      depthTest: false,
      depthWrite: false,
    });
    this.blitScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blit));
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

  start() {
    if (this.raf) return;
    this.last = performance.now();
    const frame = (now: number) => {
      this.raf = requestAnimationFrame(frame);
      if (document.hidden || !this.stage) return;
      const dt = Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.stage.update(dt, now / 1000);
      this.renderer.setRenderTarget(this.target);
      this.renderer.render(this.stage.scene, this.stage.camera);
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.blitScene, this.blitCam);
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
    const th = Math.max(2, Math.round(h / this.divisor));
    this.target.setSize(Math.max(2, Math.round((th * w) / h)), th);
    if (this.stage) {
      this.stage.camera.aspect = w / h;
      this.stage.camera.updateProjectionMatrix();
    }
  }

  dispose() {
    this.stop();
    this.stage?.dispose();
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
      (mat as THREE.ShaderMaterial).uniforms &&
        Object.values((mat as THREE.ShaderMaterial).uniforms).forEach((u) => {
          if (u.value instanceof THREE.Texture) textures.add(u.value);
        });
      mat.dispose();
    });
  });
  textures.forEach((t) => t.dispose());
}
