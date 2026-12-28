// GLSL-шейдери для WebGL 3D-неба Skyrim: обʼємні туманності fBm, північне сяйво, зірки з бліками та енергетичні лінії
import * as THREE from '../vendor/three.module.min.js';

const NOISE_GLSL = `
float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash21(i);
  float b = hash21(i + vec2(1.0, 0.0));
  float c = hash21(i + vec2(0.0, 1.0));
  float d = hash21(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0;
  float amp = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += amp * vnoise(p);
    p = rot * p * 2.04 + vec2(1.7, 9.2);
    amp *= 0.5;
  }
  return v;
}
`;

export function createStarfieldMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: 1 }
    },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      attribute float aLayer;
      attribute vec3 aColor;
      uniform float uTime;
      uniform float uPixelRatio;
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vLayer;
      void main() {
        vec3 pos = position;
        if (aLayer > 1.5) {
          pos.x += sin(uTime * 0.22 + aPhase) * 0.45;
          pos.y += cos(uTime * 0.18 + aPhase * 1.3) * 0.32;
        }
        vec4 mv = modelViewMatrix * vec4(pos, 1.0);
        float dist = max(6.0, -mv.z);
        gl_PointSize = clamp(aSize * uPixelRatio * (190.0 / dist), 1.1, 22.0);
        gl_Position = projectionMatrix * mv;
        vColor = aColor;
        vLayer = aLayer;
        float speed = aLayer < 0.5 ? 0.35 : (aLayer < 1.5 ? 1.15 : 0.7);
        vTwinkle = aLayer < 0.5 ? 0.68 : (0.58 + 0.42 * sin(uTime * speed + aPhase));
      }
    `,
    fragmentShader: `
      varying vec3 vColor;
      varying float vTwinkle;
      varying float vLayer;
      void main() {
        vec2 uv = gl_PointCoord - 0.5;
        float r = length(uv);
        if (r > 0.5) discard;
        float core = exp(-r * r * (vLayer > 1.5 ? 16.0 : 34.0));
        float halo = smoothstep(0.5, 0.0, r) * (vLayer > 1.5 ? 0.35 : 0.22);
        float crossRay = vLayer > 0.5 && vLayer < 1.5
          ? (exp(-abs(uv.x) * 26.0) * exp(-abs(uv.y) * 5.0) + exp(-abs(uv.y) * 26.0) * exp(-abs(uv.x) * 5.0)) * 0.32
          : 0.0;
        float alpha = (core + halo + crossRay) * vTwinkle;
        gl_FragColor = vec4(vColor + vec3(core * 0.45), clamp(alpha, 0.0, 1.0));
      }
    `
  });
}

export function createNebulaMaterial(c1Hex, c2Hex, seed = 0) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor1: { value: new THREE.Color(c1Hex) },
      uColor2: { value: new THREE.Color(c2Hex) },
      uSeed: { value: seed },
      uAlpha: { value: 0.72 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${NOISE_GLSL}
      uniform float uTime;
      uniform vec3 uColor1;
      uniform vec3 uColor2;
      uniform float uSeed;
      uniform float uAlpha;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        vec2 drift = vec2(uTime * 0.018, -uTime * 0.012);
        float n1 = fbm(p * 2.2 + vec2(uSeed * 3.1, uSeed * 1.7) + drift);
        float n2 = fbm(p * 4.1 - drift * 1.4 + vec2(n1 * 1.4, -n1 * 0.9));
        float lobeA = exp(-dot(p - vec2(-0.28, 0.14), p - vec2(-0.28, 0.14)) * 3.1);
        float lobeB = exp(-dot(p - vec2(0.32, -0.18), p - vec2(0.32, -0.18)) * 3.4);
        float lobeC = exp(-dot(p - vec2(0.06, 0.28), p - vec2(0.06, 0.28)) * 4.2);
        float shape = (lobeA * 0.92 + lobeB * 0.88 + lobeC * 0.74) * smoothstep(1.0, 0.18, r);
        float cloud = shape * smoothstep(0.16, 0.78, n1 * 0.64 + n2 * 0.58);
        // Темніший контрастний центр, щоб зірки й лінії сузірʼя світилися поверх фону
        float hollow = mix(0.16, 1.0, smoothstep(0.06, 0.56, r));
        vec3 col = mix(uColor1, uColor2, clamp(n2 * 1.15 + p.x * 0.25, 0.0, 1.0));
        col += vec3(0.16, 0.22, 0.34) * pow(max(0.0, n2 - 0.46), 2.0);
        float alpha = clamp(cloud * hollow * uAlpha * 0.78, 0.0, 0.72);
        gl_FragColor = vec4(col * alpha * 1.12, alpha);
      }
    `
  });
}

export function createAuroraMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor1: { value: new THREE.Color('#38bdf8') },
      uColor2: { value: new THREE.Color('#a855f7') },
      uOpacity: { value: 0.22 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${NOISE_GLSL}
      uniform float uTime;
      uniform vec3 uColor1;
      uniform vec3 uColor2;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float wave = sin(vUv.x * 9.0 + uTime * 0.28) * 0.14 + sin(vUv.x * 17.0 - uTime * 0.19) * 0.06;
        float y = vUv.y + wave;
        float band = smoothstep(0.04, 0.42, y) * smoothstep(0.98, 0.38, y);
        float curtain = fbm(vec2(vUv.x * 7.5 + uTime * 0.05, vUv.y * 1.6 - uTime * 0.03));
        float rays = 0.52 + 0.48 * sin(vUv.x * 46.0 + curtain * 5.0 + uTime * 0.4);
        float edgeFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.86, vUv.x);
        float a = clamp(band * smoothstep(0.22, 0.74, curtain) * rays * edgeFade * uOpacity * 1.6, 0.0, 0.78);
        vec3 col = mix(uColor1, uColor2, clamp(vUv.y * 1.15 + curtain * 0.35, 0.0, 1.0)) * 1.35;
        gl_FragColor = vec4(col * a, a);
      }
    `
  });
}

export function createNodeStarMaterial(colorHex) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uState: { value: 0 }, // 0=empty, 1=planned, 2=completed, 3=selected
      uHover: { value: 0 },
      uAlpha: { value: 1 },
      uFlash: { value: 0 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uState;
      uniform float uHover;
      uniform float uAlpha;
      uniform float uFlash;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float r = length(p);
        if (r > 1.0) discard;
        float isPlanned = step(0.5, uState);
        float isDone = step(1.5, uState);
        float isSel = step(2.5, uState);
        float pulse = 1.0 + 0.08 * sin(uTime * 2.6);

        float coreSharp = mix(30.0, mix(18.0, 11.5, isDone), isPlanned);
        float core = exp(-r * r * coreSharp) * mix(0.55, 1.48, isPlanned) * (1.0 + uHover * 0.42);
        float halo = exp(-r * mix(4.6, 2.35, isDone)) * mix(0.24, mix(0.68, 0.96, isDone), isPlanned);

        // 4-променевий дифракційний блік
        float ray4 = (exp(-abs(p.x) * 24.0) * exp(-abs(p.y) * 2.9) + exp(-abs(p.y) * 24.0) * exp(-abs(p.x) * 2.9))
          * (isPlanned * 0.92 + isDone * 0.28 + uHover * 0.42) * pulse;
        // Додаткові 4 діагональні промені для прокачаної/обраної зірки
        vec2 d = vec2(p.x + p.y, p.x - p.y) * 0.7071;
        float rayDiag = (exp(-abs(d.x) * 30.0) * exp(-abs(d.y) * 4.4) + exp(-abs(d.y) * 30.0) * exp(-abs(d.x) * 4.4))
          * (isDone * 0.56 + isSel * 0.25);

        // Тонкі зустрічні астролябійні дуги для обраної зірки
        float ring = 0.0;
        if (isSel > 0.5) {
          float ang = atan(p.y, p.x);
          float r1 = exp(-pow((r - 0.62) * 38.0, 2.0)) * smoothstep(0.15, 0.55, sin(ang * 2.0 + uTime * 1.15));
          float r2 = exp(-pow((r - 0.78) * 42.0, 2.0)) * smoothstep(0.2, 0.6, sin(ang * 3.0 - uTime * 0.85));
          ring = (r1 * 0.85 + r2 * 0.55) * (0.85 + 0.15 * sin(uTime * 3.2));
        }

        // Ударна хвиля при події
        float shock = 0.0;
        if (uFlash > 0.01) {
          float sr = mix(0.18, 0.95, 1.0 - uFlash);
          shock = exp(-pow((r - sr) * 22.0, 2.0)) * uFlash * 1.3;
        }

        float intensity = (core + halo + ray4 + rayDiag + ring + shock) * smoothstep(1.0, 0.82, r);
        vec3 col = mix(uColor, vec3(1.0, 0.98, 0.94), clamp(core * 0.82 + ring * 0.45 + shock * 0.6, 0.0, 1.0));
        float a = clamp(intensity * uAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col * a, a);
      }
    `
  });
}

export function createEdgeBeamMaterial(colorHex) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(colorHex) },
      uAlpha: { value: 0.5 },
      uPulseSpeed: { value: 0.32 },
      uPulseStrength: { value: 0.45 }
    },
    vertexShader: `
      attribute float aDist;
      attribute float aStrength;
      varying float vDist;
      varying float vStrength;
      void main() {
        vDist = aDist;
        vStrength = aStrength;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uAlpha;
      uniform float uPulseSpeed;
      uniform float uPulseStrength;
      varying float vDist;
      varying float vStrength;
      void main() {
        float t = fract(vDist - uTime * uPulseSpeed);
        float comet = exp(-pow((t - 0.5) * 12.0, 2.0)) * uPulseStrength * step(0.35, vStrength);
        vec3 col = mix(uColor, vec3(1.0, 0.99, 0.95), clamp(comet * 0.9 + vStrength * 0.38, 0.0, 1.0));
        float a = clamp((0.36 + vStrength * 0.64 + comet) * uAlpha, 0.0, 1.0);
        gl_FragColor = vec4(col * (0.9 + a * 0.6), a);
      }
    `
  });
}

export function createHorizonMistMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color('#38bdf8') },
      uOpacity: { value: 0.45 }
    },
    vertexShader: `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      ${NOISE_GLSL}
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float ridge = 0.28 + 0.11 * sin(vUv.x * 11.0 + 0.8) + 0.06 * sin(vUv.x * 23.0 + 2.1) + 0.035 * fbm(vec2(vUv.x * 8.0, 1.2));
        float mist = smoothstep(0.82, 0.0, vUv.y) * (0.62 + 0.38 * fbm(vec2(vUv.x * 4.5 + uTime * 0.02, vUv.y * 2.5)));
        float mountain = smoothstep(ridge + 0.015, ridge - 0.01, vUv.y);
        vec3 mistCol = mix(vec3(0.03, 0.06, 0.14), uColor * 0.78, 0.62);
        vec3 mtnCol = vec3(0.014, 0.024, 0.052);
        vec3 col = mix(mistCol, mtnCol, mountain * 0.84);
        float a = max(mist * uOpacity, mountain * 0.86) * smoothstep(0.0, 0.06, vUv.x) * smoothstep(1.0, 0.94, vUv.x);
        gl_FragColor = vec4(col, clamp(a, 0.0, 0.94));
      }
    `
  });
}
