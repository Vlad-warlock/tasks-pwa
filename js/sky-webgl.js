// WebGL 3D-рушій сузірʼїв Skyrim (Three.js + GLSL): 3D-політ камери, обʼємні туманності, дерево перків і проєкція HUD
import * as THREE from '../vendor/three.module.min.js';
import { KOVCHEG_STATS, STAT_MAP, getStatProgress } from './kovcheg-store.js';
import { CONSTELLATIONS, getHorizonStarStatus, playCelestialChime } from './constellation-map.js';
import { buildSkyAtmosphere, buildConstellationCluster, syncClusterPerks } from './sky-webgl-scene.js';
import { createSkyParticles, setSkyAmbientEnabled } from './sky-fx.js';

const TWO_PI = Math.PI * 2;
const STAT_INDEX = Object.fromEntries(KOVCHEG_STATS.map((s, i) => [s.key, i]));
const RING_R = 23.5;

const gl = {
  inited: false, failed: false, renderer: null, canvas: null, scene: null, camera: null,
  starfield: null, aurora: null, horizonMist: null, particles: null, clusters: [],
  raf: 0, lastTs: 0, paused: false, cleanup: null, stateCtx: null,
  camPos: new THREE.Vector3(0, 0, 2), targetCamPos: new THREE.Vector3(0, 0, 2),
  lookAt: new THREE.Vector3(0, 0, -RING_R), targetLookAt: new THREE.Vector3(0, 0, -RING_R),
  yaw: 0, targetYaw: 0, orbitX: 0, orbitY: 0, targetOrbitX: 0, targetOrbitY: 0,
  zoomDist: 0, targetZoomDist: 0,
  cursorX: 0, cursorY: 0, targetCursorX: 0, targetCursorY: 0,
  zoom: 0, targetZoom: 0, overview: 0, targetOverview: 0, time: 0,
  dragging: false, dragStartX: 0, dragStartY: 0, dragMoved: false, dragBaseYaw: 0,
  hovered: null, lastWheelAt: 0, pendingEvents: [], flashes: new Map(),
  projVec: new THREE.Vector3(), hits: []
};

function wrapAngle(a) { return ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI; }

function initWebGL() {
  if (gl.inited) return true;
  if (gl.failed) return false;
  try {
    const canvas = document.createElement('canvas');
    canvas.className = 'sky-canvas sky-webgl-canvas';
    canvas.id = 'skyrimSkyCanvas';
    canvas.setAttribute('aria-label', 'Інтерактивне 3D-небо 8 сузірʼїв (WebGL)');
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    renderer.setClearColor(0x040711, 1);
    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x040711, 0.011);
    const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.2, 160);
    const { starfield, aurora, horizonMist } = buildSkyAtmosphere(scene);
    const particles = createSkyParticles(scene);
    const clusters = KOVCHEG_STATS.map((st, idx) => { const c = buildConstellationCluster(st, idx); scene.add(c.group); return c; });
    Object.assign(gl, { inited: true, renderer, canvas, scene, camera, starfield, aurora, horizonMist, particles, clusters });
    return true;
  } catch (err) {
    console.warn('Sky WebGL unavailable, falling back to 2D Canvas:', err);
    gl.failed = true;
    return false;
  }
}

export function triggerWebGLStarEvent({ stat, horizon = '', kind = 'goal-add' } = {}) {
  if (!stat || !STAT_MAP[stat]) return;
  gl.pendingEvents.push({ stat, horizon, kind });
  if (gl.pendingEvents.length > 8) gl.pendingEvents.shift();
}

function flushEvents(horizons) {
  const wp = new THREE.Vector3();
  while (gl.pendingEvents.length) {
    const ev = gl.pendingEvents.shift();
    const hIdx = ev.horizon ? Math.max(0, horizons.findIndex((h) => h.id === ev.horizon)) : 0;
    gl.flashes.set(`${ev.stat}:${hIdx}`, 1.0);
    const cl = gl.clusters.find((c) => c.stat.key === ev.stat);
    const node = cl?.starMeshes?.[hIdx];
    if (node && gl.particles && ev.kind !== 'star-click') {
      node.getWorldPosition(wp);
      const isSuper = ev.kind === 'supernova' || ev.kind === 'goal-done';
      gl.particles.emit(wp, cl.stat.color, isSuper ? 56 : 30, isSuper ? 4.4 : 2.8);
    }
  }
}

function projectPoint(worldPos, w, h) {
  gl.projVec.copy(worldPos).project(gl.camera);
  return {
    x: (gl.projVec.x * 0.5 + 0.5) * w,
    y: (-gl.projVec.y * 0.5 + 0.5) * h,
    visible: gl.projVec.z >= -1 && gl.projVec.z <= 1
  };
}

function stepAndRender(dt, stateCtx) {
  const { renderer, scene, camera, canvas } = gl;
  const parent = canvas.parentElement;
  if (!parent) return;
  const rect = parent.getBoundingClientRect();
  const w = Math.max(240, Math.floor(rect.width));
  const h = Math.max(220, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  gl.time += dt;
  const k = 1 - Math.exp(-5.4 * dt);
  if (!gl.dragging) gl.yaw += wrapAngle(gl.targetYaw - gl.yaw) * k;
  gl.zoom += (gl.targetZoom - gl.zoom) * (1 - Math.exp(-4.6 * dt));
  gl.overview += (gl.targetOverview - gl.overview) * (1 - Math.exp(-4.4 * dt));
  gl.orbitX += (gl.targetOrbitX - gl.orbitX) * k;
  gl.zoomDist += (gl.targetZoomDist - gl.zoomDist) * k;
  gl.orbitY += (gl.targetOrbitY - gl.orbitY) * k;
  gl.cursorX += (gl.targetCursorX - gl.cursorX) * (1 - Math.exp(-5.2 * dt));
  gl.cursorY += (gl.targetCursorY - gl.cursorY) * (1 - Math.exp(-5.2 * dt));

  const { kov, horizons, selectedStat, selectedHorizon, selectedGoalId, skyMode } = stateCtx;
  flushEvents(horizons);
  for (const [fk, fv] of gl.flashes.entries()) {
    const nv = fv - dt * 1.45;
    if (nv <= 0) gl.flashes.delete(fk); else gl.flashes.set(fk, nv);
  }

  const selIdx = STAT_INDEX[selectedStat] ?? 0;
  const selCluster = gl.clusters[selIdx];
  const ov = gl.overview;
  const zm = gl.zoom;
  const isMobile = w < 640;

  // Розташування 8 сузірʼїв: кільце в Panorama/Zoom ↔ небесний амфітеатр в Overview
  gl.clusters.forEach((c, idx) => {
    syncClusterPerks(c, kov, horizons);
    const ringAng = idx * (TWO_PI / 8) - gl.yaw;
    const rx = Math.sin(ringAng) * RING_R;
    const rz = -Math.cos(ringAng) * RING_R;
    const ry = 0.65;

    const ovAng = -Math.PI / 2 + idx * (TWO_PI / 8);
    const ox = Math.cos(ovAng) * (isMobile ? 9.5 : 14.5);
    const oy = 0.8 + Math.sin(ovAng) * (isMobile ? 6.2 : 6.8);
    const oz = -25.5;

    c.group.position.set(rx + (ox - rx) * ov, ry + (oy - ry) * ov, rz + (oz - rz) * ov);
    c.group.lookAt(camera.position.x * 0.25, c.group.position.y, camera.position.z * 0.25);
    const isSel = c.stat.key === selectedStat;
    const baseScale = ov > 0.5 ? (isMobile ? 0.52 : 0.66) : (isSel ? 1.08 + zm * 0.14 : Math.max(0.72, 1.0 - zm * 0.26));
    c.group.scale.setScalar(baseScale);

    const depthDim = isSel ? 1.0 : Math.max(0.24, (1.0 - zm * 0.78) * (ov > 0.4 ? 0.94 : 0.72));
    const nebAlpha = isSel ? (0.96 - ov * 0.18) : (0.58 * depthDim);
    c.neb1.material.uniforms.uTime.value = gl.time;
    c.neb1.material.uniforms.uAlpha.value = nebAlpha;
    c.neb2.material.uniforms.uTime.value = gl.time * 1.15;
    c.neb2.material.uniforms.uAlpha.value = nebAlpha * 0.85;

    const isSphereHov = gl.hovered?.stat === c.stat.key;
    const silTarget = isSphereHov ? 0.78 : (isSel ? 0.56 : 0.22);
    c.silhouette.material.opacity += (silTarget - c.silhouette.material.opacity) * k;

    const starStatuses = c.starMeshes.map((_, si) => (horizons[si] ? getHorizonStarStatus(kov, c.stat.key, horizons[si].id) : null));
    const livePos = c.starMeshes.map((m, si) => {
      const b = m.userData.base;
      const ph = m.userData.phase;
      const amp = ov > 0.5 ? 0.03 : 0.075;
      m.position.set(b.x + Math.sin(gl.time * 0.78 + ph) * amp, b.y + Math.cos(gl.time * 0.64 + ph * 1.3) * amp, b.z);
      m.quaternion.copy(camera.quaternion);
      const hObj = horizons[si];
      const stInfo = starStatuses[si];
      const isStarSel = isSel && hObj?.id === selectedHorizon && !selectedGoalId;
      const isHov = gl.hovered?.kind === 'star' && gl.hovered.stat === c.stat.key && gl.hovered.horizon === hObj?.id;
      const uState = isStarSel ? 3.0 : (stInfo?.completed ? 2.0 : ((stInfo?.hasContent || stInfo?.inProgress) ? 1.0 : 0.0));
      m.material.uniforms.uTime.value = gl.time;
      m.material.uniforms.uState.value = uState;
      m.material.uniforms.uHover.value = isHov ? 1.0 : 0.0;
      m.material.uniforms.uAlpha.value = hObj ? depthDim : depthDim * 0.54;
      m.material.uniforms.uFlash.value = gl.flashes.get(`${c.stat.key}:${si}`) || 0;
      const sz = !hObj ? 0.68 : (isStarSel ? 2.25 : (stInfo?.completed ? 1.85 : (stInfo?.hasContent ? 1.48 : 0.96))) * (isHov ? 1.24 : 1.0);
      m.scale.setScalar(sz);
      return m.position;
    });

    const ePosAttr = c.edgeGeo.attributes.position;
    const eStrAttr = c.edgeGeo.attributes.aStrength;
    c.def.edges.forEach(([a, b], ei) => {
      const pa = livePos[a], pb = livePos[b];
      if (!pa || !pb) return;
      ePosAttr.setXYZ(ei * 2, pa.x, pa.y, pa.z);
      ePosAttr.setXYZ(ei * 2 + 1, pb.x, pb.y, pb.z);
      const sa = starStatuses[a], sb = starStatuses[b];
      const str = (sa?.completed || sb?.completed) ? 1.0 : ((sa?.hasContent || sb?.hasContent) ? 0.62 : 0.16);
      eStrAttr.setX(ei * 2, str); eStrAttr.setX(ei * 2 + 1, str);
    });
    ePosAttr.needsUpdate = true;
    eStrAttr.needsUpdate = true;
    c.edgeMat.uniforms.uTime.value = gl.time;
    c.edgeMat.uniforms.uAlpha.value = depthDim * (ov > 0.5 ? 0.72 : 0.92);

    c.perkGroup.visible = isSel && ov < 0.35;
    if (c.perkGroup.visible) {
      c.perkNodes.forEach((pn) => {
        pn.mesh.quaternion.copy(camera.quaternion);
        const isGSel = selectedGoalId && pn.goal.id === selectedGoalId;
        const isGHov = gl.hovered?.kind === 'goal' && gl.hovered.goalId === pn.goal.id;
        pn.mat.uniforms.uTime.value = gl.time;
        pn.mat.uniforms.uState.value = isGSel ? 3.0 : (pn.goal.done ? 2.0 : 1.0);
        pn.mat.uniforms.uHover.value = isGHov ? 1.0 : 0.0;
        pn.mat.uniforms.uAlpha.value = 0.52 + zm * 0.48;
        pn.mesh.scale.setScalar((isGSel ? 1.35 : (pn.goal.done ? 0.96 : 0.78)) * (isGHov ? 1.25 : 1.0));
      });
      c.perkGroup.children.forEach((ch) => {
        if (ch.userData.isBranches) {
          ch.material.uniforms.uTime.value = gl.time;
          ch.material.uniforms.uAlpha.value = 0.35 + zm * 0.55;
        }
      });
    }
  });

  // Цільова позиція камери з урахуванням безпечної зони під нижній HUD
  const hudShiftY = isMobile ? -1.75 : -2.25;
  let focusWorld = new THREE.Vector3(0, hudShiftY, -RING_R);
  if (selCluster && skyMode === 'zoom') {
    let targetNode = null;
    if (selectedGoalId) targetNode = selCluster.perkNodes.find((p) => p.goal.id === selectedGoalId)?.mesh;
    if (!targetNode) {
      const hIdx = horizons.findIndex((h) => h.id === selectedHorizon);
      targetNode = selCluster.starMeshes[Math.max(0, hIdx)];
    }
    if (targetNode) {
      targetNode.getWorldPosition(focusWorld);
      focusWorld.y += hudShiftY * 0.52;
    }
  }

  if (skyMode === 'overview') {
    gl.targetCamPos.set(gl.orbitX * 6.5 + gl.cursorX * 1.6, -0.3 + gl.orbitY * 4.2 - gl.cursorY * 1.0, 2.2 + gl.zoomDist * 1.2);
    gl.targetLookAt.set(0, -0.6, -25.5);
  } else if (skyMode === 'zoom') {
    gl.targetCamPos.set(
      focusWorld.x * 0.55 + gl.orbitX * 4.2 + gl.cursorX * 1.1,
      focusWorld.y * 0.35 + gl.orbitY * 2.6 - gl.cursorY * 0.7,
      -RING_R + (isMobile ? 12.2 : 9.8) + gl.zoomDist
    );
    gl.targetLookAt.copy(focusWorld);
  } else {
    gl.targetCamPos.set(gl.cursorX * 2.1, 0.4 + gl.orbitY * 1.8 - gl.cursorY * 1.0, 4.8 + gl.zoomDist * 0.8);
    gl.targetLookAt.set(0, hudShiftY, -RING_R);
  }

  gl.camPos.lerp(gl.targetCamPos, k);
  gl.lookAt.lerp(gl.targetLookAt, k);
  camera.position.copy(gl.camPos);
  camera.lookAt(gl.lookAt);

  // Атмосфера: зоряне поле, північне сяйво і гірський горизонт у кольорі активної сфери
  gl.starfield.material.uniforms.uTime.value = gl.time;
  gl.starfield.material.uniforms.uPixelRatio.value = dpr;
  gl.starfield.rotation.y = -gl.yaw * 0.18 + gl.cursorX * 0.03;
  gl.starfield.rotation.x = gl.cursorY * 0.022;

  const activeDef = CONSTELLATIONS[selectedStat] || CONSTELLATIONS.discipline;
  gl.aurora.material.uniforms.uTime.value = gl.time;
  gl.aurora.material.uniforms.uColor1.value.lerp(new THREE.Color(activeDef.nebula[0]), 0.05);
  gl.aurora.material.uniforms.uColor2.value.lerp(new THREE.Color(activeDef.nebula[1]), 0.05);
  gl.aurora.material.uniforms.uOpacity.value = 0.44 - ov * 0.14;
  gl.aurora.position.set(camera.position.x * 0.5, 9.6, camera.position.z - 32);

  gl.horizonMist.material.uniforms.uTime.value = gl.time;
  gl.horizonMist.material.uniforms.uColor.value.lerp(new THREE.Color(STAT_MAP[selectedStat]?.color || '#38bdf8'), 0.06);
  gl.horizonMist.material.uniforms.uOpacity.value = ov > 0.5 ? 0.34 : 0.68;
  gl.horizonMist.position.set(camera.position.x, -7.2, camera.position.z - 22);

  gl.particles?.update(dt, dpr);
  renderer.render(scene, camera);

  // Проєкція інтерактивних хітбоксів та координат для Skyrim-тултипа й чистих HTML-підписів
  const hits = [];
  const labels = [];
  let activeAnchor = null;
  const worldTmp = new THREE.Vector3();

  gl.clusters.forEach((c) => {
    const isSel = c.stat.key === selectedStat;
    c.group.getWorldPosition(worldTmp);
    const center = projectPoint(worldTmp, w, h);
    if (center.visible) {
      const hitR = skyMode === 'overview' ? 46 : (isSel ? 120 : 66);
      hits.push({ kind: 'sphere', stat: c.stat.key, x: center.x, y: center.y, r: hitR });
      if (skyMode === 'overview' || (!isSel && Math.abs(wrapAngle(c.idx * (TWO_PI / 8) - gl.yaw)) < 1.1)) {
        const prog = getStatProgress(kov?.stats?.[c.stat.key]?.xp || 0);
        labels.push({
          kind: 'sphere', stat: c.stat.key, x: center.x, y: center.y + (skyMode === 'overview' ? 40 : 72),
          text: c.stat.short, sub: `Рів. ${prog.level}`, color: c.stat.color, active: isSel
        });
      }
    }
    if (!isSel || skyMode === 'overview') return;

    horizons.forEach((hObj, si) => {
      const m = c.starMeshes[si];
      if (!m) return;
      m.getWorldPosition(worldTmp);
      const pt = projectPoint(worldTmp, w, h);
      if (!pt.visible) return;
      const isStarSel = hObj.id === selectedHorizon && !selectedGoalId;
      hits.push({ kind: 'star', stat: c.stat.key, horizon: hObj.id, x: pt.x, y: pt.y, r: isMobile ? 28 : 24 });
      labels.push({
        kind: 'star', stat: c.stat.key, horizon: hObj.id, x: pt.x, y: pt.y + 18,
        text: hObj.short, color: c.stat.color, active: isStarSel
      });
      if (isStarSel) activeAnchor = { kind: 'star', stat: c.stat.key, horizon: hObj.id, x: pt.x, y: pt.y };
    });

    if (c.perkGroup.visible) {
      c.perkNodes.forEach((pn) => {
        pn.mesh.getWorldPosition(worldTmp);
        const pt = projectPoint(worldTmp, w, h);
        if (!pt.visible) return;
        const isGSel = selectedGoalId && pn.goal.id === selectedGoalId;
        hits.push({ kind: 'goal', stat: c.stat.key, horizon: pn.horizon, goalId: pn.goal.id, x: pt.x, y: pt.y, r: isMobile ? 22 : 18 });
        if (skyMode === 'zoom' || isGSel) {
          labels.push({
            kind: 'goal', stat: c.stat.key, goalId: pn.goal.id, x: pt.x, y: pt.y - 16,
            text: `${pn.goal.done ? '✓ ' : ''}${pn.goal.text.slice(0, 22)}${pn.goal.text.length > 22 ? '…' : ''}`,
            color: pn.goal.done ? '#34d399' : c.stat.color, active: isGSel, done: pn.goal.done
          });
        }
        if (isGSel) activeAnchor = { kind: 'goal', stat: c.stat.key, horizon: pn.horizon, goalId: pn.goal.id, x: pt.x, y: pt.y };
      });
    }
  });

  gl.hits = hits;
  stateCtx.onOverlayFrame?.({ w, h, labels, activeAnchor, hovered: gl.hovered });
}

export function unmountSkyWebGL() {
  if (gl.raf) { cancelAnimationFrame(gl.raf); gl.raf = 0; }
  if (gl.cleanup) { gl.cleanup(); gl.cleanup = null; }
  setSkyAmbientEnabled(false);
  gl.stateCtx = null;
}

export function mountSkyWebGL(placeholderCanvas, opts) {
  if (!placeholderCanvas?.parentElement) return false;
  if (!initWebGL()) return false;
  unmountSkyWebGL();

  const parent = placeholderCanvas.parentElement;
  if (placeholderCanvas !== gl.canvas) {
    parent.insertBefore(gl.canvas, placeholderCanvas);
    placeholderCanvas.remove();
  }

  gl.stateCtx = opts;
  const selIdx = STAT_INDEX[opts.selectedStat] ?? 0;
  gl.targetYaw = selIdx * (TWO_PI / 8);
  if (gl.time === 0) gl.yaw = gl.targetYaw;
  gl.targetZoom = opts.skyMode === 'zoom' ? 1 : 0;
  gl.targetOverview = opts.skyMode === 'overview' ? 1 : 0;
  if (opts.skyMode === 'panorama') { gl.targetOrbitX = 0; gl.targetOrbitY = 0; gl.targetZoomDist = 0; }
  setSkyAmbientEnabled(Boolean(opts.soundEnabled));

  const toLocal = (e) => {
    const r = gl.canvas.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top, r.width, r.height];
  };
  const pickHit = (x, y) => {
    for (const kind of ['goal', 'star', 'sphere']) {
      let best = null, bestD = Infinity;
      for (const h of gl.hits) {
        if (h.kind !== kind) continue;
        const d = Math.hypot(x - h.x, y - h.y);
        if (d <= h.r && d < bestD) { best = h; bestD = d; }
      }
      if (best) return best;
    }
    return null;
  };

  const onDown = (e) => {
    gl.dragging = true; gl.dragMoved = false;
    gl.dragStartX = e.clientX; gl.dragStartY = e.clientY;
    gl.dragBaseYaw = gl.yaw;
    try { gl.canvas.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
  };
  const onMove = (e) => {
    const [x, y, rw, rh] = toLocal(e);
    gl.targetCursorX = (x / Math.max(1, rw) - 0.5) * 2;
    gl.targetCursorY = (y / Math.max(1, rh) - 0.5) * 2;
    if (gl.dragging) {
      const dx = e.clientX - gl.dragStartX;
      const dy = e.clientY - gl.dragStartY;
      if (Math.hypot(dx, dy) > 6) gl.dragMoved = true;
      if (gl.dragMoved) {
        if (gl.stateCtx.skyMode === 'zoom' || gl.stateCtx.skyMode === 'overview') {
          gl.targetOrbitX = Math.max(-1.6, Math.min(1.6, gl.targetOrbitX + dx * 0.004));
          gl.targetOrbitY = Math.max(-0.95, Math.min(0.95, gl.targetOrbitY - dy * 0.004));
          gl.dragStartX = e.clientX; gl.dragStartY = e.clientY;
        } else if (gl.stateCtx.skyMode === 'panorama') {
          gl.yaw = gl.dragBaseYaw - dx * 0.0048;
          gl.targetOrbitY = Math.max(-0.85, Math.min(0.85, -dy * 0.004));
        }
      }
      return;
    }
    gl.hovered = pickHit(x, y);
    gl.canvas.style.cursor = gl.hovered ? 'pointer' : 'grab';
  };
  const onUp = (e) => {
    if (!gl.dragging) return;
    const moved = gl.dragMoved;
    gl.dragging = false; gl.dragMoved = false;
    if (moved) {
      if (gl.stateCtx.skyMode === 'panorama') {
        const nearest = ((Math.round(gl.yaw / (TWO_PI / 8)) % 8) + 8) % 8;
        const nextKey = KOVCHEG_STATS[nearest].key;
        if (nextKey !== gl.stateCtx.selectedStat) {
          playCelestialChime('glide', gl.stateCtx.soundEnabled);
          gl.stateCtx.onSelectSphere(nextKey);
        }
      }
      return;
    }
    const [x, y] = toLocal(e);
    const hit = pickHit(x, y);
    if (!hit) { gl.stateCtx.onClearPerkFocus?.(); return; }
    if (hit.kind === 'goal') {
      triggerWebGLStarEvent({ stat: hit.stat, horizon: hit.horizon, kind: 'goal-select' });
      playCelestialChime('star', gl.stateCtx.soundEnabled);
      gl.stateCtx.onSelectGoal ? gl.stateCtx.onSelectGoal(hit.stat, hit.horizon, hit.goalId) : gl.stateCtx.onToggleGoal(hit.stat, hit.horizon, hit.goalId);
    } else if (hit.kind === 'star') {
      triggerWebGLStarEvent({ stat: hit.stat, horizon: hit.horizon, kind: 'star-click' });
      playCelestialChime('star', gl.stateCtx.soundEnabled);
      gl.stateCtx.onSelectStar(hit.stat, hit.horizon, true);
    } else if (hit.kind === 'sphere') {
      if (hit.stat === gl.stateCtx.selectedStat && gl.stateCtx.skyMode !== 'zoom') {
        playCelestialChime('zoom', gl.stateCtx.soundEnabled);
        gl.stateCtx.onZoomSphere(hit.stat);
      } else if (hit.stat !== gl.stateCtx.selectedStat) {
        playCelestialChime('glide', gl.stateCtx.soundEnabled);
        gl.stateCtx.onSelectSphere(hit.stat, gl.stateCtx.skyMode === 'overview' ? 'panorama' : undefined);
      }
    }
  };
  const onDblClick = (e) => {
    const [x, y] = toLocal(e);
    const hit = pickHit(x, y);
    if (hit?.kind === 'goal') return;
    playCelestialChime('zoom', gl.stateCtx.soundEnabled);
    if (gl.stateCtx.skyMode === 'zoom') gl.stateCtx.onSetSkyMode('panorama');
    else gl.stateCtx.onZoomSphere(hit?.stat || gl.stateCtx.selectedStat);
  };
  const onWheel = (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      gl.targetZoomDist = Math.max(-3.6, Math.min(4.6, gl.targetZoomDist + Math.sign(e.deltaY) * 0.9));
      return;
    }
    if (Math.abs(e.deltaY) < 8 && Math.abs(e.deltaX) < 8) return;
    e.preventDefault();
    const now = performance.now();
    if (now - gl.lastWheelAt < 240) return;
    gl.lastWheelAt = now;
    const dir = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1;
    if (gl.stateCtx.skyMode === 'zoom' && gl.stateCtx.onStepHorizon) {
      playCelestialChime('star', gl.stateCtx.soundEnabled);
      gl.stateCtx.onStepHorizon(dir);
    } else {
      const nextKey = KOVCHEG_STATS[((STAT_INDEX[gl.stateCtx.selectedStat] ?? 0) + dir + 8) % 8].key;
      playCelestialChime('glide', gl.stateCtx.soundEnabled);
      gl.stateCtx.onSelectSphere(nextKey);
    }
  };
  const onLeave = () => { gl.hovered = null; gl.targetCursorX = 0; gl.targetCursorY = 0; };

  gl.paused = false;
  gl.lastTs = performance.now();
  const loop = (ts) => {
    if (gl.paused || !gl.stateCtx) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - gl.lastTs) / 1000));
    gl.lastTs = ts;
    stepAndRender(dt, gl.stateCtx);
    gl.raf = requestAnimationFrame(loop);
  };
  const onVis = () => {
    if (document.hidden) { gl.paused = true; setSkyAmbientEnabled(false); if (gl.raf) { cancelAnimationFrame(gl.raf); gl.raf = 0; } }
    else if (gl.paused) { gl.paused = false; setSkyAmbientEnabled(Boolean(gl.stateCtx?.soundEnabled)); gl.lastTs = performance.now(); gl.raf = requestAnimationFrame(loop); }
  };

  const binds = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['pointerleave', onLeave], ['dblclick', onDblClick]];
  binds.forEach(([ev, fn]) => gl.canvas.addEventListener(ev, fn));
  gl.canvas.addEventListener('wheel', onWheel, { passive: false });
  document.addEventListener('visibilitychange', onVis);
  gl.cleanup = () => {
    binds.forEach(([ev, fn]) => gl.canvas.removeEventListener(ev, fn));
    gl.canvas.removeEventListener('wheel', onWheel);
    document.removeEventListener('visibilitychange', onVis);
  };

  stepAndRender(0.016, opts);
  if (!document.hidden) gl.raf = requestAnimationFrame(loop);
  else gl.paused = true;
  return true;
}
