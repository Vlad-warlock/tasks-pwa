// Вкладка «Оранжерея»: 3 хижі рослини по сферах (Крипта, Навчання, Життя),
// калібри корму (Водичка / Жук / Гоблін / Орк) та прив'язка до 8 шкал Октагона.
import { escapeHtml } from './utils.js';
import { STAT_MAP, getStatProgress } from './kovcheg-store.js';
import { renderStormBanner } from './kovcheg-raids.js';
import { playGreenhouseFeedFx } from './greenhouse-fx.js';

export const GREENHOUSE_PLANTS = [
  {
    id: 'crypto',
    sphere: 'Крипта',
    name: 'Золотозубий Пожирач',
    subtitle: 'Фінанси і Крипта · Майстерність',
    statKeys: ['finance', 'craft'],
    accent: '#f59e0b',
    glow: 'rgba(245, 158, 11, 0.24)',
    idleQuotes: [
      'Клацає золотими зубами на профіт',
      'Чекає свіжого гобліна з біржі',
      'Нектар блищить — час закрити задачу'
    ]
  },
  {
    id: 'study',
    sphere: 'Навчання',
    name: 'Арканний Розумоїд',
    subtitle: 'Інтелект · Дисципліна',
    statKeys: ['intellect', 'discipline'],
    accent: '#38bdf8',
    glow: 'rgba(56, 189, 248, 0.24)',
    idleQuotes: [
      'Руни мерехтять — хочеться знань',
      '5 хвилин фокусу = смачна роса',
      'Поглинає прокрастинацію без залишку'
    ]
  },
  {
    id: 'life',
    sphere: 'Життя',
    name: 'Лісовий Хижак',
    subtitle: 'Тіло · Побут · Стосунки · Енергія',
    statKeys: ['body', 'home', 'social', 'energy'],
    accent: '#10b981',
    glow: 'rgba(16, 185, 129, 0.24)',
    idleQuotes: [
      'Мох свіжий, паща готова до справ',
      'Полий звичкою або 5-хв кроком',
      'Здоров’я та порядок годують коріння'
    ]
  }
];

export const PLANT_STAGES = [
  { stage: 1, minXp: 0, title: 'Паросток', prey: 'Водичка і перші кроки' },
  { stage: 2, minXp: 100, title: 'Зубастий бутон', prey: 'Жуки-переростки' },
  { stage: 3, minXp: 300, title: 'Дорослий хижак', prey: 'Гобліни прокрастинації' },
  { stage: 4, minXp: 700, title: 'Альфа-Монстр', prey: 'Броньовані орки' }
];

export const FEED_CALIBERS = [
  { id: 'water', icon: '💧', name: 'Водичка', minXp: 0, maxXp: 19, hint: 'Звичка або 5-хв старт (+10–15 XP)' },
  { id: 'beetle', icon: '🪲', name: 'Жук-переросток', minXp: 20, maxXp: 30, hint: 'Звичайна задача або щоденник (+20–30 XP)' },
  { id: 'goblin', icon: '👺', name: 'Гоблін', minXp: 31, maxXp: 49, hint: 'Високий пріоритет або 25+ хв фокус (+35–45 XP)' },
  { id: 'orc', icon: '👹', name: 'Орк', minXp: 50, maxXp: 9999, hint: 'Велика ціль, Острів або серія (+50+ XP)' }
];

export function getCaliberForXp(xp) {
  const val = Math.max(0, Number(xp) || 0);
  return FEED_CALIBERS.find((c) => val >= c.minXp && val <= c.maxXp) || FEED_CALIBERS[0];
}

export function getPlantForStats(stats = []) {
  const list = Array.isArray(stats) ? stats : [];
  for (const key of list) {
    const found = GREENHOUSE_PLANTS.find((p) => p.statKeys.includes(key));
    if (found) return found;
  }
  return GREENHOUSE_PLANTS[2];
}

export function getPlantProgress(kov, plant) {
  const totalXp = plant.statKeys.reduce((sum, key) => sum + (kov?.stats?.[key]?.xp || 0), 0);
  let stageInfo = PLANT_STAGES[0];
  let nextStage = PLANT_STAGES[1];
  for (let i = 0; i < PLANT_STAGES.length; i++) {
    if (totalXp >= PLANT_STAGES[i].minXp) {
      stageInfo = PLANT_STAGES[i];
      nextStage = PLANT_STAGES[i + 1] || null;
    }
  }
  const stageBase = stageInfo.minXp;
  const stageCap = nextStage ? nextStage.minXp : stageBase + 300;
  const pct = nextStage
    ? Math.max(0, Math.min(100, Math.round(((totalXp - stageBase) / (stageCap - stageBase)) * 100)))
    : 100;
  const toNext = nextStage ? Math.max(0, nextStage.minXp - totalXp) : 0;

  // Перевірка останньої годівлі цієї рослини за логом
  const lastFeed = (kov?.log || []).find((entry) =>
    Array.isArray(entry.stats) && entry.stats.some((k) => plant.statKeys.includes(k))
  ) || null;
  const hoursSince = lastFeed ? (Date.now() - Number(lastFeed.at || 0)) / 3600000 : 999;
  const mood = totalXp === 0
    ? { key: 'hungry', label: 'Чекає першого поливу' }
    : hoursSince <= 18
      ? { key: 'fed', label: 'Ситий і задоволений' }
      : hoursSince <= 48
        ? { key: 'alert', label: 'Зголоднів · час підгодувати' }
        : { key: 'hungry', label: 'Голодний · полити за 5 хв' };

  return { totalXp, stageInfo, nextStage, pct, toNext, lastFeed, mood };
}

function formatAgo(ts) {
  if (!ts) return '';
  const mins = Math.max(0, Math.round((Date.now() - ts) / 60000));
  if (mins < 1) return 'щойно';
  if (mins < 60) return `${mins} хв тому`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} год тому`;
  return `${Math.round(hrs / 24)} дн тому`;
}

function renderPlantCard(plant, kov, ui, idx) {
  const prog = getPlantProgress(kov, plant);
  const previewMap = ui?.ghPreviewStage || {};
  const previewStage = Number(previewMap[plant.id]) || prog.stageInfo.stage;
  const shownStage = Math.max(1, Math.min(prog.stageInfo.stage, previewStage));
  const imgSrc = `./assets/greenhouse/${plant.id}-${shownStage}.webp`;

  const chompUntil = Number(ui?.ghChomp?.[plant.id] || 0);
  const isChomping = chompUntil > Date.now();
  const isWatering = ui?.ghChompKind?.[plant.id] === 'water' && isChomping;
  const chompText = ui?.ghChompText?.[plant.id] || '';

  const statPills = plant.statKeys.map((key) => {
    const st = STAT_MAP[key];
    const sp = getStatProgress(kov?.stats?.[key]?.xp || 0);
    return `<span class="gh-stat-chip" style="--st-c:${st.color}">${escapeHtml(st.short)} <strong>Р${sp.level}</strong></span>`;
  }).join('');

  const stageDots = PLANT_STAGES.map((st) => {
    const unlocked = prog.stageInfo.stage >= st.stage;
    const active = shownStage === st.stage;
    const title = unlocked
      ? `Стадія ${st.stage}: ${st.title} (${st.prey})`
      : `Відкриється на ${st.minXp} XP (${st.title})`;
    return `<button type="button" class="gh-stage-dot${active ? ' is-active' : ''}${unlocked ? '' : ' is-locked'}"
      data-action="gh-preview-stage" data-plant="${plant.id}" data-stage="${st.stage}"
      ${unlocked ? '' : 'disabled'} title="${escapeHtml(title)}">${st.stage}</button>`;
  }).join('');

  const lastFeedHtml = prog.lastFeed
    ? (() => {
        const cal = getCaliberForXp(prog.lastFeed.xp);
        return `<div class="gh-last-feed" title="${escapeHtml(prog.lastFeed.label)}">
          <span>${cal.icon} ${escapeHtml(prog.lastFeed.label)}</span>
          <span class="gh-ago tabular">${formatAgo(prog.lastFeed.at)}</span>
        </div>`;
      })()
    : `<div class="gh-last-feed is-empty">${escapeHtml(plant.idleQuotes[idx % plant.idleQuotes.length])}</div>`;

  return `
    <article class="gh-plant-card is-${prog.mood.key}" style="--gh-accent:${plant.accent};--gh-glow:${plant.glow};--gh-delay:${(idx * 0.65).toFixed(2)}s">
      <div class="gh-card-top">
        <div>
          <span class="gh-sphere-badge">${escapeHtml(plant.sphere)}</span>
          <h3 class="gh-plant-name">${escapeHtml(plant.name)}</h3>
        </div>
        <span class="gh-mood-pill is-${prog.mood.key}">${escapeHtml(prog.mood.label)}</span>
      </div>

      <button type="button" class="gh-stage-viewport${isChomping ? ' is-chomping' : ''}${isWatering ? ' is-watering' : ''}"
        data-action="gh-poke" data-plant="${plant.id}"${plant.id === 'life' && shownStage === 1 ? ' data-has-3d="1"' : ''} title="Натисни, щоб погладити або перевірити апетит">
        ${plant.id === 'life' && shownStage === 1 ? '<div class="gh-3d-host" aria-hidden="true"></div><span class="gh-3d-badge">3D Rig</span>' : ''}
        <canvas class="gh-fx-canvas" aria-hidden="true"></canvas>
        <div class="gh-pedestal-glow" aria-hidden="true"></div>
        <div class="gh-plant-rig">
          <img class="gh-plant-img" src="${imgSrc}" alt="${escapeHtml(plant.name)} — ${escapeHtml(prog.stageInfo.title)}" width="320" height="320" decoding="async">
        </div>
        ${isChomping && chompText ? `<span class="gh-pop-badge">${escapeHtml(chompText)}</span>` : ''}
      </button>

      <div class="gh-stage-bar">
        <div class="gh-stage-meta tabular">
          <strong>Стадія ${prog.stageInfo.stage}/4 · ${escapeHtml(prog.stageInfo.title)}</strong>
          <span>${prog.nextStage ? `Ще ${prog.toNext} XP до «${escapeHtml(prog.nextStage.title)}»` : 'Максимальна еволюція'}</span>
        </div>
        <div class="gh-stage-dots" aria-label="Стадії росту">${stageDots}</div>
      </div>

      <div class="gh-xp-track">
        <div class="gh-xp-fill" style="width:${prog.pct}%"></div>
      </div>

      <div class="gh-stats-row tabular">
        <div class="gh-stat-chips">${statPills}</div>
        <span class="gh-total-xp">${prog.totalXp} XP</span>
      </div>

      ${lastFeedHtml}

      <div class="gh-card-actions">
        <button type="button" class="btn btn-primary gh-btn" data-action="gh-water-5" data-plant="${plant.id}">💧 Полити (5 хв)</button>
        <button type="button" class="btn btn-secondary gh-btn" data-action="gh-open-sphere" data-sphere="${escapeHtml(plant.sphere)}">Справи сфери</button>
      </div>
    </article>`;
}

export function renderGreenhouseTab(state, kov, ark, storm) {
  const ui = state.kovchegUi || {};
  const cardsHtml = GREENHOUSE_PLANTS.map((p, idx) => renderPlantCard(p, kov, ui, idx)).join('');

  const caliberLegendHtml = FEED_CALIBERS.map((c) => `
    <button type="button" class="gh-caliber-item" data-action="gh-test-feed" data-caliber="${c.id}" title="Натисни, щоб кинути ${escapeHtml(c.name)} у красавців">
      <span class="gh-caliber-ico" aria-hidden="true">${c.icon}</span>
      <div class="gh-caliber-txt">
        <strong>${escapeHtml(c.name)}</strong>
        <span>${escapeHtml(c.hint)}</span>
      </div>
    </button>`).join('');

  const recentFeed = (kov?.log || []).slice(0, 8);
  const feedHtml = recentFeed.length
    ? recentFeed.map((entry) => {
        const cal = getCaliberForXp(entry.xp);
        const plant = getPlantForStats(entry.stats);
        return `
          <div class="gh-feed-row">
            <span class="gh-feed-ico" title="${escapeHtml(cal.name)}">${cal.icon}</span>
            <div class="gh-feed-main">
              <strong>${escapeHtml(entry.label)}</strong>
              <span style="color:${plant.accent}">${escapeHtml(plant.name)} · ${escapeHtml(cal.name)}</span>
            </div>
            <div class="gh-feed-right tabular">
              <span class="gh-feed-xp">+${entry.xp} XP</span>
              <span class="gh-ago">${formatAgo(entry.at)}</span>
            </div>
          </div>`;
      }).join('')
    : '<p class="gh-empty-log">Оранжерея ще чекає на першу здобич — полий будь-яку рослину 5-хвилинним стартом або закрий задачу на Дошці.</p>';

  return `
    <section class="gh-wrap">
      ${renderStormBanner(storm)}

      <div class="gh-hero-strip">
        <div class="gh-hero-info">
          <h2 class="gh-hero-title">Оранжерея хижаків · Рівень ${ark.level}</h2>
          <p class="gh-hero-sub">Закривай задачі, звички та фокус-таймери — годуй красавців справами різного калібру й качай Октагон.</p>
        </div>
        <div class="gh-hero-metrics tabular">
          <div class="gh-metric-pill"><span>Всього XP</span><strong>${ark.totalXp}</strong></div>
          <div class="gh-metric-pill"><span>5-хв стартів</span><strong>${kov.sprintsDone || 0}</strong></div>
          <div class="gh-metric-pill"><span>Відбито штормів</span><strong>${kov.raidsRepelled || 0}</strong></div>
        </div>
      </div>

      <div class="gh-shelf-grid">
        ${cardsHtml}
      </div>

      <div class="gh-bottom-grid">
        <article class="gh-panel">
          <h3 class="gh-panel-title">Раціон Оранжереї (натисни для тесту)</h3>
          <div class="gh-caliber-grid">${caliberLegendHtml}</div>
        </article>

        <article class="gh-panel">
          <h3 class="gh-panel-title">Останні годівлі</h3>
          <div class="gh-feed-list">${feedHtml}</div>
        </article>
      </div>
    </section>`;
}

const POKE_LINES = [
  'Хрум! Дай ще задачу!',
  'Клац-клац! Гобліна сюди!',
  'Мурр… тобто ГАВ! Полий мене!',
  'Апетит росте!'
];

export function triggerPlantChomp(state, plantId, { kind = 'chomp', caliber = '', text = '' } = {}) {
  const id = GREENHOUSE_PLANTS.some((p) => p.id === plantId) ? plantId : 'life';
  const cal = caliber || (kind === 'water' ? 'water' : 'goblin');
  if (state.activeView === 'kovcheg') {
    playGreenhouseFeedFx(id, { caliber: cal, text });
  }
}

export function handleGreenhouseAction(act, actEl, { state, render, startFocusTimer, showToast, audioFx }) {
  if (act === 'gh-poke') {
    const id = actEl.dataset.plant || 'life';
    const line = POKE_LINES[Math.floor(Math.random() * POKE_LINES.length)];
    playGreenhouseFeedFx(id, { caliber: 'beetle', text: line });
    return true;
  }
  if (act === 'gh-preview-stage') {
    const id = actEl.dataset.plant || 'life';
    const stage = Math.max(1, Math.min(4, Number(actEl.dataset.stage) || 1));
    if (!state.kovchegUi.ghPreviewStage) state.kovchegUi.ghPreviewStage = {};
    state.kovchegUi.ghPreviewStage[id] = stage;
    audioFx?.playClick?.();
    render();
    return true;
  }
  if (act === 'gh-water-5') {
    const id = actEl.dataset.plant || 'life';
    const plant = GREENHOUSE_PLANTS.find((p) => p.id === id) || GREENHOUSE_PLANTS[2];
    const timerLabel = plant.id === 'crypto'
      ? 'Полив Крипта: 5-хв старт #крипта'
      : plant.id === 'study'
        ? 'Полив Навчання: 5-хв старт #навчання'
        : 'Полив Життя: 5-хв старт #тіло';
    startFocusTimer(5, timerLabel);
    playGreenhouseFeedFx(id, { caliber: 'water', text: '💧 Полив · 5 хв' });
    showToast(`Запущено 5-хв полив для «${plant.name}»`, 'success');
    return true;
  }
  if (act === 'gh-test-feed') {
    const calId = actEl.dataset.caliber || 'goblin';
    const cal = FEED_CALIBERS.find((c) => c.id === calId) || FEED_CALIBERS[2];
    GREENHOUSE_PLANTS.forEach((p, idx) => {
      setTimeout(() => {
        playGreenhouseFeedFx(p.id, { caliber: cal.id, text: `${cal.icon} Тест: ${cal.name}!`, silent: idx > 0 });
      }, idx * 110);
    });
    return true;
  }
  if (act === 'gh-open-sphere') {
    const sphere = actEl.dataset.sphere || 'Усі';
    state.activeSphere = sphere;
    state.activeView = 'board';
    audioFx?.playClick?.();
    render();
    return true;
  }
  return false;
}
