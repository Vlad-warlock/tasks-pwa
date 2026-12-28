// Модуль тач-жестів (pinch-to-zoom, панорамування/орбіта мишею й WASD), вказівників і кадрування 3D-камери неба
const PAN_MAX_X = 8.5;
const PAN_MAX_Y = 6.5;
const ZOOM_MIN = -4.2;
const ZOOM_MAX = 6.0;
const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

export function computeSkyCameraFraming({
  w,
  h,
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

  if (skyMode === 'overview') {
    return {
      isMobile,
      isPortrait,
      hudShiftY,
      camPos: [
        panX + orbitX * 6.5 + cursorX * 1.6,
        -0.3 + panY + orbitY * 4.2 - cursorY * 1.0,
        2.2 + portraitPull * 1.35 + zoomDist * 1.2
      ],
      lookAt: [panX, -0.5 + panY, -25.5]
    };
  }

  if (skyMode === 'zoom') {
    const baseDist = isPortrait ? 14.8 : (isMobile ? 12.2 : 9.8);
    return {
      isMobile,
      isPortrait,
      hudShiftY,
      camPos: [
        focusWorld.x * 0.55 + panX + orbitX * 4.2 + cursorX * 1.1,
        focusWorld.y * 0.35 + panY + orbitY * 2.6 - cursorY * 0.7,
        -ringR + baseDist + portraitPull * 0.65 + zoomDist
      ],
      lookAt: [focusWorld.x + panX, focusWorld.y + panY, focusWorld.z]
    };
  }

  return {
    isMobile,
    isPortrait,
    hudShiftY,
    camPos: [
      panX + cursorX * 2.1,
      0.4 + panY + orbitY * 1.8 - cursorY * 1.0,
      4.8 + portraitPull * 1.15 + zoomDist * 0.8
    ],
    lookAt: [panX, hudShiftY + panY, -ringR]
  };
}

export function stepSkyKeyboardNavigation(gl, dt) {
  const keys = gl.heldKeys;
  if (!keys || keys.size === 0) return;
  const panSpeed = (gl.stateCtx?.skyMode === 'overview' ? 10.5 : 7.5) * dt;
  const zoomSpeed = 6.5 * dt;
  if (keys.has('KeyA')) gl.targetPanX = clamp(gl.targetPanX - panSpeed, -PAN_MAX_X, PAN_MAX_X);
  if (keys.has('KeyD')) gl.targetPanX = clamp(gl.targetPanX + panSpeed, -PAN_MAX_X, PAN_MAX_X);
  if (keys.has('KeyW')) gl.targetPanY = clamp(gl.targetPanY + panSpeed, -PAN_MAX_Y, PAN_MAX_Y);
  if (keys.has('KeyS')) gl.targetPanY = clamp(gl.targetPanY - panSpeed, -PAN_MAX_Y, PAN_MAX_Y);
  if (keys.has('KeyQ')) gl.targetZoomDist = clamp(gl.targetZoomDist + zoomSpeed, ZOOM_MIN, ZOOM_MAX);
  if (keys.has('KeyE')) gl.targetZoomDist = clamp(gl.targetZoomDist - zoomSpeed, ZOOM_MIN, ZOOM_MAX);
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
        gl.targetZoomDist = clamp(gl.targetZoomDist - delta * 0.022, ZOOM_MIN, ZOOM_MAX);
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
        const mode = gl.stateCtx?.skyMode;
        const isSecondary = dragButton === 2 || dragButton === 1 || dragShift || e.shiftKey;
        const panScale = mode === 'overview' ? 0.022 : 0.015;
        if (mode === 'zoom' || mode === 'overview') {
          if (isSecondary) {
            gl.targetOrbitX = clamp(gl.targetOrbitX + dx * 0.005, -1.8, 1.8);
            gl.targetOrbitY = clamp(gl.targetOrbitY - dy * 0.005, -1.1, 1.1);
          } else {
            gl.targetPanX = clamp(gl.targetPanX - dx * panScale, -PAN_MAX_X, PAN_MAX_X);
            gl.targetPanY = clamp(gl.targetPanY + dy * panScale, -PAN_MAX_Y, PAN_MAX_Y);
          }
          gl.dragStartX = e.clientX;
          gl.dragStartY = e.clientY;
        } else if (mode === 'panorama') {
          if (isSecondary) {
            gl.targetPanX = clamp(gl.targetPanX - dx * panScale, -PAN_MAX_X, PAN_MAX_X);
            gl.targetPanY = clamp(gl.targetPanY + dy * panScale, -PAN_MAX_Y, PAN_MAX_Y);
            gl.dragStartX = e.clientX;
            gl.dragStartY = e.clientY;
          } else {
            gl.yaw = gl.dragBaseYaw - dx * 0.0048;
            gl.targetPanY = clamp(gl.targetPanY + dy * 0.011, -PAN_MAX_Y * 0.65, PAN_MAX_Y * 0.65);
            gl.dragStartY = e.clientY;
          }
        }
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

    if (moved) {
      if (ctx.skyMode === 'panorama' && btn === 0 && !shifted) {
        const nearest = ((Math.round(gl.yaw / (twoPi / 8)) % 8) + 8) % 8;
        const nextKey = statsList[nearest].key;
        if (nextKey !== ctx.selectedStat) {
          playChime('glide', ctx.soundEnabled);
          ctx.onSelectSphere(nextKey);
        }
      }
      return;
    }
    if (btn !== 0) return;

    const hit = pickHit(x, y);
    if (!hit) { ctx.onClearPerkFocus?.(); return; }
    if (hit.kind === 'goal') {
      triggerEvent({ stat: hit.stat, horizon: hit.horizon, kind: 'goal-select' });
      playChime('star', ctx.soundEnabled);
      if (ctx.onSelectGoal) ctx.onSelectGoal(hit.stat, hit.horizon, hit.goalId);
      else ctx.onToggleGoal(hit.stat, hit.horizon, hit.goalId);
    } else if (hit.kind === 'star') {
      triggerEvent({ stat: hit.stat, horizon: hit.horizon, kind: 'star-click' });
      playChime('star', ctx.soundEnabled);
      ctx.onSelectStar(hit.stat, hit.horizon, true);
    } else if (hit.kind === 'sphere') {
      if (hit.stat === ctx.selectedStat && ctx.skyMode !== 'zoom') {
        playChime('zoom', ctx.soundEnabled);
        ctx.onZoomSphere(hit.stat);
      } else if (hit.stat !== ctx.selectedStat) {
        playChime('glide', ctx.soundEnabled);
        ctx.onSelectSphere(hit.stat, ctx.skyMode === 'overview' ? 'panorama' : undefined);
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
    playChime('zoom', ctx.soundEnabled);
    if (ctx.skyMode === 'zoom') ctx.onSetSkyMode('panorama');
    else ctx.onZoomSphere(hit?.stat || ctx.selectedStat);
  };

  const onWheel = (e) => {
    const ctx = gl.stateCtx;
    if (!ctx) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      gl.targetZoomDist = clamp(gl.targetZoomDist + Math.sign(e.deltaY) * 0.9, ZOOM_MIN, ZOOM_MAX);
      return;
    }
    if (Math.abs(e.deltaY) < 8 && Math.abs(e.deltaX) < 8) return;
    e.preventDefault();
    const now = performance.now();
    if (now - gl.lastWheelAt < 240) return;
    gl.lastWheelAt = now;
    const dir = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1;
    if (ctx.skyMode === 'zoom' && ctx.onStepHorizon) {
      playChime('star', ctx.soundEnabled);
      ctx.onStepHorizon(dir);
    } else {
      const nextKey = statsList[((statIndex[ctx.selectedStat] ?? 0) + dir + 8) % 8].key;
      playChime('glide', ctx.soundEnabled);
      ctx.onSelectSphere(nextKey);
    }
  };

  const onKeyDown = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTypingOrModal()) return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE'].includes(e.code)) {
      gl.heldKeys?.add(e.code);
    } else if (e.code === 'Space' || e.code === 'Digit0') {
      e.preventDefault();
      gl.targetPanX = 0; gl.targetPanY = 0; gl.targetOrbitX = 0; gl.targetOrbitY = 0; gl.targetZoomDist = 0;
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
