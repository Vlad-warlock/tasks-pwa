// Фаза 3 «Небесного Ковчега»: Рейди («Шторм Інерції» / «Корсари Ліні») та Боси («Вартовий Острова»)
import { escapeHtml, isTaskOverdue } from './utils.js';
import { STAT_MAP, computeIslandProgress } from './kovcheg-store.js';

export const ISLAND_GUARDIANS = {
  body: { name: 'Титан Втоми', title: 'Вартовий Арени' },
  finance: { name: 'Тінь Хаосу', title: 'Вартовий Кузні' },
  intellect: { name: 'Туман Сумнівів', title: 'Вартовий Обсерваторії' },
  discipline: { name: 'Колос Відкладання', title: 'Вартовий Цитаделі' },
  craft: { name: 'Голем Перфекціонізму', title: 'Вартовий Майстерні' },
  home: { name: 'Вихор Безладу', title: 'Вартовий Причалу' },
  social: { name: 'Стіна Тиші', title: 'Вартовий Багаття' },
  energy: { name: 'Викрадач Сну', title: 'Вартовий Саду' }
};

function isSameLocalDate(ts, dateStr) {
  if (!ts || !dateStr) return false;
  const dt = new Date(Number(ts));
  if (Number.isNaN(dt.getTime())) return false;
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}` === dateStr;
}

export function computeStormState(tasks = [], kov = {}, nowInfo) {
  const overdueCount = (tasks || []).filter((t) => !t.done && isTaskOverdue(t, nowInfo)).length;
  const repelledToday = isSameLocalDate(kov?.stormRepelledAt, nowInfo?.date);

  if (overdueCount === 0) {
    return { mode: 'calm', overdueCount: 0, repelledToday, title: 'Попутний вітер · Спокійно', intensityPct: 0 };
  }
  if (repelledToday) {
    return { mode: 'shielded', overdueCount, repelledToday: true, title: 'Щит Ковчега активний', intensityPct: 0 };
  }
  const isCorsairs = overdueCount >= 3;
  return {
    mode: 'active',
    overdueCount,
    repelledToday: false,
    isCorsairs,
    title: isCorsairs ? 'Корсари Ліні' : 'Шторм Інерції',
    intensityPct: Math.min(100, overdueCount * 25)
  };
}

export function computeGuardianState(island, tasks = []) {
  const prog = computeIslandProgress(island, tasks);
  const meta = ISLAND_GUARDIANS[island?.statKey] || ISLAND_GUARDIANS.discipline;
  const maxHp = Math.max(1, prog.total) * 100;
  const remainingTasks = Math.max(0, prog.total - prog.done);
  const hp = prog.total > 0 ? remainingTasks * 100 : maxHp;
  const hpPct = prog.total > 0 ? Math.round((hp / maxHp) * 100) : 100;

  let phase = 'fighting';
  if (island?.status === 'done') phase = 'done';
  else if (prog.total === 0) phase = 'dormant';
  else if (remainingTasks === 0) phase = 'defeated';
  else if (hpPct <= 34) phase = 'final';

  return {
    ...meta,
    maxHp,
    hp,
    hpPct,
    remainingTasks,
    totalTasks: prog.total,
    doneTasks: prog.done,
    phase
  };
}

function renderGuardianSigil(phase, color) {
  const inner = phase === 'defeated'
    ? `<circle cx="17" cy="17" r="12" fill="rgba(16,185,129,0.16)" stroke="#34d399" stroke-width="1.5"/>
       <path d="M11 17 L15 21 L23 13" fill="none" stroke="#34d399" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
    : phase === 'final'
      ? `<polygon points="17,3 29,12 24,29 10,29 5,12" fill="${color}" fill-opacity="0.22" stroke="#f59e0b" stroke-width="1.6"/>
         <path d="M17 8 L14 17 L20 17 L16 26" fill="none" stroke="#fde68a" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<path d="M17 4 L28 9 L26 21 C25 26 21 29 17 31 C13 29 9 26 8 21 L6 9 Z" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="1.5"/>
         <circle cx="17" cy="17" r="3.2" fill="${color}"/>`;
  return `<svg class="kov-boss-sigil" viewBox="0 0 34 34" aria-hidden="true">${inner}</svg>`;
}

export function renderStormBanner(storm) {
  if (!storm || storm.mode === 'calm') return '';
  if (storm.mode === 'shielded') {
    return `
      <section class="kov-storm-banner is-shielded">
        <div class="kov-storm-head">
          <div>
            <strong>Щит Ковчега тримає оборону</strong>
            <span class="kov-muted"> · Шторм відбито сьогодні без втрати прогресу</span>
          </div>
          <button type="button" class="btn btn-ghost kov-btn-sm" data-action="kov-open-overdue">Переглянути прострочені (${storm.overdueCount})</button>
        </div>
      </section>`;
  }

  return `
    <section class="kov-storm-banner is-active" role="status">
      <div class="kov-storm-head">
        <div>
          <strong class="kov-storm-title">${escapeHtml(storm.title)}</strong>
          <span class="kov-tele-chip is-warn tabular">${storm.overdueCount} простроч.</span>
        </div>
        <div class="kov-storm-actions">
          <button type="button" class="btn btn-primary kov-btn-sm" data-action="kov-repel-storm">Відбити атаку (5 хв)</button>
          <button type="button" class="btn btn-ghost kov-btn-sm" data-action="kov-open-overdue">Прострочені на дошці</button>
        </div>
      </div>
      <p class="kov-muted">Будівлі захищені — жодних штрафів. Один 5-хв спринт розсіює атаку й дає +30 XP Дисципліни, +4 Есенції та +2 Кристали.</p>
      <div class="kov-boss-track"><div class="kov-storm-fill" style="width:${storm.intensityPct}%"></div></div>
    </section>`;
}

export function renderGuardianPanel(island, tasks = []) {
  if (!island || island.status === 'done') return '';
  const g = computeGuardianState(island, tasks);
  const stColor = STAT_MAP[island.statKey]?.color || '#38bdf8';
  const cls = g.phase === 'final' ? ' is-final' : g.phase === 'defeated' ? ' is-defeated' : '';
  const subtitle = g.phase === 'final'
    ? 'Фінальний натиск!'
    : g.phase === 'defeated'
      ? 'Вартового подолано!'
      : g.title;

  const footHtml = g.phase === 'dormant'
    ? `<div class="kov-boss-foot kov-muted">Додайте задачі з тегом ${escapeHtml(island.tag)}, щоб завдавати ударів Вартовому</div>`
    : g.phase === 'defeated'
      ? `<div class="kov-boss-foot">
          <span class="kov-done-badge">Острів вільний для висадки</span>
          <button type="button" class="btn btn-primary kov-btn-sm" data-action="kov-complete-island" data-id="${escapeHtml(island.id)}">Забрати трофеї та посадити дерево</button>
        </div>`
      : `<div class="kov-boss-foot kov-muted tabular">Залишилось ${g.remainingTasks} ударів-задач · Трофей: +80 XP, +10 Дер., +8 Есенц., +5 Крист.</div>`;

  return `
    <div class="kov-boss-box${cls}" style="--st-color:${stColor}">
      <div class="kov-boss-head">
        <div class="kov-boss-id">
          ${renderGuardianSigil(g.phase, stColor)}
          <div>
            <strong>${escapeHtml(g.name)}</strong>
            <div class="kov-muted">${escapeHtml(subtitle)}</div>
          </div>
        </div>
        <span class="kov-boss-hp tabular">${g.hp} / ${g.maxHp} HP</span>
      </div>
      <div class="kov-boss-track"><div class="kov-boss-hp-fill" style="width:${g.hpPct}%;background:${g.phase === 'defeated' ? '#10b981' : stColor}"></div></div>
      ${footHtml}
    </div>`;
}
