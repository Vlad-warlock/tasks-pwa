export const STORAGE_RULES = 'tasks_pwa_rules_v1';

export const DEFAULT_RULE_CATEGORIES = [
  'Режим і тіло',
  'Спорт',
  'Навчання',
  'Відносини',
  'Друзі'
];

export const RULE_TYPES = ['Звичка', 'Принцип'];
export const RULE_STATUSES = ['Нове', 'База', 'Пауза'];

const STARTER_RULES = [
  {
    id: 'r_sleep',
    category: 'Режим і тіло',
    type: 'Звичка',
    title: 'Спати 7 год 30 хв',
    time: '23:00',
    trigger: 'Фіксований відбій',
    status: 'Нове',
    remind: true,
    note: 'Без екранів за 30 хв до сну',
    eventId: ''
  },
  {
    id: 'r_nophone',
    category: 'Режим і тіло',
    type: 'Звичка',
    title: 'Без телефону та соцмереж першу годину дня',
    time: '07:00',
    trigger: 'Перші 60 хв після пробудження',
    status: 'Нове',
    remind: true,
    note: '',
    eventId: ''
  },
  {
    id: 'r_workout',
    category: 'Режим і тіло',
    type: 'Звичка',
    title: 'Ранкова зарядка',
    time: '07:15',
    trigger: 'Одразу після підйому',
    status: 'Нове',
    remind: true,
    note: '10–15 хв розминки',
    eventId: ''
  },
  {
    id: 'r_calories',
    category: 'Режим і тіло',
    type: 'Звичка',
    title: 'Рахувати калорії',
    time: '19:00',
    trigger: 'Після кожного прийому їжі',
    status: 'Нове',
    remind: false,
    note: '',
    eventId: ''
  }
];

export function extractRuleTime(raw) {
  const m = String(raw || '').match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!m) return '';
  return `${String(Number(m[1])).padStart(2, '0')}:${m[2]}`;
}

export function getRuleHabitId(ruleId) {
  return `rule_${String(ruleId || '')}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
}

export function createDefaultRules() {
  return {
    categories: [...DEFAULT_RULE_CATEGORIES],
    items: STARTER_RULES.map((r) => ({ ...r }))
  };
}

export function normalizeRules(raw) {
  if (!raw || typeof raw !== 'object') return createDefaultRules();
  const rawCats = Array.isArray(raw.categories) && raw.categories.length ? raw.categories : DEFAULT_RULE_CATEGORIES;
  const categories = [];
  const seenCats = new Set();
  for (const c of rawCats) {
    const clean = String(c || '').trim().slice(0, 40);
    if (clean && !seenCats.has(clean.toLowerCase())) {
      seenCats.add(clean.toLowerCase());
      categories.push(clean);
    }
  }
  if (!categories.length) categories.push(...DEFAULT_RULE_CATEGORIES);

  const rawItems = Array.isArray(raw.items) ? raw.items : STARTER_RULES;
  const items = [];
  const seenIds = new Set();
  rawItems.forEach((it, idx) => {
    if (!it || typeof it !== 'object') return;
    const title = String(it.title || '').trim().slice(0, 140);
    if (!title) return;
    const id = String(it.id || `r_${idx + 1}`).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || `r_${idx + 1}`;
    if (seenIds.has(id)) return;
    seenIds.add(id);
    const category = String(it.category || categories[0]).trim().slice(0, 40) || categories[0];
    if (!seenCats.has(category.toLowerCase())) {
      seenCats.add(category.toLowerCase());
      categories.push(category);
    }
    const type = RULE_TYPES.includes(it.type) ? it.type : 'Звичка';
    const status = RULE_STATUSES.includes(it.status) ? it.status : 'Нове';
    const time = extractRuleTime(it.time || '');
    items.push({
      id,
      category,
      type,
      title,
      time,
      trigger: String(it.trigger || '').trim().slice(0, 80),
      status,
      remind: Boolean(it.remind) && Boolean(time),
      note: String(it.note || '').trim().slice(0, 500),
      eventId: String(it.eventId || '').trim().slice(0, 160)
    });
  });

  return { categories, items };
}

export function upsertRule(rules, data) {
  const title = String(data.title || '').trim().slice(0, 140);
  if (!title) return null;
  const category = String(data.category || rules.categories[0] || DEFAULT_RULE_CATEGORIES[0]).trim().slice(0, 40);
  if (category && !rules.categories.some((c) => c.toLowerCase() === category.toLowerCase())) {
    rules.categories.push(category);
  }
  const time = extractRuleTime(data.time);
  const type = RULE_TYPES.includes(data.type) ? data.type : 'Звичка';
  const status = RULE_STATUSES.includes(data.status) ? data.status : 'Нове';
  const trigger = String(data.trigger || '').trim().slice(0, 80);
  const note = String(data.note || '').trim().slice(0, 500);
  const remind = Boolean(data.remind) && Boolean(time);

  const existing = data.id ? rules.items.find((x) => x.id === data.id) : null;
  if (existing) {
    Object.assign(existing, { category, type, title, time, trigger, status, remind, note });
    return existing;
  }
  const id = `r_${Date.now().toString(36).slice(-5)}${Math.random().toString(36).slice(2, 4)}`;
  const item = { id, category, type, title, time, trigger, status, remind, note, eventId: '' };
  rules.items.push(item);
  return item;
}

export function deleteRule(rules, id) {
  const idx = rules.items.findIndex((x) => x.id === id);
  if (idx === -1) return false;
  rules.items.splice(idx, 1);
  return true;
}

export function cycleRuleStatus(rules, id) {
  const item = rules.items.find((x) => x.id === id);
  if (!item) return null;
  const idx = RULE_STATUSES.indexOf(item.status);
  item.status = RULE_STATUSES[(idx + 1) % RULE_STATUSES.length];
  return item;
}

export function addRuleCategory(rules, name) {
  const clean = String(name || '').trim().slice(0, 40);
  if (!clean) return null;
  const exists = rules.categories.find((c) => c.toLowerCase() === clean.toLowerCase());
  if (exists) return exists;
  rules.categories.push(clean);
  return clean;
}

export function syncRulesToJournalHabits(rules, journal) {
  if (!rules || !journal || !Array.isArray(journal.habits)) return false;
  const ruleHabitMap = new Map();
  for (const it of rules.items) {
    if (it.type !== 'Звичка') continue;
    const hId = getRuleHabitId(it.id);
    ruleHabitMap.set(hId, {
      id: hId,
      name: it.title.slice(0, 60),
      active: it.status !== 'Пауза'
    });
  }

  let changed = false;
  const seen = new Set();
  const next = [];
  for (const h of journal.habits) {
    if (String(h.id || '').startsWith('rule_')) {
      const target = ruleHabitMap.get(h.id);
      if (target) {
        if (h.name !== target.name || h.active !== target.active) changed = true;
        next.push(target);
      } else {
        if (h.active !== false) changed = true;
        next.push({ ...h, active: false });
      }
      seen.add(h.id);
    } else {
      next.push(h);
      seen.add(h.id);
    }
  }
  for (const [hId, target] of ruleHabitMap.entries()) {
    if (!seen.has(hId)) {
      next.push(target);
      changed = true;
    }
  }
  if (changed) journal.habits = next;
  return changed;
}

export function migrateLegacyHabitsToRules(rules, journal) {
  if (!rules || !Array.isArray(rules.items) || !journal || !Array.isArray(journal.habits)) return false;
  const legacy = journal.habits.filter((h) => h && !String(h.id || '').startsWith('rule_'));
  if (!legacy.length) return syncRulesToJournalHabits(rules, journal);

  const idMap = new Map();
  const usedIds = new Set(rules.items.map((r) => r.id));
  for (const h of legacy) {
    const cleanTitle = String(h.name || '').trim().slice(0, 140);
    if (!cleanTitle) continue;
    let targetRule = rules.items.find(
      (r) => r.type === 'Звичка' && String(r.title || '').trim().toLowerCase() === cleanTitle.toLowerCase()
    );
    if (!targetRule) {
      const slug = String(h.id || 'hab').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 18) || 'hab';
      let nextId = `mig_${slug}`;
      let seq = 2;
      while (usedIds.has(nextId)) nextId = `mig_${slug}_${seq++}`;
      usedIds.add(nextId);
      const cat = rules.categories?.[0] || DEFAULT_RULE_CATEGORIES[0];
      targetRule = {
        id: nextId,
        category: cat,
        type: 'Звичка',
        title: cleanTitle,
        time: '',
        trigger: '',
        status: h.active === false ? 'Пауза' : 'База',
        remind: false,
        note: '',
        eventId: ''
      };
      rules.items.push(targetRule);
    }
    idMap.set(h.id, getRuleHabitId(targetRule.id));
  }

  for (const entry of Object.values(journal.entries || {})) {
    if (!entry || !Array.isArray(entry.doneHabits) || !entry.doneHabits.length) continue;
    const remapped = [];
    const seen = new Set();
    for (const hid of entry.doneHabits) {
      const nextHid = idMap.get(hid) || hid;
      if (!seen.has(nextHid)) {
        seen.add(nextHid);
        remapped.push(nextHid);
      }
    }
    entry.doneHabits = remapped;
  }

  journal.habits = journal.habits.filter((h) => h && String(h.id || '').startsWith('rule_'));
  syncRulesToJournalHabits(rules, journal);
  return true;
}
