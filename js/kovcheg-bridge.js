// Міст екосистеми «Небесного Ковчега»: анти-абуз, комбо «Попутний вітер» (+20% XP), контекст Штурмана, віджет Дашборду та бейдж сайдбара
import { escapeHtml, shiftDateStr, getTodayLocal } from './utils.js';
import { KOVCHEG_STATS, STAT_MAP, getStatProgress, getArkOverview, computeIslandProgress, mapHabitToStats } from './kovcheg-store.js';
import { computeStormState, computeGuardianState } from './kovcheg-raids.js';

const MAX_CLAIMED_KEYS = 80;

export function claimRewardOnce(kov, rawKey) {
  const key = String(rawKey || '').trim().slice(0, 80);
  if (!kov || !key) return true;
  if (!kov.claimed || typeof kov.claimed !== 'object') kov.claimed = {};
  if (kov.claimed[key]) return false;
  kov.claimed[key] = Date.now();
  const entries = Object.entries(kov.claimed);
  if (entries.length > MAX_CLAIMED_KEYS) {
    entries.sort((a, b) => Number(b[1]) - Number(a[1]));
    kov.claimed = Object.fromEntries(entries.slice(0, MAX_CLAIMED_KEYS));
  }
  return true;
}

function isJournalDayActive(entry) {
  if (!entry || typeof entry !== 'object') return false;
  if (Array.isArray(entry.doneHabits) && entry.doneHabits.length > 0) return true;
  if (Number(entry.rating) >= 1) return true;
  if (String(entry.focus || '').trim().length >= 3) return true;
  if (String(entry.wins || '').trim().length >= 3) return true;
  return false;
}

export function computeTailwindStreak(journal, todayIso = getTodayLocal().date) {
  const entries = (journal && journal.entries) || {};
  let cursor = todayIso;
  if (!isJournalDayActive(entries[cursor])) {
    const yest = shiftDateStr(todayIso, -1);
    if (!isJournalDayActive(entries[yest])) {
      return { streak: 0, active: false, bonusPct: 0 };
    }
    cursor = yest;
  }
  let streak = 0;
  for (let i = 0; i < 60; i++) {
    if (!isJournalDayActive(entries[cursor])) break;
    streak++;
    cursor = shiftDateStr(cursor, -1);
  }
  return { streak, active: streak >= 3, bonusPct: streak >= 3 ? 20 : 0 };
}

export function findTaskIsland(task, kov) {
  if (!task || !kov || !Array.isArray(kov.islands) || !kov.islands.length) return null;
  const hay = `${task.task || ''} ${task.notes || ''}`.toLowerCase();
  return kov.islands.find((isl) => isl && isl.status === 'active' && isl.tag && hay.includes(isl.tag.toLowerCase())) || null;
}

export function buildKovchegBotContext(state, nowInfo = getTodayLocal()) {
  const kov = state.kovcheg;
  if (!kov) return null;
  const ark = getArkOverview(kov);
  const storm = computeStormState(state.tasks || [], kov, nowInfo);
  const tw = computeTailwindStreak(state.journal, nowInfo.date);
  const islands = kov.islands || [];
  const active = islands.find((i) => i.id === kov.activeIslandId && i.status === 'active')
    || islands.find((i) => i.status === 'active')
    || null;

  let activeIsland = null;
  if (active) {
    const p = computeIslandProgress(active, state.tasks || []);
    const g = computeGuardianState(active, state.tasks || []);
    activeIsland = {
      name: active.name,
      tag: active.tag,
      pct: p.pct,
      done: p.done,
      total: p.total,
      guardian: g.name,
      guardianHp: g.hp,
      guardianMaxHp: g.maxHp
    };
  }

  const statRanked = KOVCHEG_STATS.map((st) => ({
    name: st.name,
    short: st.short,
    building: st.building,
    xp: kov.stats?.[st.key]?.xp || 0,
    level: getStatProgress(kov.stats?.[st.key]?.xp || 0).level
  })).sort((a, b) => b.xp - a.xp);

  return {
    level: ark.level,
    currentXp: ark.currentXp,
    nextXp: ark.nextXp,
    totalXp: ark.totalXp,
    resources: { ...(kov.resources || { wood: 0, essence: 0, crystals: 0 }) },
    tailwindStreak: tw.streak,
    tailwindBonusPct: tw.bonusPct,
    stormMode: storm.mode,
    stormTitle: storm.title || '',
    overdueCount: storm.overdueCount || 0,
    raidsRepelled: kov.raidsRepelled || 0,
    treesPlanted: islands.filter((i) => i.status === 'done').length,
    activeIsland,
    strongestStat: statRanked[0] ? `${statRanked[0].name} (Рів.${statRanked[0].level})` : '',
    weakestStat: statRanked[statRanked.length - 1]
      ? `${statRanked[statRanked.length - 1].name} (Рів.${statRanked[statRanked.length - 1].level})`
      : ''
  };
}

export function renderDashboardArkCard(state, nowInfo = getTodayLocal()) {
  const ctx = buildKovchegBotContext(state, nowInfo);
  if (!ctx) return '';
  const stormChip = ctx.stormMode === 'active'
    ? `<span class="kov-dash-pill is-storm">⚡ ${escapeHtml(ctx.stormTitle)} (${ctx.overdueCount})</span>`
    : ctx.stormMode === 'shielded'
      ? `<span class="kov-dash-pill is-shield">Щит активний</span>`
      : `<span class="kov-dash-pill is-calm">Штиль</span>`;

  const twChip = ctx.tailwindBonusPct > 0
    ? `<span class="kov-dash-pill is-tailwind">Попутний вітер · ${ctx.tailwindStreak} дн. (+${ctx.tailwindBonusPct}% XP)</span>`
    : `<span class="kov-dash-pill">Серія: ${ctx.tailwindStreak}/3 дн. до +20% XP</span>`;

  const courseTxt = ctx.activeIsland
    ? `Курс: <strong>${escapeHtml(ctx.activeIsland.name)}</strong> (${ctx.activeIsland.pct}% · Вартовий ${ctx.activeIsland.guardianHp}/${ctx.activeIsland.guardianMaxHp} HP)`
    : 'Курс не обрано — запустіть ШІ-Штурмана на Містку';

  return `
    <article class="dash-card kov-dash-card">
      <div class="kov-dash-head">
        <div>
          <h3 class="dash-card-title">Небесний Ковчег · Рівень ${ctx.level}</h3>
          <div class="kov-dash-sub">${courseTxt}</div>
        </div>
        <button type="button" class="btn btn-secondary kov-btn-sm" data-action="open-kovcheg">На Місток</button>
      </div>
      <div class="kov-dash-pills tabular">
        ${stormChip}
        ${twChip}
        <span class="kov-dash-pill">Деревина ${ctx.resources.wood} · Есенція ${ctx.resources.essence} · Кристали ${ctx.resources.crystals}</span>
      </div>
      <div class="kov-dash-metrics tabular">
        <div><span>Всього XP</span><strong>${ctx.totalXp}</strong></div>
        <div><span>Дерев у Саду</span><strong>${ctx.treesPlanted}</strong></div>
        <div><span>Відбито штормів</span><strong>${ctx.raidsRepelled}</strong></div>
        <div><span>Найслабша сфера</span><strong>${escapeHtml(ctx.weakestStat || '—')}</strong></div>
      </div>
    </article>`;
}

export function updateSidebarArkBadge(state, nowInfo = getTodayLocal()) {
  const el = document.getElementById('sbCountKovcheg');
  if (!el || !state?.kovcheg) return;
  const ark = getArkOverview(state.kovcheg);
  const storm = computeStormState(state.tasks || [], state.kovcheg, nowInfo);
  if (storm.mode === 'active') {
    el.textContent = `⚡${storm.overdueCount}`;
    el.classList.add('is-storm');
  } else {
    el.textContent = `Р.${ark.level}`;
    el.classList.remove('is-storm');
  }
}

export function createKovchegCrossTabHandlers({ state, applyAward, showToast, render, runNavigatorPlan }) {
  function onHabitChecked(habitTitle, habitId = '', dateIso = '') {
    if (!habitTitle) return;
    const dayKey = dateIso || getTodayLocal().date;
    if (!claimRewardOnce(state.kovcheg, `habit:${dayKey}:${habitId || habitTitle}`)) return;
    const stats = mapHabitToStats(habitTitle);
    applyAward({ stats, xp: 15, label: `Звичка: ${habitTitle}`, resources: { wood: 1 } }, '');
  }

  function onJournalSaved(dateIso, entry) {
    if (!dateIso || !entry) return;
    const hasContent = Number(entry.rating) >= 1
      || String(entry.focus || '').trim().length >= 3
      || String(entry.wins || '').trim().length >= 3;
    if (!hasContent) return;
    if (!claimRewardOnce(state.kovcheg, `journal:${dateIso}`)) return;
    applyAward(
      { stats: ['energy', 'discipline'], xp: 25, label: `Щоденник: ${dateIso}`, resources: { essence: 3 } },
      'Бортовий журнал'
    );
  }

  function onRuleMastered(rule) {
    if (!rule || !rule.id) return;
    if (!claimRewardOnce(state.kovcheg, `ruleBase:${rule.id}`)) return;
    const mapped = mapHabitToStats(`${rule.category || ''} ${rule.title || ''}`).find((k) => k !== 'discipline');
    const stats = mapped ? ['discipline', mapped] : ['discipline'];
    applyAward(
      { stats, xp: 40, label: `База: ${rule.title}`, resources: { essence: 2, crystals: 1 } },
      'Правило стало Базою'
    );
  }

  function onPlanProcessed(item) {
    if (!item) return;
    const id = item.id || item.title || Date.now();
    if (!claimRewardOnce(state.kovcheg, `planTask:${id}`)) return;
    applyAward(
      { stats: ['intellect'], xp: 10, label: `План: ${String(item.title || 'Ідея').slice(0, 40)}`, resources: { essence: 1 } },
      ''
    );
  }

  function sendPlanToNavigator(goalText) {
    const clean = String(goalText || '').trim();
    if (!clean) return;
    state.activeView = 'kovcheg';
    state.kovchegUi.subtab = 'bridge';
    render();
    runNavigatorPlan(clean);
  }

  return { onHabitChecked, onJournalSaved, onRuleMastered, onPlanProcessed, sendPlanToNavigator };
}

export function renderModalIslandChips(box, state, tags = []) {
  if (!box) return;
  const active = (state?.kovcheg?.islands || []).filter((i) => i.status === 'active');
  box.hidden = !active.length;
  box.innerHTML = active.map((isl) => {
    const has = tags.some((t) => t.toLowerCase() === isl.tag.toLowerCase());
    return `<button type="button" class="quick-date-btn${has ? ' is-active' : ''}" data-island-tag="${escapeHtml(isl.tag)}">⛵ ${escapeHtml(isl.name)}</button>`;
  }).join('');
}
