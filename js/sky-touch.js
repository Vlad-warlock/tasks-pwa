// Модуль тач-жестів (безшовний зум, вільне переміщення ЛКМ/WASD, 3D-орбіта ПКМ) і кадрування камери неба
const PAN_MAX_X = 11.5;
const PAN_MAX_Y = 8.5;
const ZOOM_LVL_MIN = -1;
const ZOOM_LVL_MAX = 1;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const smoothstep = (x) => { const c = clamp(x, 0, 1); return c * c * (3 - 2 * c); };
const lerp = (a, b, t) => a + (b - a) * t;

export function resolveZoomLevel(zoomLevel, skyMode) {
  if (typeof zoomLevel === 'number' && Number.isFinite(zoomLevel)) return clamp(zoomLevel, ZOOM_LVL_MIN, ZOOM_LVL_MAX);
  if (skyMode === 'overview') return -1;
  if (skyMode === 'zoom') return 1;
  return 0;
}

export function computeSkyCameraFraming({
  w,
  h,
  zoomLevel,
  skyMode = 'panorama',
  ringR = 23.5,
  focusWorld = { x: 0, y: 0, z: -23.5 },
  orbitX = 0,
  orbitY = 0,
  panX = 0,
  panY = 0,
  cursorX = 0,
  cursorY = 0,
  zoomDist = 0
}) {
  const aspect = Math.max(0.32, w / Math.max(1, h));
  const isMobile = w < 768;
  const isPortrait = aspect < 0.92;
  const portraitPull = isPortrait ? Math.min(8.5, (0.92 - aspect) * 14.5) : 0;
  const hudShiftY = isPortrait ? -1.45 : (isMobile ? -1.65 : -2.25);

  const zl = resolveZoomLevel(zoomLevel, skyMode);
  const ov = smoothstep(Math.max(0, -zl));
  const zm = smoothstep(Math.max(0, zl));
  const zoomBaseDist = isPortrait ? 14.8 : (isMobile ? 12.2 : 9.8);

  const baseCam = [0, 0.4, 4.8 + portraitPull * 1.15];
  const baseLook = [0, hudShiftY, -ringR];

  let cx, cy, cz, lx, ly, lz;
  if (zl >= 0) {
    cx = lerp(baseCam[0], focusWorld.x * 0.55, zm);
    cy = lerp(baseCam[1], focusWorld.y * 0.35, zm);
    cz = lerp(baseCam[2], -ringR + zoomBaseDist + portraitPull * 0.65, zm);
    lx = lerp(baseLook[0], focusWorld.x, zm);
    ly = lerp(baseLook[1], focusWorld.y, zm);
    lz = lerp(baseLook[2], focusWorld.z, zm);
  } else {
    cx = lerp(baseCam[0], 0, ov);
    cy = lerp(baseCam[1], -0.3, ov);
    cz = lerp(baseCam[2], 2.2 + portraitPull * 1.35, ov);
    lx = lerp(baseLook[0], 0, ov);
    ly = lerp(baseLook[1], -0.5, ov);
    lz = lerp(baseLook[2], -25.5, ov);
  }

  const orbXScale = lerp(lerp(4.4, 4.2, zm), 6.5, ov);
  const orbYScale = lerp(lerp(2.4, 2.6, zm), 4.2, ov);
  const curXScale = lerp(lerp(1.9, 1.1, zm), 1.6, ov);
  const curYScale = lerp(lerp(0.95, 0.7, zm), 1.0, ov);

  return {
    isMobile,
    isPortrait,
    hudShiftY,
    zoomLevel: zl,
    ov,
    zm,
    camPos: [
      cx + panX + orbitX * orbXScale + cursorX * curXScale,
      cy + panY + orbitY * orbYScale - cursorY * curYScale,
      cz + zoomDist
    ],
    lookAt: [lx + panX, ly + panY, lz]
  };
}

export function stepSkyKeyboardNavigation(gl, dt) {
  const keys = gl.heldKeys;
  if (!keys || keys.size === 0) return;
  const zl = gl.zoomLevel ?? 0;
  const panSpeed = (zl < -0.3 ? 11.5 : zl > 0.3 ? 7.2 : 9.2) * dt;
  const zoomSpeed = 1.25 * dt;
  if (keys.has('KeyA')) gl.targetPanX = clamp(gl.targetPanX - panSpeed, -PAN_MAX_X, PAN_MAX_X);
  if (keys.has('KeyD')) gl.targetPanX = clamp(gl.targetPanX + panSpeed, -PAN_MAX_X, PAN_MAX_X);
  if (keys.has('KeyW')) gl.targetPanY = clamp(gl.targetPanY + panSpeed, -PAN_MAX_Y, PAN_MAX_Y);
  if (keys.has('KeyS')) gl.targetPanY = clamp(gl.targetPanY - panSpeed, -PAN_MAX_Y, PAN_MAX_Y);
  if (keys.has('Equal') || keys.has('NumpadAdd')) {
    gl.targetZoomLevel = clamp((gl.targetZoomLevel ?? 0) + zoomSpeed, ZOOM_LVL_MIN, ZOOM_LVL_MAX);
  }
  if (keys.has('Minus') || keys.has('NumpadSubtract')) {
    gl.targetZoomLevel = clamp((gl.targetZoomLevel ?? 0) - zoomSpeed, ZOOM_LVL_MIN, ZOOM_LVL_MAX);
  }
}

export function attachSkyInputHandlers({ canvas, gl, twoPi, statIndex, statsList, playChime, triggerEvent }) {
  const activePointers = new Map();
  let pinchDist = 0;
  let wasPinch = false;
  let dragButton = 0;
  let dragShift = false;
  let suppressContext = false;

  const isTypingOrModal = () => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable) return true;
    return Boolean(document.querySelector('.modal:not([hidden]), .cmd-palette:not([hidden])'));
  };

  const toLocal = (e) => {
    const r = canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top, r.width, r.height];
  };

  const pickHit = (x, y) => {
    for (const kind of ['goal', 'star', 'sphere']) {
      let best = null;
      let bestD = Infinity;
      for (const h of gl.hits) {
        if (h.kind !== kind) continue;
        const d = Math.hypot(x - h.x, y - h.y);
        if (d <= h.r && d < bestD) { best = h; bestD = d; }
      }
      if (best) return best;
    }
    return null;
  };

  const pairDist = () => {
    const pts = [...activePointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  };

  const onDown = (e) => {
    if (e.button === 1) e.preventDefault();
    activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    if (activePointers.size >= 2) {
      wasPinch = true;
      gl.dragging = false;
      gl.dragMoved = true;
      pinchDist = pairDist();
      return;
    }
    wasPinch = false;
    dragButton = e.button;
    dragShift = Boolean(e.shiftKey);
    suppressContext = false;
    gl.dragging = true;
    gl.dragMoved = false;
    gl.dragStartX = e.clientX;
    gl.dragStartY = e.clientY;
    gl.dragBaseYaw = gl.yaw;
    canvas.style.cursor = 'grabbing';
  };

  const onMove = (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointers.size >= 2) {
      const nextDist = pairDist();
      if (pinchDist > 0 && nextDist > 0) {
        const delta = nextDist - pinchDist;
        gl.targetZoomLevel = clamp((gl.targetZoomLevel ?? 0) + delta * 0.0055, ZOOM_LVL_MIN, ZOOM_LVL_MAX);
      }
      pinchDist = nextDist;
      gl.dragMoved = true;
      return;
    }
    const [x, y, rw, rh] = toLocal(e);
    gl.targetCursorX = (x / Math.max(1, rw) - 0.5) * 2;
    gl.targetCursorY = (y / Math.max(1, rh) - 0.5) * 2;
    if (gl.dragging && !wasPinch) {
      const dx = e.clientX - gl.dragStartX;
      const dy = e.clientY - gl.dragStartY;
      if (!gl.dragMoved && Math.hypot(dx, dy) > 5) {
        gl.dragMoved = true;
        if (dragButton === 2) suppressContext = true;
      }
      if (gl.dragMoved) {
        const isOrbit = dragButton === 2 || dragButton === 1 || dragShift || e.shiftKey;
        const zl = gl.zoomLevel ?? 0;
        const panScale = zl < -0.25 ? 0.024 : (zl > 0.3 ? 0.015 : 0.020);
        if (isOrbit) {
          gl.targetOrbitX = clamp(gl.targetOrbitX + dx * 0.005, -1.8, 1.8);
          gl.targetOrbitY = clamp(gl.targetOrbitY - dy * 0.005, -1.1, 1.1);
        } else {
          gl.targetPanX = clamp(gl.targetPanX - dx * panScale, -PAN_MAX_X, PAN_MAX_X);
          gl.targetPanY = clamp(gl.targetPanY + dy * panScale, -PAN_MAX_Y, PAN_MAX_Y);
        }
        gl.dragStartX = e.clientX;
        gl.dragStartY = e.clientY;
      }
      return;
    }
    gl.hovered = pickHit(x, y);
    canvas.style.cursor = gl.hovered ? 'pointer' : 'grab';
  };

  const onUp = (e) => {
    activePointers.delete(e.pointerId);
    if (activePointers.size === 1 && wasPinch) {
      const [rem] = activePointers.values();
      gl.dragStartX = rem.x;
      gl.dragStartY = rem.y;
      gl.dragBaseYaw = gl.yaw;
      pinchDist = 0;
      return;
    }
    if (activePointers.size === 0 && wasPinch) {
      wasPinch = false;
      gl.dragging = false;
      gl.dragMoved = false;
      pinchDist = 0;
      canvas.style.cursor = 'grab';
      return;
    }
    if (!gl.dragging) return;
    const moved = gl.dragMoved;
    const btn = dragButton;
    const shifted = dragShift;
    gl.dragging = false;
    gl.dragMoved = false;
    const [x, y] = toLocal(e);
    gl.hovered = pickHit(x, y);
    canvas.style.cursor = gl.hovered ? 'pointer' : 'grab';
    const ctx = gl.stateCtx;
    if (!ctx) return;

    if (moved || btn !== 0) return;

    const hit = pickHit(x, y);
    if (!hit) { ctx.onClearPerkFocus?.(); return; }
    if (hit.kind === 'goal') {
      gl.targetZoomLevel = Math.max(gl.targetZoomLevel ?? 0, 0.82);
      gl.targetPanX = 0; gl.targetPanY = 0;
      triggerEvent({ stat: hit.stat, horizon: hit.horizon, kind: 'goal-select' });
      playChime('star', ctx.soundEnabled);
      if (ctx.onSelectGoal) ctx.onSelectGoal(hit.stat, hit.horizon, hit.goalId);
      else ctx.onToggleGoal(hit.stat, hit.horizon, hit.goalId);
    } else if (hit.kind === 'star') {
      gl.targetZoomLevel = Math.max(gl.targetZoomLevel ?? 0, 0.78);
      gl.targetPanX = 0; gl.targetPanY = 0;
      triggerEvent({ stat: hit.stat, horizon: hit.horizon, kind: 'star-click' });
      playChime('star', ctx.soundEnabled);
      ctx.onSelectStar(hit.stat, hit.horizon, true);
    } else if (hit.kind === 'sphere') {
      gl.targetPanX = 0; gl.targetPanY = 0;
      if (hit.stat === ctx.selectedStat) {
        const nextZ = (gl.targetZoomLevel ?? 0) < 0.45 ? 0.78 : 0;
        gl.targetZoomLevel = nextZ;
        playChime(nextZ > 0 ? 'zoom' : 'glide', ctx.soundEnabled);
      } else {
        if ((gl.targetZoomLevel ?? 0) < -0.25) gl.targetZoomLevel = 0;
        playChime('glide', ctx.soundEnabled);
        ctx.onSelectSphere(hit.stat);
      }
    }
  };

  const onContextMenu = (e) => {
    if (suppressContext) { e.preventDefault(); suppressContext = false; }
  };

  const onDblClick = (e) => {
    const ctx = gl.stateCtx;
    if (!ctx) return;
    const [x, y] = toLocal(e);
    const hit = pickHit(x, y);
    if (hit?.kind === 'goal') return;
    gl.targetPanX = 0; gl.targetPanY = 0; gl.targetOrbitX = 0; gl.targetOrbitY = 0;
    const curZ = gl.targetZoomLevel ?? 0;
    if (hit?.kind === 'sphere' && hit.stat !== ctx.selectedStat) {
      gl.targetZoomLevel = 0.78;
      playChime('zoom', ctx.soundEnabled);
      ctx.onSelectSphere(hit.stat);
      return;
    }
    gl.targetZoomLevel = curZ > 0.45 ? 0 : (curZ < -0.45 ? 0 : 0.85);
    playChime(gl.targetZoomLevel > curZ ? 'zoom' : 'glide', ctx.soundEnabled);
  };

  const onWheel = (e) => {
    if (!gl.stateCtx) return;
    if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const step = clamp(delta * 0.0018, -0.28, 0.28);
    gl.targetZoomLevel = clamp((gl.targetZoomLevel ?? 0) - step, ZOOM_LVL_MIN, ZOOM_LVL_MAX);
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTypingOrModal()) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract'].includes(e.code)) {
      gl.heldKeys?.add(e.code);
    } else if (e.code === 'Space' || e.code === 'Digit0') {
      e.preventDefault();
      gl.targetPanX = 0; gl.targetPanY = 0; gl.targetOrbitX = 0; gl.targetOrbitY = 0;
      gl.targetZoomLevel = 0; gl.targetZoomDist = 0;
    }
  };
  const onKeyUp = (e) => { gl.heldKeys?.delete(e.code); };
  const onBlur = () => { gl.heldKeys?.clear(); };
  const onLeave = () => { gl.hovered = null; gl.targetCursorX = 0; gl.targetCursorY = 0; };

  const binds = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onUp],
    ['pointercancel', onUp],
    ['pointerleave', onLeave],
    ['contextmenu', onContextMenu],
    ['dblclick', onDblClick]
  ];
  binds.forEach(([ev, fn]) => canvas.addEventListener(ev, fn));
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  return () => {
    gl.heldKeys?.clear();
    binds.forEach(([ev, fn]) => canvas.removeEventListener(ev, fn));
    canvas.removeEventListener('wheel', onWheel);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    window.removeEventListener('blur', onBlur);
  };
}
