// Повноекранний 100vh WebGL 3D-світ Ковчега (Three.js, Zero-CDN, Orbit-камера з інерцією, Raycaster та Eco-режим)
import * as THREE from '../vendor/three.module.min.js';
import { createArk3DScene } from './ark-3d-ship.js';
import { ATMOSPHERE_MODES } from './ark-world-env.js';

const STORAGE_BG3D_MODE = 'tasks_pwa_bg3d_mode';
const STORAGE_ARK_ATMO = 'tasks_pwa_ark_atmo';
const VALID_BG3D_MODES = ['live', 'dim', 'off'];

const st = {
  canvas: null,
  renderer: null,
  camera: null,
  world: null,
  raycaster: new THREE.Raycaster(),
  projVec: new THREE.Vector3(),
  rafId: 0,
  lastAt: 0,
  mode: 'live',
  themeMode: 'obsidian',
  activeView: 'kovcheg',
  interactive: false,
  hasStorm: false,
  hasActiveIsland: false,
  atmosphere: 'auto',
  selectedStat: 'discipline',
  onSelectStat: null,
  // Smooth damped spherical orbit camera (hero 3/4 starboard-bow angle)
  yaw: 0.92, targetYaw: 0.92,
  pitch: 0.42, targetPitch: 0.42,
  radius: 14.2, targetRadius: 14.2,
  lookAt: new THREE.Vector3(0, 0.95, 0),
  targetLookAt: new THREE.Vector3(0, 0.95, 0),
  autoSpin: true,
  dragging: false,
  moved: false,
  lx: 0, ly: 0,
  pinEls: {},
  envMap: null,
  contextLost: false,
  pointers: new Map(),
  pinchDist: 0
};

function buildProceduralEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x162238);
  const tmpGeos = [];
  const tmpMats = [];
  const addLightPanel = (color, intensity, pos, scale, rot = [0, 0, 0]) => {
    const g = new THREE.PlaneGeometry(scale[0], scale[1]);
    const c = new THREE.Color(color).multiplyScalar(intensity);
    const m = new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.set(...pos);
    mesh.rotation.set(...rot);
    mesh.lookAt(0, 0, 0);
    envScene.add(mesh);
    tmpGeos.push(g);
    tmpMats.push(m);
  };
  // Warm sky-sun key, cool sky zenith, teal aether rim, and warm deck bounce
  addLightPanel(0xffdfa8, 3.6, [8, 9, 6], [10, 10]);
  addLightPanel(0x7aa9e8, 1.9, [0, 12, 0], [16, 16]);
  addLightPanel(0x3ce0c8, 2.2, [-9, 4, -7], [9, 7]);
  addLightPanel(0x6e4726, 0.9, [0, -8, 2], [14, 14]);
  const rt = pmrem.fromScene(envScene, 0.04);
  for (const g of tmpGeos) g.dispose();
  for (const m of tmpMats) m.dispose();
  pmrem.dispose();
  return rt.texture;
}

function applySceneEnvMap() {
  if (!st.renderer || !st.world?.scene) return;
  if (st.envMap) st.envMap.dispose();
  st.envMap = buildProceduralEnvMap(st.renderer);
  st.world.scene.environment = st.envMap;
  st.world.scene.environmentIntensity = 0.72;
}

function getViewportSize() {
  return {
    w: Math.max(320, window.innerWidth || 1280),
    h: Math.max(320, window.innerHeight || 720)
  };
}

function resizeRenderer() {
  if (!st.renderer || !st.camera) return;
  const { w, h } = getViewportSize();
  st.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  st.renderer.setSize(w, h, false);
  st.camera.aspect = w / h;
  st.camera.updateProjectionMatrix();
}

function updateProjectedPins() {
  const host = document.getElementById('ark3dPinsHost');
  if (!host || !st.world || !st.camera) return;
  if (!st.interactive) {
    if (host.childElementCount) host.innerHTML = '';
    st.pinEls = {};
    return;
  }
  const { w, h } = getViewportSize();
  const compact = w < 640;
  for (const [key, sec] of Object.entries(st.world.sectors)) {
    let el = st.pinEls[key];
    if (!el || !el.isConnected) {
      el = document.createElement('button');
      el.type = 'button';
      el.className = 'ark3d-pin';
      el.dataset.action = 'kov-select-stat';
      el.dataset.stat = key;
      el.style.setProperty('--st-color', sec.st.color);
      el.innerHTML = `<span class="ark3d-pin-dot"></span><span class="ark3d-pin-name"></span>`;
      host.appendChild(el);
      st.pinEls[key] = el;
    }
    const isSel = key === st.selectedStat;
    el.classList.toggle('is-selected', isSel);
    const nameEl = el.querySelector('.ark3d-pin-name');
    const wantTxt = (compact && !isSel) ? sec.st.short : sec.st.building;
    if (nameEl && nameEl.textContent !== wantTxt) nameEl.textContent = wantTxt;

    st.projVec.copy(sec.anchor);
    st.world.shipRoot.localToWorld(st.projVec);
    st.projVec.project(st.camera);
    const visible = st.projVec.z < 1 && st.projVec.x > -1.05 && st.projVec.x < 1.05 && st.projVec.y > -1.05 && st.projVec.y < 1.05;
    if (!visible) {
      el.style.opacity = '0';
      el.style.pointerEvents = 'none';
    } else {
      const px = Math.max(54, Math.min(w - 58, (st.projVec.x * 0.5 + 0.5) * w));
      const py = Math.max(82, Math.min(h - 92, (-st.projVec.y * 0.5 + 0.5) * h));
      el.style.opacity = '1';
      el.style.pointerEvents = 'auto';
      el.style.transform = `translate3d(${px.toFixed(1)}px, ${py.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }
}

function renderOnce(now) {
  if (!st.renderer || !st.world || !st.camera) return;
  const dt = Math.min(0.08, Math.max(0.012, (now - (st.lastAt || now)) / 1000));
  st.lastAt = now;
  const t = now * 0.001;

  if (st.autoSpin && !st.dragging) {
    st.targetYaw += (st.interactive ? 0.12 : 0.045) * dt;
  }

  // Smooth exponential damping
  const damp = 1 - Math.exp(-7.5 * dt);
  st.yaw += (st.targetYaw - st.yaw) * damp;
  st.pitch += (st.targetPitch - st.pitch) * damp;
  st.radius += (st.targetRadius - st.radius) * damp;
  st.lookAt.lerp(st.targetLookAt, damp);

  const cosP = Math.cos(st.pitch);
  st.camera.position.set(
    st.lookAt.x + Math.sin(st.yaw) * cosP * st.radius,
    st.lookAt.y + Math.sin(st.pitch) * st.radius,
    st.lookAt.z + Math.cos(st.yaw) * cosP * st.radius
  );
  st.camera.lookAt(st.lookAt);

  st.world.update(t, dt, {
    hasStorm: st.hasStorm,
    isSprint: document.body.dataset.focusSprint === '1',
    hasActiveIsland: st.hasActiveIsland
  });
  st.renderer.render(st.world.scene, st.camera);
  updateProjectedPins();
}

function tick(now) {
  st.rafId = 0;
  if (st.mode === 'off' || document.hidden || !st.renderer || st.contextLost) return;
  const minMs = (st.mode === 'dim' || !st.interactive) ? 40 : 15;
  if (now - st.lastAt >= minMs) renderOnce(now);
  st.rafId = requestAnimationFrame(tick);
}

function ensureLoop() {
  if (st.mode === 'off' || document.hidden || !st.renderer || st.contextLost) {
    if (st.rafId) { cancelAnimationFrame(st.rafId); st.rafId = 0; }
    return;
  }
  if (!st.rafId) {
    st.lastAt = performance.now();
    renderOnce(st.lastAt);
    st.rafId = requestAnimationFrame(tick);
  }
}

function bindPointerEvents() {
  const getPinchDist = () => {
    const pts = [...st.pointers.values()];
    return pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
  };
  const onDown = (e) => {
    if (!st.interactive || st.mode === 'off') return;
    if (e.target.closest('button, a, input, textarea, select, aside, .topbar, .stealth-sidebar, .kov-hud-panel, .kov-hud-bar, .kov-hub-nav, .modal-backdrop')) return;
    st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (st.pointers.size >= 2) {
      st.dragging = false;
      st.moved = true;
      st.autoSpin = false;
      st.pinchDist = getPinchDist();
      document.body.classList.remove('is-ark-dragging');
      return;
    }
    st.dragging = true;
    st.moved = false;
    st.autoSpin = false;
    st.lx = e.clientX;
    st.ly = e.clientY;
    document.body.classList.add('is-ark-dragging');
  };
  const onMove = (e) => {
    if (st.pointers.has(e.pointerId)) {
      st.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (st.pointers.size >= 2) {
      const dist = getPinchDist();
      if (st.pinchDist > 0 && dist > 0) {
        st.targetRadius = Math.max(6.2, Math.min(17.5, st.targetRadius - (dist - st.pinchDist) * 0.024));
      }
      st.pinchDist = dist;
      return;
    }
    if (!st.dragging) return;
    const dx = e.clientX - st.lx;
    const dy = e.clientY - st.ly;
    if (Math.abs(dx) + Math.abs(dy) > 3) st.moved = true;
    st.lx = e.clientX;
    st.ly = e.clientY;
    st.targetYaw -= dx * 0.0068;
    st.targetPitch = Math.max(0.12, Math.min(1.22, st.targetPitch + dy * 0.0055));
  };
  const onUp = (e) => {
    st.pointers.delete(e.pointerId);
    if (st.pointers.size < 2) st.pinchDist = 0;
    if (!st.dragging) return;
    st.dragging = false;
    document.body.classList.remove('is-ark-dragging');
    if (!st.moved && st.world && st.camera && st.onSelectStat) {
      const { w, h } = getViewportSize();
      const ndc = new THREE.Vector2((e.clientX / w) * 2 - 1, -(e.clientY / h) * 2 + 1);
      st.raycaster.setFromCamera(ndc, st.camera);
      const hits = st.raycaster.intersectObjects(st.world.clickableMeshes, false);
      const hitKey = hits[0]?.object?.userData?.statKey;
      if (hitKey) st.onSelectStat(hitKey);
    }
  };
  const onCancel = (e) => {
    st.pointers.delete(e.pointerId);
    st.pinchDist = 0;
    st.dragging = false;
    document.body.classList.remove('is-ark-dragging');
  };
  const onWheel = (e) => {
    if (!st.interactive || st.mode === 'off') return;
    if (e.target.closest('aside, .stealth-sidebar, .kov-hud-panel, .modal-backdrop')) return;
    e.preventDefault();
    st.targetRadius = Math.max(6.2, Math.min(17.5, st.targetRadius + (e.deltaY > 0 ? 0.85 : -0.85)));
  };

  window.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  window.addEventListener('pointercancel', onCancel);
  window.addEventListener('wheel', onWheel, { passive: false });
}

export function getArkSceneMode() {
  return st.mode;
}

export function setArkSceneMode(mode) {
  const clean = VALID_BG3D_MODES.includes(mode) ? mode : 'live';
  st.mode = clean;
  document.body.dataset.bg3dMode = clean;
  try { localStorage.setItem(STORAGE_BG3D_MODE, clean); } catch (_) {}
  ensureLoop();
  return clean;
}

export function controlArkCamera(cmd) {
  if (cmd === 'in') st.targetRadius = Math.max(6.2, st.targetRadius - 1.4);
  else if (cmd === 'out') st.targetRadius = Math.min(17.5, st.targetRadius + 1.4);
  else if (cmd === 'spin') st.autoSpin = !st.autoSpin;
  else if (cmd === 'reset') {
    st.targetYaw = 0.92;
    st.targetPitch = 0.42;
    st.targetRadius = st.interactive ? 14.2 : 15.8;
    st.targetLookAt.set(0, 0.95, 0);
    st.autoSpin = true;
  }
}

export function focusArkSector(statKey) {
  st.selectedStat = statKey || 'discipline';
  const sec = st.world?.sectors?.[st.selectedStat];
  if (sec && st.interactive) {
    st.targetLookAt.set(sec.anchor.x * 0.45, 0.45, sec.anchor.z * 0.45);
  }
}

export function setArkWorldSelectionHandler(fn) {
  st.onSelectStat = typeof fn === 'function' ? fn : null;
}

export function getArkAtmosphere() {
  return ATMOSPHERE_MODES.find((m) => m.id === st.atmosphere) || ATMOSPHERE_MODES[0];
}

export function setArkAtmosphere(modeId) {
  const found = ATMOSPHERE_MODES.find((m) => m.id === modeId) || ATMOSPHERE_MODES[0];
  st.atmosphere = found.id;
  try { localStorage.setItem(STORAGE_ARK_ATMO, found.id); } catch (_) {}
  st.world?.setAtmosphere?.(found.id);
  if (st.mode !== 'off' && st.renderer) renderOnce(performance.now());
  return found;
}

export function cycleArkAtmosphere() {
  const idx = ATMOSPHERE_MODES.findIndex((m) => m.id === st.atmosphere);
  const next = ATMOSPHERE_MODES[(idx + 1) % ATMOSPHERE_MODES.length];
  return setArkAtmosphere(next.id);
}

export function syncArkSceneState({ activeView, themeMode, hasStorm, hasActiveIsland, interactive, selectedStat } = {}) {
  if (activeView) st.activeView = activeView;
  if (typeof interactive === 'boolean') {
    st.interactive = interactive;
    document.body.dataset.arkInteractive = interactive ? '1' : '0';
    st.targetRadius = interactive ? Math.min(st.targetRadius, 14.2) : 15.8;
    if (!interactive) st.targetLookAt.set(0, 0.95, 0);
  }
  if (selectedStat) st.selectedStat = selectedStat;
  if (themeMode && themeMode !== st.themeMode) {
    st.themeMode = themeMode;
    st.world?.applyTheme(themeMode);
  }
  if (typeof hasStorm === 'boolean') st.hasStorm = hasStorm;
  if (typeof hasActiveIsland === 'boolean') st.hasActiveIsland = hasActiveIsland;
  if (st.mode !== 'off' && st.renderer) renderOnce(performance.now());
}

export function initArkScene() {
  let canvas = document.getElementById('arkWorldCanvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'arkWorldCanvas';
    canvas.className = 'ark-world-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
  }
  st.canvas = canvas;

  let saved = '';
  try { saved = localStorage.getItem(STORAGE_BG3D_MODE) || ''; } catch (_) {}
  if (!VALID_BG3D_MODES.includes(saved)) saved = 'live';
  st.mode = saved;
  document.body.dataset.bg3dMode = saved;

  try {
    st.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    st.renderer.outputColorSpace = THREE.SRGBColorSpace;
    st.renderer.toneMapping = THREE.NeutralToneMapping;
    st.renderer.toneMappingExposure = 1.06;
    const { w, h } = getViewportSize();
    st.camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 260);
    st.world = createArk3DScene({}, document.body.dataset.themeMode || 'obsidian');
    let savedAtmo = 'auto';
    try { savedAtmo = localStorage.getItem(STORAGE_ARK_ATMO) || 'auto'; } catch (_) {}
    if (ATMOSPHERE_MODES.some((m) => m.id === savedAtmo)) st.atmosphere = savedAtmo;
    st.world.setAtmosphere?.(st.atmosphere);
    applySceneEnvMap();
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      st.contextLost = true;
      if (st.rafId) { cancelAnimationFrame(st.rafId); st.rafId = 0; }
    });
    canvas.addEventListener('webglcontextrestored', () => {
      st.contextLost = false;
      applySceneEnvMap();
      resizeRenderer();
      ensureLoop();
    });
    resizeRenderer();
    bindPointerEvents();
    window.addEventListener('resize', resizeRenderer);
    document.addEventListener('visibilitychange', ensureLoop);
    ensureLoop();
  } catch (err) {
    console.warn('WebGL 3D world unavailable:', err);
  }
}
