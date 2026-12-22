// GLSL-шейдери неба й океану, пресети атмосфери та процедурні текстури хмар/сяйва для 3D-світу Ковчега
import * as THREE from '../vendor/three.module.min.js';

export const ATMOSPHERE_MODES = [
  { id: 'auto',   label: 'Авто' },
  { id: 'dawn',   label: 'Світанок' },
  { id: 'sunset', label: 'Захід' },
  { id: 'night',  label: 'Ніч' },
  { id: 'storm',  label: 'Шторм' }
];

export const SKY_PRESETS = {
  dawn:   { zenith: 0x102240, mid: 0x2a3f68, horizon: 0xd48b5c, sun: 0xffd28a, sunDir: [0.55, 0.22, -0.80], seaDeep: 0x071a2b, seaCrest: 0x3b7694, cloud: 0x8ea4c2, cloudRim: 0xf4c49a, fog: 0x1b2c44, stars: 0.38, keyInt: 1.75, hemiInt: 1.05 },
  day:    { zenith: 0x0b2342, mid: 0x1b456e, horizon: 0x6ba2be, sun: 0xfff0c4, sunDir: [0.42, 0.56, -0.71], seaDeep: 0x061b2e, seaCrest: 0x2d7b99, cloud: 0xa4c0d4, cloudRim: 0xfff4de, fog: 0x18344e, stars: 0.08, keyInt: 1.90, hemiInt: 1.15 },
  sunset: { zenith: 0x0a1026, mid: 0x242142, horizon: 0xc96844, sun: 0xffaa5c, sunDir: [-0.58, 0.16, -0.80], seaDeep: 0x071828, seaCrest: 0x295f78, cloud: 0x565e78, cloudRim: 0xf5a673, fog: 0x142034, stars: 0.58, keyInt: 1.65, hemiInt: 0.94 },
  night:  { zenith: 0x040812, mid: 0x0a162b, horizon: 0x162b46, sun: 0xb9e4ff, sunDir: [-0.36, 0.38, -0.85], seaDeep: 0x040d1a, seaCrest: 0x1c536e, cloud: 0x1b2f48, cloudRim: 0x6db3d6, fog: 0x081322, stars: 0.95, keyInt: 1.42, hemiInt: 0.88 },
  storm:  { zenith: 0x050912, mid: 0x0c1626, horizon: 0x1b2c3d, sun: 0x769db8, sunDir: [-0.25, 0.30, -0.92], seaDeep: 0x030a14, seaCrest: 0x235269, cloud: 0x162233, cloudRim: 0x52738c, fog: 0x0b1522, stars: 0.05, keyInt: 0.98, hemiInt: 0.74 }
};

export const THEME_TINTS = {
  obsidian:  { sky: 0x0d1a30, accent: 0x38d9c0, blend: 0.24 },
  brass:     { sky: 0x2b190f, accent: 0xf59e0b, blend: 0.30 },
  parchment: { sky: 0x382818, accent: 0xebd08c, blend: 0.22 },
  oled:      { sky: 0x02060c, accent: 0x00e5a0, blend: 0.42 }
};

export const SKY_VERT = `
varying vec3 vWorldDir;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldDir = normalize(wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const SKY_FRAG = `
uniform vec3 uZenith;
uniform vec3 uMid;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform vec3 uAuroraColor;
uniform float uTime;
uniform float uAurora;
uniform float uLightning;
varying vec3 vWorldDir;
void main() {
  vec3 dir = normalize(vWorldDir);
  float h = clamp(dir.y, -0.25, 1.0);
  vec3 col = mix(uHorizon, uMid, smoothstep(-0.08, 0.24, h));
  col = mix(col, uZenith, smoothstep(0.18, 0.82, h));
  col = mix(col, uHorizon * 0.45, smoothstep(0.02, -0.22, dir.y) * 0.65);
  float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
  col += uSunColor * (pow(sunDot, 10.0) * 0.42 + pow(sunDot, 90.0) * 0.55 + smoothstep(0.9965, 0.9992, sunDot) * 1.15);
  float band = sin(dir.x * 5.0 + uTime * 0.18 + sin(dir.z * 3.2 - uTime * 0.11)) * 0.5 + 0.5;
  float aurMask = smoothstep(0.16, 0.48, dir.y) * smoothstep(0.86, 0.42, dir.y) * pow(band, 3.0);
  col += uAuroraColor * aurMask * uAurora * 0.24;
  col += vec3(0.58, 0.78, 0.96) * uLightning * (0.35 + 0.65 * smoothstep(-0.1, 0.5, dir.y));
  gl_FragColor = vec4(col, 1.0);
}`;

export const OCEAN_VERT = `
uniform float uTime;
uniform float uStorm;
uniform float uSpeed;
varying vec3 vPos;
varying float vCrest;
void main() {
  vec3 p = position;
  float drift = uTime * (1.35 + uSpeed * 1.8);
  float amp = 0.28 + uStorm * 0.42;
  float h = sin(p.x * 0.13 + p.y * 0.08 + drift * 0.95) * amp
          + cos(p.x * 0.07 - p.y * 0.19 - drift * 1.25) * (amp * 0.72)
          + sin((p.x + p.y) * 0.24 + drift * 1.65) * (amp * 0.35);
  p.z += h;
  vCrest = clamp((h / max(0.25, amp * 1.65)) * 0.5 + 0.5, 0.0, 1.0);
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vPos = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

export const OCEAN_FRAG = `
uniform float uTime;
uniform vec3 uSeaDeep;
uniform vec3 uSeaCrest;
uniform vec3 uHorizon;
uniform vec3 uSunColor;
uniform vec3 uSunDir;
uniform float uStorm;
uniform float uSpeed;
uniform float uLightning;
varying vec3 vPos;
varying float vCrest;

float waveLayer(vec2 p, float t) {
  float a = sin(p.x * 0.48 + p.y * 0.22 + t * 1.15);
  float b = cos(p.x * 0.26 - p.y * 0.62 - t * 1.45);
  float c = sin((p.x * 0.82 - p.y * 0.54) + t * 1.95) * 0.55;
  float d = cos((p.x * 1.35 + p.y * 1.12) - t * 2.35) * 0.30;
  return (a + b + c + d) * 0.35;
}

void main() {
  float t = uTime * (1.1 + uSpeed * 1.65);
  vec2 uv = vPos.xz + vec2(0.0, -t * (1.8 + uSpeed * 3.5));
  float e = 0.22;
  float h0 = waveLayer(uv, t);
  float hx = waveLayer(uv + vec2(e, 0.0), t);
  float hz = waveLayer(uv + vec2(0.0, e), t);
  vec3 nrm = normalize(vec3((h0 - hx) * (1.45 + uStorm * 0.9), 1.0, (h0 - hz) * (1.45 + uStorm * 0.9)));

  vec3 viewDir = normalize(cameraPosition - vPos);
  float fresnel = pow(1.0 - max(dot(viewDir, nrm), 0.0), 2.8);
  float swell = clamp(vCrest * 0.55 + (h0 * 0.5 + 0.5) * 0.55, 0.0, 1.0);
  vec3 base = mix(uSeaDeep, uSeaCrest, smoothstep(0.24, 0.86, swell));
  vec3 col = mix(base, mix(uSeaCrest, uHorizon, 0.38) * (0.55 + 0.55 * fresnel), fresnel * 0.52);

  // Sparkling sunlight / moonlight ripples across ocean waves
  vec3 halfV = normalize(normalize(uSunDir) + viewDir);
  col += uSunColor * pow(max(dot(nrm, halfV), 0.0), 34.0) * (0.85 - uStorm * 0.25);

  // Crisp painterly whitecap sea-foam streaks on wave ridges (reference look!)
  float ridge = smoothstep(0.56 - uStorm * 0.12, 0.88, h0 * 0.55 + 0.45) * smoothstep(0.42, 0.82, swell);
  float streak = smoothstep(0.35, 0.85, sin(uv.x * 1.9 + uv.y * 0.9 + h0 * 4.0) * 0.5 + 0.5);
  col = mix(col, vec3(0.76, 0.88, 0.94), ridge * (0.36 + streak * 0.34 + uStorm * 0.22));
  col += vec3(0.42, 0.66, 0.86) * uLightning * 0.42;

  float dist = length(vPos.xz);
  float edgeFade = 1.0 - smoothstep(46.0, 128.0, dist);
  col = mix(mix(uSeaDeep, uHorizon, 0.48), col, smoothstep(108.0, 22.0, dist));
  gl_FragColor = vec4(col, edgeFade * 0.98);
}`;

export function makeCloudTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const puffs = [[64, 68, 42, 0.52], [40, 74, 30, 0.45], [88, 74, 30, 0.45], [52, 54, 28, 0.50], [76, 56, 26, 0.46], [64, 46, 22, 0.36]];
  for (const [x, y, r, a] of puffs) {
    const g = ctx.createRadialGradient(x, y - r * 0.15, r * 0.08, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.55, `rgba(220,232,248,${(a * 0.55).toFixed(3)})`);
    g.addColorStop(1, 'rgba(180,200,225,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(255,245,220,0.65)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function resolveAutoTimeBucket() {
  const hr = new Date().getHours();
  if (hr >= 5 && hr <= 9) return 'dawn';
  if (hr >= 10 && hr <= 16) return 'day';
  if (hr >= 17 && hr <= 20) return 'sunset';
  return 'night';
}
