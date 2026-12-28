// 3D-іскри наднової, космічний Web Audio ембієнт-дрон та кінематографічний банер «Рівень підвищено!»
import * as THREE from '../vendor/three.module.min.js';
import { escapeHtml } from './utils.js';

const MAX_SPARKS = 180;

export function createSkyParticles(scene) {
  const pos = new Float32Array(MAX_SPARKS * 3);
  const vel = new Float32Array(MAX_SPARKS * 3);
  const col = new Float32Array(MAX_SPARKS * 3);
  const life = new Float32Array(MAX_SPARKS);
  const maxLife = new Float32Array(MAX_SPARKS);
  const size = new Float32Array(MAX_SPARKS);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(MAX_SPARKS), 1));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uPixelRatio: { value: 1 } },
    vertexShader: `
      attribute vec3 aColor;
      attribute float aAlpha;
      attribute float aSize;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vColor = aColor;
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(4.0, -mv.z);
        gl_PointSize = aAlpha > 0.01 ? clamp(aSize * uPixelRatio * (160.0 / dist), 1.5, 26.0) : 0.0;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec2 uv = gl_PointCoord - 0.5;
        float r = length(uv);
        if (r > 0.5) discard;
        float core = exp(-r * r * 28.0);
        float halo = smoothstep(0.5, 0.0, r) * 0.45;
        float a = (core + halo) * vAlpha;
        gl_FragColor = vec4(vColor + vec3(core * 0.55), clamp(a, 0.0, 1.0));
      }
    `
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  scene.add(points);

  let cursor = 0;

  function emit(worldPos, colorHex = '#38bdf8', count = 48, speed = 3.8) {
    if (!worldPos) return;
    const baseCol = new THREE.Color(colorHex);
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < count; i++) {
      const idx = cursor;
      cursor = (cursor + 1) % MAX_SPARKS;
      pos[idx * 3] = worldPos.x;
      pos[idx * 3 + 1] = worldPos.y;
      pos[idx * 3 + 2] = worldPos.z;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      const sp = speed * (0.35 + Math.random() * 0.95);
      vel[idx * 3] = Math.sin(ph) * Math.cos(th) * sp;
      vel[idx * 3 + 1] = Math.cos(ph) * sp;
      vel[idx * 3 + 2] = Math.sin(ph) * Math.sin(th) * sp * 0.7;
      const c = i % 3 === 0 ? white : baseCol;
      col[idx * 3] = c.r; col[idx * 3 + 1] = c.g; col[idx * 3 + 2] = c.b;
      const ml = 0.7 + Math.random() * 0.85;
      life[idx] = ml;
      maxLife[idx] = ml;
      size[idx] = 2.0 + Math.random() * 3.4;
    }
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
  }

  function update(dt, dpr = 1) {
    mat.uniforms.uPixelRatio.value = dpr;
    const alphaAttr = geo.attributes.aAlpha;
    const posAttr = geo.attributes.position;
    let active = false;
    const drag = Math.pow(0.24, dt);
    for (let i = 0; i < MAX_SPARKS; i++) {
      if (life[i] <= 0) {
        if (alphaAttr.array[i] !== 0) { alphaAttr.array[i] = 0; active = true; }
        continue;
      }
      active = true;
      life[i] = Math.max(0, life[i] - dt);
      vel[i * 3] *= drag;
      vel[i * 3 + 1] = vel[i * 3 + 1] * drag + dt * 0.35;
      vel[i * 3 + 2] *= drag;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const t = life[i] / (maxLife[i] || 1);
      alphaAttr.array[i] = t * t;
    }
    if (active) {
      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }
  }

  function dispose() {
    scene.remove(points);
    geo.dispose();
    mat.dispose();
  }

  return { emit, update, dispose };
}

// Космічний Web Audio ембієнт-дрон (глибокий гармонічний пад у стилі Skyrim)
let drone = null;

function ensureDrone() {
  if (drone) return drone;
  if (typeof window === 'undefined') return null;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  try {
    const ctx = new AC();
    const master = ctx.createGain();
    master.gain.value = 0.0001;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.4;

    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.frequency.value = 0.09;
    lfoGain.gain.value = 140;
    lfo.connect(lfoGain).connect(filter.frequency);
    lfo.start();

    const freqs = [55, 82.41, 164.81, 220];
    const oscs = freqs.map((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = i < 2 ? 'sine' : 'triangle';
      o.frequency.value = f;
      o.detune.value = (i - 1.5) * 4.5;
      g.gain.value = i < 2 ? 0.32 : 0.12;
      o.connect(g).connect(filter);
      o.start();
      return o;
    });

    filter.connect(master).connect(ctx.destination);
    drone = { ctx, master, oscs, lfo, active: false };
    return drone;
  } catch (_) {
    return null;
  }
}

export function setSkyAmbientEnabled(enabled) {
  const want = Boolean(enabled && (typeof document === 'undefined' || !document.hidden));
  if (!want && !drone) return;
  const d = ensureDrone();
  if (!d) return;
  try {
    if (want && d.ctx.state === 'suspended') d.ctx.resume();
    const now = d.ctx.currentTime;
    d.master.gain.cancelScheduledValues(now);
    d.master.gain.setValueAtTime(Math.max(0.0001, d.master.gain.value), now);
    d.master.gain.exponentialRampToValueAtTime(want ? 0.042 : 0.0001, now + (want ? 1.1 : 0.55));
    d.active = want;
  } catch (_) {}
}

export function showSkyLevelUpBanner(viewportEl, { sphereName, constellationName, level, color = '#d4a853' }) {
  if (!viewportEl || typeof document === 'undefined') return;
  viewportEl.querySelector('.sky-lvlup-banner')?.remove();
  const el = document.createElement('div');
  el.className = 'sky-lvlup-banner';
  el.style.setProperty('--st-color', color);
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = `
    <div class="sky-lvlup-kicker">✦ Рівень підвищено · ${escapeHtml(constellationName || '')}</div>
    <div class="sky-lvlup-title">${escapeHtml(sphereName || '')} <span class="sky-lvlup-num tabular">Рів. ${Number(level) || 1}</span></div>
    <div class="sky-lvlup-rule"></div>`;
  viewportEl.appendChild(el);
  setTimeout(() => { el.classList.add('is-leaving'); }, 2900);
  setTimeout(() => { el.remove(); }, 3500);
}
