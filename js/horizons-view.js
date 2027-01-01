// Вкладка «Горизонти»: стратегічна теплокарта 8×N + живий каскад обраної сфери (10р → 1м)
import { escapeHtml } from './utils.js';
import { KOVCHEG_STATS, STAT_MAP, getStatProgress, normalizeRoadmap } from './kovcheg-store.js';
import { hasValidConfig } from './api.js';
import { makeUndoToast } from './undo-stack.js';
import { renderMiniConstellation } from './constellation-map.js';
import {
  ROADMAP_HORIZONS,
  PRESET_CUSTOM_HORIZONS,
  getAllRoadmapHorizons,
  getCascadeHorizons,
  getRoadmapStats,
  buildStarTaskMap,
  analyzeCascadeGaps,
  ensureRoadmapCell as ensureCell,
  moveGoalToHorizon
} from './roadmap-helpers.js';
import {
  parseHorizonsImportText,
  applyParsedHorizons,
  renderHorizonsImportCard
} from './horizons-import.js';

const STATUS_CLASS_MAP = {
  'Фокус': 'is-focus',
  'Short': 'is-short',
  'Mid': 'is-mid',
  'Long': 'is-long',
  'Sort': 'is-sort',
  'Готово': 'is-done',
  'Архів': 'is-arch'
};

export function renderGoalBoardControl(statKey, horizonId, goal, starTaskMap) {
  const s = escapeHtml(statKey), h = escapeHtml(horizonId), id = escapeHtml(goal.id);
  const linked = starTaskMap?.get(`${statKey}:${horizonId}:${goal.id}`) || null;
  if (linked?.task) {
    const cls = STATUS_CLASS_MAP[linked.status] || 'is-sort';
    const title = linked.archived
      ? `Задача в Архіві: ${linked.task.task || ''}`
      : `Відкрити задачу (${linked.status}): ${linked.task.task || ''}`;
    return `<button type="button" class="hz-board-badge ${cls}" data-action="hz-open-task" data-row="${escapeHtml(String(linked.task.row))}" data-archived="${linked.archived ? '1' : '0'}" title="${escapeHtml(title)}">${escapeHtml(linked.status)}</button>`;
  }
  if (goal.sentToBoard) return '<span class="rm-sent-badge">На дошці</span>';
  return `<button type="button" class="rm-promote-btn" data-action="rm-promote-goal" data-stat="${s}" data-horizon="${h}" data-goal-id="${id}">У задачі</button>`;
}

function renderHorizonPickerPopover(allHorizons) {
  const existingIds = new Set(allHorizons.map((h) => h.id));
  const presets = PRESET_CUSTOM_HORIZONS.filter((p) => !existingIds.has(p.id));
  return `<div class="rm-hpicker hz-hpicker">
    <div class="rm-hpicker-presets">${presets.map((p) => `<button type="button" class="rm-preset-btn" data-action="rm-add-preset-horizon" data-preset="${escapeHtml(p.id)}">+ ${escapeHtml(p.label)}</button>`).join('')}</div>
    <form class="rm-add-form" data-rm-form="add-horizon">
      <input type="text" class="rm-add-input" name="horizonLabel" maxlength="24" placeholder="Свій горизонт (напр. 2 тижні, До 35 р.)…" autocomplete="off">
      <button type="submit" class="btn btn-secondary rm-add-btn">Додати</button>
    </form>
  </div>`;
}

function renderMatrixCell(st, h, cellInfo, isSelected, isRowActive) {
  const s = escapeHtml(st.key), hid = escapeHtml(h.id);
  const pct = cellInfo.total ? Math.round((cellInfo.done / cellInfo.total) * 100) : 0;
  let label = '—';
  let title = `${st.name} · ${h.label}: порожньо`;
  if (cellInfo.state === 'done') {
    label = `★ ${cellInfo.done}/${cellInfo.total}`;
    title = `${st.name} · ${h.label}: усі ${cellInfo.total} цілей виконано`;
  } else if (cellInfo.state === 'gap') {
    label = cellInfo.hasVision ? '⚠ візія' : '⚠ 0';
    title = `${st.name} · ${h.label}: розрив каскаду — є план на дальшому горизонті, але 0 кроків тут`;
  } else if (cellInfo.state === 'active') {
    label = cellInfo.total ? `${cellInfo.done}/${cellInfo.total}` : '✦ візія';
    title = cellInfo.total
      ? `${st.name} · ${h.label}: виконано ${cellInfo.done} з ${cellInfo.total}`
      : `${st.name} · ${h.label}: задано візію`;
  }
  const bar = cellInfo.total
    ? `<span class="hz-cell-bar"><span class="hz-cell-bar-fill" style="width:${pct}%"></span></span>`
    : '';
  const cls = [
    'hz-cell',
    `is-${cellInfo.state}`,
    isSelected ? 'is-selected' : '',
    isRowActive ? 'is-row-active' : ''
  ].filter(Boolean).join(' ');
  return `<button type="button" class="${cls}" data-action="hz-select-cell" data-stat="${s}" data-horizon="${hid}" style="--st-color:${st.color}" title="${escapeHtml(title)}" aria-pressed="${isSelected ? 'true' : 'false'}"><span class="hz-cell-val tabular">${label}</span>${bar}</button>`;
}

function renderHeatMatrix(kov, cascadeHorizons, allHorizons, gaps, ui, selectedStat, selectedHorizon) {
  const filter = ui.hzFilter === 'gaps' ? 'gaps' : 'all';
  const rows = filter === 'gaps'
    ? KOVCHEG_STATS.filter((st) => (gaps.byStat[st.key]?.gapCount || 0) > 0)
    : KOVCHEG_STATS;
  const canAdd = allHorizons.length < 8;
  const pickerOpen = Boolean(ui.horizonPickerOpen) && canAdd;
  const colTemplate = `minmax(122px, 1.35fr) repeat(${cascadeHorizons.length}, minmax(68px, 1fr))${canAdd ? ' 34px' : ''}`;

  const headerCols = cascadeHorizons.map((h) => {
    const active = h.id === selectedHorizon;
    const rmBtn = h.custom
      ? `<button type="button" class="hz-hcol-x" data-action="rm-remove-horizon" data-horizon="${escapeHtml(h.id)}" title="Прибрати горизонт ${escapeHtml(h.label)}" aria-label="Прибрати горизонт ${escapeHtml(h.label)}">×</button>`
      : '';
    return `<div class="hz-hcol${active ? ' is-active' : ''}">
      <button type="button" class="hz-hcol-btn" data-action="rm-select-horizon" data-horizon="${escapeHtml(h.id)}" title="${escapeHtml(h.label)}">${escapeHtml(h.short)}</button>${rmBtn}
    </div>`;
  }).join('');

  const addColHead = canAdd
    ? `<button type="button" class="hz-hcol-add${pickerOpen ? ' is-active' : ''}" data-action="rm-toggle-horizon-picker" title="Додати горизонт" aria-label="Додати горизонт">+</button>`
    : '';

  const bodyRows = rows.length
    ? rows.map((st) => {
        const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
        const statInfo = gaps.byStat[st.key];
        const isRowActive = st.key === selectedStat;
        const gapDot = statInfo?.gapCount
          ? `<span class="hz-row-gap tabular" title="Розривів каскаду: ${statInfo.gapCount}">⚠ ${statInfo.gapCount}</span>`
          : '';
        const cells = cascadeHorizons.map((h) =>
          renderMatrixCell(st, h, statInfo.cells[h.id], isRowActive && h.id === selectedHorizon, isRowActive)
        ).join('');
        return `<div class="hz-mrow${isRowActive ? ' is-active' : ''}" style="grid-template-columns:${colTemplate};--st-color:${st.color}">
          <button type="button" class="hz-sphere-btn" data-action="hz-select-cell" data-stat="${escapeHtml(st.key)}" data-horizon="${escapeHtml(selectedHorizon)}">
            <span class="hz-sphere-dot"></span>
            <span class="hz-sphere-name">${escapeHtml(st.short)}</span>
            <span class="hz-sphere-lvl tabular">Р.${prog.level}</span>${gapDot}
          </button>
          ${cells}${canAdd ? '<span class="hz-spacer" aria-hidden="true"></span>' : ''}
        </div>`;
      }).join('')
    : '<div class="hz-matrix-empty">Усі заповнені сфери мають узгоджений каскад — розривів не знайдено.</div>';

  return `<div class="kov-card hz-matrix-card">
    <div class="hz-matrix-scroll">
      <div class="hz-mhead" style="grid-template-columns:${colTemplate}">
        <div class="hz-mhead-sphere">Сфера <span class="hz-dir-hint">10р → 1м</span></div>
        ${headerCols}${addColHead}
      </div>
      <div class="hz-mbody">${bodyRows}</div>
    </div>
    ${pickerOpen ? renderHorizonPickerPopover(allHorizons) : ''}
  </div>`;
}

function renderCascadeGoalRow(st, h, nextH, goal, starTaskMap, ui) {
  const s = escapeHtml(st.key), hid = escapeHtml(h.id), gid = escapeHtml(goal.id);
  const editKey = `${st.key}:${h.id}:${goal.id}`;
  const isEditing = ui.hzEditGoal === editKey;
  const textSlot = isEditing
    ? `<input type="text" class="hz-goal-edit-input" data-hz-goal-edit="1" data-stat="${s}" data-horizon="${hid}" data-goal-id="${gid}" maxlength="140" value="${escapeHtml(goal.text)}" aria-label="Редагувати текст цілі">`
    : `<button type="button" class="hz-goal-text" data-action="hz-edit-goal" data-stat="${s}" data-horizon="${hid}" data-goal-id="${gid}" title="Натисніть, щоб відредагувати">${escapeHtml(goal.text)}</button>`;
  const cascadeBtn = nextH
    ? `<button type="button" class="hz-cascade-btn" data-action="hz-cascade-goal" data-stat="${s}" data-horizon="${hid}" data-to-horizon="${escapeHtml(nextH.id)}" data-goal-id="${gid}" title="Перемістити ближче у «${escapeHtml(nextH.label)}»">У ${escapeHtml(nextH.short)}</button>`
    : '';
  return `<div class="hz-goal-row${goal.done ? ' is-done' : ''}">
    <div class="hz-goal-main">
      <button type="button" class="rm-goal-check${goal.done ? ' is-checked' : ''}" data-action="rm-toggle-goal" data-stat="${s}" data-horizon="${hid}" data-goal-id="${gid}" aria-label="${goal.done ? 'Зняти виконання' : 'Позначити виконаною'}">${goal.done ? '✓' : ''}</button>
      ${textSlot}
    </div>
    <div class="hz-goal-actions">
      ${renderGoalBoardControl(st.key, h.id, goal, starTaskMap)}
      ${cascadeBtn}
      <button type="button" class="rm-del-btn" data-action="rm-delete-goal" data-stat="${s}" data-horizon="${hid}" data-goal-id="${gid}" title="Видалити ціль" aria-label="Видалити ціль">×</button>
    </div>
  </div>`;
}

function renderCascadeStripCard(st, h, rm, cellInfo, isSelected) {
  const s = escapeHtml(st.key), hid = escapeHtml(h.id);
  const cell = rm[st.key]?.[h.id] || { vision: '', goals: [] };
  const pct = cellInfo.total ? Math.round((cellInfo.done / cellInfo.total) * 100) : 0;
  const visionText = cell.vision
    ? escapeHtml(cell.vision)
    : (cellInfo.isGap ? 'Немає кроків' : 'Без візії');
  const cls = [
    'kov-card',
    'hz-strip-card',
    `is-${cellInfo.state}`,
    isSelected ? 'is-selected' : ''
  ].filter(Boolean).join(' ');
  const bar = cellInfo.total
    ? `<span class="hz-strip-bar"><span class="hz-strip-bar-fill" style="width:${pct}%"></span></span>`
    : '';
  return `<button type="button" class="${cls}" data-action="rm-select-horizon" data-horizon="${hid}" data-hz-col="${hid}" data-stat="${s}" style="--st-color:${st.color}" title="${escapeHtml(h.label)}" aria-pressed="${isSelected ? 'true' : 'false'}">
    <div class="hz-strip-head">
      <strong>${escapeHtml(h.short)}</strong>
      <span class="hz-col-count tabular">${cellInfo.done}/${cellInfo.total}</span>
      ${cellInfo.isGap ? '<span class="hz-gap-tag">Розрив</span>' : ''}
    </div>
    <div class="hz-strip-vision${cell.vision ? ' has-vision' : ''}">${visionText}</div>
    ${bar}
  </button>`;
}

function renderActiveHorizonPanel(st, activeH, activeIdx, cascadeHorizons, rm, cellInfo, starTaskMap, ui) {
  const s = escapeHtml(st.key), hid = escapeHtml(activeH.id);
  const cell = rm[st.key]?.[activeH.id] || { vision: '', goals: [] };
  const goals = Array.isArray(cell.goals) ? cell.goals : [];
  const nextH = cascadeHorizons[activeIdx + 1] || null;
  const isBusy = ui.aiBusyStat === st.key && (!ui.aiBusyHorizon || ui.aiBusyHorizon === activeH.id);
  const cellKey = `${st.key}:${activeH.id}`;
  const isEditingVision = ui.hzEditVision === cellKey;
  const isAdding = ui.hzAddingHorizon === cellKey;
  const pct = cellInfo.total ? Math.round((cellInfo.done / cellInfo.total) * 100) : 0;

  const visionHtml = isEditingVision
    ? `<div class="hz-vision-editor">
        <textarea class="rm-vision-input hz-inline-vision" rows="3" maxlength="400" data-hz-vision-edit="1" data-stat="${s}" data-horizon="${hid}" placeholder="Візія на ${escapeHtml(activeH.label)}…" aria-label="Візія на ${escapeHtml(activeH.label)}">${escapeHtml(cell.vision || '')}</textarea>
        <div class="hz-edit-hint">Ctrl+Enter — зберегти · Esc — скасувати</div>
      </div>`
    : `<button type="button" class="hz-vision-view${cell.vision ? '' : ' is-empty'}" data-action="hz-edit-vision" data-stat="${s}" data-horizon="${hid}" title="Натисніть, щоб змінити візію">${cell.vision ? escapeHtml(cell.vision) : `Додати візію на ${escapeHtml(activeH.label)}…`}</button>`;

  const addFormHtml = isAdding
    ? `<form class="rm-add-form hz-add-form" data-rm-form="add-goal" data-stat="${s}" data-horizon="${hid}">
        <input type="text" class="rm-add-input hz-add-input" name="goalText" maxlength="140" placeholder="Новий крок на ${escapeHtml(activeH.short)}…" autocomplete="off">
        <button type="submit" class="btn btn-secondary rm-add-btn">Додати</button>
      </form>`
    : '';

  const goalsHtml = goals.length
    ? `<div class="hz-goals-grid">${goals.map((g) => renderCascadeGoalRow(st, activeH, nextH, g, starTaskMap, ui)).join('')}</div>`
    : '<div class="hz-goals-empty">Кроків на цей горизонт ще немає — натисніть «ШІ-каскад» або «+ Додати крок».</div>';

  const gapHint = cellInfo.isGap
    ? '<span class="hz-gap-tag">Розрив</span><span class="hz-focus-gap-hint">Є план на старшому горизонті</span>'
    : '';

  return `<article class="kov-card hz-focus-panel is-${cellInfo.state}" data-hz-active="${hid}" data-stat="${s}" style="--st-color:${st.color}">
    <div class="hz-focus-head">
      <div class="hz-focus-title-group">
        <h4>${escapeHtml(activeH.label)}</h4>
        <span class="hz-focus-prog tabular">${cellInfo.done}/${cellInfo.total}${cellInfo.total ? ` · ${pct}%` : ''}</span>
        ${gapHint}
      </div>
      <div class="hz-focus-actions">
        <button type="button" class="pill-btn rm-ai-mini" data-action="rm-ai-decompose" data-stat="${s}" data-horizon="${hid}" title="Згенерувати кроки з візії або старшого горизонту"${isBusy ? ' disabled' : ''}>${isBusy ? 'ШІ…' : 'ШІ-каскад'}</button>
        ${isAdding ? '' : `<button type="button" class="btn btn-secondary hz-focus-add-btn" data-action="hz-open-add" data-stat="${s}" data-horizon="${hid}">+ Додати крок</button>`}
      </div>
    </div>
    ${visionHtml}
    ${addFormHtml}
    ${goalsHtml}
  </article>`;
}

export function renderRoadmapHorizonsTab(state, kov) {
  const ui = state.kovchegUi || {};
  const rm = normalizeRoadmap(kov?.roadmap);
  const allHorizons = getAllRoadmapHorizons(rm);
  const cascadeHorizons = getCascadeHorizons(rm);
  const selectedStat = STAT_MAP[ui.selectedStat] ? ui.selectedStat : 'finance';
  const selectedHorizon = allHorizons.some((h) => h.id === ui.selectedHorizon)
    ? ui.selectedHorizon
    : (cascadeHorizons[cascadeHorizons.length - 1]?.id || ROADMAP_HORIZONS[0].id);
  const activeIdxRaw = cascadeHorizons.findIndex((h) => h.id === selectedHorizon);
  const activeIdx = activeIdxRaw >= 0 ? activeIdxRaw : cascadeHorizons.length - 1;
  const activeH = cascadeHorizons[activeIdx] || ROADMAP_HORIZONS[0];
  const st = STAT_MAP[selectedStat];
  const prog = getStatProgress(kov?.stats?.[selectedStat]?.xp || 0);
  const rmStats = getRoadmapStats(rm);
  const gaps = analyzeCascadeGaps(rm, cascadeHorizons);
  const starTaskMap = buildStarTaskMap(state.tasks, state.archivedTasks);
  const matrixCollapsed = Boolean(ui.hzMatrixCollapsed);
  const filter = ui.hzFilter === 'gaps' ? 'gaps' : 'all';
  const statGapCount = gaps.byStat[selectedStat]?.gapCount || 0;

  const gapSummaryBtn = gaps.totalGaps > 0
    ? `<button type="button" class="hz-gap-pill" data-action="hz-jump-gap" title="Перейти до першого розриву каскаду">⚠ Розривів каскаду: <strong class="tabular">${gaps.totalGaps}</strong></button>`
    : '<span class="hz-ok-pill">Каскад без розривів</span>';

  const stripHtml = cascadeHorizons.map((h) =>
    renderCascadeStripCard(st, h, rm, gaps.byStat[selectedStat].cells[h.id], h.id === activeH.id)
  ).join('');
  const activePanelHtml = renderActiveHorizonPanel(
    st, activeH, activeIdx, cascadeHorizons, rm, gaps.byStat[selectedStat].cells[activeH.id], starTaskMap, { ...ui, selectedHorizon: activeH.id }
  );

  return `
    <section class="rm-horizons-wrap hz-wrap">
      <div class="kov-card hz-toolbar">
        <div class="hz-toolbar-stats tabular">
          <span>Горизонти <strong>${rmStats.filledHorizons}/${rmStats.totalHorizons}</strong></span>
          <span>Цілі <strong>${rmStats.doneGoals}/${rmStats.totalGoals}</strong></span>
          ${gapSummaryBtn}
        </div>
        <div class="hz-toolbar-actions">
          <div class="hz-filter-group" role="group" aria-label="Фільтр матриці">
            <button type="button" class="hz-filter-btn${filter === 'all' ? ' is-active' : ''}" data-action="hz-filter" data-filter="all">Усі (8)</button>
            <button type="button" class="hz-filter-btn${filter === 'gaps' ? ' is-active' : ''}" data-action="hz-filter" data-filter="gaps">З розривами (${gaps.spheresWithGaps})</button>
          </div>
          <button type="button" class="pill-btn hz-import-btn${ui.hzImportOpen ? ' is-active' : ''}" data-action="hz-toggle-import" aria-expanded="${ui.hzImportOpen ? 'true' : 'false'}">Імпорт</button>
          <button type="button" class="pill-btn hz-collapse-btn" data-action="hz-toggle-matrix" aria-pressed="${matrixCollapsed ? 'true' : 'false'}">${matrixCollapsed ? 'Показати матрицю' : 'Згорнути матрицю'}</button>
        </div>
      </div>

      ${ui.hzImportOpen ? renderHorizonsImportCard(selectedStat, ui.hzImportDraft || '', Boolean(ui.hzImportReplace), allHorizons) : ''}

      ${matrixCollapsed ? '' : renderHeatMatrix(kov, cascadeHorizons, allHorizons, gaps, ui, selectedStat, activeH.id)}

      <div class="hz-cascade-section" style="--st-color:${st.color}">
        <div class="hz-cascade-head">
          <div class="hz-cascade-sphere">
            ${renderMiniConstellation(selectedStat, kov, allHorizons, 36)}
            <div>
              <div class="hz-cascade-title-row">
                <h3 class="kov-card-title">${escapeHtml(st.name)}</h3>
                <span class="badge badge-sphere" data-sphere="${escapeHtml(st.sphereHint)}">${escapeHtml(st.sphereHint)}</span>
                <span class="rm-hcard-lvl tabular">Рів. ${prog.level} · ${prog.currentXp}/${prog.nextXp} XP</span>
                ${statGapCount > 0 ? `<span class="hz-gap-tag tabular">⚠ ${statGapCount} розрив${statGapCount === 1 ? '' : (statGapCount < 5 ? 'и' : 'ів')}</span>` : ''}
              </div>
              <div class="hz-cascade-sub">Каскад сфери: оберіть горизонт у стрічці · ↑/↓ сфери · ←/→ горизонти</div>
            </div>
          </div>
          <button type="button" class="btn btn-secondary hz-map-btn" data-action="hz-open-map" data-stat="${escapeHtml(selectedStat)}" data-horizon="${escapeHtml(activeH.id)}">На Мапу</button>
        </div>
        <div class="rm-horizons-grid hz-strip" style="--hz-cols:${cascadeHorizons.length}">${stripHtml}</div>
        ${activePanelHtml}
      </div>
    </section>`;
}

export function createHorizonsActionHandlers({
  state, render, saveCache, syncKovcheg, enqueueAction, showToast, audioFx, openTask,
  findHorizon, finish, clearInlineEdits, saveVisionValue, restoreRoadmapSnapshot
}) {
  function commitInlineVision(area) {
    if (!area || area.dataset.cancelled === '1') return false;
    const { stat, horizon } = area.dataset;
    state.kovchegUi.hzEditVision = '';
    saveVisionValue(stat, horizon, area.value);
    render();
    return true;
  }

  function commitInlineGoal(inp) {
    if (!inp || inp.dataset.cancelled === '1') return false;
    const { stat, horizon, goalId } = inp.dataset;
    state.kovchegUi.hzEditGoal = '';
    if (!STAT_MAP[stat] || !findHorizon(horizon)) { render(); return true; }
    const goal = ensureCell(state.kovcheg, stat, horizon).goals.find((g) => g.id === goalId);
    const nextText = String(inp.value || '').trim().slice(0, 140);
    if (goal && nextText && goal.text !== nextText) {
      const prevText = goal.text;
      goal.text = nextText;
      state.kovcheg.updatedAt = Date.now();
      syncKovcheg();
      showToast('Ціль оновлено', 'success', makeUndoToast('Редагування цілі', () => {
        const g = ensureCell(state.kovcheg, stat, horizon).goals.find((x) => x.id === goalId);
        if (!g) return;
        g.text = prevText;
        state.kovcheg.updatedAt = Date.now(); syncKovcheg(); audioFx.playClick(); render();
        showToast('Попередній текст цілі повернуто', 'success');
      }));
    }
    render();
    return true;
  }

  function handleHorizonsAction(act, actEl) {
    const ds = actEl.dataset;
    if (act === 'hz-filter') { state.kovchegUi.hzFilter = ds.filter === 'gaps' ? 'gaps' : 'all'; return finish(); }
    if (act === 'hz-toggle-matrix') { state.kovchegUi.hzMatrixCollapsed = !state.kovchegUi.hzMatrixCollapsed; return finish(); }
    if (act === 'hz-toggle-import') {
      const opening = !state.kovchegUi.hzImportOpen;
      state.kovchegUi.hzImportOpen = opening;
      if (opening) state.kovchegUi.hzAutoFocus = 'import';
      return finish();
    }
    if (act === 'hz-jump-gap') {
      const gaps = analyzeCascadeGaps(state.kovcheg?.roadmap);
      if (!gaps.firstGap) return true;
      state.kovchegUi.selectedStat = gaps.firstGap.stat;
      state.kovchegUi.selectedHorizon = gaps.firstGap.horizon;
      state.kovchegUi.hzScrollTarget = gaps.firstGap.horizon;
      clearInlineEdits();
      return finish(false, 'star');
    }
    if (act === 'hz-select-cell') {
      if (STAT_MAP[ds.stat]) state.kovchegUi.selectedStat = ds.stat;
      if (ds.horizon && findHorizon(ds.horizon)) {
        state.kovchegUi.selectedHorizon = ds.horizon;
        state.kovchegUi.hzScrollTarget = ds.horizon;
      }
      clearInlineEdits();
      return finish(false, 'glide');
    }
    if (act === 'hz-open-map') {
      if (STAT_MAP[ds.stat]) state.kovchegUi.selectedStat = ds.stat;
      if (ds.horizon && findHorizon(ds.horizon)) state.kovchegUi.selectedHorizon = ds.horizon;
      state.kovchegUi.subtab = 'map';
      clearInlineEdits();
      return finish(false, 'zoom');
    }
    if (act === 'hz-edit-vision') {
      clearInlineEdits();
      state.kovchegUi.selectedHorizon = ds.horizon || state.kovchegUi.selectedHorizon;
      state.kovchegUi.hzEditVision = `${ds.stat}:${ds.horizon}`;
      state.kovchegUi.hzAutoFocus = 'vision';
      return finish();
    }
    if (act === 'hz-edit-goal') {
      clearInlineEdits();
      state.kovchegUi.selectedHorizon = ds.horizon || state.kovchegUi.selectedHorizon;
      state.kovchegUi.hzEditGoal = `${ds.stat}:${ds.horizon}:${ds.goalId}`;
      state.kovchegUi.hzAutoFocus = 'goal';
      return finish();
    }
    if (act === 'hz-open-add') {
      clearInlineEdits();
      state.kovchegUi.selectedHorizon = ds.horizon || state.kovchegUi.selectedHorizon;
      state.kovchegUi.hzAddingHorizon = `${ds.stat}:${ds.horizon}`;
      state.kovchegUi.hzAutoFocus = 'add';
      return finish();
    }
    if (act === 'hz-cascade-goal') {
      const toObj = findHorizon(ds.toHorizon);
      if (!STAT_MAP[ds.stat] || !findHorizon(ds.horizon) || !toObj) return true;
      const prevRoadmap = structuredClone(state.kovcheg.roadmap || normalizeRoadmap(null));
      const linkedTaskBefore = (state.tasks || []).find((t) => {
        const m = String(t?.notes || '').match(/\[star:([a-z]+):([a-z0-9_-]+):([a-z0-9_-]+)\]/i);
        return m && m[1].toLowerCase() === ds.stat && m[2] === ds.horizon && m[3] === ds.goalId;
      });
      const prevNotes = linkedTaskBefore ? linkedTaskBefore.notes : null;
      const res = moveGoalToHorizon(state.kovcheg, state.tasks, ds.stat, ds.horizon, ds.toHorizon, ds.goalId);
      if (!res.ok) {
        if (res.reason === 'limit') showToast(`У «${toObj.short}» вже максимум 12 цілей`, 'error');
        return true;
      }
      if (res.updatedTask) {
        saveCache();
        if (hasValidConfig(state.config)) {
          enqueueAction({ action: 'update', targetRow: res.updatedTask.row, expectedTask: res.updatedTask.task, fields: { notes: res.updatedTask.notes }, successText: '' });
        }
      }
      state.kovchegUi.selectedHorizon = ds.toHorizon;
      showToast(`Спущено у «${toObj.short}»`, 'success', makeUndoToast(`Перенесення у ${toObj.short}`, () => {
        if (res.updatedTask && prevNotes !== null) {
          res.updatedTask.notes = prevNotes;
          saveCache();
          if (hasValidConfig(state.config)) {
            enqueueAction({ action: 'update', targetRow: res.updatedTask.row, expectedTask: res.updatedTask.task, fields: { notes: prevNotes }, successText: '' });
          }
        }
        restoreRoadmapSnapshot(prevRoadmap, 'Ціль повернуто у попередній горизонт');
      }));
      return finish(true, 'star');
    }
    if (act === 'hz-open-task') {
      if (ds.archived === '1') { showToast('Ця задача вже перенесена в аркуш «Архів»', 'success'); return true; }
      const task = (state.tasks || []).find((t) => Number(t.row) === Number(ds.row));
      if (!task) { showToast('Задачу на Дошці не знайдено (можливо, видалена)', 'error'); return true; }
      audioFx.playClick();
      openTask?.(task);
      return true;
    }
    return false;
  }

  function handleImportSubmit(e) {
    const form = e.target.closest?.('form[data-rm-form="import-horizons"]');
    if (!form) return false;
    e.preventDefault();
    const rawText = form.querySelector('textarea[name="importText"]')?.value || '';
    const replaceGoals = Boolean(form.querySelector('input[name="replaceGoals"]')?.checked);
    const allHorizons = getAllRoadmapHorizons(state.kovcheg?.roadmap);
    const parsed = parseHorizonsImportText(rawText, state.kovchegUi.selectedStat, allHorizons);
    if (!parsed.horizonsCount) { showToast('Не знайдено жодного горизонту для імпорту', 'error'); return true; }

    const prevRoadmap = structuredClone(state.kovcheg.roadmap || normalizeRoadmap(null));
    const res = applyParsedHorizons(state.kovcheg, parsed, { replaceGoals });
    state.kovchegUi.hzImportOpen = false;
    state.kovchegUi.hzImportDraft = '';
    state.kovchegUi.hzImportReplace = replaceGoals;
    if (!parsed.byStat[state.kovchegUi.selectedStat] && parsed.entries[0]?.stat) {
      state.kovchegUi.selectedStat = parsed.entries[0].stat;
    }
    const matchingEntry = parsed.entries.find((x) => x.stat === state.kovchegUi.selectedStat);
    if (matchingEntry?.horizon) state.kovchegUi.selectedHorizon = matchingEntry.horizon;
    showToast(`Імпортовано: ${res.appliedHorizons} гориз., ${res.addedGoals} кроків`, 'success', makeUndoToast('Імпорт горизонтів', () => restoreRoadmapSnapshot(prevRoadmap, 'Імпорт скасовано')));
    return finish(true, 'supernova');
  }

  return { handleHorizonsAction, handleImportSubmit, commitInlineVision, commitInlineGoal };
}
