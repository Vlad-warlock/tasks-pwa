// Живий навколишній 3D-світ Ковчега: GLSL Sky Dome, анімований океан, об’ємні хмари, .glb острови, шторм і спринт-потоки
import * as THREE from '../vendor/three.module.min.js';
import {
  ATMOSPHERE_MODES, SKY_PRESETS, THEME_TINTS,
  SKY_VERT, SKY_FRAG, OCEAN_VERT, OCEAN_FRAG,
  makeCloudTexture, makeGlowTexture, resolveAutoTimeBucket
} from './ark-world-shaders.js';
export { ATMOSPHERE_MODES };

export function createArkWorldEnv({ scene, gltfLoader, lights, themeMode = 'obsidian' }) {
  const root = new THREE.Group();
  const isCompact = typeof window !== 'undefined' && window.innerWidth < 720;
  const cloudTex = makeCloudTexture();
  const glowTex = makeGlowTexture();

  // 1. Custom GLSL Atmospheric Sky Dome
  const skyUniforms = {
    uZenith:      { value: new THREE.Color(SKY_PRESETS.night.zenith) },
    uMid:         { value: new THREE.Color(SKY_PRESETS.night.mid) },
    uHorizon:     { value: new THREE.Color(SKY_PRESETS.night.horizon) },
    uSunColor:    { value: new THREE.Color(SKY_PRESETS.night.sun) },
    uSunDir:      { value: new THREE.Vector3(...SKY_PRESETS.night.sunDir).normalize() },
    uAuroraColor: { value: new THREE.Color(0x38d9c0) },
    uTime:        { value: 0 },
    uAurora:      { value: 0.7 },
    uLightning:   { value: 0 }
  };
  const skyGeo = new THREE.SphereGeometry(175, 28, 18);
  const skyMat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, uniforms: skyUniforms,
    side: THREE.BackSide, depthWrite: false, fog: false
  });
  root.add(new THREE.Mesh(skyGeo, skyMat));

  // 2. Animated GLSL Ocean Far Below (Y = -9.8)
  const oceanUniforms = {
    uTime:      { value: 0 },
    uStorm:     { value: 0 },
    uSpeed:     { value: 0 },
    uSeaDeep:   { value: new THREE.Color(SKY_PRESETS.night.seaDeep) },
    uSeaCrest:  { value: new THREE.Color(SKY_PRESETS.night.seaCrest) },
    uHorizon:   { value: new THREE.Color(SKY_PRESETS.night.horizon) },
    uSunColor:  { value: new THREE.Color(SKY_PRESETS.night.sun) },
    uSunDir:    { value: new THREE.Vector3(...SKY_PRESETS.night.sunDir).normalize() },
    uLightning: { value: 0 }
  };
  const oceanGeo = new THREE.PlaneGeometry(265, 265, isCompact ? 42 : 68, isCompact ? 42 : 68);
  const oceanMat = new THREE.ShaderMaterial({
    vertexShader: OCEAN_VERT, fragmentShader: OCEAN_FRAG, uniforms: oceanUniforms,
    transparent: true, depthWrite: true, fog: false
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.rotation.x = -Math.PI / 2;
  oceanMesh.position.y = -6.2;
  root.add(oceanMesh);

  // 3. Multi-Layer Volumetric Soft Cloud Deck (frames viewport flanks & horizon while revealing ocean under keel!)
  const cloudCount = isCompact ? 30 : 48;
  const cloudMatLow = new THREE.SpriteMaterial({ map: cloudTex, color: 0x3b4f6e, transparent: true, opacity: 0.36, depthWrite: false });
  const cloudMatHigh = new THREE.SpriteMaterial({ map: cloudTex, color: 0x7b92b5, transparent: true, opacity: 0.26, depthWrite: false });
  const clouds = [];
  for (let i = 0; i < cloudCount; i++) {
    const isLow = i < Math.floor(cloudCount * 0.55);
    const sp = new THREE.Sprite(isLow ? cloudMatLow : cloudMatHigh);
    const side = (i % 2 === 0 ? 1 : -1);
    const laneX = isLow
      ? side * (8.5 + Math.random() * 38)
      : side * (11.5 + Math.random() * 32);
    const y = isLow ? (-5.2 + Math.random() * 2.6) : (-1.8 + Math.random() * 5.2);
    const z = (Math.random() - 0.5) * 94;
    const sc = isLow ? (11 + Math.random() * 12) : (7.0 + Math.random() * 8.5);
    sp.position.set(laneX, y, z);
    sp.scale.set(sc * 1.75, sc * 0.68, 1);
    root.add(sp);
    clouds.push({ sp, baseY: y, speed: (isLow ? 0.65 : 1.15) + Math.random() * 0.75, phase: Math.random() * 6.28, isLow });
  }

  // 4. Twinkling High-Dome 3D Starfield
  const starN = isCompact ? 170 : 320;
  const starPos = new Float32Array(starN * 3);
  for (let i = 0; i < starN; i++) {
    const r = 95 + Math.random() * 55;
    const th = Math.random() * Math.PI * 2;
    const ph = 0.08 + Math.random() * (Math.PI * 0.46);
    starPos[i * 3]     = Math.cos(th) * Math.cos(ph) * r;
    starPos[i * 3 + 1] = Math.sin(ph) * r + 2;
    starPos[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const starMat = new THREE.PointsMaterial({ map: glowTex, color: 0xe6f0ff, size: 1.15, transparent: true, opacity: 0.78, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const stars = new THREE.Points(starGeo, starMat);
  root.add(stars);

  // 5. Sculpted Blender .glb Floating Sky-Islands on the Horizon (4 unique placements)
  const islandGroup = new THREE.Group();
  root.add(islandGroup);
  const islands = [];
  const islandSpecs = [
    { url: './assets/kovcheg/sky-island-citadel.glb?v=1', pos: [-26.0,  0.4, -24.0], scale: 1.28, rotY: 0.55, bob: 0.34 },
    { url: './assets/kovcheg/sky-island-spire.glb?v=1',   pos: [ 27.0,  1.2, -21.0], scale: 1.18, rotY: -0.9, bob: 0.30 },
    { url: './assets/kovcheg/sky-island-spire.glb?v=1',   pos: [-32.0, -1.6,  21.0], scale: 1.05, rotY: 2.1,  bob: 0.28 },
    { url: './assets/kovcheg/sky-island-citadel.glb?v=1', pos: [ 31.0, -0.4,  26.0], scale: 1.14, rotY: -2.4, bob: 0.32 }
  ];
  const glbCache = new Map();
  const mountIsland = (sp, srcScene) => {
    const clone = srcScene.clone(true);
    clone.position.set(...sp.pos);
    clone.scale.setScalar(sp.scale);
    clone.rotation.y = sp.rotY;
    islandGroup.add(clone);
    islands.push({ mesh: clone, baseY: sp.pos[1], bob: sp.bob, phase: sp.rotY * 2.1 });
  };
  if (gltfLoader) {
    for (const sp of islandSpecs) {
      if (glbCache.has(sp.url)) {
        glbCache.get(sp.url).then((s) => s && mountIsland(sp, s));
      } else {
        const p = new Promise((resolve) => {
          gltfLoader.load(sp.url, (g) => resolve(g.scene), undefined, () => resolve(null));
        });
        glbCache.set(sp.url, p);
        p.then((s) => s && mountIsland(sp, s));
      }
    }
  }

  // 6. Subtle Course Beacon Arc to Forward Horizon Island (ONLY visible when an active goal island exists)
  const courseCurve = new THREE.QuadraticBezierCurve3(
    new THREE.Vector3(0, 1.35, -4.6),
    new THREE.Vector3(-12.5, 5.4, -14.5),
    new THREE.Vector3(-25.5, 3.8, -23.5)
  );
  const courseMat = new THREE.MeshBasicMaterial({ color: 0xf5c869, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false });
  const courseArc = new THREE.Mesh(new THREE.TubeGeometry(courseCurve, 36, 0.032, 6, false), courseMat);
  const courseOrb = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffe49e, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false }));
  courseOrb.scale.set(0.75, 0.75, 1);
  const courseGroup = new THREE.Group();
  courseGroup.add(courseArc, courseOrb);
  courseGroup.visible = false;
  root.add(courseGroup);

  // 7. Twin Turbine Aether Wake Trail Particles (streaming aft from both nacelles)
  const wakeN = isCompact ? 56 : 96;
  const wakePos = new Float32Array(wakeN * 3);
  const wakeLife = new Float32Array(wakeN);
  const wakeSide = new Int8Array(wakeN);
  const respawnWake = (i, initFrac = 0) => {
    const s = (i % 2 === 0) ? -1 : 1;
    wakeSide[i] = s;
    wakeLife[i] = initFrac;
    wakePos[i * 3]     = s * 2.92 + (Math.random() - 0.5) * 0.28;
    wakePos[i * 3 + 1] = -0.04 + (Math.random() - 0.5) * 0.24;
    wakePos[i * 3 + 2] = 2.85 + initFrac * 8.0;
  };
  for (let i = 0; i < wakeN; i++) respawnWake(i, Math.random());
  const wakeGeo = new THREE.BufferGeometry();
  wakeGeo.setAttribute('position', new THREE.BufferAttribute(wakePos, 3));
  const wakeMat = new THREE.PointsMaterial({ map: glowTex, color: 0x38e4d0, size: 0.62, transparent: true, opacity: 0.58, depthWrite: false, blending: THREE.AdditiveBlending });
  root.add(new THREE.Points(wakeGeo, wakeMat));

  // 8. Calm Floating Aether Embers / Sky Motes
  const moteN = isCompact ? 34 : 64;
  const motePos = new Float32Array(moteN * 3);
  for (let i = 0; i < moteN; i++) {
    motePos[i * 3]     = (Math.random() - 0.5) * 20;
    motePos[i * 3 + 1] = -1.5 + Math.random() * 8.5;
    motePos[i * 3 + 2] = (Math.random() - 0.5) * 20;
  }
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(motePos, 3));
  const moteMat = new THREE.PointsMaterial({ map: glowTex, color: 0xffd584, size: 0.28, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending });
  root.add(new THREE.Points(moteGeo, moteMat));

  // 9. Storm Rain Streaks (LineSegments, shown only when storm active)
  const rainN = isCompact ? 120 : 240;
  const rainPos = new Float32Array(rainN * 6);
  const resetDrop = (i, randY = false) => {
    const x = (Math.random() - 0.5) * 30;
    const y = randY ? (-3 + Math.random() * 19) : (13 + Math.random() * 4);
    const z = (Math.random() - 0.5) * 28;
    rainPos[i * 6]     = x;        rainPos[i * 6 + 1] = y;        rainPos[i * 6 + 2] = z;
    rainPos[i * 6 + 3] = x - 0.14; rainPos[i * 6 + 4] = y - 1.15; rainPos[i * 6 + 5] = z + 0.45;
  };
  for (let i = 0; i < rainN; i++) resetDrop(i, true);
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.LineBasicMaterial({ color: 0x9ec5e6, transparent: true, opacity: 0.0, depthWrite: false });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.visible = false;
  root.add(rainLines);

  // 10. Focus Sprint Wind Speed-Lines ("Повний вперед" when Focus Timer runs)
  const windN = isCompact ? 24 : 44;
  const windPos = new Float32Array(windN * 6);
  const resetWind = (i, randZ = false) => {
    const ang = Math.random() * Math.PI * 2;
    const rad = 4.6 + Math.random() * 8.5;
    const x = Math.cos(ang) * rad;
    const y = -0.8 + Math.random() * 6.4;
    const z = randZ ? ((Math.random() - 0.5) * 34) : (-16 - Math.random() * 8);
    windPos[i * 6]     = x; windPos[i * 6 + 1] = y; windPos[i * 6 + 2] = z;
    windPos[i * 6 + 3] = x; windPos[i * 6 + 4] = y; windPos[i * 6 + 5] = z + 3.2;
  };
  for (let i = 0; i < windN; i++) resetWind(i, true);
  const windGeo = new THREE.BufferGeometry();
  windGeo.setAttribute('position', new THREE.BufferAttribute(windPos, 3));
  const windMat = new THREE.LineBasicMaterial({ color: 0xa6f4ea, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending });
  const windLines = new THREE.LineSegments(windGeo, windMat);
  windLines.visible = false;
  root.add(windLines);

  scene.add(root);

  // Runtime blending state
  const tmpC = new THREE.Color();
  const tgtZen = new THREE.Color();
  const tgtMid = new THREE.Color();
  const tgtHor = new THREE.Color();
  const tgtSun = new THREE.Color();
  const tgtSeaD = new THREE.Color();
  const tgtSeaC = new THREE.Color();
  const tgtFog = new THREE.Color();
  const tgtCloudL = new THREE.Color();
  const tgtCloudH = new THREE.Color();
  const tgtSunDir = new THREE.Vector3();

  let curTheme = themeMode;
  let atmoMode = 'auto';
  let stormMix = 0;
  let sprintMix = 0;
  let lightning = 0;
  let nextBoltAt = 2.4;
  let courseT = 0;
  let initialized = false;

  function computeTargets(hasStorm) {
    const resolved = atmoMode === 'auto'
      ? (hasStorm ? 'storm' : resolveAutoTimeBucket())
      : atmoMode;
    const p = SKY_PRESETS[resolved] || SKY_PRESETS.night;
    const tt = THEME_TINTS[curTheme] || THEME_TINTS.obsidian;
    const themeCol = tmpC.setHex(tt.sky);

    tgtZen.setHex(p.zenith).lerp(themeCol, tt.blend);
    tgtMid.setHex(p.mid).lerp(themeCol, tt.blend * 0.72);
    tgtHor.setHex(p.horizon).lerp(themeCol, tt.blend * 0.45);
    tgtSun.setHex(p.sun);
    tgtSunDir.set(...p.sunDir).normalize();
    tgtSeaD.setHex(p.seaDeep).lerp(themeCol, tt.blend * 0.6);
    tgtSeaC.setHex(p.seaCrest);
    tgtFog.setHex(p.fog).lerp(themeCol, tt.blend * 0.55);
    tgtCloudL.setHex(p.cloud).lerp(themeCol, tt.blend * 0.35);
    tgtCloudH.setHex(p.cloudRim).lerp(tgtCloudL, 0.42);
    return { resolved, p, tt };
  }

  function setTheme(nextTheme) {
    curTheme = nextTheme || 'obsidian';
    const tt = THEME_TINTS[curTheme] || THEME_TINTS.obsidian;
    skyUniforms.uAuroraColor.value.setHex(tt.accent);
    wakeMat.color.setHex(tt.accent);
  }

  function setAtmosphere(mode) {
    atmoMode = ATMOSPHERE_MODES.some((m) => m.id === mode) ? mode : 'auto';
  }

  function update(t, dt, opts = {}) {
    const hasStorm = Boolean(opts.hasStorm);
    const isSprint = Boolean(opts.isSprint);
    const hasActiveIsland = Boolean(opts.hasActiveIsland);
    const { resolved, p, tt } = computeTargets(hasStorm);
    const wantStorm = resolved === 'storm' ? 1 : 0;

    const k = initialized ? (1 - Math.exp(-2.8 * dt)) : 1;
    initialized = true;
    stormMix += (wantStorm - stormMix) * k;
    sprintMix += ((isSprint ? 1 : 0) - sprintMix) * (1 - Math.exp(-3.4 * dt));

    // Smooth atmospheric color interpolation
    skyUniforms.uZenith.value.lerp(tgtZen, k);
    skyUniforms.uMid.value.lerp(tgtMid, k);
    skyUniforms.uHorizon.value.lerp(tgtHor, k);
    skyUniforms.uSunColor.value.lerp(tgtSun, k);
    skyUniforms.uSunDir.value.lerp(tgtSunDir, k).normalize();
    skyUniforms.uTime.value = t;
    skyUniforms.uAurora.value += ((resolved === 'night' ? 0.85 : resolved === 'sunset' ? 0.25 : 0.0) - skyUniforms.uAurora.value) * k;

    oceanUniforms.uTime.value = t;
    oceanUniforms.uStorm.value = stormMix;
    oceanUniforms.uSpeed.value = sprintMix;
    oceanUniforms.uSeaDeep.value.lerp(tgtSeaD, k);
    oceanUniforms.uSeaCrest.value.lerp(tgtSeaC, k);
    oceanUniforms.uHorizon.value.lerp(tgtHor, k);
    oceanUniforms.uSunColor.value.lerp(tgtSun, k);
    oceanUniforms.uSunDir.value.copy(skyUniforms.uSunDir.value);

    cloudMatLow.color.lerp(tgtCloudL, k);
    cloudMatHigh.color.lerp(tgtCloudH, k);
    cloudMatLow.opacity = 0.34 + stormMix * 0.22;
    cloudMatHigh.opacity = 0.24 + stormMix * 0.16;

    if (scene.fog) {
      scene.fog.color.lerp(tgtFog, k);
      scene.fog.density = 0.0115 + stormMix * 0.0085;
    }
    if (lights?.key) {
      lights.key.color.lerp(tgtSun, k);
      lights.key.intensity += (p.keyInt - lights.key.intensity) * k;
    }
    if (lights?.hemi) {
      lights.hemi.intensity += (p.hemiInt - lights.hemi.intensity) * k;
    }

    // Occasional distant storm lightning flashes
    if (stormMix > 0.35) {
      if (t >= nextBoltAt) {
        lightning = 0.85 + Math.random() * 0.35;
        nextBoltAt = t + 2.8 + Math.random() * 5.2;
      }
      lightning = Math.max(0, lightning - dt * 4.6);
    } else {
      lightning = 0;
    }
    skyUniforms.uLightning.value = lightning;
    oceanUniforms.uLightning.value = lightning;
    if (lights?.rim) {
      lights.rim.intensity = 0.92 + lightning * 2.6 + sprintMix * 0.45;
    }

    // Starfield twinkle
    starMat.opacity += (p.stars * (1 - stormMix * 0.85) - starMat.opacity) * k;
    stars.visible = starMat.opacity > 0.02;
    stars.rotation.y = t * 0.006;

    // Cloud flight parallax (flowing from bow -Z toward stern +Z!)
    const flowMult = 1.0 + stormMix * 1.15 + sprintMix * 2.4;
    for (const c of clouds) {
      c.sp.position.z += c.speed * flowMult * dt;
      c.sp.position.y = c.baseY + Math.sin(t * 0.38 + c.phase) * 0.24;
      if (c.sp.position.z > 50) {
        c.sp.position.z = -50;
        if (!c.isLow) c.sp.position.x = (c.sp.position.x >= 0 ? 1 : -1) * (10.5 + Math.random() * 32);
      }
    }

    // Distant sculpted floating Sky-Islands gentle hover
    for (const isl of islands) {
      isl.mesh.position.y = isl.baseY + Math.sin(t * 0.55 + isl.phase) * isl.bob;
    }

    // Subtle golden course arc ONLY when active goal island exists
    courseGroup.visible = hasActiveIsland;
    if (hasActiveIsland) {
      courseT = (courseT + dt * (0.14 + sprintMix * 0.22)) % 1;
      courseOrb.position.copy(courseCurve.getPoint(courseT));
    }

    // Twin turbine exhaust wake trail
    const wSpd = 6.2 + sprintMix * 9.5 + stormMix * 2.5;
    const wArr = wakeGeo.attributes.position.array;
    for (let i = 0; i < wakeN; i++) {
      wakeLife[i] += dt * (0.62 + sprintMix * 0.55);
      if (wakeLife[i] >= 1) respawnWake(i, 0);
      else {
        wArr[i * 3]     += (Math.random() - 0.5) * 0.04;
        wArr[i * 3 + 1] += (Math.sin(t * 5 + i) * 0.015);
        wArr[i * 3 + 2] += wSpd * dt;
      }
    }
    wakeGeo.attributes.position.needsUpdate = true;
    wakeMat.size = 0.56 + sprintMix * 0.34;
    wakeMat.opacity = 0.52 + sprintMix * 0.28;

    // Warm floating sky motes
    const mArr = moteGeo.attributes.position.array;
    for (let i = 0; i < moteN; i++) {
      mArr[i * 3 + 1] += (0.28 + sprintMix * 0.2) * dt;
      mArr[i * 3 + 2] += (0.65 + sprintMix * 2.8) * dt;
      if (mArr[i * 3 + 1] > 7.5 || mArr[i * 3 + 2] > 11) {
        mArr[i * 3]     = (Math.random() - 0.5) * 18;
        mArr[i * 3 + 1] = -1.6 + Math.random() * 2.2;
        mArr[i * 3 + 2] = -9 - Math.random() * 5;
      }
    }
    moteGeo.attributes.position.needsUpdate = true;
    moteMat.opacity = (0.48 - stormMix * 0.34) * (0.85 + Math.sin(t * 2.1) * 0.15);

    // Storm rain streaks
    rainLines.visible = stormMix > 0.04;
    if (rainLines.visible) {
      rainMat.opacity = stormMix * (0.36 + lightning * 0.35);
      const rArr = rainGeo.attributes.position.array;
      const fall = 21.0 * dt;
      for (let i = 0; i < rainN; i++) {
        rArr[i * 6]     -= 2.1 * dt; rArr[i * 6 + 1] -= fall; rArr[i * 6 + 2] += 7.2 * dt;
        rArr[i * 6 + 3] -= 2.1 * dt; rArr[i * 6 + 4] -= fall; rArr[i * 6 + 5] += 7.2 * dt;
        if (rArr[i * 6 + 1] < -5.5) resetDrop(i, false);
      }
      rainGeo.attributes.position.needsUpdate = true;
    }

    // Focus sprint wind speed-lines
    windLines.visible = sprintMix > 0.04;
    if (windLines.visible) {
      windMat.opacity = sprintMix * 0.42;
      const sArr = windGeo.attributes.position.array;
      const rush = 34.0 * dt;
      for (let i = 0; i < windN; i++) {
        sArr[i * 6 + 2] += rush;
        sArr[i * 6 + 5] += rush;
        if (sArr[i * 6 + 2] > 18) resetWind(i, false);
      }
      windGeo.attributes.position.needsUpdate = true;
    }

    return resolved;
  }

  return { root, setTheme, setAtmosphere, update };
}
