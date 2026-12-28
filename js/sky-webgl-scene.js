// Побудова 3D-сцени WebGL для неба Skyrim: зоряне поле, північне сяйво, горизонт, кластери сузірʼїв і гілки перків
import * as THREE from '../vendor/three.module.min.js';
import { normalizeRoadmap } from './kovcheg-store.js';
import { CONSTELLATIONS } from './constellation-map.js';
import {
  createStarfieldMaterial, createNebulaMaterial, createAuroraMaterial,
  createNodeStarMaterial, createEdgeBeamMaterial, createHorizonMistMaterial
} from './sky-shaders.js';

const TWO_PI = Math.PI * 2;
const muralLoader = new THREE.TextureLoader();

export function buildSkyAtmosphere(scene) {
  const count = 1350;
  const pos = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);
  const layers = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const palette = [new THREE.Color('#eef4ff'), new THREE.Color('#cfe4ff'), new THREE.Color('#fde8c8'), new THREE.Color('#c4d8ff')];
  let seed = 4219;
  const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
  for (let i = 0; i < count; i++) {
    const layer = i < 720 ? 0 : (i < 1230 ? 1 : 2);
    const r = layer === 0 ? (46 + rnd() * 28) : (layer === 1 ? (28 + rnd() * 22) : (10 + rnd() * 14));
    const th = rnd() * TWO_PI;
    const ph = Math.acos(2 * rnd() - 1);
    pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
    pos[i * 3 + 1] = r * Math.cos(ph) * 0.72;
    pos[i * 3 + 2] = r * Math.sin(ph) * Math.sin(th);
    sizes[i] = layer === 0 ? (0.7 + rnd() * 1.1) : (layer === 1 ? (1.2 + rnd() * 2.1) : (2.2 + rnd() * 2.8));
    phases[i] = rnd() * TWO_PI;
    layers[i] = layer;
    const c = palette[Math.floor(rnd() * palette.length)];
    colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
  geo.setAttribute('aLayer', new THREE.BufferAttribute(layers, 1));
  geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  const starfield = new THREE.Points(geo, createStarfieldMaterial());
  scene.add(starfield);

  const aurora = new THREE.Mesh(new THREE.PlaneGeometry(88, 22), createAuroraMaterial());
  aurora.position.set(0, 10.2, -32);
  scene.add(aurora);

  const horizonMist = new THREE.Mesh(new THREE.PlaneGeometry(76, 16), createHorizonMistMaterial());
  horizonMist.position.set(0, -7.2, -22);
  scene.add(horizonMist);

  return { starfield, aurora, horizonMist };
}

function buildSilhouette(def, colorHex, statKey) {
  if (typeof document === 'undefined') {
    return new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0 }));
  }
  const S = 512;
  const cv = document.createElement('canvas');
  cv.width = S; cv.height = S;
  const ctx = cv.getContext('2d');
  const cx = S * 0.5, cy = S * 0.5, rx = S * 0.38, ry = S * 0.38;
  const toXY = ([u, v]) => [cx + u * rx, cy + v * ry];
  const col1 = def.nebula?.[0] || colorHex;
  const col2 = def.nebula?.[1] || colorHex;

  // Мʼяке ефірне заповнення міфічної фігури (ефект Skyrim-сузірʼя у туманності)
  ctx.save();
  for (const poly of (def.silhouetteFill || [])) {
    if (poly.length < 3) continue;
    ctx.beginPath();
    poly.forEach((pt, i) => {
      const [x, y] = toXY(pt);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.closePath();
    const grad = ctx.createRadialGradient(cx, cy, S * 0.04, cx, cy, S * 0.44);
    grad.addColorStop(0, `${col1}55`);
    grad.addColorStop(0.55, `${col2}2e`);
    grad.addColorStop(1, `${col2}08`);
    ctx.fillStyle = grad;
    ctx.shadowColor = col1;
    ctx.shadowBlur = 26;
    ctx.fill();
  }
  ctx.restore();

  // Філігранні небесні контури (широкий glow + тонке світле ядро)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const poly of (def.silhouette || [])) {
    if (poly.length < 2) continue;
    ctx.beginPath();
    poly.forEach((pt, i) => {
      const [x, y] = toXY(pt);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = `${col1}66`;
    ctx.lineWidth = 6;
    ctx.shadowColor = col1;
    ctx.shadowBlur = 18;
    ctx.stroke();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#e2f1ff88';
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  ctx.restore();

  // Делікатне астролябійне кільце навколо фігури
  ctx.save();
  ctx.strokeStyle = `${col2}26`;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 10]);
  ctx.beginPath();
  ctx.arc(cx, cy, S * 0.43, 0, TWO_PI);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(cv);
  tex.needsUpdate = true;
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 11.2), mat);
  mesh.position.set(0, 0, -0.62);
  if (statKey) {
    muralLoader.load(`./assets/constellations/${statKey}.webp`, (imgTex) => {
      imgTex.colorSpace = THREE.SRGBColorSpace;
      mat.map = imgTex;
      mat.needsUpdate = true;
      tex.dispose();
    });
  }
  return mesh;
}

export function buildConstellationCluster(st, idx) {
  const def = CONSTELLATIONS[st.key] || CONSTELLATIONS.discipline;
  const group = new THREE.Group();
  const neb1 = new THREE.Mesh(new THREE.PlaneGeometry(18.5, 14.2), createNebulaMaterial(def.nebula[0], def.nebula[1], idx * 1.7));
  neb1.position.set(0, 0, -2.5);
  const neb2 = new THREE.Mesh(new THREE.PlaneGeometry(13.5, 10.8), createNebulaMaterial(def.nebula[1], st.color, idx * 2.9 + 4.1));
  neb2.position.set(0.9, -0.5, -1.35);
  group.add(neb1, neb2);

  const silhouette = buildSilhouette(def, st.color, st.key);
  group.add(silhouette);

  const starGeo = new THREE.PlaneGeometry(1, 1);
  const basePositions = def.stars.map(([x, y, z]) => new THREE.Vector3(x * 3.55, -y * 3.15, z * 2.6));
  const starMeshes = basePositions.map((bp, si) => {
    const m = new THREE.Mesh(starGeo, createNodeStarMaterial(st.color));
    m.position.copy(bp);
    m.userData = { stat: st.key, idx: si, base: bp.clone(), phase: idx * 1.3 + si * 0.95 };
    group.add(m);
    return m;
  });

  const edgePos = new Float32Array(def.edges.length * 6);
  const edgeDist = new Float32Array(def.edges.length * 2);
  const edgeStr = new Float32Array(def.edges.length * 2);
  def.edges.forEach((_, ei) => { edgeDist[ei * 2] = 0; edgeDist[ei * 2 + 1] = 1; edgeStr[ei * 2] = 0.25; edgeStr[ei * 2 + 1] = 0.25; });
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3));
  edgeGeo.setAttribute('aDist', new THREE.BufferAttribute(edgeDist, 1));
  edgeGeo.setAttribute('aStrength', new THREE.BufferAttribute(edgeStr, 1));
  const edgeMat = createEdgeBeamMaterial(st.color);
  const edgesMesh = new THREE.LineSegments(edgeGeo, edgeMat);
  group.add(edgesMesh);

  const perkGroup = new THREE.Group();
  group.add(perkGroup);
  return {
    stat: st, idx, def, group, neb1, neb2, silhouette,
    starMeshes, basePositions, edgesMesh, edgeGeo, edgeMat,
    perkGroup, perkNodes: [], perkHash: '', starGeo
  };
}

export function syncClusterPerks(cluster, kov, horizons) {
  const rm = normalizeRoadmap(kov?.roadmap);
  const sphereRm = rm[cluster.stat.key] || {};
  const sig = horizons.map((h) => `${h.id}:${(sphereRm[h.id]?.goals || []).map((g) => `${g.id}${g.done ? 1 : 0}`).join(',')}`).join('|');
  if (cluster.perkHash === sig) return;
  cluster.perkHash = sig;

  while (cluster.perkGroup.children.length) {
    const ch = cluster.perkGroup.children.pop();
    if (ch.geometry && ch.geometry !== cluster.starGeo) ch.geometry.dispose();
    if (ch.material) ch.material.dispose();
  }
  cluster.perkNodes = [];

  const branchVerts = [];
  const branchDist = [];
  const branchStr = [];
  horizons.forEach((h, hi) => {
    const parentPos = cluster.basePositions[hi];
    if (!parentPos) return;
    const goals = (sphereRm[h.id]?.goals || []).slice(0, 6);
    if (!goals.length) return;
    const outAng = Math.atan2(parentPos.y, parentPos.x || 0.001);
    const spread = Math.min(2.55, 0.68 * (goals.length - 1));
    goals.forEach((g, gi) => {
      const t = goals.length === 1 ? 0 : (gi / (goals.length - 1) - 0.5);
      const ang = outAng + t * spread;
      const dist = 1.42 + (gi % 2) * 0.44;
      const pos = new THREE.Vector3(
        parentPos.x + Math.cos(ang) * dist,
        parentPos.y + Math.sin(ang) * dist,
        parentPos.z + (gi % 2 === 0 ? 0.36 : -0.24)
      );
      const mat = createNodeStarMaterial(g.done ? '#34d399' : cluster.stat.color);
      mat.uniforms.uState.value = g.done ? 2.0 : 1.0;
      const mesh = new THREE.Mesh(cluster.starGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(g.done ? 0.82 : 0.66);
      cluster.perkGroup.add(mesh);
      cluster.perkNodes.push({ mesh, mat, base: pos, parentIdx: hi, horizon: h.id, goal: g, phase: hi * 2.1 + gi * 1.1 });
      branchVerts.push(parentPos.x, parentPos.y, parentPos.z, pos.x, pos.y, pos.z);
      branchDist.push(0, 1);
      const strength = g.done ? 1.0 : 0.48;
      branchStr.push(strength, strength);
    });
  });

  if (branchVerts.length) {
    const bGeo = new THREE.BufferGeometry();
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(branchVerts, 3));
    bGeo.setAttribute('aDist', new THREE.Float32BufferAttribute(branchDist, 1));
    bGeo.setAttribute('aStrength', new THREE.Float32BufferAttribute(branchStr, 1));
    const bMat = createEdgeBeamMaterial(cluster.stat.color);
    const bLines = new THREE.LineSegments(bGeo, bMat);
    bLines.userData.isBranches = true;
    cluster.perkGroup.add(bLines);
  }
}
