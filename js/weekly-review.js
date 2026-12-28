// Модуль «Тижневий ШІ-огляд» (Weekly Review): 7-денний зріз по задачах, звичках і 8 сферах + Gemini/офлайн синтез + Obsidian
import { escapeHtml, shiftDateStr, isTaskOverdue, getTodayLocal, loadJson, saveJson, copyToClipboard } from './utils.js';
import { apiPost, hasValidConfig } from './api.js';
import { KOVCHEG_STATS, normalizeRoadmap, getArkOverview } from './kovcheg-store.js';
import { getAllRoadmapHorizons } from './roadmap-view.js';

const STORAGE_WEEKLY_REVIEWS = 'tasks_pwa_weekly_reviews_v1';

export function getIsoWeekKey(dateStr) {
  const parts = String(dateStr || '').split('-').map(Number);
  const d = parts.length === 3 ? new Date(Date.UTC(parts[0], parts[1] - 1, parts[2])) : new Date();
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

export function loadWeeklyReviews() {
  const raw = loadJson(STORAGE_WEEKLY_REVIEWS, {});
  return raw && typeof raw === 'object' ? raw : {};
}

export function saveWeeklyReviews(map) {
  const keys = Object.keys(map || {}).sort().slice(-8);
  const trimmed = {};
  for (const k of keys) trimmed[k] = map[k];
  saveJson(STORAGE_WEEKLY_REVIEWS, trimmed);
  return trimmed;
}

export function shouldShowWeeklyReminder(dateStr, reviewsMap = null) {
  const parts = String(dateStr || '').split('-').map(Number);
  if (parts.length !== 3) return false;
  const dow = new Date(parts[0], parts[1] - 1, parts[2]).getDay();
  if (dow !== 0 && dow !== 1) return false;
  const map = reviewsMap || loadWeeklyReviews();
  return !map[getIsoWeekKey(dateStr)];
}

export function computeWeeklySnapshot(state, todayStr) {
  const days = Array.from({ length: 7 }, (_, i) => shiftDateStr(todayStr, i - 6));
  const fmt = (s) => { const p = String(s || '').split('-'); return p.length === 3 ? `${p[2]}.${p[1]}` : s; };
  const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  const nowInfo = { date: todayStr, time: '23:59' };
  const doneCount = tasks.filter((t) => t.done).length;
  const active = tasks.filter((t) => !t.done);
  const overdue = active.filter((t) => isTaskOverdue(t, nowInfo));

  const journal = state?.journal || { entries: {}, habits: [] };
  const entries = journal.entries || {};
  const habits = (journal.habits || []).filter((h) => h && h.active !== false);
  let filledDays = 0, ratingSum = 0, ratingCnt = 0, habitHits = 0;
  const habitCounts = Object.fromEntries(habits.map((h) => [h.id, 0]));
  const wins = [];
  for (const d of days) {
    const e = entries[d];
    if (!e) continue;
    if (e.rating || e.focus || e.wins || e.blockers || (e.habits && Object.keys(e.habits).length)) filledDays++;
    if (Number(e.rating) > 0) { ratingSum += Number(e.rating); ratingCnt++; }
    if (e.wins) wins.push(String(e.wins).trim());
    for (const h of habits) {
      if (e.habits?.[h.id]) { habitHits++; habitCounts[h.id]++; }
    }
  }
  const habitTotal = habits.length * 7;
  const habitPct = habitTotal > 0 ? Math.round((habitHits / habitTotal) * 100) : 0;
  const weakHabits = habits.filter((h) => (habitCounts[h.id] || 0) <= 2).map((h) => h.name).slice(0, 3);

  const kov = state?.kovcheg || {};
  const ark = getArkOverview(kov);
  const rm = normalizeRoadmap(kov?.roadmap);
  const horizons = getAllRoadmapHorizons(rm);
  let totalGoals = 0, doneGoals = 0;
  for (const st of KOVCHEG_STATS) {
    for (const h of horizons) {
      const gList = rm[st.key]?.[h.id]?.goals || [];
      totalGoals += gList.length;
      doneGoals += gList.filter((g) => g.done).length;
    }
  }
  const quietSpheres = KOVCHEG_STATS
    .filter((st) => horizons.every((h) => !(rm[st.key]?.[h.id]?.goals?.length)))
    .map((st) => st.short)
    .slice(0, 3);

  return {
    weekKey: getIsoWeekKey(todayStr),
    rangeLabel: `${fmt(days[0])} – ${fmt(days[6])}`,
    doneCount,
    activeCount: active.length,
    overdueCount: overdue.length,
    topOverdue: overdue.slice(0, 3).map((t) => t.task),
    filledDays,
    avgRating: ratingCnt ? Number((ratingSum / ratingCnt).toFixed(1)) : 0,
    habitPct,
    weakHabits,
    wins: wins.slice(-3),
    avgStatLvl: ark.avgStatLvl,
    doneGoals,
    totalGoals,
    quietSpheres
  };
}

export function buildFallbackWeeklyReview(snap) {
  const wins = [];
  if (snap.doneCount > 0) wins.push(`Закрито ${snap.doneCount} задач на Дошці.`);
  if (snap.habitPct >= 60) wins.push(`Стабільність звичок тримається на рівні ${snap.habitPct}% за 7 днів.`);
  if (snap.avgRating >= 7) wins.push(`Середня оцінка тижня — ${snap.avgRating}/10 (${snap.filledDays}/7 днів у щоденнику).`);
  if (snap.wins.length) wins.push(`Зафіксовано в щоденнику: «${snap.wins[0].slice(0, 90)}».`);
  if (!wins.length) wins.push('Система зібрана й готова до першого повного тижневого циклу.');

  const gaps = [];
  if (snap.overdueCount > 0) gaps.push(`Накопичилось ${snap.overdueCount} прострочених задач (найперша: «${snap.topOverdue[0] || ''}»).`);
  if (snap.weakHabits.length) gaps.push(`Просіли звички: ${snap.weakHabits.join(', ')}.`);
  if (snap.quietSpheres.length) gaps.push(`У Мапі 8 сфер без активних кроків: ${snap.quietSpheres.join(', ')}.`);
  if (!gaps.length) gaps.push('Критичних перекосів за останні 7 днів не виявлено — тримай темп.');

  const priorities = [];
  if (snap.overdueCount > 0) {
    priorities.push({ id: 'p1', title: `Розібрати прострочені задачі (${snap.overdueCount} шт.)`, sphere: 'Життя', status: 'Фокус', promoted: false });
  } else {
    priorities.push({ id: 'p1', title: 'Закрити 3 ключові задачі з колонки Фокус', sphere: 'Крипта', status: 'Фокус', promoted: false });
  }
  if (snap.weakHabits.length) {
    priorities.push({ id: 'p2', title: `Повернути ритм звички «${snap.weakHabits[0]}» (5/7 днів)`, sphere: 'Життя', status: 'Short', promoted: false });
  } else {
    priorities.push({ id: 'p2', title: 'Заповнювати щоденник мінімум 5 днів цього тижня', sphere: 'Життя', status: 'Short', promoted: false });
  }
  if (snap.quietSpheres.length) {
    priorities.push({ id: 'p3', title: `Додати 2 кроки на 6 міс у сферу «${snap.quietSpheres[0]}»`, sphere: 'Навчання', status: 'Short', promoted: false });
  } else {
    priorities.push({ id: 'p3', title: 'Просунути 1 стратегічну ціль із Мапи 8 сфер на Дошку', sphere: 'Навчання', status: 'Short', promoted: false });
  }

  const summary = `За ${snap.rangeLabel} закрито ${snap.doneCount} задач, заповнено ${snap.filledDays}/7 днів щоденника`
    + (snap.avgRating ? ` (середня оцінка ${snap.avgRating}/10)` : '')
    + `, звички — ${snap.habitPct}%, цілі 8 сфер — ${snap.doneGoals}/${snap.totalGoals}.`;

  return {
    weekKey: snap.weekKey,
    rangeLabel: snap.rangeLabel,
    createdAt: Date.now(),
    source: 'offline',
    summary,
    wins: wins.slice(0, 3),
    gaps: gaps.slice(0, 3),
    priorities: priorities.slice(0, 3)
  };
}

function parseAiReviewJson(rawText, snap) {
  const txt = String(rawText || '').trim();
  const match = txt.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const obj = JSON.parse(match[0]);
    if (!obj || typeof obj.summary !== 'string' || !obj.summary.trim()) return null;
    const normList = (arr) => (Array.isArray(arr) ? arr.map((x) => String(x || '').trim()).filter(Boolean).slice(0, 3) : []);
    const rawP = Array.isArray(obj.priorities) ? obj.priorities.slice(0, 3) : [];
    const priorities = rawP.map((p, i) => ({
      id: `p${i + 1}`,
      title: String(typeof p === 'string' ? p : (p?.title || '')).trim().slice(0, 140),
      sphere: ['Крипта', 'Навчання', 'Життя'].includes(p?.sphere) ? p.sphere : 'Життя',
      status: p?.status === 'Фокус' ? 'Фокус' : 'Short',
      promoted: false
    })).filter((p) => p.title);
    if (!priorities.length) return null;
    return {
      weekKey: snap.weekKey,
      rangeLabel: snap.rangeLabel,
      createdAt: Date.now(),
      source: 'ai',
      summary: obj.summary.trim().slice(0, 500),
      wins: normList(obj.wins),
      gaps: normList(obj.gaps),
      priorities
    };
  } catch (_) {
    return null;
  }
}

export function formatWeeklyReviewMarkdown(rev) {
  const lines = [
    `# Тижневий огляд ${rev.weekKey} (${rev.rangeLabel})`,
    '',
    rev.summary,
    '',
    '## Що вдалося',
    ...(rev.wins || []).map((w) => `- ${w}`),
    '',
    '## Де просідання',
    ...(rev.gaps || []).map((g) => `- ${g}`),
    '',
    '## 3 пріоритети на наступний тиждень',
    ...(rev.priorities || []).map((p) => `- [ ] ${p.title} (${p.sphere} · ${p.status})`)
  ];
  return lines.join('\n');
}

export function renderWeeklyReviewCard(state, todayStr) {
  const snap = computeWeeklySnapshot(state, todayStr);
  const reviews = state.weeklyReviews || loadWeeklyReviews();
  const rev = reviews[snap.weekKey] || null;
  const busy = Boolean(state.weeklyReviewBusy);

  const bodyHtml = rev
    ? `
      <p class="wr-summary">${escapeHtml(rev.summary)}</p>
      <div class="wr-cols">
        <div class="wr-box is-wins">
          <h4>Що вдалося</h4>
          <ul>${(rev.wins || []).map((w) => `<li>${escapeHtml(w)}</li>`).join('')}</ul>
        </div>
        <div class="wr-box is-gaps">
          <h4>Де просідання</h4>
          <ul>${(rev.gaps || []).map((g) => `<li>${escapeHtml(g)}</li>`).join('')}</ul>
        </div>
      </div>
      <div class="wr-prio-block">
        <h4>3 пріоритети на наступний тиждень</h4>
        <div class="wr-prio-list">
          ${(rev.priorities || []).map((p) => `
            <div class="wr-prio-row">
              <span class="badge badge-sphere" data-sphere="${escapeHtml(p.sphere)}">${escapeHtml(p.sphere)}</span>
              <span class="wr-prio-title">${escapeHtml(p.title)}</span>
              ${p.promoted
                ? '<span class="wr-prio-sent">На Дошці</span>'
                : `<button type="button" class="pill-btn wr-promote-btn" data-action="wr-promote-priority" data-week="${escapeHtml(rev.weekKey)}" data-prio-id="${escapeHtml(p.id)}">У задачі</button>`}
            </div>`).join('')}
        </div>
      </div>`
    : '<p class="wr-empty">Натисни «Згенерувати огляд», щоб отримати підсумок останніх 7 днів по задачах, звичках і 8 сферах із 3 пріоритетами на наступний тиждень.</p>';

  return `
    <section class="dash-card wr-card" id="weeklyReviewCard">
      <div class="wr-head">
        <div>
          <span class="dash-eyebrow">Тижневий ШІ-огляд · ${escapeHtml(snap.weekKey)} (${escapeHtml(snap.rangeLabel)})</span>
          <h3 class="dash-section-title" style="margin:2px 0 0;">Зведення 7 днів і фокус тижня</h3>
        </div>
        <div class="wr-head-actions">
          ${rev ? `<button type="button" class="btn btn-ghost wr-obs-btn" data-action="wr-export-obsidian" data-week="${escapeHtml(rev.weekKey)}">В Obsidian</button>` : ''}
          <button type="button" class="btn btn-primary wr-gen-btn" data-action="wr-generate"${busy ? ' disabled' : ''}>${busy ? 'Аналізую…' : (rev ? 'Оновити огляд' : 'Згенерувати огляд')}</button>
        </div>
      </div>
      <div class="wr-kpis tabular">
        <div class="wr-kpi"><span>Закрито задач</span><strong>${snap.doneCount}</strong></div>
        <div class="wr-kpi"><span>Середня оцінка</span><strong>${snap.avgRating ? `${snap.avgRating}/10` : '—'}</strong></div>
        <div class="wr-kpi"><span>Звички (7д)</span><strong>${snap.habitPct}%</strong></div>
        <div class="wr-kpi"><span>Цілі 8 сфер</span><strong>${snap.doneGoals}/${snap.totalGoals}</strong></div>
      </div>
      ${bodyHtml}
    </section>`;
}

export function createWeeklyReviewController({ state, render, saveCache, enqueueAction, showToast, audioFx, nextTempRow }) {
  state.weeklyReviews = loadWeeklyReviews();

  async function generate() {
    if (state.weeklyReviewBusy) return;
    const todayStr = getTodayLocal().date;
    const snap = computeWeeklySnapshot(state, todayStr);
    state.weeklyReviewBusy = true;
    render();
    try {
      let review = null;
      if (hasValidConfig(state.config) && state.hasGeminiKey && navigator.onLine) {
        const prompt = `Зроби стислий тижневий огляд українською (без води й кліше) у строгому JSON {"summary":"...","wins":["..."],"gaps":["..."],"priorities":[{"title":"...","sphere":"Крипта|Навчання|Життя","status":"Фокус|Short"}]}. Дані за 7 днів: ${JSON.stringify(snap)}`;
        try {
          const data = await apiPost(state.config, { action: 'aiCommand', text: prompt, mode: 'review' });
          review = parseAiReviewJson(data?.reply || data?.text || '', snap);
        } catch (_) { /* fallback below */ }
      }
      if (!review) review = buildFallbackWeeklyReview(snap);
      state.weeklyReviews = saveWeeklyReviews({ ...(state.weeklyReviews || {}), [review.weekKey]: review });
      audioFx.playSuccess();
      showToast(review.source === 'ai' ? 'Тижневий ШІ-огляд згенеровано' : 'Тижневий огляд сформовано (локальний аналіз)', 'success');
    } finally {
      state.weeklyReviewBusy = false;
      render();
    }
  }

  async function exportToObsidian(weekKey) {
    const rev = state.weeklyReviews?.[weekKey];
    if (!rev) return;
    const md = formatWeeklyReviewMarkdown(rev);
    if (hasValidConfig(state.config) && navigator.onLine) {
      try {
        const res = await apiPost(state.config, { action: 'createObsidianNote', title: `Тижневий огляд ${rev.weekKey}`, content: md, folder: 'Дневник' });
        if (res?.ok) { audioFx.playSuccess(); showToast(`Збережено в Obsidian (${rev.weekKey})`, 'success'); return; }
      } catch (_) { /* fallback to clipboard */ }
    }
    if (await copyToClipboard(md)) {
      audioFx.playClick();
      showToast('Markdown огляду скопійовано в буфер', 'success');
    }
  }

  function handleAction(act, actEl) {
    if (act === 'jump-weekly-review') {
      state.activeView = 'dashboard';
      audioFx.playClick();
      render();
      setTimeout(() => document.getElementById('weeklyReviewCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
      return true;
    }
    if (act === 'wr-generate') { generate(); return true; }
    if (act === 'wr-export-obsidian') { exportToObsidian(actEl.dataset.week); return true; }
    if (act === 'wr-promote-priority') {
      const rev = state.weeklyReviews?.[actEl.dataset.week];
      const prio = rev?.priorities?.find((p) => p.id === actEl.dataset.prioId);
      if (!prio || prio.promoted) return true;
      const fields = { sphere: prio.sphere, task: prio.title, status: prio.status || 'Short', priority: prio.status === 'Фокус' ? 'Високий' : 'Середній', deadline: '', time: '', notes: `#тижневий-огляд #${rev.weekKey.toLowerCase()}` };
      state.tasks.push({ row: nextTempRow(), done: false, ...fields, inCalendar: false });
      if (hasValidConfig(state.config)) enqueueAction({ action: 'create', fields: { ...fields, addToCalendar: false }, successText: '' });
      prio.promoted = true;
      state.weeklyReviews = saveWeeklyReviews(state.weeklyReviews);
      saveCache();
      audioFx.playSuccess();
      showToast(`Додано на Дошку (${fields.status})`, 'success');
      render();
      return true;
    }
    return false;
  }

  return { handleAction };
}
