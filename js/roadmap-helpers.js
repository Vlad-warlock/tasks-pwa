// Чисті хелпери горизонтів «Мапи розвитку» (винесено для <= 500 LOC і модульних тестів)
import {
  KOVCHEG_STATS,
  normalizeRoadmap,
  sanitizeCustomHorizons
} from './kovcheg-store.js';

export const ROADMAP_HORIZONS = [
  { id: '6m', label: '6 місяців', short: '6 міс', star: '6м', col: 'Short', weight: 6 },
  { id: '1y', label: '1 рік', short: '1 рік', star: '1р', col: 'Mid', weight: 12 },
  { id: '5y', label: '5 років', short: '5 р.', star: '5р', col: 'Long', weight: 60 },
  { id: '10y', label: '10 років', short: '10 р.', star: '10р', col: 'Long', weight: 120 }
];

export const PRESET_CUSTOM_HORIZONS = [
  { id: '1m', label: '1 місяць', short: '1 міс', star: '1м', col: 'Short', weight: 1 },
  { id: '3m', label: '3 місяці', short: '3 міс', star: '3м', col: 'Short', weight: 3 },
  { id: '2y', label: '2 роки', short: '2 р.', star: '2р', col: 'Mid', weight: 24 },
  { id: '3y', label: '3 роки', short: '3 р.', star: '3р', col: 'Long', weight: 36 },
  { id: '20y', label: '20 років', short: '20 р.', star: '20р', col: 'Long', weight: 240 }
];

const HORIZON_WEIGHTS = Object.fromEntries(
  [...ROADMAP_HORIZONS, ...PRESET_CUSTOM_HORIZONS].map((h) => [h.id, h.weight])
);

export function getAllRoadmapHorizons(roadmap) {
  return [...ROADMAP_HORIZONS, ...sanitizeCustomHorizons(roadmap?._horizons)]
    .sort((a, b) => (HORIZON_WEIGHTS[a.id] || 999) - (HORIZON_WEIGHTS[b.id] || 999));
}

export function getRoadmapStats(roadmap) {
  const rm = normalizeRoadmap(roadmap);
  const horizons = getAllRoadmapHorizons(rm);
  let filledHorizons = 0, totalGoals = 0, doneGoals = 0;
  for (const st of KOVCHEG_STATS) {
    for (const h of horizons) {
      const cell = rm[st.key]?.[h.id], gList = cell?.goals || [];
      if (cell?.vision || gList.length) filledHorizons++;
      totalGoals += gList.length;
      doneGoals += gList.filter((g) => g.done).length;
    }
  }
  return { filledHorizons, totalHorizons: KOVCHEG_STATS.length * horizons.length, totalGoals, doneGoals };
}

export function ensureRoadmapCell(kov, statKey, horizonId) {
  if (!kov.roadmap) kov.roadmap = normalizeRoadmap(null);
  if (!kov.roadmap[statKey]) kov.roadmap[statKey] = normalizeRoadmap(null)[statKey];
  if (!kov.roadmap[statKey][horizonId]) kov.roadmap[statKey][horizonId] = { vision: '', goals: [] };
  return kov.roadmap[statKey][horizonId];
}

export function addCustomHorizonToRoadmap(kov, def) {
  kov.roadmap = normalizeRoadmap(kov.roadmap);
  const existing = getAllRoadmapHorizons(kov.roadmap);
  if (existing.length >= 8 || existing.some((h) => h.id === def.id)) return false;
  kov.roadmap._horizons = [...sanitizeCustomHorizons(kov.roadmap._horizons), { ...def, custom: true }];
  for (const st of KOVCHEG_STATS) {
    if (!kov.roadmap[st.key][def.id]) kov.roadmap[st.key][def.id] = { vision: '', goals: [] };
  }
  kov.updatedAt = Date.now();
  return true;
}

// Записує розкладені ШІ кроки саме в обраний горизонт targetHorizonId (не розкидає по інших)
export function applyDecomposedSteps(kov, statKey, stages, targetHorizonId = '6m') {
  const cell = ensureRoadmapCell(kov, statKey, targetHorizonId);
  const seen = new Set(cell.goals.map((g) => g.text.toLowerCase()));
  let added = 0;
  for (const stage of stages || []) {
    for (const stepText of stage?.steps || []) {
      const clean = String(stepText || '').trim().slice(0, 140);
      if (!clean || seen.has(clean.toLowerCase()) || cell.goals.length >= 12) continue;
      seen.add(clean.toLowerCase());
      cell.goals.push({
        id: `g_${Date.now().toString(36)}_${added}`,
        text: clean,
        done: false,
        sentToBoard: false
      });
      added++;
    }
  }
  return added;
}
