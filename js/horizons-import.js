// Парсер і рендер швидкого імпорту візій та кроків із тексту (Gemini / Markdown)
import { escapeHtml } from './utils.js';
import { KOVCHEG_STATS, STAT_MAP, normalizeRoadmap } from './kovcheg-store.js';
import {
  ROADMAP_HORIZONS,
  PRESET_CUSTOM_HORIZONS,
  getAllRoadmapHorizons,
  addCustomHorizonToRoadmap,
  ensureRoadmapCell
} from './roadmap-helpers.js';

function cleanLineTokens(line) {
  return String(line || '').trim().replace(/^#{1,6}\s*/, '').replace(/\*\*|__/g, '').trim();
}

function matchSphere(rawLine) {
  const cleaned = cleanLineTokens(rawLine).replace(/^\d+[.)]\s+/, '').replace(/:+$/, '').trim().toLowerCase();
  if (!cleaned) return null;
  return KOVCHEG_STATS.find((st) => st.name.toLowerCase() === cleaned || st.short.toLowerCase() === cleaned) || null;
}

function matchHorizon(rawLine, candidates) {
  const cleaned = cleanLineTokens(rawLine).replace(/:+$/, '').trim().toLowerCase();
  if (!cleaned) return null;
  const direct = candidates.find((h) => (
    h.id.toLowerCase() === cleaned || String(h.label || '').toLowerCase() === cleaned
    || String(h.short || '').toLowerCase() === cleaned || String(h.star || '').toLowerCase() === cleaned
  ));
  if (direct) return direct;
  const ym = cleaned.match(/^(\d+)\s*(?:років|роки|рік|р\.?|року)$/);
  if (ym) return candidates.find((h) => h.id === `${ym[1]}y`) || null;
  const mm = cleaned.match(/^(\d+)\s*(?:місяців|місяці|місяць|міс\.?|м\.?)$/);
  if (mm) return candidates.find((h) => h.id === `${mm[1]}m`) || null;
  return null;
}

function isBulletLine(line) {
  return /^(?:[-•*—]\s+|\[[ xX]\]\s+|\d+[.)]\s+)/.test(line);
}

function stripBullet(line) {
  return String(line || '').trim().replace(/^(?:[-•*—]\s+|\[[ xX]\]\s+|\d+[.)]\s+)/, '').trim();
}

export function parseHorizonsImportText(rawText, defaultStatKey = 'finance', allHorizons = []) {
  const fallbackStat = STAT_MAP[defaultStatKey] ? defaultStatKey : 'finance';
  const candidates = [];
  const seenIds = new Set();
  for (const h of [...(allHorizons || []), ...ROADMAP_HORIZONS, ...PRESET_CUSTOM_HORIZONS]) {
    if (!h?.id || seenIds.has(h.id)) continue;
    seenIds.add(h.id);
    candidates.push(h);
  }

  const lines = String(rawText || '').replace(/\r\n?/g, '\n').split('\n');
  const cellMap = new Map();
  let curStat = fallbackStat;
  let curHorizon = null;
  let mode = '';

  const getCell = () => {
    if (!curHorizon) return null;
    const key = `${curStat}:${curHorizon.id}`;
    if (!cellMap.has(key)) {
      cellMap.set(key, {
        stat: curStat, horizon: curHorizon.id, horizonDef: curHorizon,
        visionLines: [], goals: [], seenGoals: new Set()
      });
    }
    return cellMap.get(key);
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed || /^[-_*=]{3,}$/.test(trimmed)) continue;

    const sp = matchSphere(trimmed);
    if (sp) { curStat = sp.key; curHorizon = null; mode = ''; continue; }

    const hz = matchHorizon(trimmed, candidates);
    if (hz) { curHorizon = hz; mode = ''; getCell(); continue; }

    if (!curHorizon) continue;
    const marker = cleanLineTokens(trimmed);
    const vMatch = marker.match(/^(?:візія|vision)\s*(?::\s*(.*))?$/i);
    if (vMatch) {
      mode = 'vision';
      if (vMatch[1]?.trim()) getCell().visionLines.push(vMatch[1].trim());
      continue;
    }
    if (/^(?:кроки|конкретні кроки|цілі|steps|goals)\s*:?$/i.test(marker)) { mode = 'goals'; continue; }

    const cell = getCell();
    if (!mode) mode = isBulletLine(trimmed) ? 'goals' : 'vision';

    if (mode === 'vision') {
      if (isBulletLine(trimmed) && cell.visionLines.length > 0) mode = 'goals';
      else { cell.visionLines.push(trimmed); continue; }
    }

    if (mode === 'goals') {
      const cleanGoal = stripBullet(trimmed).slice(0, 140);
      const norm = cleanGoal.toLowerCase();
      if (!cleanGoal || cell.seenGoals.has(norm) || cell.goals.length >= 12) continue;
      cell.seenGoals.add(norm);
      cell.goals.push(cleanGoal);
    }
  }

  const entries = [];
  const byStat = {};
  let visionsCount = 0;
  let goalsCount = 0;

  for (const item of cellMap.values()) {
    const vision = item.visionLines.join('\n').trim().slice(0, 400);
    if (!vision && !item.goals.length) continue;
    if (vision) visionsCount++;
    goalsCount += item.goals.length;
    if (!byStat[item.stat]) byStat[item.stat] = { horizons: 0, visions: 0, goals: 0 };
    byStat[item.stat].horizons++;
    if (vision) byStat[item.stat].visions++;
    byStat[item.stat].goals += item.goals.length;
    entries.push({ stat: item.stat, horizon: item.horizon, horizonDef: item.horizonDef, vision, goals: item.goals });
  }

  return {
    entries, byStat,
    statsCount: Object.keys(byStat).length, horizonsCount: entries.length, visionsCount, goalsCount
  };
}

export function applyParsedHorizons(kov, parsed, { replaceGoals = false } = {}) {
  kov.roadmap = normalizeRoadmap(kov.roadmap);
  let appliedHorizons = 0, addedGoals = 0, updatedVisions = 0, addedCustomHorizons = 0;
  const stamp = Date.now().toString(36);

  for (const entry of parsed?.entries || []) {
    if (!STAT_MAP[entry.stat] || !entry.horizon) continue;
    if (!getAllRoadmapHorizons(kov.roadmap).some((h) => h.id === entry.horizon)) {
      const preset = PRESET_CUSTOM_HORIZONS.find((p) => p.id === entry.horizon) || entry.horizonDef;
      if (preset && addCustomHorizonToRoadmap(kov, preset)) addedCustomHorizons++;
    }
    if (!getAllRoadmapHorizons(kov.roadmap).some((h) => h.id === entry.horizon)) continue;

    const cell = ensureRoadmapCell(kov, entry.stat, entry.horizon);
    appliedHorizons++;
    if (entry.vision) { cell.vision = entry.vision.slice(0, 400); updatedVisions++; }

    if (replaceGoals) {
      cell.goals = entry.goals.slice(0, 12).map((text, i) => ({
        id: `g_${stamp}_${appliedHorizons}_${i}`, text, done: false, sentToBoard: false
      }));
      addedGoals += cell.goals.length;
    } else {
      const seen = new Set(cell.goals.map((g) => String(g.text || '').trim().toLowerCase()));
      for (const text of entry.goals) {
        if (cell.goals.length >= 12) break;
        const norm = text.toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        cell.goals.push({
          id: `g_${stamp}_${appliedHorizons}_${cell.goals.length}`, text, done: false, sentToBoard: false
        });
        addedGoals++;
      }
    }
  }

  kov.updatedAt = Date.now();
  return { appliedHorizons, addedGoals, updatedVisions, addedCustomHorizons };
}

export function renderImportPreviewHtml(parsed) {
  if (!parsed?.horizonsCount) {
    return '<span class="hz-import-hint">Вставте текст із горизонтами (10 років, 5 років, 1 рік, 6 місяців, 1 місяць)…</span>';
  }
  const chips = Object.entries(parsed.byStat).map(([statKey, info]) => {
    const st = STAT_MAP[statKey];
    const color = st?.color || '#38bdf8';
    return `<span class="hz-import-chip" style="--st-color:${escapeHtml(color)}">${escapeHtml(st?.name || statKey)} · ${info.horizons} гориз. · ${info.goals} кроків</span>`;
  }).join('');
  return `<div class="hz-import-summary tabular">Розпізнано: <strong>${parsed.statsCount}</strong> сф. · <strong>${parsed.horizonsCount}</strong> гориз. · <strong>${parsed.visionsCount}</strong> візій · <strong>${parsed.goalsCount}</strong> кроків</div><div class="hz-import-chips">${chips}</div>`;
}

export function renderHorizonsImportCard(selectedStat, draftText = '', replaceGoals = false, allHorizons = []) {
  const st = STAT_MAP[selectedStat] || KOVCHEG_STATS[0];
  const parsed = parseHorizonsImportText(draftText, st.key, allHorizons);
  return `<div class="kov-card hz-import-card">
    <form class="hz-import-form" data-rm-form="import-horizons">
      <div class="hz-import-head">
        <div>
          <h4 class="kov-card-title">Імпорт візій і кроків із тексту</h4>
          <div class="hz-import-sub">Можна вставляти кілька сфер одразу; без назви сфери запишеться у «${escapeHtml(st.name)}»</div>
        </div>
        <button type="button" class="rm-del-btn" data-action="hz-toggle-import" title="Закрити імпорт" aria-label="Закрити імпорт">×</button>
      </div>
      <textarea class="rm-vision-input hz-import-textarea" name="importText" rows="7" data-hz-import-input="1" placeholder="2. Фінанси і Крипта&#10;10 років&#10;Візія&#10;...&#10;Кроки&#10;- ...">${escapeHtml(draftText)}</textarea>
      <div class="hz-import-preview" id="hzImportPreview">${renderImportPreviewHtml(parsed)}</div>
      <div class="hz-import-foot">
        <label class="hz-import-check"><input type="checkbox" name="replaceGoals"${replaceGoals ? ' checked' : ''}> Замінити існуючі кроки у знайдених горизонтах</label>
        <div class="hz-import-btns">
          <button type="button" class="btn btn-secondary" data-action="hz-toggle-import">Скасувати</button>
          <button type="submit" class="btn btn-primary hz-import-submit"${parsed.horizonsCount ? '' : ' disabled'}>Застосувати</button>
        </div>
      </div>
    </form>
  </div>`;
}
