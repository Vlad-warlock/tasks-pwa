// Модуль «Мапа розвитку»: Повноекранне небо сузірʼїв Skyrim + скляний інспектор + гнучкі горизонти
import { escapeHtml, saveJson, STORAGE_PREFS } from './utils.js';
import { apiPost, hasValidConfig } from './api.js';
import {
  KOVCHEG_STATS, STAT_MAP, ROADMAP_HORIZON_KEYS,
  getStatProgress, normalizeRoadmap, sanitizeCustomHorizons, buildFallbackIslandPlan
} from './kovcheg-store.js';
import { CONSTELLATIONS, renderMiniConstellation, playCelestialChime } from './constellation-map.js';
import { triggerStarEvent } from './skyrim-sky.js';
import { makeUndoToast, pushUndo } from './undo-stack.js';
import {
  ROADMAP_HORIZONS,
  PRESET_CUSTOM_HORIZONS,
  getAllRoadmapHorizons,
  getRoadmapStats,
  ensureRoadmapCell as ensureCell,
  addCustomHorizonToRoadmap,
  applyDecomposedSteps
} from './roadmap-helpers.js';

export { ROADMAP_HORIZONS, PRESET_CUSTOM_HORIZONS, getAllRoadmapHorizons, getRoadmapStats };

function renderGoalRow(statKey, horizonId, goal) {
  const s = escapeHtml(statKey), h = escapeHtml(horizonId), id = escapeHtml(goal.id);
  const promo = goal.sentToBoard
    ? '<span class="rm-sent-badge">На дошці</span>'
    : `<button type="button" class="rm-promote-btn" data-action="rm-promote-goal" data-stat="${s}" data-horizon="${h}" data-goal-id="${id}">У задачі</button>`;
  return `<div class="rm-goal-row${goal.done ? ' is-done' : ''}">
      <button type="button" class="rm-goal-check${goal.done ? ' is-checked' : ''}" data-action="rm-toggle-goal" data-stat="${s}" data-horizon="${h}" data-goal-id="${id}" aria-label="${goal.done ? 'Зняти виконання' : 'Позначити виконаною'}">${goal.done ? '✓' : ''}</button>
      <span class="rm-goal-text">${escapeHtml(goal.text)}</span>
      <span class="rm-goal-actions">${promo}<button type="button" class="rm-del-btn" data-action="rm-delete-goal" data-stat="${s}" data-horizon="${h}" data-goal-id="${id}" title="Видалити ціль" aria-label="Видалити ціль">×</button></span>
    </div>`;
}

function renderHorizonEditor(st, horizonObj, hData) {
  const vision = String(hData?.vision || ''), goals = Array.isArray(hData?.goals) ? hData.goals : [];
  const goalsHtml = goals.length
    ? `<div class="rm-goals-list">${goals.map((g) => renderGoalRow(st.key, horizonObj.id, g)).join('')}</div>`
    : '<div class="rm-goals-empty">Конкретні кроки ще не додані — додайте ціль або натисніть «Розкласти ШІ»</div>';
  const s = escapeHtml(st.key), h = escapeHtml(horizonObj.id);
  return `<div class="rm-editor" data-stat="${s}" data-horizon="${h}">
      <textarea class="rm-vision-input" rows="3" maxlength="400" data-rm-vision="1" data-stat="${s}" data-horizon="${h}" placeholder="Візія в сфері «${escapeHtml(st.short)}» на ${escapeHtml(horizonObj.label)}…" aria-label="Візія: ${escapeHtml(st.name)} (${escapeHtml(horizonObj.label)})">${escapeHtml(vision)}</textarea>
      <div class="rm-steps-head"><span>Конкретні кроки</span><span class="tabular">${goals.filter((g) => g.done).length}/${goals.length}</span></div>
      ${goalsHtml}
      <form class="rm-add-form" data-rm-form="add-goal" data-stat="${s}" data-horizon="${h}">
        <input type="text" class="rm-add-input" name="goalText" maxlength="140" placeholder="+ Додати ціль на ${escapeHtml(horizonObj.short)}…" autocomplete="off">
        <button type="submit" class="btn btn-secondary rm-add-btn">Додати</button>
      </form>
    </div>`;
}

function renderHorizonTabsBar(horizons, selectedHorizon, sphereRm, pickerOpen) {
  const canAddMore = horizons.length < 8;
  const tabsHtml = horizons.map((h) => {
    const cell = sphereRm?.[h.id];
    const total = cell?.goals?.length || 0;
    const done = (cell?.goals || []).filter((g) => g.done).length;
    const isCompleted = total > 0 && done === total;
    const isFilled = Boolean(cell?.vision || total > 0);
    const starMark = isCompleted
      ? '<span class="rm-star-mark is-super" title="Усі цілі виконано">★</span>'
      : isFilled ? '<span class="rm-star-mark" title="Заповнено">✦</span>' : '';
    const rmBtn = h.custom
      ? `<button type="button" class="rm-hpill-x" data-action="rm-remove-horizon" data-horizon="${escapeHtml(h.id)}" title="Прибрати горизонт" aria-label="Прибрати горизонт ${escapeHtml(h.label)}">×</button>`
      : '';
    return `
      <span class="rm-hpill-wrap${h.id === selectedHorizon ? ' is-active' : ''}">
        <button type="button" class="rm-hpill${h.id === selectedHorizon ? ' is-active' : ''}" data-action="rm-select-horizon" data-horizon="${escapeHtml(h.id)}">${starMark}${escapeHtml(h.short)}</button>${rmBtn}
      </span>`;
  }).join('');

  const addBtn = canAddMore
    ? `<button type="button" class="rm-hpill rm-hpill-add${pickerOpen ? ' is-active' : ''}" data-action="rm-toggle-horizon-picker" title="Додати новий горизонт часу" aria-label="Додати горизонт">+</button>`
    : '';

  const existingIds = new Set(horizons.map((h) => h.id));
  const presets = PRESET_CUSTOM_HORIZONS.filter((p) => !existingIds.has(p.id));
  const pickerHtml = pickerOpen && canAddMore ? `<div class="rm-hpicker">
      <div class="rm-hpicker-presets">${presets.map((p) => `<button type="button" class="rm-preset-btn" data-action="rm-add-preset-horizon" data-preset="${escapeHtml(p.id)}">+ ${escapeHtml(p.label)}</button>`).join('')}</div>
      <form class="rm-add-form" data-rm-form="add-horizon">
        <input type="text" class="rm-add-input" name="horizonLabel" maxlength="24" placeholder="Свій горизонт (напр. 2 тижні, До 35 р.)…" autocomplete="off">
        <button type="submit" class="btn btn-secondary rm-add-btn">Додати</button>
      </form>
    </div>` : '';
  return `<div class="rm-horizon-tabs" role="tablist" aria-label="Горизонти плану">${tabsHtml}${addBtn}</div>${pickerHtml}`;
}

export function renderRoadmapMapTab(state, kov, ark) {
  const ui = state.kovchegUi || {};
  const rm = normalizeRoadmap(kov?.roadmap);
  const horizons = getAllRoadmapHorizons(rm);
  const selectedStat = STAT_MAP[ui.selectedStat] ? ui.selectedStat : 'finance';
  const horizonObj = horizons.find((h) => h.id === ui.selectedHorizon) || horizons[0] || ROADMAP_HORIZONS[0];
  const selectedHorizon = horizonObj.id;
  const st = STAT_MAP[selectedStat];
  const def = CONSTELLATIONS[selectedStat] || CONSTELLATIONS.body;
  const prog = getStatProgress(kov?.stats?.[selectedStat]?.xp || 0);
  const rmStats = getRoadmapStats(rm);
  const skyMode = ui.skyMode || (ui.zoomed ? 'zoom' : 'panorama');
  const collapsed = Boolean(ui.inspectorCollapsed);
  const entering = Boolean(ui.inspectorJustOpened);
  const skySoundOn = Boolean(state.prefs?.skySoundEnabled);
  const isBusy = ui.aiBusyStat === selectedStat;
  const soundSvg = skySoundOn
    ? '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M3 8h3.5L11 4v12l-4.5-4H3V8zm10.5-1.5a5 5 0 0 1 0 7m2.2-9.2a8 8 0 0 1 0 11.4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : '<svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true"><path d="M3 8h3.5L11 4v12l-4.5-4H3V8zm10.5 1.5 4 4m0-4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  const isZoom = skyMode === 'zoom';
  const navRowHtml = isZoom
    ? horizons.map((h) => `
      <button type="button" class="sky-star-pill${h.id === selectedHorizon ? ' is-active' : ''}" data-action="rm-select-horizon" data-horizon="${escapeHtml(h.id)}">${escapeHtml(h.short)}</button>`).join('')
    : KOVCHEG_STATS.map((s) => `
      <button type="button" class="sky-dot-btn${s.key === selectedStat ? ' is-active' : ''}" data-action="rm-select-sphere" data-stat="${escapeHtml(s.key)}" title="${escapeHtml(s.name)}" aria-label="${escapeHtml(s.name)}" style="--st-color:${s.color}">
        <span class="sky-dot-core"></span>
      </button>`).join('');
  const hintText = isZoom
    ? 'Клік по зірці / колесо / ← → — політ між зірками · Esc — у Панораму'
    : 'Свайп / колесо / ← → — панорама · Клік по сузірʼю — вліт · Клік по зірці — план';
  const stepAct = isZoom ? 'rm-step-horizon' : 'rm-step-sphere';

  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 768;
  const isFs = Boolean(ui.skyFullscreen);
  const fsBtnCls = `sky-mode-btn sky-sound-btn${isFs ? ' is-active' : ''}`;
  const fsBtnText = isFs ? '✕' : '⛶';
  return `
    <section class="sky-shell${collapsed ? ' is-collapsed' : ''}${isFs ? ' is-fullscreen' : ''}" style="--st-color:${st.color}">
      <div class="sky-viewport">
        <canvas class="sky-canvas" id="skyrimSkyCanvas" aria-label="Зоряне небо сузірʼїв: ${escapeHtml(def.name)}"></canvas>

        <div class="sky-hud-top">
          <div class="sky-mode-group" role="tablist" aria-label="Режим камери неба">
            <button type="button" class="sky-mode-btn${skyMode === 'panorama' ? ' is-active' : ''}" data-action="rm-sky-mode" data-mode="panorama">Панорама</button>
            <button type="button" class="sky-mode-btn${skyMode === 'zoom' ? ' is-active' : ''}" data-action="rm-sky-mode" data-mode="zoom">Вліт у зірки</button>
            <button type="button" class="sky-mode-btn${skyMode === 'overview' ? ' is-active' : ''}" data-action="rm-sky-mode" data-mode="overview">Усе небо</button>
          </div>
          <span class="sky-hint">${hintText}</span>
          <div class="sky-hud-top-actions">
            <button type="button" class="${fsBtnCls}" data-action="rm-toggle-sky-fs" title="${isFs ? 'Вийти з повного екрана (F / Esc)' : 'На весь екран (F)'}" aria-label="${isFs ? 'Вийти з повного екрана' : 'На весь екран'}" aria-pressed="${isFs ? 'true' : 'false'}">${fsBtnText}</button>
            <button type="button" class="sky-mode-btn sky-sound-btn${state.prefs?.fx3d !== false ? ' is-active' : ''}" data-action="rm-toggle-sky-3d" title="${state.prefs?.fx3d !== false ? 'WebGL 3D увімкнено (перемкнути на 2D Eco)' : '2D Eco режим (увімкнути WebGL 3D)'}">${state.prefs?.fx3d !== false ? '3D' : '2D'}</button>
            <button type="button" class="sky-mode-btn sky-sound-btn${skySoundOn ? ' is-active' : ''}" data-action="rm-toggle-sky-sound" title="${skySoundOn ? 'Вимкнути звук космосу' : 'Увімкнути звук космосу'}" aria-label="${skySoundOn ? 'Вимкнути звук космосу' : 'Увімкнути звук космосу'}" aria-pressed="${skySoundOn ? 'true' : 'false'}">${soundSvg}</button>
            ${collapsed ? `<button type="button" class="sky-mode-btn sky-open-insp-btn" data-action="rm-toggle-inspector">${isMobileViewport ? 'План' : '« Відкрити план'}</button>` : ''}
          </div>
        </div>

        <div class="sky-hud-bottom">
          <div class="sky-plate">
            <button type="button" class="sky-nav-arrow" data-action="${stepAct}" data-dir="-1" title="${isZoom ? 'Попередня зірка (←)' : 'Попереднє сузірʼя (←)'}" aria-label="${isZoom ? 'Попередня зірка' : 'Попереднє сузірʼя'}">‹</button>
            <div class="sky-plate-center">
              <div class="sky-plate-const">${escapeHtml(def.name)}${isZoom ? ` · ✦ ${escapeHtml(horizonObj.label)}` : ''}</div>
              <div class="sky-plate-title">
                <strong>${escapeHtml(st.name)}</strong>
                <span class="sky-plate-lvl tabular">Рів. ${prog.level} · ${prog.currentXp}/${prog.nextXp} XP</span>
              </div>
              <div class="sky-xp-bar"><div class="sky-xp-fill" style="width:${prog.pct}%"></div></div>
              <div class="sky-dots-row" role="tablist" aria-label="${isZoom ? 'Зірки горизонтів' : '8 сузірʼїв'}">${navRowHtml}</div>
            </div>
            <button type="button" class="sky-nav-arrow" data-action="${stepAct}" data-dir="1" title="${isZoom ? 'Наступна зірка (→)' : 'Наступне сузірʼя (→)'}" aria-label="${isZoom ? 'Наступна зірка' : 'Наступне сузірʼя'}">›</button>
          </div>
          <div class="sky-mini-stats tabular">
            <span>Середній рів. <strong>${ark.avgStatLvl}</strong></span>
            <span>Горизонти <strong>${rmStats.filledHorizons}/${rmStats.totalHorizons}</strong></span>
            <span>Цілі <strong>${rmStats.doneGoals}/${rmStats.totalGoals}</strong></span>
          </div>
        </div>
      </div>

      ${collapsed ? '' : `
      <aside class="kov-card rm-inspector sky-inspector${entering ? ' is-entering' : ''}" style="--st-color:${st.color}">
        <div class="rm-insp-head">
          <div class="rm-insp-emblem">${renderMiniConstellation(selectedStat, kov, horizons, 48)}</div>
          <div class="rm-insp-meta">
            <div class="rm-insp-title-row">
              <h3 class="rm-insp-title">${escapeHtml(st.name)}</h3>
              <span class="rm-insp-lvl tabular">Рів. ${prog.level}</span>
            </div>
            <div class="rm-insp-const">${escapeHtml(def.name)} · <span class="tabular">${prog.currentXp}/${prog.nextXp} XP</span></div>
            <div class="kov-prog-track"><div class="kov-prog-fill" style="width:${prog.pct}%;background:${st.color}"></div></div>
          </div>
          <button type="button" class="sky-collapse-btn" data-action="rm-toggle-inspector" title="Згорнути панель і милуватись космосом" aria-label="Згорнути інспектор">»</button>
        </div>
        <div class="rm-insp-sources"><span class="badge badge-sphere" data-sphere="${escapeHtml(st.sphereHint)}">${escapeHtml(st.sphereHint)}</span> Джерела XP: ${escapeHtml(st.sources)}</div>

        ${renderHorizonTabsBar(horizons, selectedHorizon, rm[selectedStat], Boolean(ui.horizonPickerOpen))}

        <div class="rm-detail-head">
          <span class="rm-active-hlabel">Горизонт: <strong>${escapeHtml(horizonObj.label)}</strong></span>
          <button type="button" class="btn btn-secondary rm-ai-btn" data-action="rm-ai-decompose" data-stat="${escapeHtml(st.key)}"${isBusy ? ' disabled' : ''}>${isBusy ? 'ШІ розкладає…' : 'Розкласти ШІ'}</button>
        </div>

        ${renderHorizonEditor(st, horizonObj, rm[selectedStat]?.[selectedHorizon])}
      </aside>`}
    </section>`;
}

export function renderRoadmapHorizonsTab(state, kov) {
  const ui = state.kovchegUi || {};
  const rm = normalizeRoadmap(kov?.roadmap);
  const horizons = getAllRoadmapHorizons(rm);
  const horizonObj = horizons.find((h) => h.id === ui.selectedHorizon) || horizons[0] || ROADMAP_HORIZONS[0];
  const selectedHorizon = horizonObj.id;
  const aiBusyStat = ui.aiBusyStat || '';

  let filledSpheres = 0, totalGoals = 0, doneGoals = 0;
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
            ${renderMiniConstellation(st.key, kov, horizons, 30)}
            <h3 class="kov-card-title">${escapeHtml(st.name)}</h3>
            <span class="badge badge-sphere" data-sphere="${escapeHtml(st.sphereHint)}">${escapeHtml(st.sphereHint)}</span>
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
        <div class="rm-horizons-controls">${renderHorizonTabsBar(horizons, selectedHorizon, null, Boolean(ui.horizonPickerOpen))}</div>
        <div class="rm-horizons-summary tabular">Заповнено сфер: <strong>${filledSpheres}/8</strong> · Цілей: <strong>${doneGoals}/${totalGoals}</strong></div>
      </div>
      <div class="rm-horizons-grid">${cardsHtml}</div>
    </section>`;
}

export function createRoadmapHandlers({ state, render, saveCache, syncKovcheg, enqueueAction, showToast, audioFx, nextTempRow }) {
  const findHorizon = (hId) => getAllRoadmapHorizons(state.kovcheg?.roadmap).find((h) => h.id === hId) || null;
  const sfxOn = () => Boolean(state.prefs?.skySoundEnabled);
  const finish = (doSync = false, sound = 'click') => {
    if (doSync) { state.kovcheg.updatedAt = Date.now(); syncKovcheg(); }
    if (sound === 'glide' || sound === 'zoom' || sound === 'star' || sound === 'supernova') playCelestialChime(sound, sfxOn());
    else if (sound === 'ok') audioFx.playSuccess();
    else audioFx.playClick();
    render();
    return true;
  };

  function stepSphere(dir) {
    const idx = KOVCHEG_STATS.findIndex((s) => s.key === state.kovchegUi.selectedStat);
    state.kovchegUi.selectedStat = KOVCHEG_STATS[((idx < 0 ? 0 : idx) + dir + KOVCHEG_STATS.length) % KOVCHEG_STATS.length].key;
    return finish(false, 'glide');
  }

  function stepHorizon(dir) {
    const list = getAllRoadmapHorizons(state.kovcheg?.roadmap);
    const idx = list.findIndex((h) => h.id === state.kovchegUi.selectedHorizon);
    state.kovchegUi.selectedHorizon = list[((idx < 0 ? 0 : idx) + dir + list.length) % list.length].id;
    return finish(false, 'star');
  }

  function restoreRoadmapSnapshot(snapshot, msg) {
    state.kovcheg.roadmap = snapshot;
    state.kovcheg.updatedAt = Date.now();
    syncKovcheg();
    audioFx.playClick();
    render();
    if (msg) showToast(msg, 'success');
  }

  function toggleGoalById(stat, horizon, goalId) {
    const cell = ensureCell(state.kovcheg, stat, horizon);
    const goal = cell.goals.find((g) => g.id === goalId);
    if (!goal) return true;
    const prevDone = Boolean(goal.done);
    goal.done = !prevDone;
    pushUndo({
      label: `Ціль «${goal.text.slice(0, 28)}»`,
      undo: () => {
        const g = ensureCell(state.kovcheg, stat, horizon).goals.find((x) => x.id === goalId);
        if (!g) return;
        g.done = prevDone;
        state.kovcheg.updatedAt = Date.now();
        syncKovcheg(); audioFx.playClick(); render();
        showToast('Статус цілі повернуто', 'success');
      }
    });
    const allDone = goal.done && cell.goals.length > 0 && cell.goals.every((g) => g.done);
    triggerStarEvent({ stat, horizon, kind: allDone ? 'supernova' : (goal.done ? 'goal-done' : 'goal-add') });
    if (allDone) showToast('Усі цілі горизонту виконано — зірка спалахнула!', 'success');
    return finish(true, allDone ? 'supernova' : 'star');
  }

  async function runAiDecompose(statKey) {
    const st = STAT_MAP[statKey];
    if (!st) return;
    const rm = normalizeRoadmap(state.kovcheg.roadmap);
    const targetHorizon = findHorizon(state.kovchegUi?.selectedHorizon) || ROADMAP_HORIZONS[0];
    const activeCell = rm[statKey]?.[targetHorizon.id];
    let sourceText = activeCell?.vision || (activeCell?.goals?.length ? activeCell.goals.map((g) => g.text).join('; ') : '');
    if (!sourceText) {
      for (const h of [...getAllRoadmapHorizons(rm)].reverse()) {
        const cell = rm[statKey]?.[h.id];
        if (cell?.vision) { sourceText = cell.vision; break; }
        if (cell?.goals?.length) { sourceText = cell.goals.map((g) => g.text).join('; '); break; }
      }
    }
    if (!sourceText) return showToast('Спочатку опишіть візію хоча б на одному горизонті', 'error');

    state.kovchegUi.aiBusyStat = statKey;
    render();
    const prevRoadmap = structuredClone(state.kovcheg.roadmap || normalizeRoadmap(null));
    try {
      const goalPrompt = `Сфера «${st.name}», горизонт «${targetHorizon.label}»: ${sourceText}. Розклади на 4–6 конкретних вимірюваних кроків саме на цей горизонт (${targetHorizon.label}), без перенесення на інші горизонти.`;
      let plan = null;
      if (hasValidConfig(state.config) && state.hasGeminiKey && navigator.onLine) {
        const data = await apiPost(state.config, { action: 'aiKovchegPlan', goal: goalPrompt });
        plan = data?.plan || null;
      }
      const added = applyDecomposedSteps(
        state.kovcheg, statKey, (plan || buildFallbackIslandPlan(`${st.name}: ${sourceText}`)).stages, targetHorizon.id
      );
      state.kovcheg.updatedAt = Date.now();
      syncKovcheg();
      triggerStarEvent({ stat: statKey, horizon: targetHorizon.id, kind: 'supernova' });
      playCelestialChime('supernova', sfxOn());
      const toastMsg = added ? `Додано ${added} кроків у «${targetHorizon.short}»` : 'Усі запропоновані кроки вже є у плані';
      showToast(toastMsg, 'success', added ? makeUndoToast(`Розкладка ШІ (${targetHorizon.short})`, () => restoreRoadmapSnapshot(prevRoadmap, 'Розкладку ШІ скасовано')) : null);
    } catch (_) {
      const added = applyDecomposedSteps(
        state.kovcheg, statKey, buildFallbackIslandPlan(`${st.name}: ${sourceText}`).stages, targetHorizon.id
      );
      state.kovcheg.updatedAt = Date.now();
      syncKovcheg();
      const toastMsg = added ? `Офлайн-розкладка: додано ${added} кроків у «${targetHorizon.short}»` : 'Не вдалося додати нові кроки';
      showToast(toastMsg, 'success', added ? makeUndoToast(`Розкладка (${targetHorizon.short})`, () => restoreRoadmapSnapshot(prevRoadmap, 'Розкладку скасовано')) : null);
    } finally {
      state.kovchegUi.aiBusyStat = '';
      render();
    }
  }

  function handleAction(act, actEl) {
    const ds = actEl.dataset;
    if (act === 'rm-select-sphere') { if (!STAT_MAP[ds.stat]) return false; state.kovchegUi.selectedStat = ds.stat; return finish(false, 'glide'); }
    if (act === 'rm-step-sphere') return stepSphere(Number(ds.dir) < 0 ? -1 : 1);
    if (act === 'rm-step-horizon') return stepHorizon(Number(ds.dir) < 0 ? -1 : 1);
    if (act === 'rm-sky-mode') {
      const mode = ['panorama', 'zoom', 'overview'].includes(ds.mode) ? ds.mode : 'panorama';
      state.kovchegUi.skyMode = mode; if (mode === 'panorama') state.kovchegUi.inspectorCollapsed = true;
      return finish(false, mode === 'zoom' ? 'zoom' : 'glide');
    }
    if (act === 'rm-toggle-inspector') {
      const opening = Boolean(state.kovchegUi.inspectorCollapsed);
      state.kovchegUi.inspectorCollapsed = !opening; state.kovchegUi.inspectorJustOpened = opening;
      if (opening) state.kovchegUi.perkTipOpen = false;
      return finish();
    }
    if (act === 'rm-open-inspector') {
      state.kovchegUi.inspectorJustOpened = Boolean(state.kovchegUi.inspectorCollapsed);
      state.kovchegUi.inspectorCollapsed = false; state.kovchegUi.perkTipOpen = false; return finish();
    }
    if (act === 'rm-close-perk-tip') { state.kovchegUi.perkTipOpen = false; state.kovchegUi.selectedGoalId = ''; return finish(); }
    if (act === 'rm-toggle-sky-3d') {
      state.prefs = { ...(state.prefs || {}), fx3d: state.prefs?.fx3d === false };
      try { saveJson(STORAGE_PREFS, state.prefs); } catch (_) {}
      render(); return true;
    }
    if (act === 'rm-toggle-sky-sound') {
      state.prefs = { ...(state.prefs || {}), skySoundEnabled: !state.prefs?.skySoundEnabled };
      try { saveJson(STORAGE_PREFS, state.prefs); } catch (_) {}
      if (state.prefs.skySoundEnabled) playCelestialChime('star', true);
      render(); return true;
    }
    if (act === 'rm-select-horizon') {
      if (!findHorizon(ds.horizon)) return false;
      state.kovchegUi.selectedHorizon = ds.horizon;
      return finish(false, 'star');
    }
    if (act === 'rm-toggle-horizon-picker') {
      state.kovchegUi.horizonPickerOpen = !state.kovchegUi.horizonPickerOpen;
      return finish();
    }
    if (act === 'rm-add-preset-horizon') {
      const preset = PRESET_CUSTOM_HORIZONS.find((p) => p.id === ds.preset);
      if (!preset || !addCustomHorizonToRoadmap(state.kovcheg, preset)) return true;
      state.kovchegUi.selectedHorizon = preset.id;
      state.kovchegUi.horizonPickerOpen = false;
      showToast(`Додано зірку горизонту «${preset.label}»`, 'success');
      return finish(true, 'supernova');
    }
    if (act === 'rm-remove-horizon') {
      if (!ds.horizon || ROADMAP_HORIZON_KEYS.includes(ds.horizon)) return true;
      const prevRoadmap = structuredClone(state.kovcheg.roadmap || normalizeRoadmap(null));
      const removedH = findHorizon(ds.horizon);
      const rm = normalizeRoadmap(state.kovcheg.roadmap);
      rm._horizons = sanitizeCustomHorizons(rm._horizons).filter((h) => h.id !== ds.horizon);
      if (!rm._horizons.length) delete rm._horizons;
      for (const st of KOVCHEG_STATS) delete rm[st.key]?.[ds.horizon];
      state.kovcheg.roadmap = rm;
      if (state.kovchegUi.selectedHorizon === ds.horizon) state.kovchegUi.selectedHorizon = '6m';
      const hTitle = removedH?.short || ds.horizon;
      showToast(`Прибрано горизонт «${hTitle}»`, '', makeUndoToast(`Горизонт «${hTitle}»`, () => restoreRoadmapSnapshot(prevRoadmap, 'Горизонт відновлено')));
      return finish(true);
    }
    if (act === 'rm-toggle-goal') return toggleGoalById(ds.stat, ds.horizon, ds.goalId);
    if (act === 'rm-delete-goal') {
      const cell = ensureCell(state.kovcheg, ds.stat, ds.horizon);
      const removed = cell.goals.find((g) => g.id === ds.goalId);
      if (!removed) return true;
      const prevRoadmap = structuredClone(state.kovcheg.roadmap || normalizeRoadmap(null));
      cell.goals = cell.goals.filter((g) => g.id !== ds.goalId);
      showToast(`Видалено ціль: ${removed.text.slice(0, 36)}`, '', makeUndoToast('Видалення цілі', () => restoreRoadmapSnapshot(prevRoadmap, 'Ціль відновлено')));
      return finish(true);
    }
    if (act === 'rm-promote-goal') {
      const st = STAT_MAP[ds.stat];
      const hObj = findHorizon(ds.horizon);
      const goal = st && hObj ? ensureCell(state.kovcheg, ds.stat, ds.horizon).goals.find((g) => g.id === ds.goalId) : null;
      if (!goal) return true;
      const priority = hObj.col === 'Short' ? 'Високий' : 'Середній';
      const notes = `#стратегія #${st.short.toLowerCase()} [${hObj.short}]\n[star:${ds.stat}:${ds.horizon}:${goal.id}]`;
      const fields = { sphere: st.sphereHint, task: goal.text, status: hObj.col, priority, deadline: '', time: '', notes };
      state.tasks.push({ row: nextTempRow(), done: false, ...fields, inCalendar: false });
      if (hasValidConfig(state.config)) enqueueAction({ action: 'create', fields: { ...fields, addToCalendar: false }, successText: '' });
      goal.sentToBoard = true;
      saveCache();
      showToast(`Додано на Дошку (${hObj.col})`, 'success');
      return finish(true, 'ok');
    }
    if (act === 'rm-ai-decompose') { runAiDecompose(ds.stat); return true; }
    return false;
  }

  function handleSubmit(e) {
    const hForm = e.target.closest('form[data-rm-form="add-horizon"]');
    if (hForm) {
      e.preventDefault();
      const label = String(hForm.querySelector('input[name="horizonLabel"]')?.value || '').trim().slice(0, 24);
      if (!label) return true;
      const slug = `h_${Date.now().toString(36).slice(-5)}`;
      const short = label.length > 10 ? `${label.slice(0, 9)}…` : label;
      const star = label.replace(/\s+/g, '').slice(0, 5);
      if (!addCustomHorizonToRoadmap(state.kovcheg, { id: slug, label, short, star, col: 'Long' })) { showToast('Максимум 8 горизонтів у сузірʼї', 'error'); return true; }
      state.kovchegUi.selectedHorizon = slug; state.kovchegUi.horizonPickerOpen = false;
      showToast(`Додано зірку горизонту «${label}»`, 'success'); return finish(true, 'supernova');
    }
    const form = e.target.closest('form[data-rm-form="add-goal"]');
    if (!form) return false;
    e.preventDefault();
    const { stat, horizon } = form.dataset;
    if (!STAT_MAP[stat] || !findHorizon(horizon)) return true;
    const inp = form.querySelector('input[name="goalText"]');
    const text = String(inp?.value || '').trim().slice(0, 140);
    if (!text) return true;
    const cell = ensureCell(state.kovcheg, stat, horizon);
    if (cell.goals.length >= 12) { showToast('Максимум 12 цілей на один горизонт сфери', 'error'); return true; }
    cell.goals.push({ id: `g_${Date.now().toString(36)}`, text, done: false, sentToBoard: false });
    if (inp) inp.value = '';
    triggerStarEvent({ stat, horizon, kind: 'goal-add' }); return finish(true, 'star');
  }

  function handleChange(e) {
    const area = e.target.closest('textarea[data-rm-vision="1"]');
    if (!area) return false;
    const { stat, horizon } = area.dataset;
    if (!STAT_MAP[stat] || !findHorizon(horizon)) return true;
    const nextVision = String(area.value || '').trim().slice(0, 400);
    const cell = ensureCell(state.kovcheg, stat, horizon);
    if (cell.vision === nextVision) return true;
    const prevVision = cell.vision || '';
    cell.vision = nextVision; state.kovcheg.updatedAt = Date.now(); syncKovcheg();
    if (nextVision) triggerStarEvent({ stat, horizon, kind: 'goal-add' });
    showToast('Візію збережено', 'success', makeUndoToast('Редагування візії', () => {
      ensureCell(state.kovcheg, stat, horizon).vision = prevVision;
      state.kovcheg.updatedAt = Date.now(); syncKovcheg(); audioFx.playClick(); render();
      showToast('Попередню візію повернуто', 'success');
    }));
    return true;
  }
  return { handleAction, handleSubmit, handleChange, stepSphere, stepHorizon, toggleGoalById };
}
