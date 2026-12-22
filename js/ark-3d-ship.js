// Скульптурна 3D-модель летючого Ковчега-корабля, 8 унікальних споруд, 3D-хмари та острови (Three.js)
import * as THREE from '../vendor/three.module.min.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { KOVCHEG_STATS } from './kovcheg-store.js';

export const SHIP_THEME_PALETTES = {
  obsidian:  { bg: 0x060b14, fog: 0x080f1c, hull: 0x162133, deck: 0x1e2c42, gold: 0xd8af60, glow: 0x38d9c0, sky: 0x3b82f6, ground: 0x0a101c, key: 0xffe4b5, rim: 0x38d9c0 },
  brass:     { bg: 0x0d0907, fog: 0x160f0b, hull: 0x2b1e15, deck: 0x3a291d, gold: 0xe5be70, glow: 0xf59e0b, sky: 0xd8a25e, ground: 0x140c08, key: 0xffd599, rim: 0xf59e0b },
  parchment: { bg: 0x16100b, fog: 0x21170f, hull: 0x38281c, deck: 0x4b3625, gold: 0xebd08c, glow: 0x38d9c0, sky: 0xf0d290, ground: 0x1e140c, key: 0xffe8ba, rim: 0xd8af60 },
  oled:      { bg: 0x020406, fog: 0x04090e, hull: 0x0c151c, deck: 0x12202a, gold: 0x00e5a0, glow: 0x38bdf8, sky: 0x00e5a0, ground: 0x020508, key: 0xcffafe, rim: 0x00e5a0 }
};

const SECTOR_POS = {
  discipline: [ 0.35, 1.62,  3.15],
  intellect:  [-1.15, 1.40,  1.95],
  social:     [ 0.95, 1.40,  1.90],
  finance:    [-0.42, 0.98,  0.85],
  craft:      [ 0.85, 0.98,  0.78],
  body:       [-0.05, 0.48, -0.72],
  energy:     [ 2.05, 0.54, -0.52],
  home:       [ 0.00, 0.48, -2.65]
};

const GLB_PIN_ANCHORS = {
  discipline: [ 0.35, 4.15,  3.15],
  intellect:  [-1.15, 3.05,  1.95],
  social:     [ 0.95, 2.20,  1.90],
  finance:    [-0.42, 2.45,  0.85],
  craft:      [ 0.85, 2.25,  0.78],
  body:       [-0.05, 1.35, -0.72],
  energy:     [ 2.05, 1.75, -0.52],
  home:       [ 0.00, 1.55, -2.65]
};

const GLB_PREFIX_TO_STAT = [
  ['Sec_Cit', 'discipline'], ['Sec_Obs', 'intellect'], ['Sec_Camp', 'social'], ['Sec_Tent', 'social'],
  ['Sec_Forge', 'finance'], ['Sec_Work', 'craft'], ['Sec_Arena', 'body'], ['Sec_Garden', 'energy'], ['Sec_Dock', 'home']
];

function mat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.52,
    metalness: opts.metalness ?? 0.35,
    flatShading: opts.flat ?? true,
    emissive: opts.emissive ?? 0x000000,
    emissiveIntensity: opts.emissiveIntensity ?? 0,
    transparent: opts.transparent ?? false,
    opacity: opts.opacity ?? 1,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide
  });
}

function buildHull(mats) {
  const g = new THREE.Group();

  // Tapered faceted airship hull shape extruded vertically
  const shape = new THREE.Shape();
  shape.moveTo(0, -4.1);
  shape.lineTo(1.55, -2.0);
  shape.lineTo(2.05, 0.1);
  shape.lineTo(1.85, 2.3);
  shape.lineTo(1.05, 3.4);
  shape.lineTo(-1.05, 3.4);
  shape.lineTo(-1.85, 2.3);
  shape.lineTo(-2.05, 0.1);
  shape.lineTo(-1.55, -2.0);
  shape.closePath();

  const upperGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.46, bevelEnabled: true, bevelThickness: 0.14, bevelSize: 0.12, bevelSegments: 1 });
  upperGeo.rotateX(Math.PI / 2);
  const upperHull = new THREE.Mesh(upperGeo, mats.hull);
  upperHull.position.y = 0.28;
  g.add(upperHull);

  // Lower tapered keel
  const keelGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.55, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.28, bevelSegments: 1 });
  keelGeo.rotateX(Math.PI / 2);
  keelGeo.scale(0.74, 1, 0.86);
  const keel = new THREE.Mesh(keelGeo, mats.keel);
  keel.position.y = -0.20;
  g.add(keel);

  // Flat inlaid flight deck surface
  const deckGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.08, bevelEnabled: false });
  deckGeo.rotateX(Math.PI / 2);
  deckGeo.scale(0.92, 1, 0.92);
  const deck = new THREE.Mesh(deckGeo, mats.deck);
  deck.position.y = 0.36;
  g.add(deck);

  // Gilded golden bow ram & prow spire
  const prow = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.85, 5), mats.gold);
  prow.rotation.x = -Math.PI / 2;
  prow.position.set(0, 0.14, -4.75);
  g.add(prow);

  // Glowing bow core crystal
  const bowGem = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), mats.glow);
  bowGem.position.set(0, 0.48, -3.55);
  g.add(bowGem);

  // Stern raised quarterdeck
  const stern = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.42, 1.35), mats.hull);
  stern.position.set(0, 0.52, 2.55);
  g.add(stern);
  const sternTrim = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.08, 1.42), mats.gold);
  sternTrim.position.set(0, 0.74, 2.55);
  g.add(sternTrim);

  // Twin brass side thruster nacelles + glowing thruster cones
  const thrusters = [];
  for (const side of [-1, 1]) {
    const pod = new THREE.Group();
    pod.position.set(side * 2.55, -0.04, 0.55);
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.16, 0.42), mats.gold);
    strut.position.x = -side * 0.42;
    pod.add(strut);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.42, 2.1, 8), mats.hull);
    body.rotation.x = Math.PI / 2;
    pod.add(body);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.055, 6, 16), mats.gold);
    ring.position.z = 0.75;
    pod.add(ring);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.15, 8), mats.glow);
    flame.rotation.x = Math.PI / 2;
    flame.position.z = 1.55;
    pod.add(flame);
    thrusters.push({ ring, flame });
    g.add(pod);
  }

  // Sculpted foremast + billowing translucent dark-gold sail
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.09, 3.4, 7), mats.gold);
  mast.position.set(0, 1.95, -2.05);
  g.add(mast);
  const yard = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 2.35, 6), mats.gold);
  yard.rotation.z = Math.PI / 2;
  yard.position.set(0, 2.95, -2.05);
  g.add(yard);
  const sailGeo = new THREE.PlaneGeometry(2.1, 1.65, 6, 4);
  const pos = sailGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / 1.05;
    const v = pos.getY(i) / 0.82;
    pos.setZ(i, -0.26 * (1 - u * u * 0.45) * (1 - v * v * 0.35));
  }
  sailGeo.computeVertexNormals();
  const sail = new THREE.Mesh(sailGeo, mats.sail);
  sail.position.set(0, 2.12, -2.18);
  g.add(sail);

  return { group: g, thrusters, sail, bowGem };
}

function buildSectorStructure(st, lvl, mats) {
  const g = new THREE.Group();
  const hScale = 0.78 + Math.max(1, Math.min(5, lvl)) * 0.16;
  const col = new THREE.Color(st.color);
  const accentMat = mat(col, { roughness: 0.38, metalness: 0.25, emissive: col, emissiveIntensity: 0.28 });
  const glowMat = mat(col, { roughness: 0.2, metalness: 0.1, emissive: col, emissiveIntensity: 0.95 });
  const anim = {};

  // Pedestal base
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.54, 0.16, 6), mats.hull);
  base.position.y = 0.08;
  g.add(base);

  if (st.key === 'discipline') {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.42, 1.45 * hScale, 6), mats.hull);
    tower.position.y = 0.16 + 0.72 * hScale;
    g.add(tower);
    const crown = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 6), mats.gold);
    crown.position.y = 0.16 + 1.45 * hScale + 0.24;
    g.add(crown);
    const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), glowMat);
    crystal.position.y = 0.16 + 1.45 * hScale + 0.72;
    g.add(crystal);
    anim.floatMesh = crystal;
    anim.baseY = crystal.position.y;
  } else if (st.key === 'intellect') {
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.42, 0.65 * hScale, 8), mats.hull);
    body.position.y = 0.16 + 0.32 * hScale;
    g.add(body);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(0.38, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), accentMat);
    dome.position.y = 0.16 + 0.65 * hScale;
    g.add(dome);
    const beam = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.5, 8, 1, true), mat(0x38bdf8, { emissive: 0x38bdf8, emissiveIntensity: 0.7, transparent: true, opacity: 0.22, doubleSide: true }));
    beam.rotation.z = -Math.PI / 3;
    beam.position.set(0.62, 0.45 + 0.65 * hScale, 0);
    g.add(beam);
    anim.spinY = beam;
  } else if (st.key === 'finance') {
    const hall = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.55 * hScale, 0.62), mats.hull);
    hall.position.y = 0.16 + 0.27 * hScale;
    g.add(hall);
    const chimney = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.20, 0.75 * hScale, 6), mats.gold);
    chimney.position.set(-0.14, 0.16 + 0.75 * hScale, 0);
    g.add(chimney);
    const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.20, 0), glowMat);
    core.position.set(0.16, 0.36 * hScale, 0.22);
    g.add(core);
    anim.pulseMesh = core;
  } else if (st.key === 'body') {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.38, 0.11, 6, 10), accentMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.24 + 0.12 * hScale;
    g.add(ring);
    const obelisk = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.62 * hScale, 4), mats.gold);
    obelisk.position.y = 0.16 + 0.31 * hScale;
    g.add(obelisk);
  } else if (st.key === 'craft') {
    const hall = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.52 * hScale, 0.62), mats.hull);
    hall.position.y = 0.16 + 0.26 * hScale;
    g.add(hall);
    const gear = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.06, 5, 8), mats.gold);
    gear.position.set(0, 0.26 + 0.52 * hScale, 0);
    g.add(gear);
    anim.spinZ = gear;
  } else if (st.key === 'energy') {
    const dome = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), mat(0x34d399, { emissive: 0x10b981, emissiveIntensity: 0.35, transparent: true, opacity: 0.55 }));
    dome.position.y = 0.28 + 0.15 * hScale;
    g.add(dome);
    const tree = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.65 * hScale, 5), glowMat);
    tree.position.y = 0.22 + 0.32 * hScale;
    g.add(tree);
  } else {
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.34, 0.68 * hScale, 6), accentMat);
    spire.position.y = 0.16 + 0.34 * hScale;
    g.add(spire);
    const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.16, 0), glowMat);
    beacon.position.y = 0.26 + 0.68 * hScale;
    g.add(beacon);
    anim.pulseMesh = beacon;
  }

  g.traverse((obj) => { if (obj.isMesh) obj.userData.statKey = st.key; });
  return { group: g, anim, topY: 0.72 + 1.1 * hScale };
}

function buildSkyIslandsAndClouds(mats) {
  const env = new THREE.Group();
  const clouds = [];
  for (let i = 0; i < 12; i++) {
    const c = new THREE.Group();
    const ang = (i / 12) * Math.PI * 2 + (i % 3) * 0.2;
    const rad = 6.2 + (i % 3) * 2.4;
    c.position.set(Math.cos(ang) * rad, -1.6 + (i % 4) * 0.85, Math.sin(ang) * rad);
    for (let p = 0; p < 3; p++) {
      const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + (p === 1 ? 0.35 : 0.1), 0), mats.cloud);
      puff.scale.set(1.45, 0.55, 1.1);
      puff.position.set((p - 1) * 0.65, (p === 1 ? 0.16 : 0), (p - 1) * 0.18);
      c.add(puff);
    }
    clouds.push({ mesh: c, ang, rad, speed: 0.015 + (i % 3) * 0.008, baseY: c.position.y });
    env.add(c);
  }

  // 3 Floating distant Sky-Islands + curved golden navigation arcs
  const islandSpecs = [
    { pos: [6.4, 0.8, -5.2], color: 0xf59e0b },
    { pos: [-6.8, 1.1, -4.4], color: 0x38bdf8 },
    { pos: [5.6, -0.2, 5.4], color: 0x34d399 }
  ];
  const orbs = [];
  for (const sp of islandSpecs) {
    const isl = new THREE.Group();
    isl.position.set(...sp.pos);
    const rock = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.45, 6), mats.hull);
    rock.rotation.x = Math.PI;
    rock.position.y = -0.5;
    isl.add(rock);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 0.82, 0.24, 6), mats.deck);
    isl.add(top);
    const spire = new THREE.Mesh(new THREE.OctahedronGeometry(0.28, 0), mat(sp.color, { emissive: sp.color, emissiveIntensity: 0.9 }));
    spire.position.y = 0.52;
    isl.add(spire);
    env.add(isl);

    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0.5, 0),
      new THREE.Vector3(sp.pos[0] * 0.5, sp.pos[1] + 1.8, sp.pos[2] * 0.5),
      new THREE.Vector3(sp.pos[0], sp.pos[1] + 0.3, sp.pos[2])
    );
    const arc = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.022, 5, false), mats.ring);
    env.add(arc);
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.11, 6, 6), mat(sp.color, { emissive: sp.color, emissiveIntensity: 1.4 }));
    env.add(orb);
    orbs.push({ orb, curve, t: Math.random() });
  }

  // Two concentric orbital compass rings under the ship
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(4.85, 0.025, 6, 72), mats.ring);
  ring1.rotation.x = Math.PI / 2;
  ring1.position.y = -1.15;
  env.add(ring1);
  const ring2 = new THREE.Mesh(new THREE.TorusGeometry(6.15, 0.018, 6, 72), mats.ring);
  ring2.rotation.x = Math.PI / 2;
  ring2.position.y = -1.25;
  env.add(ring2);

  // 3D Starfield + rising embers
  const starPos = new Float32Array(180 * 3);
  for (let i = 0; i < 180; i++) {
    const r = 14 + Math.random() * 20;
    const th = Math.random() * Math.PI * 2;
    const ph = (Math.random() - 0.35) * Math.PI;
    starPos[i * 3] = Math.cos(th) * Math.cos(ph) * r;
    starPos[i * 3 + 1] = Math.sin(ph) * r + 3;
    starPos[i * 3 + 2] = Math.sin(th) * Math.cos(ph) * r;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xe2e8f0, size: 0.14, transparent: true, opacity: 0.72 }));
  env.add(stars);

  return { env, clouds, orbs, ring1, ring2, stars };
}

export function createArk3DScene(kovState = {}, themeMode = 'obsidian') {
  const pal = SHIP_THEME_PALETTES[themeMode] || SHIP_THEME_PALETTES.obsidian;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(pal.bg);
  scene.fog = new THREE.FogExp2(pal.fog, 0.032);

  const hemi = new THREE.HemisphereLight(pal.sky, pal.ground, 0.95);
  const key = new THREE.DirectionalLight(pal.key, 1.55);
  key.position.set(7, 11, 6);
  const rim = new THREE.DirectionalLight(pal.rim, 0.9);
  rim.position.set(-8, 4, -7);
  const coreLight = new THREE.PointLight(pal.gold, 1.4, 12);
  coreLight.position.set(0, 2.2, 0);
  scene.add(hemi, key, rim, coreLight);

  const mats = {
    hull: mat(pal.hull, { roughness: 0.55, metalness: 0.42 }),
    keel: mat(pal.bg, { roughness: 0.65, metalness: 0.35 }),
    deck: mat(pal.deck, { roughness: 0.62, metalness: 0.25 }),
    gold: mat(pal.gold, { roughness: 0.28, metalness: 0.82, emissive: pal.gold, emissiveIntensity: 0.14 }),
    glow: mat(pal.glow, { roughness: 0.18, metalness: 0.1, emissive: pal.glow, emissiveIntensity: 1.15 }),
    sail: mat(0x1f2b3d, { roughness: 0.72, metalness: 0.1, emissive: pal.gold, emissiveIntensity: 0.12, transparent: true, opacity: 0.86, doubleSide: true }),
    cloud: mat(0x1e2b3e, { roughness: 0.9, metalness: 0.05, transparent: true, opacity: 0.48 }),
    ring: mat(pal.gold, { roughness: 0.3, metalness: 0.6, emissive: pal.gold, emissiveIntensity: 0.55, transparent: true, opacity: 0.48 })
  };

  const shipRoot = new THREE.Group();
  const fallbackGroup = new THREE.Group();
  const hullObj = buildHull(mats);
  fallbackGroup.add(hullObj.group);
  shipRoot.add(fallbackGroup);

  const sectors = {};
  const clickableMeshes = [];
  for (const st of KOVCHEG_STATS) {
    const pos = SECTOR_POS[st.key] || [0, 0.36, 0];
    const lvl = Number(kovState?.stats?.[st.key]?.buildingLvl) || 1;
    const built = buildSectorStructure(st, lvl, mats);
    built.group.position.set(...pos);
    fallbackGroup.add(built.group);
    built.group.traverse((o) => { if (o.isMesh) clickableMeshes.push(o); });
    const pinPos = GLB_PIN_ANCHORS[st.key] || [pos[0], pos[1] + built.topY, pos[2]];
    sectors[st.key] = { ...built, st, anchor: new THREE.Vector3(...pinPos) };
  }

  // Load full-reference Blender 5.3.1 GLB Skyship (replaces procedural hull + boxy sectors)
  const glbRefs = { root: null, mats: {}, flames: [], sails: [], bowGem: null, gear: null, blimp: null, fire: null };
  let activeTheme = themeMode;
  function tintGlb(p) {
    const gm = glbRefs.mats;
    if (gm.Mat_HullWood) gm.Mat_HullWood.color.setHex(p.hull).multiplyScalar(1.35);
    if (gm.Mat_BrassGold) { gm.Mat_BrassGold.color.setHex(p.gold); gm.Mat_BrassGold.emissive.setHex(p.gold); gm.Mat_BrassGold.emissiveIntensity = 0.12; }
    if (gm.Mat_AetherGlow) { gm.Mat_AetherGlow.color.setHex(p.glow); gm.Mat_AetherGlow.emissive.setHex(p.glow); gm.Mat_AetherGlow.emissiveIntensity = 1.45; }
  }
  const STANDALONE_BUILDINGS = [
    { url: './assets/kovcheg/citadel.glb?v=1', key: 'discipline', scale: 0.30, pos: [0.35, 1.60, 3.15], rotY: Math.PI / 2 },
    { url: './assets/kovcheg/observatory.glb?v=1', key: 'intellect', scale: 0.25, pos: [-1.15, 1.40, 1.95], rotY: Math.PI * 0.65 },
    { url: './assets/kovcheg/campfire.glb?v=1', key: 'social', scale: 0.21, pos: [1.02, 1.40, 1.92], rotY: Math.PI * 0.75 },
    { url: './assets/kovcheg/forge.glb?v=1', key: 'finance', scale: 0.21, pos: [-0.56, 0.98, 0.82], rotY: Math.PI * 0.72 },
    { url: './assets/kovcheg/workshop.glb?v=1', key: 'craft', scale: 0.21, pos: [0.92, 0.98, 0.76], rotY: Math.PI * 0.65 },
    { url: './assets/kovcheg/arena.glb?v=1', key: 'body', scale: 0.215, pos: [-0.08, 0.48, -0.75], rotY: Math.PI * 0.72 },
    { url: './assets/kovcheg/garden.glb?v=1', key: 'energy', scale: 0.255, pos: [2.12, 0.50, -0.52], rotY: Math.PI * 0.5 },
    { url: './assets/kovcheg/dock.glb?v=1', key: 'home', scale: 0.24, pos: [-0.12, 0.46, -2.68], rotY: Math.PI * 0.52 },
  ];
  const gltfLoader = new GLTFLoader();
  gltfLoader.load('./assets/kovcheg/ark-ship.glb?v=2', (gltf) => {
    const model = gltf.scene;
    clickableMeshes.length = 0;
    const oldByKey = {};
    model.traverse((obj) => {
      if (!obj.isMesh) return;
      if (obj.material?.name) glbRefs.mats[obj.material.name] = obj.material;
      if (obj.name.startsWith('Ark_ThrusterFlame')) glbRefs.flames.push(obj);
      else if (obj.name.includes('Sail')) glbRefs.sails.push(obj);
      else if (obj.name === 'Ark_BowCrystal') glbRefs.bowGem = obj;
      else if (obj.name === 'Sec_Work_Gear') glbRefs.gear = obj;
      else if (obj.name === 'Sec_Dock_MiniBlimp') glbRefs.blimp = { mesh: obj, baseY: obj.position.y };
      else if (obj.name === 'Sec_Camp_Fire') glbRefs.fire = obj;
      for (const [pref, key] of GLB_PREFIX_TO_STAT) {
        if (obj.name.startsWith(pref)) {
          obj.userData.statKey = key;
          (oldByKey[key] ||= []).push(obj);
          clickableMeshes.push(obj);
          break;
        }
      }
    });
    glbRefs.root = model;
    tintGlb(SHIP_THEME_PALETTES[activeTheme] || SHIP_THEME_PALETTES.obsidian);
    fallbackGroup.traverse((o) => { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    shipRoot.remove(fallbackGroup);
    shipRoot.add(model);

    // Mount standalone high-detail GLB buildings onto their deck stations
    for (const b of STANDALONE_BUILDINGS) {
      gltfLoader.load(b.url, (g) => {
        const m = g.scene;
        m.scale.setScalar(b.scale);
        m.position.set(...b.pos);
        m.rotation.y = b.rotY;
        for (const o of (oldByKey[b.key] || [])) {
          o.visible = false;
          const idx = clickableMeshes.indexOf(o);
          if (idx !== -1) clickableMeshes.splice(idx, 1);
          o.geometry?.dispose();
        }
        m.traverse((obj) => {
          if (!obj.isMesh) return;
          obj.userData.statKey = b.key;
          if (obj.name === 'Camp_Flame') glbRefs.fire = obj;
          clickableMeshes.push(obj);
        });
        shipRoot.add(m);
      }, undefined, () => {});
    }
  }, undefined, () => { /* keep procedural fallback if GLB unavailable */ });
  scene.add(shipRoot);

  const envObj = buildSkyIslandsAndClouds(mats);
  scene.add(envObj.env);

  function applyTheme(nextTheme) {
    activeTheme = nextTheme;
    const p = SHIP_THEME_PALETTES[nextTheme] || SHIP_THEME_PALETTES.obsidian;
    tintGlb(p);
    scene.background.setHex(p.bg); scene.fog.color.setHex(p.fog);
    hemi.color.setHex(p.sky); hemi.groundColor.setHex(p.ground);
    key.color.setHex(p.key); rim.color.setHex(p.rim); coreLight.color.setHex(p.gold);
    mats.hull.color.setHex(p.hull); mats.deck.color.setHex(p.deck);
    mats.gold.color.setHex(p.gold); mats.gold.emissive.setHex(p.gold);
    mats.glow.color.setHex(p.glow); mats.glow.emissive.setHex(p.glow);
    mats.ring.color.setHex(p.gold); mats.ring.emissive.setHex(p.gold);
  }

  function update(t, dt, hasStorm) {
    shipRoot.position.y = Math.sin(t * 1.15) * 0.16;
    shipRoot.rotation.z = Math.sin(t * 0.72) * 0.028;
    shipRoot.rotation.x = Math.cos(t * 0.65) * 0.018;
    hullObj.sail.rotation.y = Math.sin(t * 1.4) * 0.04;
    hullObj.bowGem.rotation.y = t * 1.2;
    for (const th of hullObj.thrusters) {
      th.ring.rotation.z = t * 1.8;
      th.flame.scale.set(1, 0.88 + Math.sin(t * 6.5) * 0.16, 1);
    }
    if (glbRefs.root) {
      const fs = 0.88 + Math.sin(t * 6.8) * 0.18;
      for (const fl of glbRefs.flames) fl.scale.set(1, fs, 1);
      for (const sl of glbRefs.sails) sl.rotation.y = Math.sin(t * 1.35) * 0.035;
      if (glbRefs.bowGem) glbRefs.bowGem.rotation.y = t * 1.3;
      if (glbRefs.gear) glbRefs.gear.rotation.z = t * 1.1;
      if (glbRefs.blimp) glbRefs.blimp.mesh.position.y = glbRefs.blimp.baseY + Math.sin(t * 1.8) * 0.12;
      if (glbRefs.fire) glbRefs.fire.scale.setScalar(0.9 + Math.sin(t * 8.2) * 0.14);
    }
    for (const sec of Object.values(sectors)) {
      if (sec.anim.floatMesh) {
        sec.anim.floatMesh.position.y = sec.anim.baseY + Math.sin(t * 2.1) * 0.09;
        sec.anim.floatMesh.rotation.y = t * 1.4;
      }
      if (sec.anim.spinY) sec.anim.spinY.rotation.y = Math.sin(t * 0.6) * 0.9;
      if (sec.anim.spinZ) sec.anim.spinZ.rotation.z = t * 1.2;
      if (sec.anim.pulseMesh) sec.anim.pulseMesh.scale.setScalar(0.9 + Math.sin(t * 3.4) * 0.14);
    }
    for (const c of envObj.clouds) {
      c.ang += c.speed * dt;
      c.mesh.position.set(Math.cos(c.ang) * c.rad, c.baseY + Math.sin(t * 0.5 + c.ang) * 0.14, Math.sin(c.ang) * c.rad);
    }
    for (const o of envObj.orbs) {
      o.t = (o.t + dt * 0.12) % 1;
      o.orb.position.copy(o.curve.getPoint(o.t));
    }
    envObj.ring1.rotation.z = t * 0.08;
    envObj.ring2.rotation.z = -t * 0.05;
    envObj.stars.rotation.y = t * 0.012;
    rim.intensity = hasStorm ? 0.9 + (Math.sin(t * 9) > 0.94 ? 2.2 : 0) : 0.9;
  }

  return { scene, shipRoot, sectors, clickableMeshes, applyTheme, update };
}
