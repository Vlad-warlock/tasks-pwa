// Модуль «Мапа розвитку»: Октагон 8 сфер + горизонти цілей 6 міс / 1 / 5 / 10 років
import { escapeHtml } from './utils.js';
import { apiPost, hasValidConfig } from './api.js';
import {
  KOVCHEG_STATS, STAT_MAP, ROADMAP_HORIZON_KEYS,
  getStatProgress, normalizeRoadmap, buildFallbackIslandPlan
} from './kovcheg-store.js';

export const ROADMAP_HORIZONS = [
  { id: '6m', label: '6 місяців', short: '6 міс', col: 'Short' },
  { id: '1y', label: '1 рік', short: '1 рік', col: 'Mid' },
  { id: '5y', label: '5 років', short: '5 р.', col: 'Long' },
  { id: '10y', label: '10 років', short: '10 р.', col: 'Long' }
];

const HORIZON_MAP = Object.fromEntries(ROADMAP_HORIZONS.map((h) => [h.id, h]));

export function getRoadmapStats(roadmap) {
  const rm = normalizeRoadmap(roadmap);
  let filledHorizons = 0;
  let totalGoals = 0;
  let doneGoals = 0;
  for (const st of KOVCHEG_STATS) {
    for (const hKey of ROADMAP_HORIZON_KEYS) {
      const cell = rm[st.key]?.[hKey];
      const gList = cell?.goals || [];
      if (cell?.vision || gList.length) filledHorizons++;
      totalGoals += gList.length;
      doneGoals += gList.filter((g) => g.done).length;
    }
  }
  return { filledHorizons, totalHorizons: KOVCHEG_STATS.length * ROADMAP_HORIZON_KEYS.length, totalGoals, doneGoals };
}

export function renderRoadmapOctagon(kov, selectedStat = '') {
  const cx = 210, cy = 152, rMax = 94;
  const levels = KOVCHEG_STATS.map((st) => getStatProgress(kov?.stats?.[st.key]?.xp || 0).level);
  const maxLvl = Math.max(5, ...levels);
  const pt = (idx, radius) => {
    const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / 8;
    return [cx + radius * Math.cos(ang), cy + radius * Math.sin(ang)];
  };
  const rings = [0.25, 0.5, 0.75, 1].map((f) => {
    const pts = KOVCHEG_STATS.map((_, i) => pt(i, rMax * f).map((v) => v.toFixed(1)).join(',')).join(' ');
    return `<polygon class="kov-radar-ring" points="${pts}" />`;
  }).join('');
  const axes = KOVCHEG_STATS.map((_, i) => {
    const [x, y] = pt(i, rMax);
    return `<line class="kov-radar-axis" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" />`;
  }).join('');
  const dataPts = KOVCHEG_STATS.map((st, i) => {
    const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
    const val = Math.min(1, Math.max(0.18, (prog.level - 1 + prog.pct / 100) / maxLvl + 0.16));
    return pt(i, rMax * val);
  });
  const polyPoints = dataPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const nodes = KOVCHEG_STATS.map((st, i) => {
    const [dx, dy] = dataPts[i];
    const [lx, ly] = pt(i, rMax + 24);
    const anchor = lx < cx - 10 ? 'end' : lx > cx + 10 ? 'start' : 'middle';
    const isSel = st.key === selectedStat;
    const halo = isSel ? `<circle class="rm-radar-halo" cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="8" stroke="${st.color}" />` : '';
    return `
      <g class="rm-radar-node${isSel ? ' is-selected' : ''}" data-action="rm-select-sphere" data-stat="${escapeHtml(st.key)}" role="button" tabindex="0">
        ${halo}
        <circle cx="${dx.toFixed(1)}" cy="${dy.toFixed(1)}" r="${isSel ? '5.2' : '4'}" fill="${st.color}" stroke="#0a0e16" stroke-width="1.5" />
        <text class="kov-radar-lbl${isSel ? ' is-selected' : ''}" x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}">${escapeHtml(st.short)} · Р${levels[i]}</text>
      </g>`;
  }).join('');

  return `
    <svg class="kov-radar-svg rm-radar-svg" viewBox="0 0 420 304" role="img" aria-label="Октагон 8 сфер розвитку">
      ${rings}${axes}
      <polygon class="kov-radar-area" points="${polyPoints}" />
      ${nodes}
    </svg>`;
}

function renderGoalRow(statKey, horizonId, goal) {
  return `
    <div class="rm-goal-row${goal.done ? ' is-done' : ''}">
      <button type="button" class="rm-goal-check${goal.done ? ' is-checked' : ''}" data-action="rm-toggle-goal" data-stat="${escapeHtml(statKey)}" data-horizon="${escapeHtml(horizonId)}" data-goal-id="${escapeHtml(goal.id)}" aria-label="${goal.done ? 'Зняти виконання' : 'Позначити виконаною'}">${goal.done ? '✓' : ''}</button>
      <span class="rm-goal-text">${escapeHtml(goal.text)}</span>
      <span class="rm-goal-actions">
        ${goal.sentToBoard
          ? '<span class="rm-sent-badge">На дошці</span>'
          : `<button type="button" class="rm-promote-btn" data-action="rm-promote-goal" data-stat="${escapeHtml(statKey)}" data-horizon="${escapeHtml(horizonId)}" data-goal-id="${escapeHtml(goal.id)}">У задачі</button>`}
        <button type="button" class="rm-del-btn" data-action="rm-delete-goal" data-stat="${escapeHtml(statKey)}" data-horizon="${escapeHtml(horizonId)}" data-goal-id="${escapeHtml(goal.id)}" title="Видалити ціль" aria-label="Видалити ціль">×</button>
      </span>
    </div>`;
}

function renderHorizonEditor(st, horizonObj, hData) {
  const vision = String(hData?.vision || '');
  const goals = Array.isArray(hData?.goals) ? hData.goals : [];
  const goalsHtml = goals.length
    ? `<div class="rm-goals-list">${goals.map((g) => renderGoalRow(st.key, horizonObj.id, g)).join('')}</div>`
    : '<div class="rm-goals-empty">Конкретні кроки ще не додані</div>';

  return `
    <div class="rm-editor" data-stat="${escapeHtml(st.key)}" data-horizon="${escapeHtml(horizonObj.id)}">
      <textarea class="rm-vision-input" rows="2" maxlength="400" data-rm-vision="1" data-stat="${escapeHtml(st.key)}" data-horizon="${escapeHtml(horizonObj.id)}" placeholder="Візія в сфері «${escapeHtml(st.short)}» на ${escapeHtml(horizonObj.label)}…" aria-label="Візія: ${escapeHtml(st.name)} (${escapeHtml(horizonObj.label)})">${escapeHtml(vision)}</textarea>
      ${goalsHtml}
      <form class="rm-add-form" data-rm-form="add-goal" data-stat="${escapeHtml(st.key)}" data-horizon="${escapeHtml(horizonObj.id)}">
        <input type="text" class="rm-add-input" name="goalText" maxlength="140" placeholder="+ Додати ціль на ${escapeHtml(horizonObj.short)}…" autocomplete="off">
        <button type="submit" class="btn btn-secondary rm-add-btn">Додати</button>
      </form>
    </div>`;
}

export function renderRoadmapMapTab(state, kov, ark) {
  const ui = state.kovchegUi || {};
  const selectedStat = STAT_MAP[ui.selectedStat] ? ui.selectedStat : 'finance';
  const selectedHorizon = HORIZON_MAP[ui.selectedHorizon] ? ui.selectedHorizon : '6m';
  const horizonObj = HORIZON_MAP[selectedHorizon];
  const rm = normalizeRoadmap(kov?.roadmap);
  const rmStats = getRoadmapStats(rm);
  const aiBusyStat = ui.aiBusyStat || '';

  const spheresHtml = KOVCHEG_STATS.map((st) => {
    const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
    const isSel = st.key === selectedStat;
    const rmSphere = rm[st.key] || {};
    const dotsHtml = ROADMAP_HORIZONS.map((h) => {
      const cell = rmSphere[h.id];
      const filled = Boolean(cell?.vision || cell?.goals?.length);
      return `<span class="rm-hdot${filled ? ' is-filled' : ''}" title="${escapeHtml(h.label)}">${escapeHtml(h.short.replace(' міс', 'м').replace(' рік', 'р').replace(' р.', 'р'))}</span>`;
    }).join('');

    const h6 = rmSphere['6m'];
    const nextGoal = (h6?.goals || []).find((g) => !g.done) || h6?.goals?.[0];
    const preview = nextGoal?.text || h6?.vision || '';
    const isBusy = aiBusyStat === st.key;

    const detailHtml = isSel ? `
      <div class="rm-sphere-detail">
        <div class="rm-detail-head">
          <div class="rm-horizon-tabs" role="tablist" aria-label="Горизонти плану">
            ${ROADMAP_HORIZONS.map((h) => `
              <button type="button" class="rm-hpill${h.id === selectedHorizon ? ' is-active' : ''}" data-action="rm-select-horizon" data-horizon="${h.id}">${escapeHtml(h.short)}</button>`).join('')}
          </div>
          <button type="button" class="btn btn-secondary rm-ai-btn" data-action="rm-ai-decompose" data-stat="${escapeHtml(st.key)}"${isBusy ? ' disabled' : ''}>${isBusy ? 'ШІ розкладає…' : 'Розкласти ШІ'}</button>
        </div>
        ${renderHorizonEditor(st, horizonObj, rmSphere[selectedHorizon])}
      </div>` : '';

    return `
      <div class="rm-sphere-card${isSel ? ' is-selected' : ''}" style="--st-color:${st.color}">
        <button type="button" class="rm-sphere-head" data-action="rm-select-sphere" data-stat="${escapeHtml(st.key)}" aria-expanded="${isSel ? 'true' : 'false'}">
          <span class="rm-sphere-title">
            <span class="kov-dot" style="background:${st.color}"></span>
            <span class="rm-sphere-name">${escapeHtml(st.name)}</span>
          </span>
          <span class="rm-horizon-dots">${dotsHtml}</span>
          <span class="rm-sphere-lvl tabular"><strong>Рів. ${prog.level}</strong> · ${prog.currentXp}/${prog.nextXp} XP</span>
        </button>
        <div class="kov-prog-track"><div class="kov-prog-fill" style="width:${prog.pct}%;background:${st.color}"></div></div>
        <div class="rm-sphere-preview">${preview ? escapeHtml(preview) : `Джерела XP: ${escapeHtml(st.sources)}`}</div>
        ${detailHtml}
      </div>`;
  }).join('');

  return `
    <section class="kov-stats-layout rm-map-layout">
      <article class="kov-card kov-radar-card">
        <div class="kov-card-head">
          <div>
            <h3 class="kov-card-title">Октагон 8 сфер</h3>
            <div class="kov-card-sub tabular">Середній рівень: ${ark.avgStatLvl} · Всього: ${ark.totalXp} XP</div>
          </div>
        </div>
        ${renderRoadmapOctagon(kov, selectedStat)}
        <div class="rm-metrics-grid tabular">
          <div class="kov-res-box"><span>Середній рівень</span><strong>${ark.avgStatLvl}</strong></div>
          <div class="kov-res-box"><span>Всього XP</span><strong>${ark.totalXp}</strong></div>
          <div class="kov-res-box"><span>Горизонти</span><strong>${rmStats.filledHorizons}/${rmStats.totalHorizons}</strong></div>
          <div class="kov-res-box"><span>Виконано цілей</span><strong>${rmStats.doneGoals}/${rmStats.totalGoals}</strong></div>
        </div>
      </article>
      <article class="kov-card">
        <div class="kov-card-head">
          <div>
            <h3 class="kov-card-title">8 сфер розвитку</h3>
            <div class="kov-card-sub">Оберіть сферу, щоб задати візію та кроки на 6 міс – 10 років</div>
          </div>
        </div>
        <div class="rm-sphere-list">${spheresHtml}</div>
      </article>
    </section>`;
}

export function renderRoadmapHorizonsTab(state, kov) {
  const ui = state.kovchegUi || {};
  const selectedHorizon = HORIZON_MAP[ui.selectedHorizon] ? ui.selectedHorizon : '6m';
  const horizonObj = HORIZON_MAP[selectedHorizon];
  const rm = normalizeRoadmap(kov?.roadmap);
  const aiBusyStat = ui.aiBusyStat || '';

  let filledSpheres = 0;
  let totalGoals = 0;
  let doneGoals = 0;
  for (const st of KOVCHEG_STATS) {
    const cell = rm[st.key]?.[selectedHorizon];
    if (cell?.vision || cell?.goals?.length) filledSpheres++;
    totalGoals += cell?.goals?.length || 0;
    doneGoals += (cell?.goals || []).filter((g) => g.done).length;
  }

  const cardsHtml = KOVCHEG_STATS.map((st) => {
    const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
    const cell = rm[st.key]?.[selectedHorizon];
    const isBusy = aiBusyStat === st.key;
    return `
      <article class="kov-card rm-hcard" style="--st-color:${st.color}">
        <div class="rm-hcard-head">
          <div class="rm-sphere-title">
            <span class="kov-dot" style="background:${st.color}"></span>
            <h3 class="kov-card-title">${escapeHtml(st.name)}</h3>
            <span class="rm-hcard-lvl tabular">Рів. ${prog.level}</span>
          </div>
          <button type="button" class="pill-btn rm-ai-mini" data-action="rm-ai-decompose" data-stat="${escapeHtml(st.key)}"${isBusy ? ' disabled' : ''}>${isBusy ? 'ШІ…' : 'Розкласти ШІ'}</button>
        </div>
        ${renderHorizonEditor(st, horizonObj, cell)}
      </article>`;
  }).join('');

  return `
    <section class="rm-horizons-wrap">
      <div class="kov-card rm-horizons-bar">
        <div class="rm-horizon-tabs" role="tablist" aria-label="Горизонт планування">
          ${ROADMAP_HORIZONS.map((h) => `
            <button type="button" class="rm-hpill${h.id === selectedHorizon ? ' is-active' : ''}" data-action="rm-select-horizon" data-horizon="${h.id}">${escapeHtml(h.label)}</button>`).join('')}
        </div>
        <div class="rm-horizons-summary tabular">Заповнено сфер: <strong>${filledSpheres}/8</strong> · Цілей: <strong>${doneGoals}/${totalGoals}</strong></div>
      </div>
      <div class="rm-horizons-grid">${cardsHtml}</div>
    </section>`;
}

function ensureCell(kov, statKey, horizonId) {
  if (!kov.roadmap) kov.roadmap = normalizeRoadmap(null);
  if (!kov.roadmap[statKey]) kov.roadmap[statKey] = normalizeRoadmap(null)[statKey];
  if (!kov.roadmap[statKey][horizonId]) kov.roadmap[statKey][horizonId] = { vision: '', goals: [] };
  return kov.roadmap[statKey][horizonId];
}

function applyDecomposedSteps(kov, statKey, stages) {
  const targets = ['6m', '1y', '5y'];
  let added = 0;
  (stages || []).forEach((stage, sIdx) => {
    const hKey = targets[Math.min(sIdx, targets.length - 1)];
    const cell = ensureCell(kov, statKey, hKey);
    const seen = new Set(cell.goals.map((g) => g.text.toLowerCase()));
    for (const stepText of stage?.steps || []) {
      const clean = String(stepText || '').trim().slice(0, 140);
      if (!clean || seen.has(clean.toLowerCase()) || cell.goals.length >= 12) continue;
      seen.add(clean.toLowerCase());
      cell.goals.push({ id: `g_${Date.now().toString(36)}_${added}`, text: clean, done: false, sentToBoard: false });
      added++;
    }
  });
  return added;
}

export function createRoadmapHandlers({ state, render, saveCache, syncKovcheg, enqueueAction, showToast, audioFx, nextTempRow }) {
  async function runAiDecompose(statKey) {
    const st = STAT_MAP[statKey];
    if (!st) return;
    const rm = normalizeRoadmap(state.kovcheg.roadmap);
    let sourceText = '';
    for (const hKey of ['10y', '5y', '1y', '6m']) {
      const cell = rm[statKey]?.[hKey];
      if (cell?.vision) { sourceText = cell.vision; break; }
      if (cell?.goals?.length) { sourceText = cell.goals.map((g) => g.text).join('; '); break; }
    }
    if (!sourceText) {
      showToast('Спочатку опишіть візію хоча б на одному горизонті', 'error');
      return;
    }

    state.kovchegUi.aiBusyStat = statKey;
    render();
    try {
      const goalPrompt = `Сфера «${st.name}»: ${sourceText}. Розклади на 3 послідовні етапи: найближчі 6 місяців, 1 рік і 5 років.`;
      let plan = null;
      if (hasValidConfig(state.config) && state.hasGeminiKey && navigator.onLine) {
        const data = await apiPost(state.config, { action: 'aiKovchegPlan', goal: goalPrompt });
        plan = data?.plan || null;
      }
      if (!plan) plan = buildFallbackIslandPlan(`${st.name}: ${sourceText}`);
      const added = applyDecomposedSteps(state.kovcheg, statKey, plan.stages);
      state.kovcheg.updatedAt = Date.now();
      syncKovcheg();
      audioFx.playSuccess();
      showToast(added ? `Додано ${added} кроків у горизонти 6 міс – 5 р.` : 'Усі запропоновані кроки вже є у плані', 'success');
    } catch (_) {
      const fb = buildFallbackIslandPlan(`${st.name}: ${sourceText}`);
      const added = applyDecomposedSteps(state.kovcheg, statKey, fb.stages);
      state.kovcheg.updatedAt = Date.now();
      syncKovcheg();
      showToast(added ? `Офлайн-розкладка: додано ${added} кроків` : 'Не вдалося додати нові кроки', 'success');
    } finally {
      state.kovchegUi.aiBusyStat = '';
      render();
    }
  }

  function handleAction(act, actEl) {
    if (act === 'rm-select-sphere') {
      const stat = actEl.dataset.stat;
      if (!STAT_MAP[stat]) return false;
      state.kovchegUi.selectedStat = stat;
      audioFx.playClick();
      render();
      return true;
    }
    if (act === 'rm-select-horizon') {
      const h = actEl.dataset.horizon;
      if (!HORIZON_MAP[h]) return false;
      state.kovchegUi.selectedHorizon = h;
      audioFx.playClick();
      render();
      return true;
    }
    if (act === 'rm-toggle-goal') {
      const { stat, horizon, goalId } = actEl.dataset;
      const cell = ensureCell(state.kovcheg, stat, horizon);
      const goal = cell.goals.find((g) => g.id === goalId);
      if (!goal) return true;
      goal.done = !goal.done;
      state.kovcheg.updatedAt = Date.now();
      syncKovcheg();
      audioFx.playClick();
      render();
      return true;
    }
    if (act === 'rm-delete-goal') {
      const { stat, horizon, goalId } = actEl.dataset;
      const cell = ensureCell(state.kovcheg, stat, horizon);
      cell.goals = cell.goals.filter((g) => g.id !== goalId);
      state.kovcheg.updatedAt = Date.now();
      syncKovcheg();
      audioFx.playClick();
      render();
      return true;
    }
    if (act === 'rm-promote-goal') {
      const { stat, horizon, goalId } = actEl.dataset;
      const st = STAT_MAP[stat];
      const hObj = HORIZON_MAP[horizon];
      if (!st || !hObj) return true;
      const cell = ensureCell(state.kovcheg, stat, horizon);
      const goal = cell.goals.find((g) => g.id === goalId);
      if (!goal) return true;

      const priority = horizon === '6m' ? 'Високий' : 'Середній';
      const notes = `#стратегія #${st.short.toLowerCase()} [${hObj.short}]`;
      state.tasks.push({
        row: nextTempRow(), done: false, sphere: st.sphereHint, task: goal.text,
        status: hObj.col, priority, deadline: '', time: '', notes, inCalendar: false
      });
      if (hasValidConfig(state.config)) {
        enqueueAction({
          action: 'create',
          fields: { sphere: st.sphereHint, task: goal.text, status: hObj.col, priority, deadline: '', time: '', notes, addToCalendar: false },
          successText: ''
        });
      }
      goal.sentToBoard = true;
      state.kovcheg.updatedAt = Date.now();
      saveCache();
      syncKovcheg();
      audioFx.playSuccess();
      showToast(`Додано на Дошку (${hObj.col})`, 'success');
      render();
      return true;
    }
    if (act === 'rm-ai-decompose') {
      runAiDecompose(actEl.dataset.stat);
      return true;
    }
    return false;
  }

  function handleSubmit(e) {
    const form = e.target.closest('form[data-rm-form="add-goal"]');
    if (!form) return false;
    e.preventDefault();
    const { stat, horizon } = form.dataset;
    if (!STAT_MAP[stat] || !HORIZON_MAP[horizon]) return true;
    const inp = form.querySelector('input[name="goalText"]');
    const text = String(inp?.value || '').trim().slice(0, 140);
    if (!text) return true;
    const cell = ensureCell(state.kovcheg, stat, horizon);
    if (cell.goals.length >= 12) {
      showToast('Максимум 12 цілей на один горизонт сфери', 'error');
      return true;
    }
    cell.goals.push({ id: `g_${Date.now().toString(36)}`, text, done: false, sentToBoard: false });
    state.kovcheg.updatedAt = Date.now();
    if (inp) inp.value = '';
    syncKovcheg();
    audioFx.playClick();
    render();
    return true;
  }

  function handleChange(e) {
    const area = e.target.closest('textarea[data-rm-vision="1"]');
    if (!area) return false;
    const { stat, horizon } = area.dataset;
    if (!STAT_MAP[stat] || !HORIZON_MAP[horizon]) return true;
    const nextVision = String(area.value || '').trim().slice(0, 400);
    const cell = ensureCell(state.kovcheg, stat, horizon);
    if (cell.vision === nextVision) return true;
    cell.vision = nextVision;
    state.kovcheg.updatedAt = Date.now();
    syncKovcheg();
    showToast('Візію збережено', 'success');
    return true;
  }

  return { handleAction, handleSubmit, handleChange };
}
