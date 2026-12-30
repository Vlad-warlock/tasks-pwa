// Чисті хелпери горизонтів «Мапи розвитку» (винесено для <= 500 LOC і модульних тестів)
import {
  KOVCHEG_STATS,
  normalizeRoadmap,
  sanitizeCustomHorizons
} from './kovcheg-store.js';
import { parseTaskMeta, serializeTaskMeta } from './notes-meta.js';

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

export function inferHorizonWeight(h) {
  if (!h) return 999;
  if (HORIZON_WEIGHTS[h.id]) return HORIZON_WEIGHTS[h.id];
  const label = String(h.label || h.short || '').toLowerCase();
  const numMatch = label.match(/(\d+(?:[.,]\d+)?)/);
  const n = numMatch ? Number(numMatch[1].replace(',', '.')) : 0;
  if (n > 0) {
    if (/тиж|week|wk/.test(label)) return Math.max(0.25, n * 0.25);
    if (/дн|день|day/.test(label)) return Math.max(0.05, n / 30);
    if (/міс|мес|month/.test(label)) return n;
    if (/р\.|рік|рок|год|лет|year/.test(label)) return n * 12;
  }
  if (h.col === 'Short') return 4;
  if (h.col === 'Mid') return 18;
  return 80;
}

export function getAllRoadmapHorizons(roadmap) {
  return [...ROADMAP_HORIZONS, ...sanitizeCustomHorizons(roadmap?._horizons)]
    .sort((a, b) => inferHorizonWeight(a) - inferHorizonWeight(b));
}

// Каскадний порядок: від найдальшого горизонту до найближчого (10р → 5р → 1р → 6м → 1м)
export function getCascadeHorizons(roadmap) {
  return [...getAllRoadmapHorizons(roadmap)].reverse();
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

export function buildStarTaskMap(tasks = [], archivedTasks = []) {
  const map = new Map();
  const addList = (list, archived) => {
    for (const task of Array.isArray(list) ? list : []) {
      const link = parseTaskMeta(task?.notes || '').starLink;
      if (!link) continue;
      const key = `${link.stat}:${link.horizon}:${link.goalId}`;
      if (!map.has(key) || (!archived && map.get(key).archived)) {
        map.set(key, {
          task,
          archived,
          status: archived ? 'Архів' : (task.done ? 'Готово' : (task.status || 'Sort')),
          done: archived || Boolean(task.done)
        });
      }
    }
  };
  addList(tasks, false);
  addList(archivedTasks, true);
  return map;
}

export function analyzeCascadeGaps(roadmap, cascadeHorizons = getCascadeHorizons(roadmap)) {
  const rm = normalizeRoadmap(roadmap);
  const byStat = {};
  let totalGaps = 0;
  let spheresWithGaps = 0;
  let firstGap = null;

  for (const st of KOVCHEG_STATS) {
    let hasLongerPlan = false;
    let statGaps = 0;
    const cells = {};
    for (const h of cascadeHorizons) {
      const cell = rm[st.key]?.[h.id] || { vision: '', goals: [] };
      const total = cell.goals.length;
      const done = cell.goals.filter((g) => g.done).length;
      const hasVision = Boolean(cell.vision);
      const filled = hasVision || total > 0;
      const completed = total > 0 && done === total;
      const isGap = hasLongerPlan && total === 0;
      if (isGap) {
        statGaps++;
        totalGaps++;
        if (!firstGap) firstGap = { stat: st.key, horizon: h.id };
      }
      if (filled) hasLongerPlan = true;
      const state = completed ? 'done' : (isGap ? 'gap' : (filled ? 'active' : 'empty'));
      cells[h.id] = { total, done, hasVision, filled, completed, isGap, state };
    }
    if (statGaps > 0) spheresWithGaps++;
    byStat[st.key] = { cells, gapCount: statGaps };
  }
  return { byStat, totalGaps, spheresWithGaps, firstGap };
}

export function getParentHorizonSource(roadmap, statKey, targetHorizonId, cascadeHorizons = getCascadeHorizons(roadmap)) {
  const rm = normalizeRoadmap(roadmap);
  const idx = cascadeHorizons.findIndex((h) => h.id === targetHorizonId);
  if (idx <= 0) return null;
  for (let i = idx - 1; i >= 0; i--) {
    const h = cascadeHorizons[i];
    const cell = rm[statKey]?.[h.id];
    const parts = [];
    if (cell?.vision) parts.push(cell.vision);
    if (cell?.goals?.length) parts.push(cell.goals.map((g) => g.text).join('; '));
    if (parts.length) return { horizon: h, text: parts.join(' — ') };
  }
  return null;
}

export function ensureRoadmapCell(kov, statKey, horizonId) {
  if (!kov.roadmap) kov.roadmap = normalizeRoadmap(null);
  if (!kov.roadmap[statKey]) kov.roadmap[statKey] = normalizeRoadmap(null)[statKey];
  if (!kov.roadmap[statKey][horizonId]) kov.roadmap[statKey][horizonId] = { vision: '', goals: [] };
  return kov.roadmap[statKey][horizonId];
}

export function moveGoalToHorizon(kov, tasks, statKey, fromHorizonId, toHorizonId, goalId) {
  if (!fromHorizonId || !toHorizonId || fromHorizonId === toHorizonId) return { ok: false, reason: 'same' };
  const fromCell = ensureRoadmapCell(kov, statKey, fromHorizonId);
  const toCell = ensureRoadmapCell(kov, statKey, toHorizonId);
  const idx = fromCell.goals.findIndex((g) => g.id === goalId);
  if (idx < 0) return { ok: false, reason: 'missing' };
  if (toCell.goals.length >= 12) return { ok: false, reason: 'limit' };
  const [goal] = fromCell.goals.splice(idx, 1);
  toCell.goals.push(goal);

  let updatedTask = null;
  for (const task of Array.isArray(tasks) ? tasks : []) {
    const parsed = parseTaskMeta(task?.notes || '');
    const sl = parsed.starLink;
    if (sl && sl.stat === statKey && sl.horizon === fromHorizonId && sl.goalId === goalId) {
      parsed.starLink = { stat: statKey, horizon: toHorizonId, goalId };
      task.notes = serializeTaskMeta(parsed);
      updatedTask = task;
      break;
    }
  }
  return { ok: true, goal, updatedTask };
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
