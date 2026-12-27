// Ядро «Небесного Ковчега»: 8 характеристик (Октагон), формули XP/рівнів, авто-мапінг та Острови-Цілі

export const STORAGE_KOVCHEG = 'kovcheg_state_v1';

export const KOVCHEG_STATS = [
  {
    key: 'body', name: 'Тіло', short: 'Тіло', building: 'Арена', companion: 'Дух Витривалості',
    color: '#10b981', sphereHint: 'Життя',
    sources: 'Спорт, кроки, харчування, #тіло, #спорт, #здоровя',
    keywords: ['#тіло', '#спорт', '#здоровя', '#вага', 'спорт', 'тренув', 'біг', 'зал', 'крок', 'їжа', 'харчуван', 'ваг', 'кг', 'схуд', 'скинут', 'калор', 'дієт', 'віджим', 'зарядк', 'вода', 'фітнес']
  },
  {
    key: 'finance', name: 'Фінанси і Крипта', short: 'Фінанси', building: 'Кузня', companion: 'Дракон Статку',
    color: '#f59e0b', sphereHint: 'Крипта',
    sources: 'Сфера Крипта, #крипта, #bybit, #фінанси, #бюджет',
    keywords: ['#крипта', '#bybit', '#фінанси', '#бюджет', '#дефі', 'крипт', 'bybit', 'okx', 'binance', 'бірж', 'бюджет', 'дохід', 'інвест', 'грош', 'токен', 'defi', 'аірдроп', 'трейд']
  },
  {
    key: 'craft', name: 'Проєкти і Робота', short: 'Проєкти', building: 'Майстерня', companion: 'Механічний Грифон',
    color: '#a855f7', sphereHint: 'Навчання',
    sources: 'Уроки інформатики, учні, методика, IT-проєкти, #школа, #робота',
    keywords: ['#школа', '#робота', '#проєкт', '#урок', 'урок', 'учн', 'інформатик', 'методик', 'проєкт', 'реліз', 'деплой', 'сайт', 'задачі pro', 'pwa', 'teacherdesk', 'copilot', 'клієнт']
  },
  {
    key: 'intellect', name: 'Навчання', short: 'Навчання', building: 'Обсерваторія', companion: 'Зоряна Сова',
    color: '#38bdf8', sphereHint: 'Навчання',
    sources: 'Сфера Навчання, книги, курси, #навчання, #код, #книги',
    keywords: ['#навчання', '#код', '#книги', '#курс', 'книг', 'читат', 'курс', 'лекц', 'навч', 'вивч', 'англ', 'алгоритм', 'дослід', 'конспект', 'rust', 'python']
  },
  {
    key: 'discipline', name: 'Дисципліна', short: 'Дисципліна', building: 'Цитадель', companion: 'Голем Волі',
    color: '#818cf8', sphereHint: 'Життя',
    sources: 'Фокус-таймер, 5-хв старти, серії звичок, щоденні ритуали',
    keywords: ['#дисципліна', '#воля', '#фокус', '#спринт', 'таймер', 'спринт', 'режим', 'підйом', 'план', 'ритуал', 'звичк', 'фокус']
  },
  {
    key: 'social', name: 'Стосунки', short: 'Стосунки', building: 'Багаття', companion: 'Вогняний Лис',
    color: '#fb7185', sphereHint: 'Життя',
    sources: 'Сімʼя, друзі, колеги, спілкування, #стосунки, #сімя',
    keywords: ['#стосунки', '#сімя', '#друзі', 'сім', 'мама', 'тато', 'дружин', 'друг', 'друз', 'колега', 'зустріч', 'дзвінок', 'подзвон', 'подарун', 'написат']
  },
  {
    key: 'home', name: 'Побут', short: 'Побут', building: 'Причал / Склад', companion: 'Домовик-Хранитель',
    color: '#14b8a6', sphereHint: 'Життя',
    sources: 'Дім, прибирання, документи, закупи, #побут, #дім, #документи',
    keywords: ['#побут', '#дім', '#документи', '#закупи', 'прибир', 'дім', 'квартир', 'документ', 'купит', 'закуп', 'ремонт', 'пошта', 'комунал', 'оплат', 'порядок']
  },
  {
    key: 'energy', name: 'Енергія і Відпочинок', short: 'Енергія', building: 'Сад / Оранжерея', companion: 'Лісовий Дух',
    color: '#34d399', sphereHint: 'Життя',
    sources: 'Сон, відпочинок без провини, прогулянки, запис у Щоденнику',
    keywords: ['#енергія', '#сон', '#відпочинок', '#спокій', 'сон', 'спить', 'спат', 'прогулянк', 'відпочин', 'медитац', 'щоденник', 'тиш', 'пауза', 'прогулят']
  }
];

export const STAT_MAP = Object.fromEntries(KOVCHEG_STATS.map((s) => [s.key, s]));
export const STAT_KEYS = KOVCHEG_STATS.map((s) => s.key);
export const ROADMAP_HORIZON_KEYS = ['6m', '1y', '5y', '10y'];

export function sanitizeCustomHorizons(raw) {
  const seen = new Set(ROADMAP_HORIZON_KEYS);
  return (Array.isArray(raw) ? raw : []).slice(0, 6).map((h) => {
    const id = String(h?.id || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
    const label = String(h?.label || '').trim().slice(0, 28);
    if (!id || !label || seen.has(id)) return null;
    seen.add(id);
    const short = String(h?.short || label).trim().slice(0, 12) || label.slice(0, 12);
    const star = String(h?.star || short).trim().slice(0, 6) || short.slice(0, 6);
    const col = ['Short', 'Mid', 'Long'].includes(h?.col) ? h.col : 'Long';
    return { id, label, short, star, col, custom: true };
  }).filter(Boolean).slice(0, 4);
}

export function normalizeRoadmap(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const custom = sanitizeCustomHorizons(src._horizons);
  const allKeys = [...ROADMAP_HORIZON_KEYS, ...custom.map((h) => h.id)];
  const out = custom.length ? { _horizons: custom } : {};
  for (const key of STAT_KEYS) {
    const sSrc = src[key] && typeof src[key] === 'object' ? src[key] : {};
    out[key] = {};
    for (const h of allKeys) {
      const hSrc = sSrc[h] && typeof sSrc[h] === 'object' ? sSrc[h] : {};
      const goals = (Array.isArray(hSrc.goals) ? hSrc.goals : []).slice(0, 12).map((g, idx) => {
        const text = String(g?.text || '').trim().slice(0, 140);
        if (!text) return null;
        const id = String(g?.id || `g_${key}_${h}_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36) || `g_${idx}`;
        return { id, text, done: Boolean(g?.done), sentToBoard: Boolean(g?.sentToBoard) };
      }).filter(Boolean);
      out[key][h] = { vision: String(hSrc.vision || '').trim().slice(0, 400), goals };
    }
  }
  return out;
}

export function hasRoadmapData(rm) {
  if (!rm || typeof rm !== 'object') return false;
  if (Array.isArray(rm._horizons) && rm._horizons.length) return true;
  return STAT_KEYS.some((k) => Object.values(rm[k] || {}).some((c) => Boolean(c?.vision || c?.goals?.length)));
}

export function defaultKovchegState() {
  const stats = Object.fromEntries(STAT_KEYS.map((k) => [k, { xp: 0, buildingLvl: 1 }]));
  return {
    version: 1, stats, resources: { wood: 0, essence: 0, crystals: 0 },
    sprintsDone: 0, raidsRepelled: 0, stormRepelledAt: 0, activeIslandId: '',
    islands: [], roadmap: normalizeRoadmap(null), log: [], claimed: {}, updatedAt: 0
  };
}

export function sanitizeIslandTag(raw) {
  let clean = String(raw || '').trim().toLowerCase().replace(/^#+/, '');
  clean = clean.replace(/[^a-zа-яіїєґ0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 22);
  if (!clean) clean = 'ціль';
  return '#' + (clean.startsWith('острів-') ? clean : `острів-${clean}`).slice(0, 28);
}

export function normalizeKovchegState(raw) {
  const base = defaultKovchegState();
  if (!raw || typeof raw !== 'object') return base;

  for (const key of STAT_KEYS) {
    const it = raw.stats && typeof raw.stats === 'object' ? raw.stats[key] : null;
    base.stats[key] = {
      xp: Math.max(0, Math.round(Number(it?.xp) || 0)),
      buildingLvl: Math.max(1, Math.min(20, Math.round(Number(it?.buildingLvl) || 1)))
    };
  }

  const res = raw.resources && typeof raw.resources === 'object' ? raw.resources : {};
  base.resources = {
    wood: Math.max(0, Math.round(Number(res.wood) || 0)),
    essence: Math.max(0, Math.round(Number(res.essence) || 0)),
    crystals: Math.max(0, Math.round(Number(res.crystals) || 0))
  };
  base.sprintsDone = Math.max(0, Math.round(Number(raw.sprintsDone) || 0));
  base.raidsRepelled = Math.max(0, Math.round(Number(raw.raidsRepelled) || 0));
  base.stormRepelledAt = Math.max(0, Math.round(Number(raw.stormRepelledAt) || 0));

  const rawIslands = Array.isArray(raw.islands) ? raw.islands.slice(0, 12) : [];
  base.islands = rawIslands.map((isl, idx) => {
    if (!isl || typeof isl !== 'object') return null;
    const name = String(isl.name || isl.title || '').trim().slice(0, 70);
    if (!name) return null;
    const statKey = STAT_MAP[isl.statKey] ? isl.statKey : 'discipline';
    const sphere = ['Крипта', 'Навчання', 'Життя'].includes(isl.sphere) ? isl.sphere : 'Життя';
    const stages = (Array.isArray(isl.stages) ? isl.stages : []).slice(0, 5).map((st, sIdx) => ({
      title: String(st?.title || `Етап ${sIdx + 1}`).trim().slice(0, 90),
      steps: (Array.isArray(st?.steps) ? st.steps : []).map((x) => String(x || '').trim().slice(0, 120)).filter(Boolean).slice(0, 5)
    })).filter((st) => st.title);
    const habits = (Array.isArray(isl.habits) ? isl.habits : []).map((h) => String(h || '').trim().slice(0, 70)).filter(Boolean).slice(0, 4);
    return {
      id: String(isl.id || `isl_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36) || `isl_${idx + 1}`,
      name,
      goal: String(isl.goal || name).trim().slice(0, 140),
      tag: sanitizeIslandTag(isl.tag || name),
      statKey,
      sphere,
      status: isl.status === 'done' ? 'done' : 'active',
      stages,
      habits,
      createdAt: Number(isl.createdAt) || Date.now(),
      completedAt: isl.status === 'done' ? (Number(isl.completedAt) || Date.now()) : 0
    };
  }).filter(Boolean);

  const hasActive = base.islands.some((i) => i.id === raw.activeIslandId);
  base.activeIslandId = hasActive
    ? raw.activeIslandId
    : (base.islands.find((i) => i.status === 'active') || base.islands[0] || { id: '' }).id;

  base.log = (Array.isArray(raw.log) ? raw.log : []).slice(0, 18).map((entry) => {
    if (!entry || typeof entry !== 'object' || !entry.label) return null;
    return {
      at: Number(entry.at) || Date.now(),
      xp: Math.max(0, Math.round(Number(entry.xp) || 0)),
      stats: (Array.isArray(entry.stats) ? entry.stats : []).filter((k) => Boolean(STAT_MAP[k])).slice(0, 2),
      label: String(entry.label).trim().slice(0, 70)
    };
  }).filter(Boolean);

  const rawClaimed = raw.claimed && typeof raw.claimed === 'object' ? raw.claimed : {};
  const claimedEntries = Object.entries(rawClaimed)
    .filter(([k, v]) => typeof k === 'string' && k.length <= 80 && Number(v) > 0)
    .sort((a, b) => Number(b[1]) - Number(a[1]))
    .slice(0, 80);
  base.claimed = Object.fromEntries(claimedEntries.map(([k, v]) => [k, Math.round(Number(v))]));
  base.roadmap = normalizeRoadmap(raw.roadmap);
  base.updatedAt = Math.max(0, Math.round(Number(raw.updatedAt) || 0));
  return base;
}

export function mergeKovchegState(local, remote) {
  const loc = normalizeKovchegState(local);
  const rem = normalizeKovchegState(remote);
  if (!rem.updatedAt) return loc;
  if (!loc.updatedAt) return rem;
  if (rem.updatedAt >= loc.updatedAt) {
    return !hasRoadmapData(rem.roadmap) && hasRoadmapData(loc.roadmap)
      ? { ...rem, roadmap: loc.roadmap }
      : rem;
  }
  return !hasRoadmapData(loc.roadmap) && hasRoadmapData(rem.roadmap)
    ? { ...loc, roadmap: rem.roadmap }
    : loc;
}

/* ======================== Формули XP та рівнів ======================== */

export function xpForStatLevel(lvl) {
  return 100 + Math.max(0, lvl - 1) * 50;
}

export function getStatProgress(totalXp) {
  let rem = Math.max(0, Math.round(Number(totalXp) || 0));
  let level = 1;
  while (rem >= xpForStatLevel(level)) {
    rem -= xpForStatLevel(level);
    level++;
  }
  const nextXp = xpForStatLevel(level);
  return {
    level,
    currentXp: rem,
    nextXp,
    pct: Math.min(100, Math.round((rem / nextXp) * 100)),
    totalXp: Math.max(0, Math.round(Number(totalXp) || 0))
  };
}

export function getArkOverview(kovcheg) {
  let totalXp = 0;
  let sumLvl = 0;
  for (const key of STAT_KEYS) {
    const xp = kovcheg?.stats?.[key]?.xp || 0;
    totalXp += xp;
    sumLvl += getStatProgress(xp).level;
  }
  // Ковчег росте швидше від сукупного досвіду всіх 8 характеристик
  let rem = totalXp;
  let level = 1;
  while (rem >= 180 + (level - 1) * 90) {
    rem -= 180 + (level - 1) * 90;
    level++;
  }
  const nextXp = 180 + (level - 1) * 90;
  return { level, totalXp, currentXp: rem, nextXp, pct: Math.min(100, Math.round((rem / nextXp) * 100)), avgStatLvl: (sumLvl / STAT_KEYS.length).toFixed(1) };
}

export const MAX_BUILDING_LVL = 20;

export function getBuildingXpBonusPct(buildingLvl) {
  return Math.max(0, (Math.min(MAX_BUILDING_LVL, Number(buildingLvl) || 1) - 1) * 5);
}

export function getBuildingUpgradeCost(buildingLvl) {
  const lvl = Math.max(1, Math.min(MAX_BUILDING_LVL, Number(buildingLvl) || 1));
  return { wood: 6 + (lvl - 1) * 5, essence: 4 + (lvl - 1) * 4, crystals: lvl >= 3 ? (lvl - 2) * 2 : 0 };
}

export function canAffordUpgrade(resources, cost) {
  const r = resources || {};
  return (r.wood || 0) >= (cost.wood || 0) && (r.essence || 0) >= (cost.essence || 0) && (r.crystals || 0) >= (cost.crystals || 0);
}

export function getCompanionMeta(statLevel, buildingLvl = 1) {
  const power = Math.max(1, (Number(statLevel) || 1) + Math.floor(Math.max(0, (Number(buildingLvl) || 1) - 1) / 2));
  if (power >= 10) return { stageIndex: 4, stageName: 'Легендарна форма', power, nextPower: null };
  if (power >= 6) return { stageIndex: 3, stageName: 'Зрілий супутник', power, nextPower: 10 };
  if (power >= 3) return { stageIndex: 2, stageName: 'Пробуджений', power, nextPower: 6 };
  return { stageIndex: 1, stageName: 'Іскра', power, nextPower: 3 };
}

export function getCompanionStage(statLevel) {
  return getCompanionMeta(statLevel, 1).stageName;
}

/* ======================== Авто-мапінг на 8 характеристик ======================== */

function matchKeywordsToStats(text) {
  const low = String(text || '').toLowerCase();
  if (!low) return [];
  const scored = [];
  for (const st of KOVCHEG_STATS) {
    let hits = 0;
    for (const kw of st.keywords) {
      if (low.includes(kw)) hits += kw.startsWith('#') ? 3 : 1;
    }
    if (hits > 0) scored.push({ key: st.key, hits });
  }
  scored.sort((a, b) => b.hits - a.hits);
  return scored.map((x) => x.key);
}

export function mapTaskToStats(task, islands = []) {
  const combined = `${task?.task || ''} ${task?.notes || ''}`;
  const out = [];
  const low = combined.toLowerCase();

  // Якщо задача прив'язана до Острова через #тег — беремо його ключову характеристику
  for (const isl of islands) {
    if (isl.tag && low.includes(isl.tag.toLowerCase()) && STAT_MAP[isl.statKey]) {
      out.push(isl.statKey);
      break;
    }
  }

  for (const k of matchKeywordsToStats(combined)) {
    if (!out.includes(k)) out.push(k);
    if (out.length >= 2) break;
  }

  if (out.length === 0) {
    if (task?.sphere === 'Крипта') out.push('finance');
    else if (task?.sphere === 'Навчання') out.push('intellect');
    else out.push('discipline');
  }

  // Друга характеристика для задач високого пріоритету або зі статусу Фокус
  if (out.length === 1 && (task?.priority === 'Високий' || task?.status === 'Фокус') && out[0] !== 'discipline') {
    out.push('discipline');
  }
  return out.slice(0, 2);
}

export function mapHabitToStats(habitTitle) {
  const matched = matchKeywordsToStats(habitTitle);
  const out = [];
  if (matched.length > 0) out.push(matched[0]);
  if (!out.includes('discipline')) out.push('discipline');
  else if (matched[1]) out.push(matched[1]);
  return out.slice(0, 2);
}

export function mapTimerToStats(label) {
  const matched = matchKeywordsToStats(label);
  const out = ['discipline'];
  const extra = matched.find((k) => k !== 'discipline');
  if (extra) out.push(extra);
  return out;
}

/* ======================== Нарахування XP та ресурсів ======================== */

export function awardKovchegXp(kovcheg, { stats, xp, label, resources = null, isSprint = false }) {
  const cleanStats = (Array.isArray(stats) ? stats : ['discipline']).filter((k) => Boolean(STAT_MAP[k])).slice(0, 2);
  if (!cleanStats.length) cleanStats.push('discipline');
  const amount = Math.max(5, Math.round(Number(xp) || 15));
  const beforeArk = getArkOverview(kovcheg).level;
  let maxGained = 0;

  for (const key of cleanStats) {
    if (!kovcheg.stats[key]) kovcheg.stats[key] = { xp: 0, buildingLvl: 1 };
    const bLvl = kovcheg.stats[key].buildingLvl || 1;
    const gained = Math.round(amount * (1 + getBuildingXpBonusPct(bLvl) / 100));
    kovcheg.stats[key].xp += gained;
    if (gained > maxGained) maxGained = gained;
  }

  if (resources) {
    kovcheg.resources.wood += Math.max(0, Math.round(Number(resources.wood) || 0));
    kovcheg.resources.essence += Math.max(0, Math.round(Number(resources.essence) || 0));
    kovcheg.resources.crystals += Math.max(0, Math.round(Number(resources.crystals) || 0));
  }
  if (isSprint) kovcheg.sprintsDone = (kovcheg.sprintsDone || 0) + 1;

  const shownXp = maxGained || amount;
  kovcheg.log = [
    { at: Date.now(), xp: shownXp, stats: cleanStats, label: String(label || 'Дія').trim().slice(0, 70) },
    ...(Array.isArray(kovcheg.log) ? kovcheg.log : [])
  ].slice(0, 18);
  kovcheg.updatedAt = Date.now();

  const afterArk = getArkOverview(kovcheg).level;
  return {
    leveledUp: afterArk > beforeArk,
    newArkLevel: afterArk,
    stats: cleanStats,
    xp: shownXp,
    resources
  };
}

export function upgradeBuilding(kovcheg, statKey) {
  const stMeta = STAT_MAP[statKey];
  if (!stMeta) return { ok: false, reason: 'invalid' };
  if (!kovcheg.stats[statKey]) kovcheg.stats[statKey] = { xp: 0, buildingLvl: 1 };
  const curLvl = Math.max(1, Math.round(Number(kovcheg.stats[statKey].buildingLvl) || 1));
  if (curLvl >= MAX_BUILDING_LVL) return { ok: false, reason: 'max' };

  const cost = getBuildingUpgradeCost(curLvl);
  if (!canAffordUpgrade(kovcheg.resources, cost)) return { ok: false, reason: 'resources', cost };

  kovcheg.resources.wood -= cost.wood;
  kovcheg.resources.essence -= cost.essence;
  kovcheg.resources.crystals -= cost.crystals;
  const nextLvl = curLvl + 1;
  kovcheg.stats[statKey].buildingLvl = nextLvl;
  kovcheg.log = [
    { at: Date.now(), xp: 0, stats: [statKey], label: `Апгрейд: ${stMeta.building} → Рів. ${nextLvl}` },
    ...(Array.isArray(kovcheg.log) ? kovcheg.log : [])
  ].slice(0, 18);
  kovcheg.updatedAt = Date.now();

  return {
    ok: true,
    newLevel: nextLvl,
    bonusPct: getBuildingXpBonusPct(nextLvl),
    cost,
    building: stMeta.building,
    statName: stMeta.name
  };
}

/* ======================== Острови-Цілі та ШІ-Штурман ======================== */

export function computeIslandProgress(island, tasks = []) {
  const tagLow = String(island?.tag || '').toLowerCase();
  if (!tagLow) return { total: 0, done: 0, pct: 0 };
  let total = 0;
  let done = 0;
  for (const t of tasks) {
    const txt = `${t.task || ''} ${t.notes || ''}`.toLowerCase();
    if (txt.includes(tagLow)) {
      total++;
      if (t.done || t.status === 'Готово') done++;
    }
  }
  const pct = total > 0 ? Math.round((done / total) * 100) : (island.status === 'done' ? 100 : 0);
  return { total, done, pct };
}

export function buildFallbackIslandPlan(goalRaw) {
  const goal = String(goalRaw || '').trim();
  const matched = matchKeywordsToStats(goal);
  const statKey = matched[0] || 'discipline';
  const statObj = STAT_MAP[statKey] || STAT_MAP.discipline;
  const firstWord = goal.split(/\s+/).find((w) => w.replace(/[^a-zа-яіїєґ0-9]/gi, '').length >= 3) || 'курс';
  const tag = sanitizeIslandTag(firstWord);
  const shortName = goal.length > 34 ? `${goal.slice(0, 32)}…` : goal;

  return {
    islandName: `Острів · ${shortName}`,
    goal,
    tag,
    statKey,
    sphere: statObj.sphereHint || 'Життя',
    stages: [
      {
        title: 'Розвідка та точка старту',
        steps: [
          `Зафіксувати поточну точку та критерій успіху для «${shortName}» (5 хв)`,
          `Прибрати головну перешкоду перед першим кроком`
        ]
      },
      {
        title: 'Ритм і базові дії',
        steps: [
          `Виконати першу 15-хвилинну робочу сесію по цілі`,
          `Налаштувати щоденний тригер або розклад на тиждень`
        ]
      },
      {
        title: 'Закріплення результату',
        steps: [
          `Провести проміжний чекпойнт і скоригувати маршрут`,
          `Закрити фінальний етап та зафіксувати перемогу в Саду`
        ]
      }
    ],
    habits: [
      `15 хв фокусу: ${shortName}`,
      `Вечірня відмітка прогресу у Щоденнику`
    ]
  };
}

export function addIslandFromPlan(kovcheg, plan) {
  const id = `isl_${Date.now().toString(36)}`;
  const { stages = [], habits = [], createdAt = 0, completedAt = 0 } = {};
  kovcheg.islands = [{
    id,
    name: String(plan.islandName || plan.goal || 'Новий Острів').trim().slice(0, 70),
    goal: String(plan.goal || plan.islandName || '').trim().slice(0, 140),
    tag: sanitizeIslandTag(plan.tag || plan.islandName),
    statKey: STAT_MAP[plan.statKey] ? plan.statKey : 'discipline',
    sphere: ['Крипта', 'Навчання', 'Життя'].includes(plan.sphere) ? plan.sphere : 'Життя',
    status: 'active',
    stages: Array.isArray(plan.stages) ? plan.stages : stages,
    habits: Array.isArray(plan.habits) ? plan.habits : habits,
    createdAt: createdAt || Date.now(),
    completedAt
  }, ...(kovcheg.islands || [])].slice(0, 12);
  kovcheg.activeIslandId = id;
  kovcheg.updatedAt = Date.now();
  return kovcheg.islands[0];
}
