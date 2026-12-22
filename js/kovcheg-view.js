// Вкладка «Небесний Ковчег»: Місток (Карта + 5-хв спринт + ШІ-Штурман), Палуба, Характеристики (Октагон)
import { escapeHtml, getTodayLocal } from './utils.js';
import { addCustomHabit } from './journal-store.js';
import { apiPost, hasValidConfig } from './api.js';
import { startFocusTimer } from './timers-dock.js';
import {
  KOVCHEG_STATS, STAT_MAP, getStatProgress, getArkOverview,
  mapTaskToStats, mapHabitToStats, mapTimerToStats, awardKovchegXp,
  upgradeBuilding, computeIslandProgress, buildFallbackIslandPlan, addIslandFromPlan
} from './kovcheg-store.js';
import { renderDeckTab, renderWorldHudTab } from './kovcheg-deck.js';
import { controlArkCamera, focusArkSector, cycleArkAtmosphere } from './ark-scene.js';
import { computeStormState, computeGuardianState, renderStormBanner, renderGuardianPanel } from './kovcheg-raids.js';
import { computeTailwindStreak, createKovchegCrossTabHandlers } from './kovcheg-bridge.js';

const PRESET_GOALS = ['Скинути 10 кг', 'Запустити власний IT-проєкт', 'Системне вивчення англійської'];

function renderSkyshipSvg() {
  return `<img class="kov-ship-svg" src="./assets/kovcheg/skyship.webp" alt="Небесний Ковчег" width="440" height="360" decoding="async">`;
}

function renderOctagonRadar(kovcheg) {
  const cx = 210, cy = 152, rMax = 96;
  const levels = KOVCHEG_STATS.map((st) => getStatProgress(kovcheg.stats[st.key]?.xp || 0).level);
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
    const prog = getStatProgress(kovcheg.stats[st.key]?.xp || 0);
    const val = Math.min(1, Math.max(0.18, (prog.level - 1 + prog.pct / 100) / maxLvl + 0.16));
    return pt(i, rMax * val);
  });
  const polyPoints = dataPts.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const dots = dataPts.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${KOVCHEG_STATS[i].color}" stroke="#0a0e16" stroke-width="1.5" />`).join('');
  const labels = KOVCHEG_STATS.map((st, i) => {
    const [x, y] = pt(i, rMax + 24);
    const anchor = x < cx - 10 ? 'end' : x > cx + 10 ? 'start' : 'middle';
    const lvl = levels[i];
    return `<text class="kov-radar-lbl" x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="${anchor}">${escapeHtml(st.short)} · Р${lvl}</text>`;
  }).join('');

  return `
    <svg class="kov-radar-svg" viewBox="0 0 420 304" role="img" aria-label="Октагон 8 характеристик Ковчега">
      ${rings}${axes}
      <polygon class="kov-radar-area" points="${polyPoints}" />
      ${dots}${labels}
    </svg>`;
}

function renderBridgeTab(state, kov, ark, nowInfo) {
  const storm = computeStormState(state.tasks, kov, nowInfo);
  const islands = kov.islands || [];
  const activeIslands = islands.filter((i) => i.status === 'active');
  const selected = islands.find((i) => i.id === kov.activeIslandId) || activeIslands[0] || islands[0] || null;
  const selProg = selected ? computeIslandProgress(selected, state.tasks) : { total: 0, done: 0, pct: 0 };
  const ui = state.kovchegUi || {};
  const draft = ui.draftPlan || null;

  const mapNodesHtml = islands.slice(0, 3).map((isl, idx) => {
    const p = computeIslandProgress(isl, state.tasks);
    const cls = `${isl.status === 'done' ? 'is-done' : 'is-active'}${selected && isl.id === selected.id ? ' is-selected' : ''}`;
    return `
      <button type="button" class="kov-island-node slot-${idx} ${cls}" data-action="kov-select-island" data-id="${escapeHtml(isl.id)}">
        <span class="kov-island-dot" style="background:${STAT_MAP[isl.statKey]?.color || '#38bdf8'}"></span>
        <span class="kov-island-name">${escapeHtml(isl.name)}</span>
        <span class="kov-island-meta tabular">${isl.status === 'done' ? 'Висаджено ✓' : `${p.pct}% · ${p.done}/${p.total}`}</span>
      </button>`;
  }).join('');

  const fogNodeHtml = islands.length < 3 ? `
    <div class="kov-island-node slot-${Math.min(2, islands.length)} is-fog">
      <span class="kov-island-dot"></span>
      <span class="kov-island-name">Туман війни</span>
      <span class="kov-island-meta">Нова ціль ШІ-Штурмана</span>
    </div>` : '';

  const islandCardHtml = selected ? (() => {
    const stInfo = STAT_MAP[selected.statKey] || STAT_MAP.discipline;
    const stagesHtml = (selected.stages || []).length
      ? selected.stages.map((st, idx) => `
          <div class="kov-stage-item">
            <div class="kov-stage-title">${escapeHtml(st.title)}</div>
            <ul class="kov-stage-steps">${(st.steps || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
          </div>`).join('')
      : '<p class="kov-muted">Етапи ще не розбиті.</p>';
    return `
      <article class="kov-card">
        <div class="kov-card-head">
          <div>
            <h3 class="kov-card-title">${escapeHtml(selected.name)}</h3>
            <div class="kov-card-sub">
              <span class="kov-stat-tag" style="--st-color:${stInfo.color}">${escapeHtml(stInfo.name)}</span>
              <span class="kov-tag-pill">${escapeHtml(selected.tag)}</span>
              <span class="tabular">${selProg.done}/${selProg.total} задач (${selProg.pct}%)</span>
            </div>
          </div>
          ${selected.status === 'active'
            ? `<button type="button" class="btn btn-secondary kov-btn-sm" data-action="kov-complete-island" data-id="${escapeHtml(selected.id)}">Завершити острів</button>`
            : `<span class="kov-done-badge">У Саду перемог ✓</span>`}
        </div>
        <div class="kov-prog-track"><div class="kov-prog-fill" style="width:${selProg.pct}%;background:${stInfo.color}"></div></div>
        ${renderGuardianPanel(selected, state.tasks)}
        ${islands.length > 1 ? `
          <div class="kov-island-chips">
            ${islands.map((isl) => `<button type="button" class="kov-chip${isl.id === selected.id ? ' is-active' : ''}" data-action="kov-select-island" data-id="${escapeHtml(isl.id)}">${escapeHtml(isl.name)}</button>`).join('')}
          </div>` : ''}
        <div class="kov-stages-list">${stagesHtml}</div>
        <div class="kov-card-foot">
          <button type="button" class="btn btn-primary kov-btn-sm" data-action="kov-open-tag" data-tag="${escapeHtml(selected.tag)}">Відкрити на дошці</button>
          <button type="button" class="btn btn-ghost kov-btn-sm" data-action="kov-delete-island" data-id="${escapeHtml(selected.id)}">Прибрати з карти</button>
        </div>
      </article>`;
  })() : `
    <article class="kov-card kov-empty-island">
      <h3 class="kov-card-title">Карта Островів чекає першого курсу</h3>
      <p class="kov-muted">Кожна велика ціль стає окремим Островом. Виконання задач із його #тегом на Канбан-дошці автоматично наближає Ковчег.</p>
      <div class="kov-preset-row">
        ${PRESET_GOALS.map((g) => `<button type="button" class="kov-chip" data-action="kov-preset-goal" data-goal="${escapeHtml(g)}">${escapeHtml(g)}</button>`).join('')}
      </div>
    </article>`;

  const navDraftHtml = draft ? (() => {
    const stInfo = STAT_MAP[draft.statKey] || STAT_MAP.discipline;
    const totalSteps = (draft.stages || []).reduce((acc, s) => acc + (s.steps?.length || 0), 0);
    return `
      <div class="kov-draft-box">
        <div class="kov-draft-head">
          <strong>${escapeHtml(draft.islandName)}</strong>
          <div class="kov-draft-badges">
            <span class="kov-stat-tag" style="--st-color:${stInfo.color}">${escapeHtml(stInfo.name)}</span>
            <span class="kov-tag-pill">${escapeHtml(draft.tag)}</span>
            <span class="kov-tag-pill">${escapeHtml(draft.sphere)}</span>
          </div>
        </div>
        <div class="kov-draft-stages">
          ${(draft.stages || []).map((st) => `
            <div class="kov-draft-stage">
              <div class="kov-draft-st-title">${escapeHtml(st.title)}</div>
              <ul>${(st.steps || []).map((s) => `<li>${escapeHtml(s)}</li>`).join('')}</ul>
            </div>`).join('')}
        </div>
        ${(draft.habits || []).length ? `<div class="kov-draft-habits"><span>Звички в «День»:</span> ${draft.habits.map((h) => `<span class="kov-tag-pill">${escapeHtml(h)}</span>`).join('')}</div>` : ''}
        <div class="kov-draft-actions">
          <button type="button" class="btn btn-primary kov-btn-sm" data-action="kov-commit-plan">На дошку (${totalSteps} кроків)</button>
          <button type="button" class="btn btn-ghost kov-btn-sm" data-action="kov-clear-draft">Скасувати</button>
        </div>
      </div>`;
  })() : '';

  const tw = computeTailwindStreak(state.journal, nowInfo.date);
  const courseLabel = selected ? `Курс: ${selected.name}` : 'Вільний політ · Оберіть острів';
  const sprintBtnAction = storm.mode === 'active' ? 'kov-repel-storm' : 'kov-sprint-5';
  const sprintBtnLabel = storm.mode === 'active' ? 'Відбити атаку (5 хв)' : 'Повний вперед (5 хв)';

  return `
    <section class="kov-stage${storm.mode === 'active' ? ' is-storm' : ''}">
      <div class="kov-stars" aria-hidden="true"></div>
      <div class="kov-stage-bar">
        <div class="kov-tele-group">
          <span class="kov-tele-chip tabular">Досвід Ковчега: <strong>${ark.currentXp} / ${ark.nextXp} XP</strong></span>
          ${tw.active ? `<span class="kov-tele-chip is-ok tabular">Попутний вітер · ${tw.streak} дн. (+20% XP)</span>` : ''}
          <span class="kov-tele-chip">${escapeHtml(courseLabel)}</span>
        </div>
        <button type="button" class="kov-sprint-btn" data-action="${sprintBtnAction}">
          <span>${sprintBtnLabel}</span>
        </button>
      </div>
      <div class="kov-viewport">
        <canvas id="kovBridgeCanvas" class="kov-bridge-canvas" aria-hidden="true"></canvas>
        <svg class="kov-compass-svg" viewBox="0 0 900 220" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <g stroke="#d8af60" fill="none" stroke-width="0.9" opacity="0.55">
            <circle cx="155" cy="96" r="56" stroke-dasharray="3 4"/><circle cx="155" cy="96" r="36"/>
            <path d="M155 24 L163 88 L227 96 L163 104 L155 168 L147 104 L83 96 L147 88 Z" fill="rgba(216,175,96,0.16)"/>
            <path d="M60 210 Q 450 110 840 205" stroke-dasharray="2 6"/><path d="M90 18 Q 460 120 860 26" stroke-dasharray="2 6"/>
            <circle cx="520" cy="112" r="140" stroke-dasharray="2 8" opacity="0.45"/>
          </g>
        </svg>
        <svg class="kov-routes-svg" viewBox="0 0 900 220" preserveAspectRatio="none" aria-hidden="true">
          <path class="kov-route-line" d="M 190 155 Q 340 95 470 72" />
          <path class="kov-route-line" d="M 470 72 Q 610 115 745 84" />
        </svg>
        <button type="button" class="kov-ship-wrap kov-ship-btn" data-action="kov-subtab" data-sub="deck" title="Наблизити живу Палубу Ковчега">
          ${renderSkyshipSvg()}
          <span class="kov-ship-tag">Палуба 3D</span>
        </button>
        ${mapNodesHtml}${fogNodeHtml}
      </div>
      <nav class="kov-hub-nav" aria-label="Швидкі переходи з Ковчега">
        <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="board">Дошка</button>
        <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="day">День і Щоденник</button>
        <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="planning">Планування</button>
        <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="rules">Правила</button>
        <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="calendar">Календар</button>
        <button type="button" class="kov-hub-pill is-accent" data-action="kov-subtab" data-sub="deck">Палуба 3D</button>
      </nav>
    </section>

    ${renderStormBanner(storm)}

    <section class="kov-bento">
      ${islandCardHtml}
      <article class="kov-card">
        <div class="kov-card-head">
          <div>
            <h3 class="kov-card-title">ШІ-Штурман</h3>
            <div class="kov-card-sub">Декомпозиція великої цілі в Острів, кроки на Дошку та звички</div>
          </div>
        </div>
        <form class="kov-nav-form" data-kov-form="plan">
          <input type="text" class="kov-input" name="goal" value="${escapeHtml(ui.goalDraft || '')}" placeholder="Напр.: Скинути 10 кг або Запустити проєкт за 30 днів" maxlength="180" autocomplete="off" ${ui.planning ? 'disabled' : ''}>
          <button type="submit" class="btn btn-primary kov-btn-sm" ${ui.planning ? 'disabled' : ''}>${ui.planning ? 'Прокладаю…' : 'Прокласти курс'}</button>
        </form>
        ${navDraftHtml || '<p class="kov-muted">Введіть ціль — Штурман розібʼє її на 3–4 етапи, малі 5-хв кроки та звички для вкладки «День».</p>'}
      </article>
    </section>`;
}

function renderStatsTab(kov, ark) {
  const rowsHtml = KOVCHEG_STATS.map((st) => {
    const prog = getStatProgress(kov.stats[st.key]?.xp || 0);
    return `
      <div class="kov-stat-row">
        <div class="kov-stat-head">
          <span class="kov-stat-name"><span class="kov-dot" style="background:${st.color}"></span>${escapeHtml(st.name)}</span>
          <span class="tabular"><strong>Рівень ${prog.level}</strong> · ${prog.currentXp}/${prog.nextXp} XP</span>
        </div>
        <div class="kov-prog-track"><div class="kov-prog-fill" style="width:${prog.pct}%;background:${st.color}"></div></div>
        <div class="kov-stat-src">${escapeHtml(st.building)} · ${escapeHtml(st.companion)} · ${escapeHtml(st.sources)}</div>
      </div>`;
  }).join('');

  return `
    <section class="kov-stats-layout">
      <article class="kov-card kov-radar-card">
        <div class="kov-card-head">
          <div>
            <h3 class="kov-card-title">Октагон характеристик</h3>
            <div class="kov-card-sub tabular">Середній рівень: ${ark.avgStatLvl} · Всього: ${ark.totalXp} XP</div>
          </div>
        </div>
        ${renderOctagonRadar(kov)}
        <div class="kov-res-grid tabular">
          <div class="kov-res-box"><span>Деревина</span><strong>${kov.resources.wood}</strong></div>
          <div class="kov-res-box"><span>Есенція</span><strong>${kov.resources.essence}</strong></div>
          <div class="kov-res-box"><span>Кристали</span><strong>${kov.resources.crystals}</strong></div>
          <div class="kov-res-box"><span>5-хв спринти</span><strong>${kov.sprintsDone}</strong></div>
          <div class="kov-res-box kov-res-wide"><span>Відбито штормів</span><strong>${kov.raidsRepelled || 0}</strong></div>
        </div>
      </article>
      <article class="kov-card">
        <h3 class="kov-card-title">Шкали розвитку (8 сфер)</h3>
        <div class="kov-stat-list">${rowsHtml}</div>
      </article>
    </section>`;
}

export function renderKovchegView(state, nowInfo = getTodayLocal()) {
  const kov = state.kovcheg;
  const ark = getArkOverview(kov);
  const sub = state.kovchegUi?.subtab || 'world';
  const storm = computeStormState(state.tasks, kov, nowInfo);
  const courseCls = storm.mode === 'active' ? 'is-storm' : storm.mode === 'shielded' ? 'is-shield' : 'is-calm';
  const courseTxt = storm.mode === 'active' ? `Шторм (${storm.overdueCount})` : storm.mode === 'shielded' ? 'Щит активний' : 'Штиль';

  const body = sub === 'world'
    ? renderWorldHudTab(kov, ark, storm, state.kovchegUi)
    : sub === 'deck'
      ? renderDeckTab(kov, state.tasks, state.kovchegUi)
      : sub === 'stats'
        ? renderStatsTab(kov, ark)
        : renderBridgeTab(state, kov, ark, nowInfo);

  return `
    <div class="kov-wrap${sub === 'world' ? ' is-world-3d' : ''}">
      <header class="kov-header">
        <div class="kov-captain-badge">
          <svg class="kov-helm-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5M4.9 4.9l3.5 3.5M15.6 15.6l3.5 3.5M19.1 4.9l-3.5 3.5M8.4 15.6l-3.5 3.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>
          <div class="kov-captain-meta tabular">
            <strong>Капітан · Рів. ${ark.level}</strong>
            <span class="kov-course-pill ${courseCls}">${courseTxt}</span>
          </div>
        </div>
        <div class="kov-subtabs" role="tablist" aria-label="Розділи Ковчега">
          <button type="button" class="kov-tab${sub === 'world' ? ' is-active' : ''}" data-action="kov-subtab" data-sub="world">Світ 3D</button>
          <button type="button" class="kov-tab${sub === 'bridge' ? ' is-active' : ''}" data-action="kov-subtab" data-sub="bridge">Штурман</button>
          <button type="button" class="kov-tab${sub === 'deck' ? ' is-active' : ''}" data-action="kov-subtab" data-sub="deck">Палуба</button>
          <button type="button" class="kov-tab${sub === 'stats' ? ' is-active' : ''}" data-action="kov-subtab" data-sub="stats">Статистика</button>
        </div>
        <div class="kov-res-strip tabular">
          <span class="kov-res-pill is-wood" title="Деревина"><svg class="kov-res-ico" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.5 14,5 14,11 8,14.5 2,11 2,5" fill="currentColor" fill-opacity="0.22" stroke="currentColor" stroke-width="1.3"/></svg>Деревина <strong>${kov.resources.wood}</strong></span>
          <span class="kov-res-pill is-essence" title="Есенція"><svg class="kov-res-ico" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.2 13.5,8 8,14.8 2.5,8" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.3"/></svg>Есенція <strong>${kov.resources.essence}</strong></span>
          <span class="kov-res-pill is-crystals" title="Кристали"><svg class="kov-res-ico" viewBox="0 0 16 16" aria-hidden="true"><polygon points="8,1.2 12.6,5.2 11,14.4 5,14.4 3.4,5.2" fill="currentColor" fill-opacity="0.24" stroke="currentColor" stroke-width="1.3"/></svg>Кристали <strong>${kov.resources.crystals}</strong></span>
        </div>
      </header>
      ${body}
    </div>`;
}

export function createKovchegController({ state, render, saveCache, saveKovchegCache, saveJournalCache, enqueueAction, showToast, audioFx, nextTempRow }) {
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
    const statNames = res.stats.map((k) => STAT_MAP[k]?.short || k).join(' + ');
    const windTag = tw.bonusPct > 0 ? ' · Вітер +20%' : '';
    if (res.leveledUp) {
      showToast(`Ковчег досяг рівня ${res.newArkLevel}! (+${res.xp} XP${windTag} · ${statNames})`, 'success');
    } else if (toastPrefix) {
      showToast(`${toastPrefix}: +${res.xp} XP${windTag} (${statNames})`, 'success');
    }
    if (state.activeView === 'kovcheg') render();
  }

  function onTaskCompleted(task) {
    if (!task) return;
    const islands = state.kovcheg.islands || [];
    const txt = `${task.task || ''} ${task.notes || ''}`.toLowerCase();
    const matchedIsland = islands.find((isl) => isl.status === 'active' && isl.tag && txt.includes(isl.tag.toLowerCase())) || null;
    const stats = mapTaskToStats(task, islands);
    const xp = task.priority === 'Високий' ? 35 : task.priority === 'Низький' ? 15 : 25;
    const crystals = (task.priority === 'Високий' || matchedIsland) ? 1 : 0;
    applyAward({ stats, xp, label: task.task || 'Задача', resources: { wood: 3, essence: 2, crystals } }, '');
    if (matchedIsland) {
      const g = computeGuardianState(matchedIsland, state.tasks);
      if (g.phase === 'defeated') {
        showToast(`Вартового «${g.name}» подолано! Заберіть трофеї на Містку`, 'success');
      } else if (g.totalTasks > 0) {
        showToast(`Удар по «${g.name}» (-100 HP · залишилось ${g.remainingTasks})`, 'success');
      }
    }
  }

  function onTimerCompleted({ label, minutes }) {
    const isSprint = minutes <= 6 || String(label || '').includes('5-хв');
    const storm = computeStormState(state.tasks, state.kovcheg, getTodayLocal());
    if (storm.mode === 'active' && (isSprint || String(label || '').includes('Відбиття шторму'))) {
      state.kovcheg.stormRepelledAt = Date.now();
      state.kovcheg.raidsRepelled = (state.kovcheg.raidsRepelled || 0) + 1;
      const extraStat = mapTimerToStats(label).find((k) => k !== 'discipline');
      const stats = extraStat ? ['discipline', extraStat] : ['discipline'];
      applyAward(
        { stats, xp: 30, label: `Відбито: ${storm.title}`, resources: { wood: 3, essence: 4, crystals: 2 }, isSprint: true },
        'Шторм відбито'
      );
      return;
    }
    const stats = mapTimerToStats(label);
    const xp = isSprint ? 20 : Math.max(12, Math.round((minutes || 15) * 1.4));
    applyAward({ stats, xp, label: label || `Таймер ${minutes} хв`, resources: { essence: isSprint ? 3 : 2 }, isSprint }, 'Ковчег');
  }

  async function runNavigatorPlan(goalRaw) {
    const goal = String(goalRaw || '').trim();
    if (goal.length < 3) return showToast('Введіть ціль (мінімум 3 символи)', 'error');
    state.kovchegUi.goalDraft = goal;
    state.kovchegUi.planning = true;
    render();
    try {
      if (hasValidConfig(state.config) && state.hasGeminiKey && navigator.onLine) {
        const data = await apiPost(state.config, { action: 'aiKovchegPlan', goal });
        state.kovchegUi.draftPlan = data.plan || buildFallbackIslandPlan(goal);
      } else {
        state.kovchegUi.draftPlan = buildFallbackIslandPlan(goal);
      }
      audioFx.playSuccess();
    } catch (_) {
      state.kovchegUi.draftPlan = buildFallbackIslandPlan(goal);
      showToast('Складено офлайн-маршрут Штурмана', 'success');
    } finally {
      state.kovchegUi.planning = false;
      render();
    }
  }

  function commitDraftPlan() {
    const draft = state.kovchegUi.draftPlan;
    if (!draft) return;
    const island = addIslandFromPlan(state.kovcheg, draft);
    let createdCount = 0;
    (island.stages || []).forEach((stage, sIdx) => {
      (stage.steps || []).forEach((stepTitle, stepIdx) => {
        const status = sIdx === 0 && stepIdx === 0 ? 'Фокус' : (sIdx === 0 ? 'Short' : 'Mid');
        const notes = `${stage.title} ${island.tag}`.trim();
        state.tasks.push({
          row: nextTempRow(), done: false, sphere: island.sphere, task: stepTitle,
          status, priority: sIdx === 0 ? 'Високий' : 'Середній', deadline: '', time: '', notes, inCalendar: false
        });
        createdCount++;
        if (hasValidConfig(state.config)) {
          enqueueAction({ action: 'create', fields: { sphere: island.sphere, task: stepTitle, status, priority: sIdx === 0 ? 'Високий' : 'Середній', deadline: '', time: '', notes, addToCalendar: false }, successText: '' });
        }
      });
    });

    let addedHabits = 0;
    (island.habits || []).forEach((h) => {
      if (addCustomHabit(state.journal, h)) addedHabits++;
    });
    if (addedHabits > 0) {
      saveJournalCache();
      if (hasValidConfig(state.config)) {
        enqueueAction({ action: 'saveJournalMeta', fields: { habits: state.journal.habits, monthFocus: state.journal.monthFocus, monthReview: state.journal.monthReview || {} }, successText: '' });
      }
    }

    state.kovchegUi.draftPlan = null;
    state.kovchegUi.goalDraft = '';
    saveCache();
    syncKovcheg();
    audioFx.playSuccess();
    showToast(`Острів додано: ${createdCount} кроків на Дошку${addedHabits ? ` + ${addedHabits} звичок` : ''}`, 'success');
    render();
  }

  function handleAction(act, actEl) {
    if (act === 'kov-subtab') { state.kovchegUi.subtab = actEl.dataset.sub || 'world'; audioFx.playClick(); render(); return true; }
    if (act === 'kov-world-cam') { controlArkCamera(actEl.dataset.cam); audioFx.playClick(); return true; }
    if (act === 'kov-world-atmo') { const m = cycleArkAtmosphere(); actEl.textContent = `Світ: ${m.label}`; audioFx.playClick(); return true; }
    if (act === 'kov-toggle-hud-panel') { state.kovchegUi.hudCollapsed = !state.kovchegUi.hudCollapsed; audioFx.playClick(); render(); return true; }
    if (act === 'kov-jump-view') { state.activeView = actEl.dataset.view || 'board'; audioFx.playClick(); render(); return true; }
    if (act === 'kov-deck-mode') { state.kovchegUi.deckMode = ['map', '3d', 'grid'].includes(actEl.dataset.mode) ? actEl.dataset.mode : 'map'; audioFx.playClick(); render(); return true; }
    if (act === 'kov-select-stat') { state.kovchegUi.selectedStat = actEl.dataset.stat || 'discipline'; state.kovchegUi.hudCollapsed = false; focusArkSector(state.kovchegUi.selectedStat); audioFx.playClick(); render(); return true; }
    if (act === 'kov-sprint-5') { startFocusTimer(5, 'Ковчег: 5-хв старт'); showToast('Запущено 5-хв антипрокрастинаційний спринт', 'success'); return true; }
    if (act === 'kov-repel-storm') { startFocusTimer(5, 'Відбиття шторму (5 хв)'); showToast('Запущено 5-хв відбиття шторму — завершіть таймер для щита й трофеїв', 'success'); return true; }
    if (act === 'kov-open-overdue') { state.quickFilter = 'overdue'; state.activeTag = ''; state.activeView = 'board'; audioFx.playClick(); render(); return true; }
    if (act === 'kov-select-island') { state.kovcheg.activeIslandId = actEl.dataset.id || ''; audioFx.playClick(); render(); return true; }
    if (act === 'kov-preset-goal') { runNavigatorPlan(actEl.dataset.goal); return true; }
    if (act === 'kov-clear-draft') { state.kovchegUi.draftPlan = null; audioFx.playClick(); render(); return true; }
    if (act === 'kov-commit-plan') { commitDraftPlan(); return true; }
    if (act === 'kov-open-tag') { state.activeTag = actEl.dataset.tag || ''; state.activeView = 'board'; audioFx.playClick(); render(); return true; }
    if (act === 'kov-upgrade-building') {
      const res = upgradeBuilding(state.kovcheg, actEl.dataset.stat);
      if (!res.ok) {
        showToast(res.reason === 'max' ? 'Будівля вже максимального рівня' : 'Недостатньо ресурсів для покращення', 'error');
        return true;
      }
      syncKovcheg();
      audioFx.playSuccess();
      showToast(`«${res.building}» покращено до рівня ${res.newLevel} (+${res.bonusPct}% XP · ${res.statName})`, 'success');
      render();
      return true;
    }
    if (act === 'kov-complete-island') {
      const isl = (state.kovcheg.islands || []).find((i) => i.id === actEl.dataset.id);
      if (isl && isl.status !== 'done') {
        isl.status = 'done'; isl.completedAt = Date.now();
        awardKovchegXp(state.kovcheg, { stats: [isl.statKey, 'discipline'], xp: 80, label: `Острів: ${isl.name}`, resources: { wood: 10, essence: 8, crystals: 5 } });
        syncKovcheg(); audioFx.playSuccess(); showToast(`Острів «${isl.name}» завершено! Посаджено дерево в Саду перемог`, 'success'); render();
      }
      return true;
    }
    if (act === 'kov-delete-island') {
      state.kovcheg.islands = (state.kovcheg.islands || []).filter((i) => i.id !== actEl.dataset.id);
      state.kovcheg.activeIslandId = (state.kovcheg.islands[0] || { id: '' }).id;
      state.kovcheg.updatedAt = Date.now();
      syncKovcheg(); audioFx.playClick(); render(); return true;
    }
    return false;
  }

  function handleSubmit(e) {
    const form = e.target.closest('[data-kov-form="plan"]');
    if (!form) return false;
    e.preventDefault();
    const inp = form.querySelector('input[name="goal"]');
    runNavigatorPlan(inp ? inp.value : '');
    return true;
  }

  function handleInput(e) {
    const inp = e.target.closest('[data-kov-form="plan"] input[name="goal"]');
    if (!inp) return false;
    state.kovchegUi.goalDraft = inp.value;
    return true;
  }

  const crossTab = createKovchegCrossTabHandlers({ state, applyAward, showToast, render, runNavigatorPlan });
  return { handleAction, handleSubmit, handleInput, onTaskCompleted, onTimerCompleted, ...crossTab };
}
