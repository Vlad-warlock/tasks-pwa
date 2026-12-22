// Підвкладка «Палуба»: Інтерактивна карта Ковчега-Острова (Black Ark), інспектор сектору, Сад перемог та журнал XP
import { escapeHtml } from './utils.js';
import { getArkAtmosphere } from './ark-scene.js';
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

function renderCompanionPortrait(st) {
  return `<img class="kov-companion-img" src="./assets/kovcheg/companions/${st.key}.webp" alt="${escapeHtml(st.companion)}" width="48" height="48" loading="lazy" decoding="async">`;
}

function renderArkDeckVisual() {
  return `
    <img class="kov-ark-art" src="./assets/kovcheg/ark-deck-map.webp" alt="Палуба Ковчега-Острова" width="1344" height="756" decoding="async">
    <div class="kov-ark-clouds" aria-hidden="true"></div>
    <div class="kov-ark-fx" aria-hidden="true">
      <span class="kov-ark-halo" style="left:50%;top:22%;--hx:#d4a853"></span>
      <span class="kov-ark-halo" style="left:23%;top:28%;--hx:#38bdf8;animation-delay:-1.4s"></span>
      <span class="kov-ark-halo" style="left:36%;top:50%;--hx:#f59e0b;animation-delay:-2.6s"></span>
      <span class="kov-ark-halo" style="left:79%;top:64%;--hx:#34d399;animation-delay:-0.8s"></span>
      <span class="kov-ark-spark" style="left:35%;top:52%;--sx:#fbbf24;--sd:5.6s;animation-delay:-0.5s"></span>
      <span class="kov-ark-spark" style="left:38%;top:48%;--sx:#f97316;--sd:6.8s;animation-delay:-2.9s"></span>
      <span class="kov-ark-spark" style="left:50%;top:25%;--sx:#fde68a;--sd:7.4s;animation-delay:-1.8s"></span>
      <span class="kov-ark-spark" style="left:76%;top:31%;--sx:#fb923c;--sd:6.2s;animation-delay:-3.4s"></span>
      <span class="kov-ark-spark" style="left:80%;top:66%;--sx:#6ee7b7;--sd:7.1s;animation-delay:-1.1s"></span>
      <span class="kov-ark-spark" style="left:24%;top:30%;--sx:#7dd3fc;--sd:6.5s;animation-delay:-4.1s"></span>
    </div>`;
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
      <div class="kov-bldg-head-wrap">
        <div class="kov-bldg-art">
          <img src="./assets/kovcheg/buildings/${st.key}.webp" alt="${escapeHtml(st.building)}" width="128" height="128" loading="lazy" decoding="async">
        </div>
        <div class="kov-bldg-head-meta">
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
        </div>
      </div>
      <div class="kov-companion-box">
        ${renderCompanionPortrait(st)}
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

export function renderWorldHudTab(kov, ark, storm, ui = {}) {
  const res = kov.resources || { wood: 0, essence: 0, crystals: 0 };
  const selectedKey = STAT_MAP[ui.selectedStat] ? ui.selectedStat : 'discipline';
  const model = buildSectorModel(STAT_MAP[selectedKey] || KOVCHEG_STATS[0], kov, res);
  const sprintAct = storm.mode === 'active' ? 'kov-repel-storm' : 'kov-sprint-5';
  const sprintLbl = storm.mode === 'active' ? 'Відбити атаку (5 хв)' : 'Повний вперед (5 хв)';
  const collapsed = ui.hudCollapsed === undefined ? (window.innerWidth <= 720) : Boolean(ui.hudCollapsed);

  return `
    <div class="kov-world-hud">
      <div id="ark3dPinsHost" class="ark3d-pins-host" aria-label="Сектори 3D-Ковчега"></div>

      <div class="kov-world-side">
        ${collapsed
          ? `<button type="button" class="kov-hud-chip" data-action="kov-toggle-hud-panel">Інспектор · ${escapeHtml(model.st.building)}</button>`
          : `<aside class="kov-hud-panel">
               <div class="kov-hud-panel-head">
                 <span class="kov-hud-kicker tabular">Сектор Ковчега · Рів. ${model.bLvl}</span>
                 <button type="button" class="kov-cam-btn" data-action="kov-toggle-hud-panel" title="Сховати панель">×</button>
               </div>
               ${renderBuildingCardBody(model, res, 'is-inspector')}
             </aside>`}
      </div>

      <div class="kov-hud-bottom">
        <div class="kov-hud-bar">
          <div class="kov-cam-group" aria-label="Керування 3D-камерою">
            <button type="button" class="kov-cam-btn" data-action="kov-world-cam" data-cam="out" title="Віддалити">−</button>
            <button type="button" class="kov-cam-btn" data-action="kov-world-cam" data-cam="in" title="Наблизити">+</button>
            <button type="button" class="kov-cam-btn" data-action="kov-world-cam" data-cam="spin" title="Автообертання">360°</button>
            <button type="button" class="kov-cam-btn" data-action="kov-world-cam" data-cam="reset" title="Скинути камеру">Скинути</button>
            <button type="button" class="kov-cam-btn" data-action="kov-world-atmo" title="Атмосфера та час доби">Світ: ${escapeHtml(getArkAtmosphere().label)}</button>
          </div>
          <span class="kov-hud-hint">Тягни 360° · Колесо — зум · Клік по будівлі</span>
        </div>

        <nav class="kov-hub-nav kov-hud-nav" aria-label="Швидкі переходи з 3D-Ковчега">
          <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="board">Дошка</button>
          <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="day">День</button>
          <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="planning">Планування</button>
          <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="rules">Правила</button>
          <button type="button" class="kov-hub-pill" data-action="kov-jump-view" data-view="calendar">Календар</button>
          <button type="button" class="kov-hub-pill is-accent" data-action="${sprintAct}">${sprintLbl}</button>
        </nav>
      </div>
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

  const deckMode = ['map', '3d', 'grid'].includes(ui.deckMode) ? ui.deckMode : 'map';
  const models = KOVCHEG_STATS.map((st) => buildSectorModel(st, kov, res));
  const selectedKey = STAT_MAP[ui.selectedStat] ? ui.selectedStat : 'discipline';
  const selectedModel = models.find((m) => m.st.key === selectedKey) || models[0];

  const totalBuildingLvls = models.reduce((acc, m) => acc + m.bLvl, 0);
  const evolvedCount = models.filter((m) => m.meta.stageIndex >= 2).length;
  const readyUpgrades = models.filter((m) => m.affordable).length;

  const camControlsHtml = `
    <div class="kov-cam-controls" aria-label="Керування 3D-камерою">
      <button type="button" class="kov-cam-btn" data-action="kov-subtab" data-sub="bridge" title="Повернутись на Місток (Небо)">Небо</button>
      <button type="button" class="kov-cam-btn" data-cam="out" title="Віддалити" aria-label="Віддалити">−</button>
      <button type="button" class="kov-cam-btn" data-cam="in" title="Наблизити" aria-label="Наблизити">+</button>
      <button type="button" class="kov-cam-btn" data-cam="reset" title="Скинути камеру">Скинути</button>
    </div>`;

  const mapCanvasBodyHtml = deckMode === '3d'
    ? `<canvas id="kovShip3dCanvas" class="kov-ship3d-canvas" aria-label="3D-модель Ковчега 360°"></canvas>`
    : `<div class="kov-ark-plane">
         ${renderArkDeckVisual()}
         <canvas id="kovDeckFxCanvas" class="kov-deck-fx-canvas" aria-hidden="true"></canvas>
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
       </div>`;

  const hudTitle = deckMode === '3d'
    ? '3D-Ковчег 360° · тягни для обертання, клік по вежі'
    : 'Палуба Ковчега · тягни для огляду, колесо для зуму';

  const deckBodyHtml = deckMode === 'grid'
    ? `<div class="kov-bldg-grid">${models.map((m) => renderBuildingCardBody(m, res)).join('')}</div>`
    : `<div class="kov-deck-stage">
        <div class="kov-ark-map" data-deck-mode="${deckMode}" role="region" aria-label="3D-карта палуби Ковчега">
          <div class="kov-ark-hud-tl tabular">${hudTitle}</div>
          ${readyUpgrades > 0 ? `<div class="kov-ark-hud-tr tabular">Доступно апгрейдів: ${readyUpgrades}</div>` : ''}
          ${mapCanvasBodyHtml}
          ${camControlsHtml}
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
            <button type="button" class="kov-mode-btn${deckMode === '3d' ? ' is-active' : ''}" data-action="kov-deck-mode" data-mode="3d">3D 360°</button>
            <button type="button" class="kov-mode-btn${deckMode === 'grid' ? ' is-active' : ''}" data-action="kov-deck-mode" data-mode="grid">Сітка</button>
          </div>
        </div>
      </div>
      ${deckBodyHtml}
    </section>
    <section class="kov-bento">
      <article class="kov-card">
        <div class="kov-garden-banner">
          <img src="./assets/kovcheg/garden-banner.webp" alt="Сад перемог на кормі Ковчега" loading="lazy" decoding="async">
          <div class="kov-garden-banner-cap">
            <h3 class="kov-card-title">Сад перемог (${doneIslands.length})</h3>
          </div>
        </div>
        ${readyHtml}
        ${treesHtml}
      </article>
      <article class="kov-card">
        <h3 class="kov-card-title">Бортовий журнал XP</h3>
        ${logHtml}
      </article>
    </section>`;
}
