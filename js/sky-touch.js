// Модуль тач-жестів (pinch-to-zoom, свайп/орбіта), вказівників і портретного кадрування 3D-камери неба
export function computeSkyCameraFraming({
  w,
  h,
  skyMode = 'panorama',
  ringR = 23.5,
  focusWorld = { x: 0, y: 0, z: -23.5 },
  orbitX = 0,
  orbitY = 0,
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
        orbitX * 6.5 + cursorX * 1.6,
        -0.3 + orbitY * 4.2 - cursorY * 1.0,
        2.2 + portraitPull * 1.35 + zoomDist * 1.2
      ],
      lookAt: [0, -0.5, -25.5]
    };
  }

  if (skyMode === 'zoom') {
    const baseDist = isPortrait ? 14.8 : (isMobile ? 12.2 : 9.8);
    return {
      isMobile,
      isPortrait,
      hudShiftY,
      camPos: [
        focusWorld.x * 0.55 + orbitX * 4.2 + cursorX * 1.1,
        focusWorld.y * 0.35 + orbitY * 2.6 - cursorY * 0.7,
        -ringR + baseDist + portraitPull * 0.65 + zoomDist
      ],
      lookAt: [focusWorld.x, focusWorld.y, focusWorld.z]
    };
  }

  return {
    isMobile,
    isPortrait,
    hudShiftY,
    camPos: [
      cursorX * 2.1,
      0.4 + orbitY * 1.8 - cursorY * 1.0,
      4.8 + portraitPull * 1.15 + zoomDist * 0.8
    ],
    lookAt: [0, hudShiftY, -ringR]
  };
}

export function attachSkyInputHandlers({ canvas, gl, twoPi, statIndex, statsList, playChime, triggerEvent }) {
  const activePointers = new Map();
  let pinchDist = 0;
  let wasPinch = false;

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
    gl.dragging = true;
    gl.dragMoved = false;
    gl.dragStartX = e.clientX;
    gl.dragStartY = e.clientY;
    gl.dragBaseYaw = gl.yaw;
  };

  const onMove = (e) => {
    if (activePointers.has(e.pointerId)) {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (activePointers.size >= 2) {
      const nextDist = pairDist();
      if (pinchDist > 0 && nextDist > 0) {
        const delta = nextDist - pinchDist;
        gl.targetZoomDist = Math.max(-3.8, Math.min(5.2, gl.targetZoomDist - delta * 0.022));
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
      if (Math.hypot(dx, dy) > 6) gl.dragMoved = true;
      if (gl.dragMoved) {
        const mode = gl.stateCtx?.skyMode;
        if (mode === 'zoom' || mode === 'overview') {
          gl.targetOrbitX = Math.max(-1.6, Math.min(1.6, gl.targetOrbitX + dx * 0.004));
          gl.targetOrbitY = Math.max(-0.95, Math.min(0.95, gl.targetOrbitY - dy * 0.004));
          gl.dragStartX = e.clientX;
          gl.dragStartY = e.clientY;
        } else if (mode === 'panorama') {
          gl.yaw = gl.dragBaseYaw - dx * 0.0048;
          gl.targetOrbitY = Math.max(-0.85, Math.min(0.85, -dy * 0.004));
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
      return;
    }
    if (!gl.dragging) return;
    const moved = gl.dragMoved;
    gl.dragging = false;
    gl.dragMoved = false;
    const ctx = gl.stateCtx;
    if (!ctx) return;

    if (moved) {
      if (ctx.skyMode === 'panorama') {
        const nearest = ((Math.round(gl.yaw / (twoPi / 8)) % 8) + 8) % 8;
        const nextKey = statsList[nearest].key;
        if (nextKey !== ctx.selectedStat) {
          playChime('glide', ctx.soundEnabled);
          ctx.onSelectSphere(nextKey);
        }
      }
      return;
    }

    const [x, y] = toLocal(e);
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
      gl.targetZoomDist = Math.max(-3.8, Math.min(5.2, gl.targetZoomDist + Math.sign(e.deltaY) * 0.9));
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

  const onLeave = () => { gl.hovered = null; gl.targetCursorX = 0; gl.targetCursorY = 0; };

  const binds = [
    ['pointerdown', onDown],
    ['pointermove', onMove],
    ['pointerup', onUp],
    ['pointercancel', onUp],
    ['pointerleave', onLeave],
    ['dblclick', onDblClick]
  ];
  binds.forEach(([ev, fn]) => canvas.addEventListener(ev, fn));
  canvas.addEventListener('wheel', onWheel, { passive: false });

  return () => {
    binds.forEach(([ev, fn]) => canvas.removeEventListener(ev, fn));
    canvas.removeEventListener('wheel', onWheel);
  };
}
