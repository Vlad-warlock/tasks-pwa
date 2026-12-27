/**
 * Модуль «Небесний Ковчег» (Антипрокрастинаційна RPG-система) для Google Apps Script.
 * Зберігання: ScriptProperties (KOVCHEG_STATE) — без змін структури Google Таблиць A–I / A–G.
 * ШІ-Штурман: декомпозиція великої цілі через існуючий callGeminiStructured_ (Voice.gs).
 */

const PROP_KOVCHEG_STATE = 'KOVCHEG_STATE';
const PROP_KOVCHEG_ROADMAP = 'KOVCHEG_ROADMAP';
const KOVCHEG_STAT_KEYS = ['body', 'finance', 'intellect', 'discipline', 'craft', 'home', 'social', 'energy'];
const KOVCHEG_HORIZON_KEYS = ['6m', '1y', '5y', '10y'];

function sanitizeKovchegRoadmap_(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const seen = {};
  for (let b = 0; b < KOVCHEG_HORIZON_KEYS.length; b++) seen[KOVCHEG_HORIZON_KEYS[b]] = true;
  const rawCustom = Array.isArray(src._horizons) ? src._horizons.slice(0, 6) : [];
  const custom = [];
  const allHorizons = KOVCHEG_HORIZON_KEYS.slice();
  for (let c = 0; c < rawCustom.length && custom.length < 4; c++) {
    const ch = rawCustom[c];
    const id = String((ch && ch.id) || '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 20);
    const label = String((ch && ch.label) || '').trim().slice(0, 28);
    if (!id || !label || seen[id]) continue;
    seen[id] = true;
    const short = String((ch && ch.short) || label).trim().slice(0, 12) || label.slice(0, 12);
    const star = String((ch && ch.star) || short).trim().slice(0, 6) || short.slice(0, 6);
    const col = ['Short', 'Mid', 'Long'].indexOf(ch && ch.col) !== -1 ? ch.col : 'Long';
    custom.push({ id: id, label: label, short: short, star: star, col: col, custom: true });
    allHorizons.push(id);
  }
  const out = {};
  if (custom.length) out._horizons = custom;
  for (let i = 0; i < KOVCHEG_STAT_KEYS.length; i++) {
    const key = KOVCHEG_STAT_KEYS[i];
    const sSrc = src[key] && typeof src[key] === 'object' ? src[key] : {};
    out[key] = {};
    for (let j = 0; j < allHorizons.length; j++) {
      const h = allHorizons[j];
      const hSrc = sSrc[h] && typeof sSrc[h] === 'object' ? sSrc[h] : {};
      const rawGoals = Array.isArray(hSrc.goals) ? hSrc.goals.slice(0, 12) : [];
      const goals = [];
      for (let k = 0; k < rawGoals.length; k++) {
        const g = rawGoals[k];
        const text = String((g && g.text) || '').trim().slice(0, 140);
        if (!text) continue;
        const gid = String((g && g.id) || ('g_' + key + '_' + h + '_' + k)).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36) || ('g_' + k);
        goals.push({ id: gid, text: text, done: Boolean(g && g.done), sentToBoard: Boolean(g && g.sentToBoard) });
      }
      out[key][h] = {
        vision: String(hSrc.vision || '').trim().slice(0, 400),
        goals: goals
      };
    }
  }
  return out;
}

function defaultKovchegState_() {
  const stats = {};
  for (let i = 0; i < KOVCHEG_STAT_KEYS.length; i++) {
    stats[KOVCHEG_STAT_KEYS[i]] = { xp: 0, buildingLvl: 1 };
  }
  return {
    version: 1,
    stats: stats,
    resources: { wood: 0, essence: 0, crystals: 0 },
    sprintsDone: 0,
    raidsRepelled: 0,
    stormRepelledAt: 0,
    activeIslandId: '',
    islands: [],
    log: [],
    claimed: {},
    updatedAt: 0
  };
}

function sanitizeKovchegTag_(raw) {
  let clean = String(raw || '').trim().toLowerCase().replace(/^#+/, '');
  clean = clean.replace(/[^a-zа-яіїєґ0-9_-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 24);
  if (!clean) clean = 'ціль';
  return '#' + (clean.indexOf('острів-') === 0 ? clean : 'острів-' + clean).slice(0, 28);
}

function sanitizeKovchegIsland_(raw, idx) {
  if (!raw || typeof raw !== 'object') return null;
  const name = String(raw.name || raw.title || '').trim().slice(0, 70);
  if (!name) return null;
  const id = String(raw.id || ('isl_' + (idx + 1))).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 36) || ('isl_' + (idx + 1));
  const statKey = KOVCHEG_STAT_KEYS.indexOf(raw.statKey) !== -1 ? raw.statKey : 'discipline';
  const sphere = VALID_SPHERES.indexOf(raw.sphere) !== -1 ? raw.sphere : 'Життя';
  const status = raw.status === 'done' ? 'done' : 'active';
  const rawStages = Array.isArray(raw.stages) ? raw.stages.slice(0, 5) : [];
  const stages = rawStages.map(function(st, sIdx) {
    const title = String((st && st.title) || ('Етап ' + (sIdx + 1))).trim().slice(0, 90);
    const steps = (Array.isArray(st && st.steps) ? st.steps : [])
      .map(function(x) { return String(x || '').trim().slice(0, 120); })
      .filter(Boolean)
      .slice(0, 5);
    return { title: title, steps: steps };
  }).filter(function(st) { return Boolean(st.title); });
  const habits = (Array.isArray(raw.habits) ? raw.habits : [])
    .map(function(h) { return String(h || '').trim().slice(0, 70); })
    .filter(Boolean)
    .slice(0, 4);

  return {
    id: id,
    name: name,
    goal: String(raw.goal || name).trim().slice(0, 140),
    tag: sanitizeKovchegTag_(raw.tag || name),
    statKey: statKey,
    sphere: sphere,
    status: status,
    stages: stages,
    habits: habits,
    createdAt: Number(raw.createdAt) || Date.now(),
    completedAt: status === 'done' ? (Number(raw.completedAt) || Date.now()) : 0
  };
}

function sanitizeKovchegState_(raw) {
  const base = defaultKovchegState_();
  if (!raw || typeof raw !== 'object') return base;

  const rawStats = raw.stats && typeof raw.stats === 'object' ? raw.stats : {};
  for (let i = 0; i < KOVCHEG_STAT_KEYS.length; i++) {
    const key = KOVCHEG_STAT_KEYS[i];
    const item = rawStats[key] && typeof rawStats[key] === 'object' ? rawStats[key] : {};
    base.stats[key] = {
      xp: Math.max(0, Math.min(1000000, Math.round(Number(item.xp) || 0))),
      buildingLvl: Math.max(1, Math.min(20, Math.round(Number(item.buildingLvl) || 1)))
    };
  }

  const res = raw.resources && typeof raw.resources === 'object' ? raw.resources : {};
  base.resources = {
    wood: Math.max(0, Math.min(1000000, Math.round(Number(res.wood) || 0))),
    essence: Math.max(0, Math.min(1000000, Math.round(Number(res.essence) || 0))),
    crystals: Math.max(0, Math.min(1000000, Math.round(Number(res.crystals) || 0)))
  };

  base.sprintsDone = Math.max(0, Math.min(100000, Math.round(Number(raw.sprintsDone) || 0)));
  base.raidsRepelled = Math.max(0, Math.min(100000, Math.round(Number(raw.raidsRepelled) || 0)));
  base.stormRepelledAt = Math.max(0, Math.round(Number(raw.stormRepelledAt) || 0));

  const rawIslands = Array.isArray(raw.islands) ? raw.islands.slice(0, 12) : [];
  base.islands = rawIslands.map(sanitizeKovchegIsland_).filter(Boolean);
  const activeId = String(raw.activeIslandId || '').trim();
  const hasActive = base.islands.some(function(it) { return it.id === activeId; });
  base.activeIslandId = hasActive ? activeId : (base.islands.find(function(it) { return it.status === 'active'; }) || base.islands[0] || { id: '' }).id;

  const rawLog = Array.isArray(raw.log) ? raw.log.slice(0, 18) : [];
  base.log = rawLog.map(function(entry) {
    if (!entry || typeof entry !== 'object') return null;
    const label = String(entry.label || '').trim().slice(0, 70);
    if (!label) return null;
    const stats = (Array.isArray(entry.stats) ? entry.stats : [])
      .filter(function(k) { return KOVCHEG_STAT_KEYS.indexOf(k) !== -1; })
      .slice(0, 2);
    return {
      at: Number(entry.at) || Date.now(),
      xp: Math.max(0, Math.round(Number(entry.xp) || 0)),
      stats: stats,
      label: label
    };
  }).filter(Boolean);

  const rawClaimed = raw.claimed && typeof raw.claimed === 'object' ? raw.claimed : {};
  const cKeys = Object.keys(rawClaimed).slice(0, 80);
  for (let c = 0; c < cKeys.length; c++) {
    const ck = String(cKeys[c] || '').slice(0, 80);
    const cv = Math.round(Number(rawClaimed[ck]) || 0);
    if (ck && cv > 0) base.claimed[ck] = cv;
  }

  base.updatedAt = Math.max(0, Math.round(Number(raw.updatedAt) || Date.now()));
  return base;
}

function readKovchegState_() {
  const props = PropertiesService.getScriptProperties();
  const raw = props.getProperty(PROP_KOVCHEG_STATE);
  let state = defaultKovchegState_();
  if (raw) {
    try { state = sanitizeKovchegState_(JSON.parse(raw)); } catch (_) {}
  }
  const rawRm = props.getProperty(PROP_KOVCHEG_ROADMAP);
  let roadmap = sanitizeKovchegRoadmap_(null);
  if (rawRm) {
    try { roadmap = sanitizeKovchegRoadmap_(JSON.parse(rawRm)); } catch (_) {}
  }
  state.roadmap = roadmap;
  return state;
}

function handleSaveKovcheg_(payload) {
  const incoming = payload && payload.state && typeof payload.state === 'object' ? payload.state : payload;
  const clean = sanitizeKovchegState_(incoming);
  if (!clean.updatedAt) clean.updatedAt = Date.now();
  const cleanRoadmap = sanitizeKovchegRoadmap_(incoming && incoming.roadmap);

  let json = JSON.stringify(clean);
  if (json.length > 8200 && clean.log.length > 6) {
    clean.log = clean.log.slice(0, 6);
    json = JSON.stringify(clean);
  }
  if (json.length > 8800) {
    clean.log = [];
    json = JSON.stringify(clean);
  }
  const props = PropertiesService.getScriptProperties();
  props.setProperty(PROP_KOVCHEG_STATE, json);
  props.setProperty(PROP_KOVCHEG_ROADMAP, JSON.stringify(cleanRoadmap));
  clean.roadmap = cleanRoadmap;
  return clean;
}

function handleAiKovchegPlan_(payload) {
  const apiKey = getGeminiKey_();
  if (!apiKey) throw new Error('Додайте Gemini API ключ у Налаштуваннях');

  const goal = String((payload && payload.goal) || '').trim().slice(0, 200);
  if (goal.length < 3) throw new Error('Введіть ціль для ШІ-Штурмана (мінімум 3 символи)');

  const prompt = [
    'Ти — ШІ-Штурман антипрокрастинаційної RPG-системи «Небесний Ковчег» українською мовою.',
    'Користувач задає велику ціль. Декомпозуй її на маршрут до нового Острова:',
    '1. islandName — коротка назва Острова (до 35 символів, наприклад «Острів Сили · -10 кг»).',
    '2. tag — короткий хештег українською або латиницею у форматі #острів-слово (наприклад #острів-вага).',
    '3. statKey — головна характеристика з переліку: body, finance, intellect, discipline, craft, home, social, energy.',
    '4. sphere — сфера задач: "Крипта" | "Навчання" | "Життя".',
    '5. stages — 3–4 логічні етапи висадки (Mid). Кожен етап містить title та steps (2–3 конкретні малі кроки для Short/Фокус, які легко почати за 5–25 хв).',
    '6. habits — 2–3 щоденні звички (до 55 символів кожна) для вкладки «День».',
    'Поверни строго JSON без зайвих коментарів.',
    '',
    'Велика ціль користувача: ' + goal
  ].join('\n');

  const schema = {
    type: 'object',
    properties: {
      islandName: { type: 'string' },
      tag: { type: 'string' },
      statKey: { type: 'string' },
      sphere: { type: 'string' },
      stages: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            steps: { type: 'array', items: { type: 'string' } }
          },
          required: ['title', 'steps']
        }
      },
      habits: { type: 'array', items: { type: 'string' } }
    },
    required: ['islandName', 'tag', 'statKey', 'sphere', 'stages', 'habits']
  };

  const res = callGeminiStructured_(apiKey, [{ type: 'text', text: prompt }], schema);
  const statKey = KOVCHEG_STAT_KEYS.indexOf(res && res.statKey) !== -1 ? res.statKey : 'discipline';
  const sphere = VALID_SPHERES.indexOf(res && res.sphere) !== -1 ? res.sphere : 'Життя';
  const stages = (Array.isArray(res && res.stages) ? res.stages : []).slice(0, 4).map(function(st, idx) {
    const steps = (Array.isArray(st && st.steps) ? st.steps : [])
      .map(function(x) { return String(x || '').trim().slice(0, 120); })
      .filter(Boolean)
      .slice(0, 3);
    return {
      title: String((st && st.title) || ('Етап ' + (idx + 1))).trim().slice(0, 90),
      steps: steps
    };
  }).filter(function(st) { return st.steps.length > 0; });

  return {
    plan: {
      islandName: String((res && res.islandName) || goal).trim().slice(0, 60),
      goal: goal,
      tag: sanitizeKovchegTag_((res && res.tag) || goal),
      statKey: statKey,
      sphere: sphere,
      stages: stages,
      habits: (Array.isArray(res && res.habits) ? res.habits : [])
        .map(function(h) { return String(h || '').trim().slice(0, 65); })
        .filter(Boolean)
        .slice(0, 3)
    }
  };
}
