// Вкладка «Розвиток»: Мапа 8 сфер (Октагон + рівні XP) та Горизонти цілей (6 міс / 1 / 5 / 10 років)
import { getTodayLocal } from './utils.js';
import { parseTaskMeta } from './notes-meta.js';
import { apiPost, hasValidConfig } from './api.js';
import {
  STAT_MAP, getStatProgress, getArkOverview,
  mapTaskToStats, mapTimerToStats, awardKovchegXp,
  normalizeRoadmap, buildFallbackIslandPlan
} from './kovcheg-store.js';
import { computeTailwindStreak, createKovchegCrossTabHandlers } from './kovcheg-bridge.js';
import {
  getRoadmapStats, getAllRoadmapHorizons, renderRoadmapMapTab, renderRoadmapHorizonsTab, createRoadmapHandlers
} from './roadmap-view.js';
import { CONSTELLATIONS, playCelestialChime } from './constellation-map.js';
import { mountSkyrimSky, unmountSkyrimSky, triggerStarEvent } from './skyrim-sky.js';
import { showSkyLevelUpBanner } from './sky-fx.js';
import { startFocusTimer } from './timers-dock.js';
import { spawnXpBurst, showGrimoireLevelUpBanner } from './grimoire-ui.js';

export function renderKovchegView(state, nowInfo = getTodayLocal()) {
  const kov = state.kovcheg;
  const ark = getArkOverview(kov);
  const sub = state.kovchegUi?.subtab === 'horizons' ? 'horizons' : 'map';
  const rmStats = getRoadmapStats(kov?.roadmap);

  const body = sub === 'horizons'
    ? renderRoadmapHorizonsTab(state, kov)
    : renderRoadmapMapTab(state, kov, ark);

  return `
    <div class="kov-wrap${sub === 'map' ? ' is-sky-wide' : ''}">
      <header class="kov-header">
        <div class="kov-captain-badge">
          <svg class="kov-helm-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><polygon points="12,5 14.5,11 19,12 14.5,13 12,19 9.5,13 5,12 9.5,11" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>
          <div class="kov-captain-meta tabular">
            <strong>Розвиток · Рів. ${ark.level}</strong>
          </div>
        </div>
        <div class="kov-subtabs" role="tablist" aria-label="Розділи Розвитку">
          <button type="button" class="kov-tab${sub === 'map' ? ' is-active' : ''}" data-action="kov-subtab" data-sub="map">Мапа 8 сфер</button>
          <button type="button" class="kov-tab${sub === 'horizons' ? ' is-active' : ''}" data-action="kov-subtab" data-sub="horizons">Горизонти</button>
        </div>
        <div class="kov-res-strip tabular">
          <span class="kov-res-pill is-essence" title="Сукупний XP по всіх сферах">XP <strong>${ark.totalXp}</strong></span>
          <span class="kov-res-pill" title="Заповнені горизонти 6м–10р">Горизонти <strong>${rmStats.filledHorizons}/${rmStats.totalHorizons}</strong></span>
          <span class="kov-res-pill is-crystals" title="5-хвилинні старти">5-хв <strong>${kov.sprintsDone || 0}</strong></span>
        </div>
      </header>
      ${body}
    </div>`;
}

export function createKovchegController({ board, state, render, saveCache, saveKovchegCache, enqueueAction, showToast, audioFx, nextTempRow }) {
  function syncKovcheg() {
    saveKovchegCache();
    if (hasValidConfig(state.config)) {
      enqueueAction({ action: 'saveKovcheg', fields: { state: state.kovcheg }, successText: '' });
    }
  }

  function applyAward(payload, toastPrefix) {
    const tw = computeTailwindStreak(state.journal, getTodayLocal().date);
    const boosted = tw.bonusPct > 0 && payload.xp > 0
      ? { ...payload, xp: Math.round(payload.xp * (1 + tw.bonusPct / 100)) }
      : payload;
    const res = awardKovchegXp(state.kovcheg, boosted);
    syncKovcheg();
    const stInfo = STAT_MAP[res.stats?.[0]] || STAT_MAP.discipline;
    if (res.xp > 0) spawnXpBurst(res.xp, stInfo.color);
    const windTag = tw.bonusPct > 0 ? ' · Серія +20%' : '';
    if (res.leveledUp) {
      audioFx?.playLevelUp?.();
      showGrimoireLevelUpBanner({ level: res.newArkLevel, sphereName: stInfo.name, xp: res.xp, color: stInfo.color });
      showToast(`Розвиток досяг рівня ${res.newArkLevel}! ${stInfo.name} (+${res.xp} XP${windTag})`, 'success');
      const vp = board?.querySelector?.('.sky-viewport');
      if (vp) showSkyLevelUpBanner(vp, { sphereName: stInfo.name, constellationName: CONSTELLATIONS[stInfo.key]?.name, level: res.newArkLevel, color: stInfo.color });
    } else if (toastPrefix) {
      showToast(`${stInfo.name}: +${res.xp} XP${windTag}`, 'success');
    }
    if (state.activeView === 'kovcheg') {
      triggerStarEvent({ stat: res.stats?.[0] || 'discipline', kind: res.leveledUp ? 'supernova' : 'xp' });
      render();
    }
  }

  function syncTaskStarGoal(task, isDone) {
    const link = parseTaskMeta(task?.notes || '').starLink;
    if (!link || !STAT_MAP[link.stat]) return;
    state.kovcheg.roadmap = normalizeRoadmap(state.kovcheg.roadmap);
    const cell = state.kovcheg.roadmap[link.stat]?.[link.horizon];
    const goal = cell?.goals?.find((g) => g.id === link.goalId);
    if (!goal || Boolean(goal.done) === Boolean(isDone)) return;
    goal.done = Boolean(isDone);
    state.kovcheg.updatedAt = Date.now();
    syncKovcheg();
    if (isDone) {
      const allDone = cell.goals.length > 0 && cell.goals.every((g) => g.done);
      triggerStarEvent({ stat: link.stat, horizon: link.horizon, kind: allDone ? 'supernova' : 'goal-done' });
      const st = STAT_MAP[link.stat];
      showToast(`✦ Зірку «${goal.text.slice(0, 34)}» запалено в сузірʼї «${st.short}»!`, 'success');
    }
  }

  function onTaskCompleted(task) {
    if (!task) return;
    syncTaskStarGoal(task, true);
    const stats = mapTaskToStats(task, state.kovcheg.islands || []);
    const xp = task.priority === 'Високий' ? 35 : task.priority === 'Низький' ? 15 : 25;
    applyAward({ stats, xp, label: task.task || 'Задача' }, '');
  }

  function onTaskUncompleted(task) {
    if (!task) return;
    syncTaskStarGoal(task, false);
  }

  function onTimerCompleted({ label, minutes }) {
    const isSprint = minutes <= 6 || String(label || '').includes('5-хв');
    const stats = mapTimerToStats(label);
    const xp = isSprint ? 20 : Math.max(12, Math.round((minutes || 15) * 1.4));
    applyAward({ stats, xp, label: label || `Таймер ${minutes} хв`, isSprint }, 'Розвиток');
  }

  async function runNavigatorPlan(goalRaw) {
    const goal = String(goalRaw || '').trim();
    if (goal.length < 3) return;
    const statKey = mapTaskToStats({ task: goal, notes: '' }, [])[0] || 'discipline';
    state.kovchegUi.selectedStat = statKey;
    state.kovchegUi.selectedHorizon = '6m';
    state.kovchegUi.subtab = 'map';
    state.kovcheg.roadmap = normalizeRoadmap(state.kovcheg.roadmap);
    const cell = state.kovcheg.roadmap[statKey]['6m'];
    if (!cell.vision) cell.vision = goal.slice(0, 400);
    else if (cell.goals.length < 12) cell.goals.push({ id: `g_${Date.now().toString(36)}`, text: goal.slice(0, 140), done: false, sentToBoard: false });
    state.kovcheg.updatedAt = Date.now();
    syncKovcheg();
    audioFx.playSuccess();
    showToast(`Ціль додано в сферу «${STAT_MAP[statKey]?.name || statKey}»`, 'success');
    render();
  }

  const roadmapCtrl = createRoadmapHandlers({
    state, render, saveCache, syncKovcheg, enqueueAction, showToast, audioFx, nextTempRow
  });

  function handleAction(act, actEl) {
    if (act === 'jump-star') {
      if (!STAT_MAP[actEl.dataset.stat]) return false;
      state.activeView = 'kovcheg';
      state.kovchegUi.subtab = 'map';
      state.kovchegUi.selectedStat = actEl.dataset.stat;
      state.kovchegUi.selectedHorizon = actEl.dataset.horizon || '6m';
      state.kovchegUi.selectedGoalId = actEl.dataset.goalId || '';
      state.kovchegUi.skyMode = 'zoom';
      state.kovchegUi.perkTipOpen = true;
      state.kovchegUi.inspectorCollapsed = true;
      playCelestialChime('zoom', Boolean(state.prefs?.skySoundEnabled));
      render();
      return true;
    }
    if (act === 'rm-toggle-sky-fs') {
      const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 768;
      if (isMobileViewport) {
        state.kovchegUi.subtab = 'horizons';
        state.kovchegUi.skyFullscreen = false;
      } else {
        state.kovchegUi.skyFullscreen = !state.kovchegUi.skyFullscreen;
      }
      render();
      if (typeof window !== 'undefined') requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      return true;
    }
    if (act === 'rm-quick-sprint') {
      const statKey = actEl.dataset.stat || state.kovchegUi?.selectedStat || 'discipline';
      const stName = STAT_MAP[statKey]?.name || 'Фокус';
      startFocusTimer(5, `5-хв: ${stName}`);
      audioFx.playClick();
      showToast(`Запущено 5-хв старт: ${stName}`, 'success');
      return true;
    }
    if (act === 'kov-subtab') {
      state.kovchegUi.subtab = actEl.dataset.sub === 'horizons' ? 'horizons' : 'map';
      audioFx.playClick();
      render();
      return true;
    }
    if (act === 'kov-jump-view') {
      state.activeView = actEl.dataset.view || 'board';
      audioFx.playClick();
      render();
      return true;
    }
    if (act === 'kov-select-stat') {
      state.kovchegUi.selectedStat = actEl.dataset.stat || 'discipline';
      audioFx.playClick();
      render();
      return true;
    }
    return roadmapCtrl.handleAction(act, actEl);
  }

  function handleSubmit(e) {
    return roadmapCtrl.handleSubmit(e);
  }

  function handleChange(e) {
    return roadmapCtrl.handleChange(e);
  }

  function handleInput() {
    return false;
  }

  function afterRender() {
    const isSkyActive = state.activeView === 'kovcheg' && state.kovchegUi?.subtab !== 'horizons';
    const isMobileViewport = typeof window !== 'undefined' && window.innerWidth <= 768;
    if (typeof document !== 'undefined') {
      document.body.classList.toggle('is-sky-fullscreen', Boolean(isSkyActive && (state.kovchegUi?.skyFullscreen || isMobileViewport)));
    }
    if (!isSkyActive) {
      unmountSkyrimSky();
      return;
    }
    const canvas = board?.querySelector?.('#skyrimSkyCanvas');
    if (!canvas) { unmountSkyrimSky(); return; }
    const ui = state.kovchegUi || {};
    const horizons = getAllRoadmapHorizons(state.kovcheg?.roadmap);
    const selectedStat = STAT_MAP[ui.selectedStat] ? ui.selectedStat : 'finance';
    const selectedHorizon = horizons.some((h) => h.id === ui.selectedHorizon) ? ui.selectedHorizon : horizons[0].id;
    mountSkyrimSky(canvas, {
      kov: state.kovcheg,
      horizons,
      selectedStat,
      selectedHorizon,
      selectedGoalId: ui.selectedGoalId || '',
      perkTipOpen: Boolean(ui.perkTipOpen),
      aiBusyStat: ui.aiBusyStat || '',
      skyMode: ui.skyMode || 'panorama',
      inspectorCollapsed: Boolean(ui.inspectorCollapsed),
      fx3d: state.prefs?.fx3d !== false,
      soundEnabled: Boolean(state.prefs?.skySoundEnabled),
      onSelectSphere: (stat, nextMode) => {
        if (STAT_MAP[stat]) state.kovchegUi.selectedStat = stat;
        if (nextMode) state.kovchegUi.skyMode = nextMode;
        state.kovchegUi.selectedGoalId = '';
        state.kovchegUi.perkTipOpen = false;
        render();
      },
      onSelectStar: (stat, horizon, fromSky = false) => {
        if (STAT_MAP[stat]) state.kovchegUi.selectedStat = stat;
        state.kovchegUi.selectedHorizon = horizon;
        state.kovchegUi.selectedGoalId = '';
        if (fromSky && state.kovchegUi.inspectorCollapsed) {
          state.kovchegUi.perkTipOpen = true;
        } else {
          if (state.kovchegUi.inspectorCollapsed) state.kovchegUi.inspectorJustOpened = true;
          state.kovchegUi.inspectorCollapsed = false;
          state.kovchegUi.perkTipOpen = false;
        }
        render();
      },
      onSelectGoal: (stat, horizon, goalId) => {
        if (STAT_MAP[stat]) state.kovchegUi.selectedStat = stat;
        state.kovchegUi.selectedHorizon = horizon;
        state.kovchegUi.selectedGoalId = goalId;
        state.kovchegUi.perkTipOpen = true;
        render();
      },
      onClearPerkFocus: () => {
        if (!state.kovchegUi.perkTipOpen && !state.kovchegUi.selectedGoalId) return;
        state.kovchegUi.selectedGoalId = '';
        state.kovchegUi.perkTipOpen = false;
        render();
      },
      onStepHorizon: (dir) => roadmapCtrl.stepHorizon(dir),
      onToggleGoal: (stat, horizon, goalId) => roadmapCtrl.toggleGoalById(stat, horizon, goalId),
      onZoomSphere: (stat) => {
        if (STAT_MAP[stat]) state.kovchegUi.selectedStat = stat;
        state.kovchegUi.skyMode = 'zoom';
        state.kovchegUi.selectedGoalId = '';
        render();
      },
      onSetSkyMode: (mode) => {
        state.kovchegUi.skyMode = mode;
        if (mode === 'panorama') { state.kovchegUi.inspectorCollapsed = true; state.kovchegUi.perkTipOpen = false; }
        state.kovchegUi.selectedGoalId = '';
        render();
      }
    });
    if (state.kovchegUi?.inspectorJustOpened) state.kovchegUi.inspectorJustOpened = false;
  }

  function handleKeydown(e) {
    if (state.kovchegUi?.subtab === 'horizons') return false;
    if ((e.key === 'f' || e.key === 'F') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      e.preventDefault();
      state.kovchegUi.skyFullscreen = !state.kovchegUi.skyFullscreen;
      render();
      if (typeof window !== 'undefined') requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      return true;
    }
    if ((e.key === 'e' || e.key === 'E') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const opening = Boolean(state.kovchegUi.inspectorCollapsed);
      state.kovchegUi.inspectorCollapsed = !opening;
      state.kovchegUi.inspectorJustOpened = opening;
      if (opening) state.kovchegUi.perkTipOpen = false;
      render();
      return true;
    }
    const isZoom = state.kovchegUi?.skyMode === 'zoom';
    if (isZoom) {
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); roadmapCtrl.stepHorizon(-1); return true; }
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); roadmapCtrl.stepHorizon(1); return true; }
      return false;
    }
    if (e.key === 'ArrowLeft') { e.preventDefault(); roadmapCtrl.stepSphere(-1); return true; }
    if (e.key === 'ArrowRight') { e.preventDefault(); roadmapCtrl.stepSphere(1); return true; }
    if (e.key === 'Enter') {
      e.preventDefault();
      state.kovchegUi.skyMode = 'zoom';
      playCelestialChime('zoom', Boolean(state.prefs?.skySoundEnabled));
      render();
      return true;
    }
    return false;
  }

  function handleEscape() {
    if (state.kovchegUi?.perkTipOpen || state.kovchegUi?.selectedGoalId) {
      state.kovchegUi.perkTipOpen = false;
      state.kovchegUi.selectedGoalId = '';
      render();
      return true;
    }
    if (state.kovchegUi?.skyMode && state.kovchegUi.skyMode !== 'panorama') {
      state.kovchegUi.skyMode = 'panorama';
      state.kovchegUi.inspectorCollapsed = true;
      playCelestialChime('glide', Boolean(state.prefs?.skySoundEnabled));
      render();
      return true;
    }
    if (state.kovchegUi && !state.kovchegUi.inspectorCollapsed) {
      state.kovchegUi.inspectorCollapsed = true;
      render();
      return true;
    }
    if (state.kovchegUi?.horizonPickerOpen) {
      state.kovchegUi.horizonPickerOpen = false;
      render();
      return true;
    }
    if (state.kovchegUi?.skyFullscreen) {
      state.kovchegUi.skyFullscreen = false;
      render();
      if (typeof window !== 'undefined') requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
      return true;
    }
    return false;
  }

  const crossTab = createKovchegCrossTabHandlers({ state, applyAward, showToast, render, runNavigatorPlan });
  return { afterRender, handleAction, handleKeydown, handleEscape, handleSubmit, handleChange, handleInput, onTaskCompleted, onTaskUncompleted, onTimerCompleted, ...crossTab };
}
