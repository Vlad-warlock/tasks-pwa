// UI-шар «RPG-Гримуар»: прогноз XP, зоряні чеклісти, орби сфер на Дошці, астролябія таймера та спалах +XP
import { escapeHtml, getTodayLocal } from './utils.js';
import { STAT_MAP, mapTaskToStats, getBuildingXpBonusPct, getArkOverview } from './kovcheg-store.js';
import { computeTailwindStreak } from './kovcheg-bridge.js';
import { renderSphereOrbSvg } from './day-feed.js';

const STORAGE_BOARD_ORBS_COLLAPSED = 'tasks_pwa_board_orbs_collapsed';
const ASTROLABE_CIRC = 2 * Math.PI * 36;
const SPHERES_ORDER = ['Крипта', 'Навчання', 'Життя'];

let lastBurstOrigin = null;
let pointerTrackerReady = false;

function readOrbsCollapsed() {
  try {
    return localStorage.getItem(STORAGE_BOARD_ORBS_COLLAPSED) === '1';
  } catch (_) {
    return false;
  }
}

function writeOrbsCollapsed(val) {
  try {
    localStorage.setItem(STORAGE_BOARD_ORBS_COLLAPSED, val ? '1' : '0');
  } catch (_) {}
}

export function computeTaskXpPreview(task, kovcheg, journal, todayIso = getTodayLocal().date) {
  const base = task?.priority === 'Високий' ? 35 : task?.priority === 'Низький' ? 15 : 25;
  const primaryStat = mapTaskToStats(task, kovcheg?.islands || [])[0] || 'discipline';
  const tw = computeTailwindStreak(journal, todayIso);
  const afterWind = tw.bonusPct > 0 ? Math.round(base * (1 + tw.bonusPct / 100)) : base;
  const bLvl = kovcheg?.stats?.[primaryStat]?.buildingLvl || 1;
  const xp = Math.round(afterWind * (1 + getBuildingXpBonusPct(bLvl) / 100));
  const stInfo = STAT_MAP[primaryStat] || STAT_MAP.discipline;
  return {
    xp,
    statKey: primaryStat,
    statName: stInfo.short,
    sphereHint: stInfo.sphereHint || '',
    color: stInfo.color || '#e2b866'
  };
}

export function renderStarlightChecklist(done, total) {
  const tot = Math.max(0, Math.round(Number(total) || 0));
  if (!tot) return '';
  const dn = Math.max(0, Math.min(tot, Math.round(Number(done) || 0)));
  const isComplete = dn >= tot;
  const nodesCount = Math.min(6, tot);
  const litCount = tot <= 6 ? dn : Math.round((dn / tot) * nodesCount);
  const stepX = 13;
  const w = Math.max(24, (nodesCount - 1) * stepX + 12);
  const pts = Array.from({ length: nodesCount }, (_, i) => ({
    x: 6 + i * stepX,
    y: i % 2 === 0 ? 5.5 : 9.5,
    lit: i < litCount
  }));

  const linesHtml = pts.slice(1).map((pt, idx) => {
    const prev = pts[idx];
    const litLine = prev.lit && pt.lit;
    const stroke = isComplete
      ? 'rgba(52, 211, 153, 0.78)'
      : litLine ? 'rgba(226, 184, 102, 0.8)' : 'rgba(216, 175, 96, 0.22)';
    return `<line x1="${prev.x}" y1="${prev.y}" x2="${pt.x}" y2="${pt.y}" stroke="${stroke}" stroke-width="1.25" stroke-linecap="round" />`;
  }).join('');

  const starsHtml = pts.map((pt) => {
    const fill = pt.lit
      ? (isComplete ? '#6ee7b7' : '#f6df9e')
      : 'rgba(148, 163, 184, 0.26)';
    const r = pt.lit ? 2.4 : 1.75;
    return `<circle cx="${pt.x}" cy="${pt.y}" r="${r}" fill="${fill}" />`;
  }).join('');

  return `
    <div class="card-starlight-cl${isComplete ? ' is-complete' : ''}" title="Чекліст: ${dn} з ${tot}">
      <svg class="cl-starlight-svg" viewBox="0 0 ${w} 15" width="${w}" height="15" aria-hidden="true">${linesHtml}${starsHtml}</svg>
      <span class="cl-star-count tabular">✓ ${dn}/${tot}</span>
    </div>`;
}

export function renderBoardOrbsStrip(state, nowInfo = getTodayLocal()) {
  const tasks = state.tasks || [];
  let totalOverdue = 0;
  let noProgressCount = 0;

  const stats = SPHERES_ORDER.map((sp, idx) => {
    const items = tasks.filter((t) => t.sphere === sp);
    const total = items.length;
    const done = items.filter((t) => t.done).length;
    const active = total - done;
    const overdue = items.filter((t) => !t.done && t.deadline && t.deadline < nowInfo.date).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    if (overdue > 0) totalOverdue += overdue;
    if (active > 0 && done === 0) noProgressCount += 1;
    return { sp, idx, total, done, active, overdue, pct };
  });

  if (readOrbsCollapsed()) {
    const miniHtml = stats.map(({ sp, pct }) => `
      <button type="button" class="board-orb-mini${state.activeSphere === sp ? ' is-selected' : ''}" data-action="board-orb-filter" data-sphere="${escapeHtml(sp)}">
        <span class="sb-dot" data-sphere="${escapeHtml(sp)}"></span>
        <span>${escapeHtml(sp)}</span>
        <strong>${pct}%</strong>
      </button>`).join('');
    return `
      <div class="board-orbs-collapsed">
        <span class="board-orbs-mini-title">Баланс сфер</span>
        <div class="board-orbs-mini-list">${miniHtml}</div>
        <button type="button" class="board-orbs-toggle-btn" data-action="toggle-board-orbs">Показати орби</button>
      </div>`;
  }

  let statusHtml = '<span class="day-hint">Рівно</span>';
  if (totalOverdue > 0) statusHtml = `<span class="sb-head-badge is-danger">${totalOverdue} простр.</span>`;
  else if (noProgressCount > 0) statusHtml = `<span class="sb-head-badge is-warn">${noProgressCount} без прогресу</span>`;

  const tilesHtml = stats.map(({ sp, idx, total, done, active, overdue, pct }) => {
    const isSelected = state.activeSphere === sp;
    const infoBody = total === 0
      ? '<span class="sb-empty">Порожньо</span>'
      : `
        <span class="sb-main-stat">${active > 0 ? `${active} <small>акт.</small>` : 'Все закрито'}</span>
        <span class="sb-metrics">
          <span class="sb-ratio">${done}/${total}</span>
          <span class="sb-pct" data-sphere="${escapeHtml(sp)}">${pct}%</span>
        </span>
        ${overdue > 0 ? `<span class="sb-overdue-tag">${overdue} простр.</span>` : ''}`;

    return `
      <button type="button" class="sb-tile is-board-orb${isSelected ? ' is-selected' : ''}" data-action="board-orb-filter" data-sphere="${escapeHtml(sp)}" aria-pressed="${isSelected}">
        <div class="sb-info">
          <span class="sb-name"><span class="sb-dot" data-sphere="${escapeHtml(sp)}"></span>${escapeHtml(sp)}</span>
          ${infoBody}
        </div>
        <div class="sb-orb-wrap" data-sphere="${escapeHtml(sp)}">${renderSphereOrbSvg(sp, { total, active, pct, idx, idPrefix: 'borb' })}</div>
      </button>`;
  }).join('');

  return `
    <section class="board-orbs-strip" aria-label="Баланс сфер">
      <div class="board-orbs-head">
        <div class="board-orbs-title-wrap">
          <h2 class="board-orbs-title">Баланс сфер</h2>
          ${statusHtml}
        </div>
        <button type="button" class="board-orbs-toggle-btn" data-action="toggle-board-orbs" title="Згорнути орби сфер">Згорнути</button>
      </div>
      <div class="board-orbs-grid">${tilesHtml}</div>
    </section>`;
}

export function bindBoardOrbsSlot({ state, render, audioFx }) {
  const slot = document.getElementById('boardOrbsSlot');
  if (!slot || slot.dataset.grimBound === '1') return;
  slot.dataset.grimBound = '1';
  slot.addEventListener('click', (e) => {
    const actEl = e.target.closest('[data-action]');
    if (!actEl) return;
    const act = actEl.dataset.action;
    if (act === 'toggle-board-orbs') {
      writeOrbsCollapsed(!readOrbsCollapsed());
      audioFx?.playClick?.();
      render();
      return;
    }
    if (act === 'board-orb-filter') {
      const sp = actEl.dataset.sphere;
      if (!sp) return;
      state.activeSphere = state.activeSphere === sp ? 'Усі' : sp;
      audioFx?.playClick?.();
      render();
    }
  });
}

export function updateTopbarXpPill(kovcheg) {
  if (typeof document === 'undefined') return;
  const ark = getArkOverview(kovcheg || {});
  const remaining = Math.max(0, ark.nextXp - ark.currentXp);
  const xpEl = document.getElementById('topbarXpVal');
  const lvlEl = document.getElementById('topbarLvlVal');
  const subEl = document.getElementById('sbSyncSub');
  const pill = document.getElementById('topbarXpPill');
  if (xpEl) xpEl.textContent = `XP ${ark.totalXp}`;
  if (lvlEl) lvlEl.textContent = `Рів. ${ark.level}`;
  if (subEl) subEl.textContent = `Рівень ${ark.level} · Гримуар`;
  if (pill) {
    pill.title = `Розвиток · Рівень ${ark.level} (${ark.currentXp}/${ark.nextXp} XP, ще ${remaining} XP до Рів. ${ark.level + 1})`;
    let pop = document.getElementById('topbarXpPopover');
    if (!pop && typeof document.createElement === 'function' && typeof pill.appendChild === 'function') {
      pop = document.createElement('span');
      pop.className = 'xp-pill-popover';
      pop.id = 'topbarXpPopover';
      pop.setAttribute('role', 'tooltip');
      pill.appendChild(pop);
    }
    if (pop) {
      pop.innerHTML = `
        <span class="xp-pop-head"><span>Рівень ${ark.level} → ${ark.level + 1}</span><strong class="tabular">${ark.pct}%</strong></span>
        <span class="xp-pop-bar"><i style="width:${ark.pct}%"></i></span>
        <span class="xp-pop-meta tabular">Ще ${remaining} XP (${ark.currentXp}/${ark.nextXp})</span>`;
    }
  }
}

export function showGrimoireLevelUpBanner({ level, sphereName = '', xp = 0, color = '#e2b866' } = {}) {
  if (typeof document === 'undefined' || !document.body) return;
  const existing = document.querySelector('.grim-levelup-banner');
  if (existing) existing.remove();
  const lvlNum = Math.max(1, Number(level) || 1);
  const xpAmount = Math.round(Number(xp) || 0);
  const subParts = [];
  if (sphereName) subParts.push(escapeHtml(sphereName));
  if (xpAmount > 0) subParts.push(`+${xpAmount} XP`);

  const banner = document.createElement('div');
  banner.className = 'grim-levelup-banner';
  banner.setAttribute('role', 'status');
  banner.setAttribute('aria-live', 'polite');
  banner.style.setProperty('--lvl-color', color || '#e2b866');
  banner.innerHTML = `
    <div class="grim-levelup-title">✦ НОВИЙ РІВЕНЬ · Рів. ${lvlNum}</div>
    ${subParts.length ? `<div class="grim-levelup-sub">${subParts.join(' · ')}</div>` : ''}`;
  document.body.appendChild(banner);
  setTimeout(() => banner.remove(), 3600);
}

export function updateAstrolabeTimerDial({ clockText = '25:00', pct = 0, isRunning = false, isDone = false } = {}) {
  const card = document.getElementById('btnSbTimer');
  const valEl = document.getElementById('sbTimerVal');
  const arcEl = document.getElementById('sbAstrolabeArc');
  const handEl = document.getElementById('sbAstrolabeHand');

  if (valEl) valEl.textContent = clockText;
  if (card) {
    card.classList.toggle('is-running', Boolean(isRunning));
    card.classList.toggle('is-done', Boolean(isDone));
  }
  const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
  if (arcEl) {
    const offset = isRunning
      ? ASTROLABE_CIRC * (1 - clamped / 100)
      : isDone ? 0 : ASTROLABE_CIRC * 0.72;
    arcEl.style.strokeDasharray = `${ASTROLABE_CIRC.toFixed(2)}`;
    arcEl.style.strokeDashoffset = `${offset.toFixed(2)}`;
  }
  if (handEl) {
    const deg = isRunning ? (clamped / 100) * 360 : isDone ? 360 : 0;
    handEl.setAttribute('transform', `rotate(${deg.toFixed(1)} 44 44)`);
  }
}

export function initGrimoirePointerTracker() {
  if (pointerTrackerReady || typeof document === 'undefined') return;
  pointerTrackerReady = true;
  document.addEventListener('pointerdown', (e) => {
    const trigger = e.target?.closest?.('[data-action="toggle-done"], [data-action="glass-done"], [data-action="toggle-habit"], [data-action="quick-status"]');
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    lastBurstOrigin = {
      x: Math.round(e.clientX || rect.left + rect.width / 2),
      y: Math.round(e.clientY || rect.top + rect.height / 2),
      at: Date.now()
    };
  }, { passive: true });
}

export function spawnXpBurst(xp, color = '#e2b866') {
  if (typeof document === 'undefined') return;
  const amount = Math.round(Number(xp) || 0);
  if (amount <= 0) return;
  if (document.body.dataset.themeMode === 'eco') return;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) return;

  const fresh = lastBurstOrigin && (Date.now() - lastBurstOrigin.at) < 2500 ? lastBurstOrigin : null;
  const x = fresh ? Math.min(window.innerWidth - 96, Math.max(24, fresh.x)) : Math.round(window.innerWidth / 2);
  const y = fresh ? Math.max(40, fresh.y) : 78;

  const node = document.createElement('div');
  node.className = 'grim-xp-burst';
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
  node.style.setProperty('--xp-burst-color', color || '#e2b866');
  node.innerHTML = `<span class="grim-xp-label">+${amount} XP ✦</span>${'<i class="grim-spark"></i>'.repeat(5)}`;
  document.body.appendChild(node);
  setTimeout(() => node.remove(), 950);
}
