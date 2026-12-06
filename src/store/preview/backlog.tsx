/**
 * Dev-only interactive look at the Backlog.
 * /backlog-preview.html?fixture=demo&seed=7
 * Controls: WASD / Arrows to walk (Shift = sprint), mouse drag or Q/E to look,
 * click Bob or the reception bell to check in and buzz open the Archives door,
 * C to toggle noclip (fly through walls/doors).
 */
import * as THREE from 'three';
import '@/index.css';
import { buildInventory } from '../data/inventory';
import { HI_RES_LAYER, PixelRenderer } from '../engine/pixelRenderer';
import { BACKLOG_BOB, BACKLOG_ENTRY, buildBacklog } from '../scene/backlog';
import { BOB_MODEL_URL, createClerk } from '../scene/clerkRig';

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 7;
const fixture = params.get('fixture') ?? 'demo';

async function main() {
  let r = await fetch(`/fixtures.local/${fixture}-library.json`);
  if (!r.ok && fixture !== 'demo') r = await fetch('/fixtures.local/demo-library.json');
  const rows = r.ok ? await r.json() : [];
  const inventory = buildInventory(rows);

  const root = document.getElementById('root')!;
  root.style.cssText = 'position:fixed;inset:0;background:#000;user-select:none';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'width:100%;height:100%;display:block;cursor:grab';
  root.appendChild(canvas);

  const renderer = new PixelRenderer(canvas);
  const stage = buildBacklog({ inventory, seed, controlled: true });
  stage.scene.traverse((o) => {
    if ((o as THREE.Light).isLight) o.layers.enable(HI_RES_LAYER);
  });

  // Spawn Bob behind the reception window so you can check in with him directly in preview
  const bob = createClerk(undefined, { url: BOB_MODEL_URL, idle: 'neutral-idle', standIn: false });
  bob.holder.position.set(BACKLOG_BOB[0], 0, BACKLOG_BOB[1]);
  bob.holder.rotation.y = 0;
  stage.scene.add(bob.holder);

  // Camera state
  const EYE = 1.52;
  const R = 0.28;
  const pos = new THREE.Vector3(BACKLOG_ENTRY[0], EYE, BACKLOG_ENTRY[1]);
  let yaw = 0;
  let pitch = -0.04;
  let noclip = false;
  let fixedCam = false;

  // Optional static camera override (?cam=x,y,z,lx,ly,lz)
  const camParam = params.get('cam');
  if (camParam) {
    const nums = camParam.split(',').map(Number);
    if (nums.length === 6 && nums.every((n) => !Number.isNaN(n))) {
      fixedCam = true;
      pos.set(nums[0], nums[1], nums[2]);
      stage.camera.position.copy(pos);
      stage.camera.lookAt(nums[3], nums[4], nums[5]);
      stage.focus(nums[2], nums[0]);
    }
  }

  // Keyboard & mouse-drag look controls
  const keys = new Set<string>();
  const hud = document.createElement('div');
  hud.style.cssText = 'position:fixed;left:12px;top:10px;font:18px VT323,monospace;color:#fff;background:#000a;padding:4px 10px;pointer-events:none;line-height:1.3';
  const toast = document.createElement('div');
  toast.style.cssText =
    'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);font:20px VT323,monospace;color:#fffdf5;background:#14151ce6;border:1px solid #d9a73e;padding:8px 16px;pointer-events:none;opacity:0;transition:opacity 0.2s;text-align:center;max-width:520px';
  root.appendChild(hud);
  root.appendChild(toast);

  let toastTimer = 0;
  const showToast = (msg: string) => {
    toast.textContent = msg;
    toast.style.opacity = '1';
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toast.style.opacity = '0';
    }, 3200);
  };

  const refreshHud = () => {
    const mode = noclip ? ' · NOCLIP' : '';
    const check = stage.isCheckedIn() ? ' · CHECKED IN' : ' · CHECK IN WITH BOB';
    hud.textContent = `THE BACKLOG · ${stage.years.join(' > ')}${check}${mode}  |  WASD/Arrows: move · Drag or Q/E: look · Click: interact · C: noclip`;
  };
  refreshHud();

  window.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
    if (k === 'c' && !e.repeat) {
      noclip = !noclip;
      refreshHud();
      showToast(noclip ? 'Noclip ON (fly through walls/doors)' : 'Noclip OFF (collisions active)');
      return;
    }
    keys.add(k);
  });
  window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  window.addEventListener('blur', () => keys.clear());

  let dragging = false;
  let moved = 0;
  let lastX = 0;
  let lastY = 0;
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();

  canvas.addEventListener('pointerdown', (e) => {
    dragging = true;
    moved = 0;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.style.cursor = 'grabbing';
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    moved += Math.hypot(dx, dy);
    fixedCam = false;
    yaw += dx * 0.0045;
    pitch = Math.max(-0.85, Math.min(0.85, pitch - dy * 0.0035));
  });
  const endDrag = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    canvas.style.cursor = 'grab';
    if (moved < 6) {
      const rect = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
      raycaster.setFromCamera(ndc, stage.camera);
      const toyObjs = stage.toys.map((t) => t.obj);
      const hits = raycaster.intersectObjects([bob.holder, ...toyObjs], true);
      if (hits.length) {
        let o: THREE.Object3D | null = hits[0].object;
        while (o && o !== bob.holder && !toyObjs.includes(o)) o = o.parent;
        if (o === bob.holder) {
          if (!stage.isCheckedIn()) {
            stage.checkIn();
            bob.react('acknowledge');
            refreshHud();
            showToast('Bob: "Name? Doesn\'t matter. Door\'s buzzed open — don\'t feed the inchworm."');
          } else {
            bob.react('nod-sarcastic');
            showToast('Bob: "Archives door\'s open on your left."');
          }
        } else if (o) {
          const toy = stage.toys.find((t) => t.obj === o);
          if (toy) {
            toy.act?.();
            refreshHud();
            if (toy.hit.kind === 'note') showToast(toy.hit.lines.join(' — '));
            else if (toy.hit.kind === 'fortune') showToast('Madame Poussière: "Your backlog awaits..."');
          }
        }
      }
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  // Hook walking, portals, focus & Bob animation into stage.update
  const origUpdate = stage.update.bind(stage);
  const fwd = new THREE.Vector3();
  const right = new THREE.Vector3();
  stage.update = (dt: number, t: number) => {
    origUpdate(dt, t);
    bob.update(dt, t);
    if (fixedCam) return;

    // Q/E keyboard turning
    if (keys.has('q')) yaw -= 1.8 * dt;
    if (keys.has('e')) yaw += 1.8 * dt;

    fwd.set(Math.sin(yaw), 0, -Math.cos(yaw));
    right.set(-fwd.z, 0, fwd.x);
    let f = 0;
    let s = 0;
    if (keys.has('w') || keys.has('arrowup')) f += 1;
    if (keys.has('s') || keys.has('arrowdown')) f -= 1;
    if (keys.has('d') || keys.has('arrowright')) s += 1;
    if (keys.has('a') || keys.has('arrowleft')) s -= 1;

    if (f !== 0 || s !== 0) {
      const len = Math.hypot(f, s);
      const sp = (keys.has('shift') ? 5.0 : 2.6) * dt;
      const dx = ((fwd.x * f + right.x * s) / len) * sp;
      const dz = ((fwd.z * f + right.z * s) / len) * sp;
      if (noclip) {
        pos.x += dx;
        pos.z += dz;
      } else {
        const stuck = stage.blocked(pos.x, pos.z, R);
        if (stuck || !stage.blocked(pos.x + dx, pos.z, R)) pos.x += dx;
        if (stuck || !stage.blocked(pos.x, pos.z + dz, R)) pos.z += dz;
      }
      const yawDelta = stage.portal(pos);
      if (yawDelta) yaw += yawDelta;
    }

    stage.focus(pos.z, pos.x);
    stage.camera.position.copy(pos);
    stage.camera.lookAt(pos.x + Math.sin(yaw) * Math.cos(pitch), pos.y + Math.sin(pitch), pos.z - Math.cos(yaw) * Math.cos(pitch));
  };

  renderer.setStage(stage);
  renderer.start();
  if (params.get('static') === '1') {
    window.setTimeout(() => renderer.stop(), 2200);
  }
}
main();
