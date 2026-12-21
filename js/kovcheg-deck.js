// Підвкладка «Палуба»: Інтерактивна карта Ковчега-Острова (Black Ark), інспектор сектору, Сад перемог та журнал XP
import { escapeHtml } from './utils.js';
import {
  KOVCHEG_STATS, STAT_MAP, MAX_BUILDING_LVL,
  getStatProgress, getBuildingXpBonusPct, getBuildingUpgradeCost,
  canAffordUpgrade, getCompanionMeta, computeIslandProgress
} from './kovcheg-store.js';

const ARK_SECTOR_POS = {
  discipline: { x: 50, y: 19, zone: 'Верховний шпиль' },
  intellect:  { x: 24, y: 28, zone: 'Західна вежа' },
  body:       { x: 20, y: 65, zone: 'Лівий бастіон' },
  finance:    { x: 35, y: 49, zone: 'Центральне горно' },
  craft:      { x: 65, y: 49, zone: 'Інженерна палуба' },
  home:       { x: 50, y: 81, zone: 'Носовий док' },
  social:     { x: 76, y: 28, zone: 'Кормова тераса' },
  energy:     { x: 80, y: 65, zone: 'Східний купол' }
};

function renderCompanionCrest(stageIndex, color) {
  const inner = stageIndex === 1
    ? `<circle cx="17" cy="17" r="6" fill="${color}" fill-opacity="0.28" stroke="${color}" stroke-width="1.6"/>
       <circle cx="17" cy="17" r="2.5" fill="${color}"/>`
    : stageIndex === 2
      ? `<polygon points="17,5 28,17 17,29 6,17" fill="${color}" fill-opacity="0.18" stroke="${color}" stroke-width="1.5"/>
         <circle cx="17" cy="17" r="3.2" fill="${color}"/>`
      : stageIndex === 3
        ? `<circle cx="17" cy="17" r="12" fill="none" stroke="${color}" stroke-opacity="0.55" stroke-width="1.2" stroke-dasharray="3 2"/>
           <polygon points="17,5 26,17 17,29 8,17" fill="${color}" fill-opacity="0.24" stroke="${color}" stroke-width="1.5"/>
           <circle cx="17" cy="17" r="3.5" fill="${color}"/>`
        : `<circle cx="17" cy="17" r="13.5" fill="none" stroke="${color}" stroke-opacity="0.6" stroke-width="1.2"/>
           <polygon points="17,3 20.8,13.2 31,17 20.8,20.8 17,31 13.2,20.8 3,17 13.2,13.2" fill="${color}" fill-opacity="0.26" stroke="${color}" stroke-width="1.3"/>
           <circle cx="17" cy="17" r="3.5" fill="#f8fafc"/>`;
  return `<svg class="kov-crest-svg" viewBox="0 0 34 34" aria-hidden="true">${inner}</svg>`;
}

function renderArkBlueprintSvg() {
  return `
    <svg class="kov-ark-blueprint" viewBox="0 0 900 500" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <radialGradient id="arkGlow" cx="50%" cy="48%" r="48%">
          <stop offset="0%" stop-color="#38d9c0" stop-opacity="0.14"/>
          <stop offset="55%" stop-color="#d4a853" stop-opacity="0.06"/>
          <stop offset="100%" stop-color="#080b11" stop-opacity="0"/>
        </radialGradient>
        <linearGradient id="arkHull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#1b2231"/>
          <stop offset="52%" stop-color="#121722"/>
          <stop offset="100%" stop-color="#0b0f17"/>
        </linearGradient>
      </defs>
      <rect width="900" height="500" fill="url(#arkGlow)"/>
      <g stroke="rgba(212,168,83,0.08)" stroke-width="1">
        <line x1="0" y1="125" x2="900" y2="125"/><line x1="0" y1="250" x2="900" y2="250"/><line x1="0" y1="375" x2="900" y2="375"/>
        <line x1="225" y1="0" x2="225" y2="500"/><line x1="450" y1="0" x2="450" y2="500"/><line x1="675" y1="0" x2="675" y2="500"/>
      </g>
      <circle cx="450" cy="245" r="215" fill="none" stroke="rgba(212,168,83,0.12)" stroke-dasharray="4 6"/>
      <circle cx="450" cy="245" r="145" fill="none" stroke="rgba(56,217,192,0.12)" stroke-dasharray="2 5"/>
      <!-- Black Ark multi-tier obsidian island-fortress silhouette -->
      <path d="M450 38 L565 76 L720 128 L805 225 L772 342 L645 414 L450 462 L255 414 L128 342 L95 225 L180 128 L335 76 Z"
            fill="url(#arkHull)" stroke="rgba(212,168,83,0.42)" stroke-width="1.8"/>
      <path d="M450 68 L548 100 L674 146 L746 226 L718 320 L612 380 L450 422 L288 380 L182 320 L154 226 L226 146 L352 100 Z"
            fill="rgba(16,22,34,0.72)" stroke="rgba(148,163,184,0.22)" stroke-width="1.2"/>
      <!-- Spire wings & docking causeways -->
      <path d="M450 68 L450 422 M154 226 L746 226 M226 146 L612 380 M674 146 L288 380"
            stroke="rgba(212,168,83,0.15)" stroke-width="1.1" stroke-dasharray="5 5"/>
      <!-- Central Citadel keep -->
      <polygon points="450,74 494,104 478,154 422,154 406,104" fill="rgba(212,168,83,0.1)" stroke="rgba(212,168,83,0.52)" stroke-width="1.4"/>
      <polygon points="450,358 510,384 450,432 390,384" fill="rgba(56,217,192,0.08)" stroke="rgba(56,217,192,0.4)" stroke-width="1.3"/>
      <!-- Flanking bastions -->
      <polygon points="180,140 245,120 262,174 196,192" fill="rgba(56,189,248,0.08)" stroke="rgba(56,189,248,0.34)" stroke-width="1.2"/>
      <polygon points="720,140 655,120 638,174 704,192" fill="rgba(244,63,94,0.08)" stroke="rgba(244,63,94,0.34)" stroke-width="1.2"/>
      <polygon points="148,295 218,275 234,335 164,348" fill="rgba(16,185,129,0.08)" stroke="rgba(16,185,129,0.34)" stroke-width="1.2"/>
      <polygon points="752,295 682,275 666,335 736,348" fill="rgba(52,211,153,0.08)" stroke="rgba(52,211,153,0.34)" stroke-width="1.2"/>
    </svg>`;
}

function renderVictoryTreeSvg(color, stageCount) {
  const crownR = stageCount >= 4 ? 11 : 9.5;
  return `
    <svg class="kov-tree-svg" viewBox="0 0 40 44" aria-hidden="true">
      <path d="M18 38 L19 22 L21 22 L22 38 Z" fill="#8a5c3d"/>
      <ellipse cx="20" cy="39" rx="11" ry="2.6" fill="rgba(16, 185, 129, 0.25)"/>
      <circle cx="20" cy="16" r="${crownR}" fill="${color}" fill-opacity="0.26" stroke="${color}" stroke-width="1.5"/>
      <circle cx="13" cy="20" r="6" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.2"/>
      <circle cx="27" cy="20" r="6" fill="${color}" fill-opacity="0.22" stroke="${color}" stroke-width="1.2"/>
      <circle cx="20" cy="14" r="2.2" fill="#f8fafc" fill-opacity="0.85"/>
    </svg>`;
}

function formatTreeDate(ts) {
  if (!ts) return '';
  const dt = new Date(ts);
  if (Number.isNaN(dt.getTime())) return '';
  return `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}.${dt.getFullYear()}`;
}

function renderCostPills(cost, res) {
  const items = [
    { label: 'Дер.', need: cost.wood, have: res.wood || 0 },
    { label: 'Есенц.', need: cost.essence, have: res.essence || 0 }
  ];
  if (cost.crystals > 0) {
    items.push({ label: 'Крист.', need: cost.crystals, have: res.crystals || 0 });
  }
  return items.map((it) => {
    const lack = it.have < it.need;
    return `<span class="kov-cost-pill tabular${lack ? ' is-lack' : ''}">${it.label} ${it.need}</span>`;
  }).join('');
}

function buildSectorModel(st, kov, res) {
  const raw = kov.stats?.[st.key] || { xp: 0, buildingLvl: 1 };
  const bLvl = Math.max(1, Math.min(MAX_BUILDING_LVL, Number(raw.buildingLvl) || 1));
  const prog = getStatProgress(raw.xp);
  const bonusPct = getBuildingXpBonusPct(bLvl);
  const meta = getCompanionMeta(prog.level, bLvl);
  const cost = getBuildingUpgradeCost(bLvl);
  const isMax = bLvl >= MAX_BUILDING_LVL;
  const affordable = !isMax && canAffordUpgrade(res, cost);
  const pos = ARK_SECTOR_POS[st.key] || { x: 50, y: 50, zone: 'Сектор палуби' };
  return { st, bLvl, prog, bonusPct, meta, cost, isMax, affordable, pos };
}

function renderBuildingCardBody(m, res, extraClass = '') {
  const { st, bLvl, prog, bonusPct, meta, cost, isMax, affordable, pos } = m;
  const pipsHtml = [1, 2, 3, 4].map((idx) => `<span class="kov-evo-pip${idx <= meta.stageIndex ? ' is-on' : ''}"></span>`).join('');
  const evoHint = meta.nextPower
    ? `Еволюція на силі ${meta.nextPower} (зараз ${meta.power})`
    : `Макс. форма · сила ${meta.power}`;

  const footerHtml = isMax
    ? `<div class="kov-upg-foot"><span class="kov-done-badge">Макс. рівень</span></div>`
    : `<div class="kov-upg-foot">
        <div class="kov-cost-row">${renderCostPills(cost, res)}</div>
        <button type="button" class="btn ${affordable ? 'btn-primary' : 'btn-secondary'} kov-btn-sm kov-upg-btn" data-action="kov-upgrade-building" data-stat="${st.key}" ${affordable ? '' : 'disabled'}>Покращити</button>
      </div>`;

  return `
    <div class="kov-bldg-card ${extraClass}" style="--st-color:${st.color}">
      <div class="kov-bldg-top">
        <div>
          <strong>${escapeHtml(st.building)}</strong>
          ${extraClass ? `<div class="kov-sector-zone">${escapeHtml(pos.zone)}</div>` : ''}
        </div>
        <div class="kov-bldg-badges">
          ${bonusPct > 0 ? `<span class="kov-bonus-pill tabular">+${bonusPct}% XP</span>` : ''}
          <span class="kov-lvl-badge tabular">Рів. ${bLvl}</span>
        </div>
      </div>
      <div class="kov-bldg-sub tabular">${escapeHtml(st.name)} · Рів. ${prog.level}</div>
      <div class="kov-prog-track"><div class="kov-prog-fill" style="width:${prog.pct}%;background:${st.color}"></div></div>
      <div class="kov-bldg-xp tabular">${prog.currentXp} / ${prog.nextXp} XP</div>
      <div class="kov-companion-box">
        ${renderCompanionCrest(meta.stageIndex, st.color)}
        <div class="kov-companion-info">
          <div class="kov-companion-row">
            <strong>${escapeHtml(st.companion)}</strong>
            <span class="kov-evo-pips" aria-label="Стадія ${meta.stageIndex} з 4">${pipsHtml}</span>
          </div>
          <div class="kov-muted">${escapeHtml(meta.stageName)}</div>
          <div class="kov-evo-hint tabular">${evoHint}</div>
        </div>
      </div>
      ${footerHtml}
    </div>`;
}

export function renderDeckTab(kov, tasks = [], ui = {}) {
  const res = kov.resources || { wood: 0, essence: 0, crystals: 0 };
  const islands = kov.islands || [];
  const doneIslands = islands.filter((i) => i.status === 'done');
  const readyIslands = islands.filter((isl) => {
    if (isl.status !== 'active') return false;
    const p = computeIslandProgress(isl, tasks);
    return p.total > 0 && p.pct === 100;
  });

  const deckMode = ui.deckMode === 'grid' ? 'grid' : 'map';
  const models = KOVCHEG_STATS.map((st) => buildSectorModel(st, kov, res));
  const selectedKey = STAT_MAP[ui.selectedStat] ? ui.selectedStat : 'discipline';
  const selectedModel = models.find((m) => m.st.key === selectedKey) || models[0];

  const totalBuildingLvls = models.reduce((acc, m) => acc + m.bLvl, 0);
  const evolvedCount = models.filter((m) => m.meta.stageIndex >= 2).length;
  const readyUpgrades = models.filter((m) => m.affordable).length;

  const deckBodyHtml = deckMode === 'grid'
    ? `<div class="kov-bldg-grid">${models.map((m) => renderBuildingCardBody(m, res)).join('')}</div>`
    : `<div class="kov-deck-stage">
        <div class="kov-ark-map" role="region" aria-label="3D-карта палуби Ковчега-Острова">
          <div class="kov-ark-hud-tl tabular">Платформа Ковчега · 3D-мапа (8 секторів)</div>
          ${readyUpgrades > 0 ? `<div class="kov-ark-hud-tr tabular">Доступно апгрейдів: ${readyUpgrades}</div>` : ''}
          <div class="kov-ark-plane">
            ${renderArkBlueprintSvg()}
            ${models.map((m) => {
              const cls = [
                'kov-ark-pin',
                m.st.key === selectedModel.st.key ? 'is-selected' : '',
                m.affordable ? 'is-ready' : ''
              ].filter(Boolean).join(' ');
              return `
                <button type="button" class="${cls}" style="left:${m.pos.x}%;top:${m.pos.y}%;--st-color:${m.st.color}"
                        data-action="kov-select-stat" data-stat="${m.st.key}" aria-pressed="${m.st.key === selectedModel.st.key}">
                  <span class="kov-pin-beacon"></span>
                  <span class="kov-pin-name">${escapeHtml(m.st.building)}</span>
                  <span class="kov-pin-lvl tabular">Р.${m.bLvl}</span>
                </button>`;
            }).join('')}
          </div>
        </div>
        <aside class="kov-sector-inspector">
          ${renderBuildingCardBody(selectedModel, res, 'is-inspector')}
          <div class="kov-sector-strip" aria-label="Швидкий вибір сектору">
            ${models.map((m) => `
              <button type="button" class="kov-sector-chip${m.st.key === selectedModel.st.key ? ' is-active' : ''}${m.affordable ? ' is-ready' : ''}"
                      style="--st-color:${m.st.color}" data-action="kov-select-stat" data-stat="${m.st.key}">
                <span class="kov-dot" style="background:${m.st.color}"></span>
                <span>${escapeHtml(m.st.short)}</span>
              </button>`).join('')}
          </div>
        </aside>
      </div>`;

  const readyHtml = readyIslands.map((isl) => `
    <div class="kov-tree-ready">
      <div>
        <strong>Острів «${escapeHtml(isl.name)}» готовий до висадки</strong>
        <div class="kov-muted">Усі задачі з тегом ${escapeHtml(isl.tag)} виконано на 100%</div>
      </div>
      <button type="button" class="btn btn-primary kov-btn-sm" data-action="kov-complete-island" data-id="${escapeHtml(isl.id)}">Посадити дерево</button>
    </div>`).join('');

  const treesHtml = doneIslands.length
    ? `<div class="kov-garden-grid">${doneIslands.map((isl) => {
        const stInfo = STAT_MAP[isl.statKey] || STAT_MAP.discipline;
        const doneDate = formatTreeDate(isl.completedAt);
        return `
          <div class="kov-tree-card" style="--st-color:${stInfo.color}">
            ${renderVictoryTreeSvg(stInfo.color, (isl.stages || []).length)}
            <div>
              <strong>${escapeHtml(isl.name)}</strong>
              <div class="kov-muted">${escapeHtml(stInfo.name)} · ${escapeHtml(isl.tag)}${doneDate ? ` · ${doneDate}` : ''}</div>
            </div>
          </div>`;
      }).join('')}</div>`
    : '<p class="kov-muted">Завершуйте Острови-Цілі на Містку — кожна велика перемога садить дерево в Саду перемог.</p>';

  const logHtml = (kov.log || []).length
    ? `<div class="kov-log-list">${kov.log.slice(0, 8).map((item) => `
        <div class="kov-log-row">
          <span class="kov-log-label">${escapeHtml(item.label)}</span>
          <span class="kov-log-xp tabular">${item.xp > 0 ? `+${item.xp} XP · ` : 'Апгрейд · '}${item.stats.map((k) => escapeHtml(STAT_MAP[k]?.short || k)).join(' + ')}</span>
        </div>`).join('')}</div>`
    : '<p class="kov-muted">Закрийте задачу, завершіть Фокус-таймер або відмітьте звичку — досвід і ресурси нарахуються автоматично.</p>';

  return `
    <section class="kov-card">
      <div class="kov-card-head">
        <div>
          <h3 class="kov-card-title">Палуба Ковчега-Острова</h3>
          <div class="kov-card-sub">Оберіть сектор на платформі для апгрейду (+5% XP до сфери) та еволюції супутника</div>
        </div>
        <div class="kov-deck-summary tabular">
          <span class="kov-tele-chip">Рівнів: <strong>${totalBuildingLvls}</strong></span>
          <span class="kov-tele-chip">Еволюцій: <strong>${evolvedCount}/8</strong></span>
          <div class="kov-mode-toggle" role="group" aria-label="Режим палуби">
            <button type="button" class="kov-mode-btn${deckMode === 'map' ? ' is-active' : ''}" data-action="kov-deck-mode" data-mode="map">Карта</button>
            <button type="button" class="kov-mode-btn${deckMode === 'grid' ? ' is-active' : ''}" data-action="kov-deck-mode" data-mode="grid">Сітка</button>
          </div>
        </div>
      </div>
      ${deckBodyHtml}
    </section>
    <section class="kov-bento">
      <article class="kov-card">
        <h3 class="kov-card-title">Сад перемог (${doneIslands.length})</h3>
        ${readyHtml}
        ${treesHtml}
      </article>
      <article class="kov-card">
        <h3 class="kov-card-title">Бортовий журнал XP</h3>
        ${logHtml}
      </article>
    </section>`;
}
