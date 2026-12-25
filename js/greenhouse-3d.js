// Інтерактивний 3D-красавець із кістками (Three.js + GLTFLoader, Zero-CDN).
// Реально повертає голову/стебло за курсором, відкриває щелепи на наведенні й виконує ХРУМ + жування.
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';

const MODEL_URLS = {
  life: './assets/greenhouse/life-1-3d.glb?v=3'
};

const st = {
  entries: new Map(), // plantId -> { host, viewport, renderer, scene, camera, bones, baseRot, ... }
  rafId: 0,
  lastTs: 0,
  loader: null
};

function getLoader() {
  if (!st.loader) st.loader = new GLTFLoader();
  return st.loader;
}

function resizeEntry(entry) {
  const rect = entry.host.getBoundingClientRect();
  const w = Math.max(120, Math.round(rect.width));
  const h = Math.max(120, Math.round(rect.height));
  if (entry.w === w && entry.h === h) return;
  entry.w = w;
  entry.h = h;
  entry.renderer.setSize(w, h, false);
  entry.camera.aspect = w / h;
  entry.camera.updateProjectionMatrix();
}

function setBoneOffset(entry, name, rx = 0, ry = 0, rz = 0) {
  const b = entry.bones[name];
  const base = entry.baseRot[name];
  if (!b || !base) return;
  b.rotation.set(base.x + rx, base.y + ry, base.z + rz);
}

function updatePlantBones(entry, t, dt) {
  // Плавна інерція погляду за курсором та голодного відкриття пащі
  const follow = Math.min(1, dt * 7.5);
  entry.lookX += (entry.targetX - entry.lookX) * follow;
  entry.lookY += (entry.targetY - entry.lookY) * follow;
  const wantHoverOpen = entry.hover ? 0.24 : 0.0;
  entry.hoverOpen += (wantHoverOpen - entry.hoverOpen) * Math.min(1, dt * 6);

  // Розрахунок фази годівлі / жування / поливу
  let feedJaw = 0;
  let feedPitch = 0;
  let feedBob = 0;
  let leafBoost = 0;

  if (entry.feedStart > 0) {
    const elapsed = (performance.now() - entry.feedStart) / 1000;
    if (elapsed > 1.75) {
      entry.feedStart = 0;
    } else if (entry.feedCaliber === 'water') {
      // Полив: підіймає голову вгору «пити» і радісно трусить листками
      const env = Math.sin(Math.min(1, elapsed / 1.4) * Math.PI);
      feedPitch = -0.26 * env;
      feedJaw = 0.22 * env;
      leafBoost = Math.sin(elapsed * 22) * 0.14 * env;
    } else if (elapsed < 0.25) {
      // 0..250ms: здобич летить — широко розкриває пащу і тягнеться вперед
      const p = elapsed / 0.25;
      feedJaw = 0.58 * p;
      feedPitch = 0.16 * p;
    } else if (elapsed < 0.42) {
      // 250..420ms: різкий ХРУМ!
      const p = (elapsed - 0.25) / 0.17;
      feedJaw = 0.58 * (1 - p) - 0.14 * p;
      feedPitch = 0.16 - 0.22 * Math.sin(p * Math.PI);
      feedBob = -0.10 * Math.sin(p * Math.PI);
    } else {
      // 420..1750ms: ритмічне жування + задоволене похитування
      const chewT = (elapsed - 0.42) / 1.33;
      const damp = Math.max(0, 1 - chewT);
      feedJaw = (Math.sin(chewT * Math.PI * 6) * 0.18 + 0.04) * damp;
      feedPitch = Math.sin(chewT * Math.PI * 3) * 0.08 * damp;
      leafBoost = Math.sin(chewT * Math.PI * 6) * 0.10 * damp;
    }
  }

  // Живе дихання
  const breathe = Math.sin(t * 2.1);
  const sway = Math.sin(t * 1.25);

  // Стебло гнеться за курсором і дихає
  setBoneOffset(entry, 'Stem1',
    breathe * 0.035 + entry.lookY * 0.14 + feedBob,
    0,
    sway * 0.045 - entry.lookX * 0.18
  );
  setBoneOffset(entry, 'Stem2',
    breathe * 0.045 + entry.lookY * 0.18 + feedPitch * 0.4,
    0,
    -sway * 0.035 - entry.lookX * 0.22
  );

  // Голова дивиться прямо на курсор
  setBoneOffset(entry, 'Head',
    entry.lookY * 0.22 + feedPitch * 0.6,
    entry.lookX * 0.32,
    -entry.lookX * 0.10
  );

  // Щелепи: базове відкриття + дихання + голод при наведенні + ХРУМ/жування
  // (Після glTF Y-up експорту додатній X відкриває верхню щелепу вгору, від'ємний X — нижню вниз)
  const baseOpen = 0.48 + breathe * 0.05 + entry.hoverOpen + feedJaw;
  const openClamped = Math.max(-0.08, Math.min(0.95, baseOpen));
  setBoneOffset(entry, 'JawUpper', openClamped * 0.58, 0, 0);
  setBoneOffset(entry, 'JawLower', -openClamped * 0.52, 0, 0);

  // Бокові листки пружно тремтять
  setBoneOffset(entry, 'LeafL', 0, 0, Math.sin(t * 2.6) * 0.06 + leafBoost);
  setBoneOffset(entry, 'LeafR', 0, 0, -Math.sin(t * 2.6 + 0.8) * 0.06 - leafBoost);
}

function tick(ts) {
  if (document.hidden || !st.entries.size) {
    st.rafId = 0;
    return;
  }
  const dt = Math.min(0.05, Math.max(0.008, (ts - (st.lastTs || ts)) / 1000));
  st.lastTs = ts;
  const t = ts * 0.001;

  for (const [id, entry] of st.entries.entries()) {
    if (!entry.host.isConnected) {
      disposeEntry(id, entry);
      continue;
    }
    resizeEntry(entry);
    if (entry.ready) {
      updatePlantBones(entry, t, dt);
      entry.renderer.render(entry.scene, entry.camera);
    }
  }

  st.rafId = st.entries.size ? requestAnimationFrame(tick) : 0;
}

function disposeEntry(id, entry) {
  try {
    entry.renderer.dispose();
    entry.canvas?.remove();
  } catch (_) {}
  st.entries.delete(id);
}

export function mountGreenhouse3D(viewportEl, plantId) {
  const url = MODEL_URLS[plantId];
  if (!url || !viewportEl) return;
  const host = viewportEl.querySelector('.gh-3d-host');
  if (!host) return;

  const existing = st.entries.get(plantId);
  if (existing && existing.host === host) return;
  if (existing) disposeEntry(plantId, existing);

  try {
    const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'default' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.04;
    renderer.domElement.className = 'gh-3d-canvas';
    host.replaceChildren(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(35, 1, 0.1, 30);
    camera.position.set(0.86, 1.16, 2.98);
    camera.lookAt(-0.02, 0.82, 0);

    // Студійне 3-точкове освітлення під тон мініатюр Оранжереї
    scene.add(new THREE.HemisphereLight(0xcbe8ff, 0x101610, 0.78));
    const key = new THREE.DirectionalLight(0xfff1d6, 2.45);
    key.position.set(2.2, 3.6, 3.0);
    scene.add(key);
    const fill = new THREE.DirectionalLight(0x7dd3fc, 0.72);
    fill.position.set(-2.6, 1.5, 2.0);
    scene.add(fill);
    const rim = new THREE.DirectionalLight(0x34d399, 1.25);
    rim.position.set(-1.3, 2.2, -2.6);
    scene.add(rim);

    const entry = {
      host, viewport: viewportEl, renderer, canvas: renderer.domElement,
      scene, camera, w: 0, h: 0, ready: false,
      bones: {}, baseRot: {},
      targetX: 0, targetY: 0, lookX: 0, lookY: 0,
      hover: false, hoverOpen: 0,
      feedStart: 0, feedCaliber: 'goblin'
    };
    resizeEntry(entry);

    viewportEl.addEventListener('pointerenter', () => { entry.hover = true; });
    viewportEl.addEventListener('pointermove', (e) => {
      const r = viewportEl.getBoundingClientRect();
      entry.targetX = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      entry.targetY = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    });
    viewportEl.addEventListener('pointerleave', () => {
      entry.hover = false;
      entry.targetX = 0;
      entry.targetY = 0;
    });

    st.entries.set(plantId, entry);

    getLoader().load(url, (gltf) => {
      if (st.entries.get(plantId) !== entry || !host.isConnected) return;
      const model = gltf.scene;
      model.traverse((node) => {
        if (node.isBone) {
          entry.bones[node.name] = node;
          entry.baseRot[node.name] = node.rotation.clone();
        }
      });
      scene.add(model);
      entry.ready = true;
      viewportEl.classList.add('is-3d-ready');
      if (!st.rafId && !document.hidden) {
        st.lastTs = performance.now();
        st.rafId = requestAnimationFrame(tick);
      }
    }, undefined, (err) => {
      console.warn('Greenhouse 3D load failed, falling back to 2D:', err);
    });
  } catch (err) {
    console.warn('Greenhouse 3D init skipped:', err);
  }
}

export function triggerGreenhouse3DFeed(plantId, caliber = 'goblin') {
  const entry = st.entries.get(plantId);
  if (!entry || !entry.ready) return;
  entry.feedStart = performance.now();
  entry.feedCaliber = caliber;
}

export function unmountGreenhouse3D() {
  if (st.rafId) {
    cancelAnimationFrame(st.rafId);
    st.rafId = 0;
  }
  for (const [id, entry] of Array.from(st.entries.entries())) {
    disposeEntry(id, entry);
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && st.entries.size && !st.rafId) {
    st.lastTs = performance.now();
    st.rafId = requestAnimationFrame(tick);
  }
});
