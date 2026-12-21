// Підвкладка «Палуба»: 8 будівель з апгрейдами, еволюція істот-компаньйонів, Сад перемог та журнал XP
import { escapeHtml } from './utils.js';
import {
  KOVCHEG_STATS, STAT_MAP, MAX_BUILDING_LVL,
  getStatProgress, getBuildingXpBonusPct, getBuildingUpgradeCost,
  canAffordUpgrade, getCompanionMeta, computeIslandProgress
} from './kovcheg-store.js';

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
    { key: 'wood', label: 'Дер.', need: cost.wood, have: res.wood || 0 },
    { key: 'essence', label: 'Есенц.', need: cost.essence, have: res.essence || 0 }
  ];
  if (cost.crystals > 0) {
    items.push({ key: 'crystals', label: 'Крист.', need: cost.crystals, have: res.crystals || 0 });
  }
  return items.map((it) => {
    const lack = it.have < it.need;
    return `<span class="kov-cost-pill tabular${lack ? ' is-lack' : ''}">${it.label} ${it.need}</span>`;
  }).join('');
}

export function renderDeckTab(kov, tasks = []) {
  const res = kov.resources || { wood: 0, essence: 0, crystals: 0 };
  const islands = kov.islands || [];
  const doneIslands = islands.filter((i) => i.status === 'done');
  const readyIslands = islands.filter((isl) => {
    if (isl.status !== 'active') return false;
    const p = computeIslandProgress(isl, tasks);
    return p.total > 0 && p.pct === 100;
  });

  let totalBuildingLvls = 0;
  let evolvedCount = 0;

  const buildingsHtml = KOVCHEG_STATS.map((st) => {
    const raw = kov.stats?.[st.key] || { xp: 0, buildingLvl: 1 };
    const bLvl = Math.max(1, Math.min(MAX_BUILDING_LVL, Number(raw.buildingLvl) || 1));
    const prog = getStatProgress(raw.xp);
    const bonusPct = getBuildingXpBonusPct(bLvl);
    const meta = getCompanionMeta(prog.level, bLvl);
    const cost = getBuildingUpgradeCost(bLvl);
    const isMax = bLvl >= MAX_BUILDING_LVL;
    const affordable = !isMax && canAffordUpgrade(res, cost);

    totalBuildingLvls += bLvl;
    if (meta.stageIndex >= 2) evolvedCount++;

    const pipsHtml = [1, 2, 3, 4].map((idx) => `<span class="kov-evo-pip${idx <= meta.stageIndex ? ' is-on' : ''}"></span>`).join('');
    const evoHint = meta.nextPower
      ? `Еволюція на силі ${meta.nextPower} (зараз ${meta.power})`
      : `Макс. форма · сила ${meta.power}`;

    const footerHtml = isMax
      ? `<div class="kov-upg-foot"><span class="kov-done-badge">Макс. рівень</span></div>`
      : `<div class="kov-upg-foot">
          <div class="kov-cost-row">${renderCostPills(cost, res)}</div>
          <button type="button" class="btn btn-secondary kov-btn-sm kov-upg-btn" data-action="kov-upgrade-building" data-stat="${st.key}" ${affordable ? '' : 'disabled'}>Покращити</button>
        </div>`;

    return `
      <div class="kov-bldg-card" style="--st-color:${st.color}">
        <div class="kov-bldg-top">
          <strong>${escapeHtml(st.building)}</strong>
          <div class="kov-bldg-badges">
            ${bonusPct > 0 ? `<span class="kov-bonus-pill tabular">+${bonusPct}% XP</span>` : ''}
            <span class="kov-lvl-badge tabular">Буд. Рів. ${bLvl}</span>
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
  }).join('');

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
          <h3 class="kov-card-title">Палуба: 8 будівель та супутники</h3>
          <div class="kov-card-sub">Апгрейд будівель додає +5% XP до сфери та прискорює еволюцію супутників</div>
        </div>
        <div class="kov-deck-summary tabular">
          <span class="kov-tele-chip">Сума рівнів: <strong>${totalBuildingLvls}</strong></span>
          <span class="kov-tele-chip">Еволюцій: <strong>${evolvedCount}/8</strong></span>
        </div>
      </div>
      <div class="kov-bldg-grid">${buildingsHtml}</div>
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
