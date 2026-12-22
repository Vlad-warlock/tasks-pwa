/**
 * Універсальний ШІ-асистент і голосове розпізнавання через Gemini Interactions API.
 * Ключ GEMINI_API_KEY зберігається виключно у ScriptProperties бекенду.
 */

const PROP_GEMINI_KEY = 'GEMINI_API_KEY';
const PROP_AI_MEMORIES = 'AI_MEMORIES_JSON';
const GEMINI_VOICE_MODELS = ['gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const GEMINI_API_REVISION = '2026-05-20';
const MAX_VOICE_BASE64_LEN = 6 * 1024 * 1024;
const MAX_IMAGE_BASE64_LEN = 2.5 * 1024 * 1024;
const SUPPORTED_AUDIO_MIMES = [
  'audio/wav', 'audio/mp3', 'audio/aiff', 'audio/aac', 'audio/ogg',
  'audio/flac', 'audio/mpeg', 'audio/m4a', 'audio/l16', 'audio/opus',
  'audio/alaw', 'audio/mulaw', 'audio/webm'
];
const SUPPORTED_IMAGE_MIMES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const AI_ACTION_TYPES = [
  'task_create', 'task_update', 'task_done', 'task_delete',
  'journal_day', 'journal_month',
  'habit_create', 'habit_rename', 'habit_toggle', 'habit_delete',
  'note_create', 'memory_save', 'memory_delete'
];

function getGeminiKey_() {
  const val = PropertiesService.getScriptProperties().getProperty(PROP_GEMINI_KEY);
  return val ? String(val).trim() : '';
}

function hasGeminiKey_() {
  return Boolean(getGeminiKey_());
}

function promptSetGeminiKey() {
  const ui = SpreadsheetApp.getUi();
  const res = ui.prompt(
    'Gemini API ключ (для голосу та ШІ-асистента)',
    'Вставте ключ із Google AI Studio (aistudio.google.com/apikey). Порожнє поле видалить ключ:',
    ui.ButtonSet.OK_CANCEL
  );
  if (res.getSelectedButton() !== ui.Button.OK) return;
  const key = String(res.getResponseText() || '').trim();
  const props = PropertiesService.getScriptProperties();
  if (!key) {
    props.deleteProperty(PROP_GEMINI_KEY);
    ui.alert('Gemini API ключ видалено.');
    return;
  }
  props.setProperty(PROP_GEMINI_KEY, key);
  ui.alert('Gemini API ключ збережено у Script Properties.');
}

function authorizeExternalRequests() {
  SpreadsheetApp.getActiveSpreadsheet();
  CalendarApp.getDefaultCalendar();
  UrlFetchApp.fetch('https://generativelanguage.googleapis.com/', { muteHttpExceptions: true });
}

function handleSetGeminiKey_(payload) {
  const key = String(payload && payload.geminiApiKey || '').trim();
  const props = PropertiesService.getScriptProperties();
  if (!key) props.deleteProperty(PROP_GEMINI_KEY);
  else props.setProperty(PROP_GEMINI_KEY, key);
  return { hasGeminiKey: hasGeminiKey_() };
}

function readAiMemories_() {
  const raw = PropertiesService.getScriptProperties().getProperty(PROP_AI_MEMORIES);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(function(item) { return item && item.id && item.text; })
      .map(function(item) {
        return {
          id: String(item.id),
          text: String(item.text).trim().slice(0, 300),
          createdAt: String(item.createdAt || '')
        };
      })
      .filter(function(item) { return Boolean(item.text); })
      .slice(0, 30);
  } catch (_) {
    return [];
  }
}

function writeAiMemories_(list) {
  const clean = (Array.isArray(list) ? list : []).slice(0, 30);
  PropertiesService.getScriptProperties().setProperty(PROP_AI_MEMORIES, JSON.stringify(clean));
  return clean;
}

function handleSaveAiMemory_(payload) {
  const text = String((payload && (payload.text || payload.memoryText)) || '').replace(/\s+/g, ' ').trim().slice(0, 300);
  if (!text) throw new Error('Текст правила не може бути порожнім');
  const list = readAiMemories_();
  const lower = text.toLowerCase();
  const exists = list.some(function(m) { return m.text.toLowerCase() === lower; });
  if (exists) return list;
  const item = {
    id: 'm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
    text: text,
    createdAt: new Date().toISOString().slice(0, 10)
  };
  return writeAiMemories_([item].concat(list));
}

function handleDeleteAiMemory_(payload) {
  const id = String((payload && (payload.id || payload.memoryId)) || '').trim();
  const textLower = String((payload && (payload.text || payload.memoryText)) || '').trim().toLowerCase();
  const list = readAiMemories_();
  const next = list.filter(function(m) {
    if (id && m.id === id) return false;
    if (textLower && m.text.toLowerCase().indexOf(textLower) !== -1) return false;
    return true;
  });
  return writeAiMemories_(next);
}

function normalizeImageMime_(rawMime) {
  const base = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'image/jpg') return 'image/jpeg';
  return SUPPORTED_IMAGE_MIMES.indexOf(base) !== -1 ? base : 'image/jpeg';
}

function normalizeAudioMime_(rawMime) {
  const base = String(rawMime || '').split(';')[0].trim().toLowerCase();
  if (base === 'audio/mp4' || base === 'video/mp4' || base === 'audio/x-m4a' || base === 'audio/mp4a-latm') {
    return 'audio/m4a';
  }
  if (base === 'video/webm') return 'audio/webm';
  return SUPPORTED_AUDIO_MIMES.indexOf(base) !== -1 ? base : 'audio/webm';
}

function getUkWeekday_(dateStr) {
  const ukDays = ['неділя', 'понеділок', 'вівторок', 'середа', 'четвер', 'пʼятниця', 'субота'];
  const p = String(dateStr || '').split('-').map(Number);
  if (p.length !== 3 || isNaN(p[0]) || isNaN(p[1]) || isNaN(p[2])) return '';
  const dt = new Date(p[0], p[1] - 1, p[2], 12, 0, 0);
  return ukDays[dt.getDay()] || '';
}

function extractInteractionText_(data) {
  const steps = data && Array.isArray(data.steps) ? data.steps : [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (!step || step.type !== 'model_output' || !Array.isArray(step.content)) continue;
    for (let j = 0; j < step.content.length; j++) {
      const part = step.content[j];
      if (part && part.type === 'text' && part.text) return String(part.text);
    }
  }
  const outputs = data && Array.isArray(data.outputs) ? data.outputs : [];
  for (let k = outputs.length - 1; k >= 0; k--) {
    const out = outputs[k];
    if (out && out.type === 'text' && out.text) return String(out.text);
  }
  return '';
}

function extractApiError_(resp, cand) {
  if (cand && cand.error && cand.error.message) return String(cand.error.message);
  if (Array.isArray(cand) && cand[0] && cand[0].error && cand[0].error.message) return String(cand[0].error.message);
  if (cand && cand.message) return String(cand.message);
  const code = resp.getResponseCode();
  const raw = String(resp.getContentText() || '').replace(/\s+/g, ' ').trim().slice(0, 180);
  return 'HTTP ' + code + (raw ? ': ' + raw : '');
}

function extractJsonFromText_(text) {
  let clean = String(text || '').trim();
  clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try {
    return JSON.parse(clean);
  } catch (_) {
    const first = clean.indexOf('{');
    const last = clean.lastIndexOf('}');
    if (first !== -1 && last > first) {
      return JSON.parse(clean.slice(first, last + 1));
    }
    throw new Error('Не вдалося розібрати JSON відповідь Gemini');
  }
}

function sendInteractionRequest_(apiKey, modelName, inputParts, schema) {
  const respFormat = { type: 'text', mime_type: 'application/json' };
  if (schema) respFormat.schema = schema;
  const reqBody = {
    model: modelName,
    store: false,
    input: inputParts,
    response_format: respFormat,
    generation_config: {
      thinking_level: modelName.indexOf('lite') !== -1 ? 'minimal' : 'low'
    }
  };
  const resp = UrlFetchApp.fetch(GEMINI_INTERACTIONS_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: {
      'x-goog-api-key': apiKey,
      'Api-Revision': GEMINI_API_REVISION
    },
    payload: JSON.stringify(reqBody),
    muteHttpExceptions: true
  });
  const code = resp.getResponseCode();
  let cand = null;
  try { cand = JSON.parse(resp.getContentText()); } catch (_) { cand = null; }
  return { code: code, cand: cand, resp: resp };
}

function callGeminiStructured_(apiKey, inputParts, schema) {
  let parsedResp = null;
  let lastErr = '';
  for (let mIdx = 0; mIdx < GEMINI_VOICE_MODELS.length; mIdx++) {
    const modelName = GEMINI_VOICE_MODELS[mIdx];
    let attempt = sendInteractionRequest_(apiKey, modelName, inputParts, schema);
    if (attempt.code === 400 && schema) {
      attempt = sendInteractionRequest_(apiKey, modelName, inputParts, null);
    }

    if (attempt.code >= 200 && attempt.code < 300 && attempt.cand) {
      parsedResp = attempt.cand;
      break;
    }

    const errMsg = extractApiError_(attempt.resp, attempt.cand);
    lastErr = errMsg;
    const isRetryable = attempt.code === 400 || attempt.code === 404 || attempt.code === 429 || attempt.code >= 500 ||
      /high demand|overloaded|unavailable/i.test(errMsg);
    if (!isRetryable) throw new Error('Gemini: ' + errMsg);
  }

  if (!parsedResp) throw new Error('Gemini: ' + (lastErr || 'Моделі тимчасово перевантажені'));

  const jsonText = extractInteractionText_(parsedResp);
  if (!jsonText) throw new Error('Gemini не повернув відповідь');
  return extractJsonFromText_(jsonText);
}

function buildVoicePrompt_(todayDate, defaultStatus) {
  const weekday = getUkWeekday_(todayDate);
  return [
    'Ти — асистент персонального Kanban-трекера задач українською мовою.',
    'Сьогодні: ' + todayDate + (weekday ? ' (' + weekday + ')' : '') + '.',
    'Прослухай аудіо та виділи всі згадані задачі.',
    'Правила:',
    '1. Якщо в аудіо згадано кілька окремих справ — створи окремий об’єкт у масиві tasks для кожної.',
    '2. Назву task формулюй коротко і чітко українською (дієслово + суть).',
    '3. Сфера (sphere): "Крипта", "Навчання", або "Життя".',
    '4. Статус (status): "Фокус", "Short", "Mid", "Long", "Sort". Якщо неясно — постав "' + defaultStatus + '".',
    '5. Пріоритет (priority): "Високий", "Низький", або "Середній".',
    '6. Відносні дати переведи у YYYY-MM-DD відносно ' + todayDate + '.',
    '7. Час у форматі HH:mm (24h), якщо згадано, інакше "".',
    '8. Деталі, суми, посилання або #теги клади в notes; підпункти — у checklist.',
    '9. Якщо аудіо порожнє або нерозбірливе — поверни tasks: [].'
  ].join('\n');
}

function sanitizeVoiceTask_(raw, defaultStatus) {
  const title = String(raw && raw.task || '').trim();
  if (!title) return null;
  const activeStatuses = ['Sort', 'Short', 'Mid', 'Long', 'Фокус'];
  const rawStatus = normalizeStatus_(raw.status, defaultStatus);
  const status = activeStatuses.indexOf(rawStatus) !== -1 ? rawStatus : defaultStatus;
  const checklist = Array.isArray(raw.checklist)
    ? raw.checklist.map(function(c) { return String(c || '').trim(); }).filter(Boolean).slice(0, 15)
    : [];

  return {
    task: title,
    sphere: sanitizeEnum_(raw.sphere, VALID_SPHERES, 'Життя'),
    status: status,
    priority: sanitizeEnum_(raw.priority, VALID_PRIORITIES, 'Середній'),
    deadline: normalizeDateInput_(raw.deadline),
    time: normalizeTimeInput_(raw.time),
    notes: String(raw.notes || '').trim(),
    checklist: checklist
  };
}

function handleVoiceParse_(payload) {
  const apiKey = getGeminiKey_();
  if (!apiKey) throw new Error('Спочатку додайте Gemini API ключ у Налаштуваннях');

  const rawB64 = String(payload && payload.audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!rawB64) throw new Error('Аудіозапис порожній');
  if (rawB64.length > MAX_VOICE_BASE64_LEN) throw new Error('Занадто довгий аудіозапис (спробуйте коротше, до 1 хв)');

  const mimeType = normalizeAudioMime_(payload && payload.mimeType);
  const tz = Session.getScriptTimeZone();
  const todayDate = normalizeDateInput_(payload && payload.todayDate) || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const rawDef = normalizeStatus_(payload && payload.defaultStatus, 'Фокус');
  const defaultStatus = rawDef === 'Готово' ? 'Фокус' : rawDef;

  const schema = {
    type: 'object',
    properties: {
      transcript: { type: 'string' },
      tasks: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            task: { type: 'string' },
            sphere: { type: 'string', enum: ['Крипта', 'Навчання', 'Життя'] },
            status: { type: 'string', enum: ['Sort', 'Short', 'Mid', 'Long', 'Фокус'] },
            priority: { type: 'string', enum: ['Високий', 'Середній', 'Низький'] },
            deadline: { type: 'string' },
            time: { type: 'string' },
            notes: { type: 'string' },
            checklist: { type: 'array', items: { type: 'string' } }
          },
          required: ['task', 'sphere', 'status', 'priority']
        }
      }
    },
    required: ['transcript', 'tasks']
  };

  const result = callGeminiStructured_(apiKey, [
    { type: 'text', text: buildVoicePrompt_(todayDate, defaultStatus) },
    { type: 'audio', data: rawB64, mime_type: mimeType }
  ], schema);

  const tasks = (Array.isArray(result.tasks) ? result.tasks : [])
    .map(function(item) { return sanitizeVoiceTask_(item, defaultStatus); })
    .filter(Boolean);

  return {
    transcript: String(result.transcript || '').trim(),
    tasks: tasks
  };
}

function formatContextForAi_(todayDate, rawCtx) {
  let tasks = rawCtx && Array.isArray(rawCtx.tasks) ? rawCtx.tasks : null;
  let journal = rawCtx && rawCtx.journal ? rawCtx.journal : null;
  if (!tasks || !journal) {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    if (!tasks) tasks = readCurrentTasks_(ss);
    if (!journal) journal = readJournalPayload_(ss);
  }

  const activeView = String((rawCtx && rawCtx.activeView) || 'board').trim();
  const memories = readAiMemories_();
  const lines = ['АКТИВНА ВКЛАДКА: ' + activeView];
  if (memories.length) {
    lines.push('\nПОСТІЙНА ПАМʼЯТЬ КОРИСТУВАЧА (обовʼязково враховуй):');
    memories.forEach(function(m) {
      lines.push('[id=' + m.id + '] ' + m.text);
    });
  }
  lines.push('\nПОТОЧНІ ЗАДАЧІ НА ДОШЦІ:');
  const capped = (tasks || []).slice(0, 100);
  if (!capped.length) {
    lines.push('(задач поки немає)');
  } else {
    for (let i = 0; i < capped.length; i++) {
      const t = capped[i];
      const noteSnippet = String(t.notes || '').replace(/\r?\n/g, ' ⏎ ').slice(0, 220);
      lines.push(
        '[row=' + t.row + '] "' + String(t.task || '') + '"' +
        ' | статус=' + (t.status || '') +
        ' | сфера=' + (t.sphere || '') +
        ' | пріоритет=' + (t.priority || '') +
        ' | дедлайн=' + (t.deadline || '-') +
        ' | час=' + (t.time || '-') +
        ' | done=' + Boolean(t.done) +
        (noteSnippet ? ' | нотатки="' + noteSnippet + '"' : '')
      );
    }
  }

  const habits = Array.isArray(journal && journal.habits) ? journal.habits : [];
  lines.push('\nЗВИЧКИ:');
  if (!habits.length) {
    lines.push('(звичок немає)');
  } else {
    for (let i = 0; i < habits.length; i++) {
      lines.push('[id=' + habits[i].id + '] "' + habits[i].name + '" (' + (habits[i].active === false ? 'прихована' : 'активна') + ')');
    }
  }

  const ym = todayDate.slice(0, 7);
  const mFocus = (journal && journal.monthFocus && journal.monthFocus[ym]) || '';
  const mReview = (journal && journal.monthReview && journal.monthReview[ym]) || '';
  const selectedDay = (rawCtx && normalizeDateInput_(rawCtx.dayDate)) || todayDate;
  lines.push('\nЩОДЕННИК (вибраний день: ' + selectedDay + ', місяць: ' + ym + '):');
  if (mFocus) lines.push('Фокус місяця (' + ym + '): ' + mFocus.slice(0, 250));
  if (mReview) lines.push('Підсумки місяця (' + ym + '): ' + mReview.slice(0, 250));

  const entries = (journal && journal.entries) || {};
  const datesToShow = {};
  datesToShow[todayDate] = true;
  datesToShow[selectedDay] = true;
  Object.keys(entries).sort().reverse().slice(0, 5).forEach(function(d) { datesToShow[d] = true; });
  Object.keys(datesToShow).sort().reverse().forEach(function(d) {
    const e = entries[d];
    if (!e) return;
    lines.push(
      '[' + d + '] оцінка=' + (e.rating || '-') +
      ' | фокус="' + String(e.focus || '').slice(0, 120) + '"' +
      ' | звички=' + (Array.isArray(e.doneHabits) ? e.doneHabits.join(',') : '') +
      (e.wins ? ' | вдалося="' + String(e.wins).slice(0, 100) + '"' : '') +
      (e.blockers ? ' | заважало="' + String(e.blockers).slice(0, 100) + '"' : '')
    );
  });

  const kov = rawCtx && rawCtx.kovcheg && typeof rawCtx.kovcheg === 'object' ? rawCtx.kovcheg : null;
  if (kov) {
    lines.push('\nНЕБЕСНИЙ КОВЧЕГ (поточний стан корабля):');
    lines.push(
      'Рівень Ковчега: ' + (kov.level || 1) + ' (' + (kov.currentXp || 0) + '/' + (kov.nextXp || 180) + ' XP, всього ' + (kov.totalXp || 0) + ' XP)' +
      ' | Ресурси: Деревина=' + ((kov.resources && kov.resources.wood) || 0) +
      ', Есенція=' + ((kov.resources && kov.resources.essence) || 0) +
      ', Кристали=' + ((kov.resources && kov.resources.crystals) || 0)
    );
    lines.push(
      'Курс/Шторм: ' + (kov.stormMode === 'active' ? ('АКТИВНИЙ ШТОРМ "' + kov.stormTitle + '" (' + kov.overdueCount + ' простроч.)') : kov.stormMode === 'shielded' ? 'Щит активний' : 'Штиль') +
      ' | Попутний вітер: серія ' + (kov.tailwindStreak || 0) + ' дн.' + (kov.tailwindBonusPct ? ' (+' + kov.tailwindBonusPct + '% XP)' : '') +
      ' | Відбито штормів: ' + (kov.raidsRepelled || 0) + ' | Дерев у Саду: ' + (kov.treesPlanted || 0)
    );
    if (kov.activeIsland) {
      lines.push(
        'Активний Острів: "' + kov.activeIsland.name + '" (' + kov.activeIsland.tag + ') — ' +
        kov.activeIsland.pct + '% (' + kov.activeIsland.done + '/' + kov.activeIsland.total + ')' +
        ' | Вартовий: ' + kov.activeIsland.guardian + ' (' + kov.activeIsland.guardianHp + '/' + kov.activeIsland.guardianMaxHp + ' HP)'
      );
    }
    if (kov.strongestStat || kov.weakestStat) {
      lines.push('Октагон: найсильніша=' + (kov.strongestStat || '-') + ' | найслабша=' + (kov.weakestStat || '-'));
    }
  }

  return lines.join('\n');
}

function buildAiCommandPrompt_(todayDate, defaultStatus, contextText, history) {
  const weekday = getUkWeekday_(todayDate);
  const obs = getObsidianConfig_();
  const hubsFormatted = (obs.hubs || []).map(function(h) { return '[[' + h + ']]'; }).join(', ');
  const histLines = [];
  if (Array.isArray(history) && history.length) {
    histLines.push('НЕДАВНЯ ІСТОРІЯ ДІАЛОГУ:');
    history.slice(-6).forEach(function(h) {
      if (!h || !h.text) return;
      const roleLabel = h.role === 'assistant' ? 'Асистент' : 'Користувач';
      histLines.push(roleLabel + ': ' + String(h.text).replace(/\s+/g, ' ').trim().slice(0, 300));
    });
    histLines.push('');
  }

  return [
    'Ти — Штурман-Квартермейстер «Небесного Ковчега» у персональному кокпіті «Задачі PRO» (Kanban-дошка + Щоденник + Звички + Правила + Планування + Obsidian PKM + Ковчег).',
    'Стиль: спокійний, чіткий тактик українською мовою. Звертайся до користувача «Капітане», спирайся на реальний стан Ковчега (курс, Острови, Вартовий, Шторм Інерції, Попутний вітер, ресурси) та задач — лаконічно, без зайвого пафосу й води.',
    'Сьогодні: ' + todayDate + (weekday ? ' (' + weekday + ')' : '') + '. Статус за замовчуванням для нових задач: "' + defaultStatus + '".',
    '',
    contextText,
    '',
    histLines.join('\n'),
    'ПРАВИЛА РОБОТИ:',
    '1. Зрозумій голосову команду, текст або прикріплений скріншот. Можна сформувати 1 або кілька дій у масиві actions.',
    '2. Маршрутизація потоку думок:',
    '   - Конкретна дія, справа або подія з часом/дедлайном → task_create.',
    '   - Оцінка дня, звички, вечірній підсумок або фокус дня → journal_day.',
    '   - Ідея, роздум, інсайт, план на майбутнє → note_create.',
    '   - Прохання "запамʼятай / завжди роби так / врахуй на майбутнє" → memory_save.',
    '   - Прохання "забудь правило / видали з памʼяті" → memory_delete.',
    '3. Обирай точні row, habitId або memoryId зі списку вище. НІКОЛИ не вигадуй неіснуючий row.',
    '4. Відповідь reply — коротка, жива, по суті українською (1–3 речення). Якщо користувач просто питає (напр. "що горить?"), поверни actions: [] і дай змістовну відповідь у reply.',
    '5. Типи дій (type):',
    '   - task_create: task, sphere ("Крипта"|"Навчання"|"Життя"), status ("Sort"|"Short"|"Mid"|"Long"|"Фокус"), priority ("Високий"|"Середній"|"Низький"), deadline (YYYY-MM-DD), time (HH:mm), notes, checklist (array of strings), pinned (bool).',
    '   - task_update: row (int), лише змінювані поля (task, sphere, status, priority, deadline, time, notes, notesAppend, checklistAdd, checklistRemove, checklistToggle, pinned, clearDeadline, clearTime, clearNotes).',
    '   - task_done: row (int), done (bool).',
    '   - task_delete: row (int) — лише при явному проханні видалити.',
    '   - journal_day: date (YYYY-MM-DD), focus, rating (1..10), wins, blockers, habitsMarkDone (array), habitsMarkUndone (array), clearFocus/clearWins/clearBlockers/clearRating.',
    '   - journal_month: ym (YYYY-MM), monthFocus, monthReview, clearMonthFocus/clearMonthReview.',
    '   - habit_create (habitName), habit_rename (habitId, habitName), habit_toggle (habitId, active), habit_delete (habitId).',
    '   - note_create: noteTitle, noteBody, noteTags (1–4 теги без #), noteLinks (1–3 хаби ЛИШЕ з: ' + hubsFormatted + ').',
    '   - memory_save: memoryText (чітке коротке правило до 250 символів).',
    '   - memory_delete: memoryId (точний id із памʼяті) або memoryText.',
    '6. Кожна дія має короткий зрозумілий summary українською. Відносні дати рахуй від ' + todayDate + '.',
    '',
    'ФОРМАТ ВІДПОВІДІ (поверни СУВОРО валідний JSON без markdown-огорток):',
    '{"transcript":"розпізнана мова або короткий підсумок запиту","reply":"коротка відповідь українською","actions":[{"type":"...","summary":"..."}]}'
  ].join('\n');
}

function sanitizeStrList_(arr, maxItems) {
  if (!Array.isArray(arr)) return [];
  return arr.map(function(x) { return String(x || '').trim(); }).filter(Boolean).slice(0, maxItems || 15);
}

function sanitizeAiAction_(raw, defaultStatus, todayDate) {
  if (!raw || typeof raw !== 'object') return null;
  const type = String(raw.type || '').trim();
  if (AI_ACTION_TYPES.indexOf(type) === -1) return null;

  const summary = String(raw.summary || '').trim().slice(0, 140);
  const rowNum = Number(raw.row);
  const validRow = Number.isInteger(rowNum) && rowNum >= 2 ? rowNum : 0;

  if (type === 'task_delete' || type === 'task_done') {
    if (!validRow) return null;
    return {
      type: type,
      summary: summary,
      row: validRow,
      done: type === 'task_done' ? raw.done !== false : false
    };
  }

  if (type === 'task_create') {
    const title = String(raw.task || '').trim();
    if (!title) return null;
    const activeStatuses = ['Sort', 'Short', 'Mid', 'Long', 'Фокус'];
    const normStatus = normalizeStatus_(raw.status, defaultStatus);
    return {
      type: type,
      summary: summary || ('Створити: ' + title),
      task: title,
      sphere: sanitizeEnum_(raw.sphere, VALID_SPHERES, 'Життя'),
      status: activeStatuses.indexOf(normStatus) !== -1 ? normStatus : defaultStatus,
      priority: sanitizeEnum_(raw.priority, VALID_PRIORITIES, 'Середній'),
      deadline: normalizeDateInput_(raw.deadline),
      time: normalizeTimeInput_(raw.time),
      notes: String(raw.notes || '').trim(),
      checklist: sanitizeStrList_(raw.checklist, 15),
      pinned: raw.pinned === true
    };
  }

  if (type === 'task_update') {
    if (!validRow) return null;
    const rawSph = String(raw.sphere || '').trim();
    const rawSt = String(raw.status || '').trim();
    const rawPr = String(raw.priority || '').trim();
    return {
      type: type,
      summary: summary,
      row: validRow,
      task: String(raw.task || '').trim(),
      sphere: VALID_SPHERES.indexOf(rawSph) !== -1 ? rawSph : '',
      status: VALID_STATUSES.indexOf(rawSt) !== -1 ? rawSt : '',
      priority: VALID_PRIORITIES.indexOf(rawPr) !== -1 ? rawPr : '',
      deadline: normalizeDateInput_(raw.deadline),
      time: normalizeTimeInput_(raw.time),
      notes: String(raw.notes || '').trim(),
      notesAppend: String(raw.notesAppend || '').trim(),
      checklistAdd: sanitizeStrList_(raw.checklistAdd, 15),
      checklistRemove: sanitizeStrList_(raw.checklistRemove, 15),
      checklistToggle: sanitizeStrList_(raw.checklistToggle, 15),
      hasPinnedChange: typeof raw.pinned === 'boolean',
      pinned: raw.pinned === true,
      clearDeadline: raw.clearDeadline === true,
      clearTime: raw.clearTime === true,
      clearNotes: raw.clearNotes === true
    };
  }

  if (type === 'journal_day') {
    const num = Number(raw.rating);
    const rating = Number.isFinite(num) && num >= 1 && num <= 10 ? Math.round(num) : null;
    return {
      type: type,
      summary: summary,
      date: normalizeDateInput_(raw.date) || todayDate,
      focus: String(raw.focus || '').trim(),
      rating: rating,
      wins: String(raw.wins || '').trim(),
      blockers: String(raw.blockers || '').trim(),
      habitsMarkDone: sanitizeStrList_(raw.habitsMarkDone, 15),
      habitsMarkUndone: sanitizeStrList_(raw.habitsMarkUndone, 15),
      clearFocus: raw.clearFocus === true,
      clearWins: raw.clearWins === true,
      clearBlockers: raw.clearBlockers === true,
      clearRating: raw.clearRating === true
    };
  }

  if (type === 'journal_month') {
    const ym = /^\d{4}-\d{2}$/.test(String(raw.ym || '').trim()) ? String(raw.ym).trim() : todayDate.slice(0, 7);
    return {
      type: type,
      summary: summary,
      ym: ym,
      monthFocus: String(raw.monthFocus || '').trim(),
      monthReview: String(raw.monthReview || '').trim(),
      clearMonthFocus: raw.clearMonthFocus === true,
      clearMonthReview: raw.clearMonthReview === true
    };
  }

  if (type === 'note_create') {
    const noteTitle = String(raw.noteTitle || raw.title || '').trim().slice(0, 140);
    const noteBody = String(raw.noteBody || raw.body || '').trim().slice(0, 4000);
    if (!noteTitle && !noteBody) return null;
    const finalTitle = noteTitle || noteBody.slice(0, 60);
    const noteTags = normalizeObsidianTagsList_(raw.noteTags || raw.tags);
    const noteLinks = normalizeObsidianLinksList_(raw.noteLinks || raw.links);
    return {
      type: type,
      summary: summary || ('Нотатка в Obsidian: ' + finalTitle),
      noteTitle: finalTitle,
      noteBody: noteBody,
      noteTags: noteTags,
      noteLinks: noteLinks
    };
  }

  if (type === 'memory_save') {
    const memoryText = String(raw.memoryText || raw.text || raw.content || '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (!memoryText) return null;
    return {
      type: type,
      summary: summary || ('Запамʼятати: ' + memoryText.slice(0, 60)),
      memoryText: memoryText
    };
  }

  if (type === 'memory_delete') {
    const memoryId = String(raw.memoryId || raw.id || '').trim().slice(0, 64);
    const memoryText = String(raw.memoryText || raw.text || '').trim().slice(0, 200);
    if (!memoryId && !memoryText) return null;
    return {
      type: type,
      summary: summary || 'Видалити правило з памʼяті',
      memoryId: memoryId,
      memoryText: memoryText
    };
  }

  const habitId = String(raw.habitId || '').trim().slice(0, 32);
  const habitName = String(raw.habitName || '').trim().slice(0, 60);
  if (type === 'habit_create' && !habitName) return null;
  if (type === 'habit_rename' && (!habitId || !habitName)) return null;
  if ((type === 'habit_toggle' || type === 'habit_delete') && !habitId && !habitName) return null;
  return {
    type: type,
    summary: summary,
    habitId: habitId,
    habitName: habitName,
    active: raw.active !== false
  };
}

function handleAiCommand_(payload) {
  const apiKey = getGeminiKey_();
  if (!apiKey) throw new Error('Спочатку додайте Gemini API ключ у Налаштуваннях');

  const cleanText = String(payload && payload.text || '').trim().slice(0, 4000);
  const rawB64 = String(payload && payload.audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  const rawImages = Array.isArray(payload && payload.images) ? payload.images.slice(0, 4) : [];
  if (!cleanText && !rawB64 && !rawImages.length) throw new Error('Введіть команду, запишіть голос або прикріпіть скріншот');
  if (rawB64.length > MAX_VOICE_BASE64_LEN) throw new Error('Занадто довгий аудіозапис (спробуйте коротше, до 1 хв)');

  const tz = Session.getScriptTimeZone();
  const todayDate = normalizeDateInput_(payload && payload.todayDate) || Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
  const rawDef = normalizeStatus_(payload && payload.defaultStatus, 'Фокус');
  const defaultStatus = rawDef === 'Готово' ? 'Фокус' : rawDef;
  const contextText = formatContextForAi_(todayDate, payload && payload.context);
  const history = Array.isArray(payload && payload.history) ? payload.history : [];

  const parts = [{ type: 'text', text: buildAiCommandPrompt_(todayDate, defaultStatus, contextText, history) }];
  if (rawB64) {
    parts.push({ type: 'audio', data: rawB64, mime_type: normalizeAudioMime_(payload && payload.mimeType) });
  }
  for (let i = 0; i < rawImages.length; i++) {
    const imgItem = rawImages[i];
    let rawImgData = '';
    let rawImgMime = '';
    if (typeof imgItem === 'string') {
      const m = imgItem.match(/^data:([^;]+);base64,(.+)$/);
      rawImgMime = m ? m[1] : 'image/jpeg';
      rawImgData = m ? m[2] : imgItem;
    } else if (imgItem && typeof imgItem === 'object') {
      const str = String(imgItem.data || '');
      const m = str.match(/^data:([^;]+);base64,(.+)$/);
      rawImgMime = imgItem.mimeType || (m ? m[1] : 'image/jpeg');
      rawImgData = m ? m[2] : str;
    }
    const cleanImg = String(rawImgData || '').trim();
    if (!cleanImg) continue;
    if (cleanImg.length > MAX_IMAGE_BASE64_LEN) {
      throw new Error('Одне із зображень занадто велике (спробуйте менший скріншот)');
    }
    parts.push({ type: 'image', data: cleanImg, mime_type: normalizeImageMime_(rawImgMime) });
  }
  if (cleanText) {
    parts.push({ type: 'text', text: 'Команда користувача:\n' + cleanText });
  }

  const result = callGeminiStructured_(apiKey, parts, null);
  const actions = (Array.isArray(result.actions) ? result.actions : [])
    .map(function(item) { return sanitizeAiAction_(item, defaultStatus, todayDate); })
    .filter(Boolean);

  return {
    transcript: String(result.transcript || '').trim(),
    reply: String(result.reply || '').trim() || (actions.length ? 'Ось план змін — перевір і підтвердь.' : 'Готово.'),
    actions: actions
  };
}

function handleAiTranscribe_(payload) {
  const apiKey = getGeminiKey_();
  if (!apiKey) throw new Error('Спочатку додайте Gemini API ключ у Налаштуваннях');
  const rawB64 = String(payload && payload.audioBase64 || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!rawB64) throw new Error('Аудіозапис порожній');
  if (rawB64.length > MAX_VOICE_BASE64_LEN) throw new Error('Занадто довгий аудіозапис (до 1 хв)');

  const parts = [
    {
      type: 'text',
      text: 'Розшифруй це голосове повідомлення дослівно українською (або мовою оригіналу, якщо там суржик/інші терміни), розстав розділові знаки. Поверни СУВОРО валідний JSON без markdown: {"transcript":"розшифрований текст"}'
    },
    { type: 'audio', data: rawB64, mime_type: normalizeAudioMime_(payload && payload.mimeType) }
  ];
  const result = callGeminiStructured_(apiKey, parts, null);
  return { transcript: String(result.transcript || '').trim() };
}

function handleAnalyzeJournalDay_(payload) {
  const apiKey = getGeminiKey_();
  if (!apiKey) throw new Error('Спочатку додайте Gemini API ключ у Налаштуваннях');

  const p = payload || {};
  const dateStr = String(p.date || '').trim();
  const weekday = getUkWeekday_(dateStr);
  const note = String(p.note || '').trim().slice(0, 6000);
  const wins = String(p.wins || '').trim().slice(0, 1500);
  const blockers = String(p.blockers || '').trim().slice(0, 1500);
  const focus = String(p.focus || '').trim().slice(0, 300);
  const monthFocus = String(p.monthFocus || '').trim().slice(0, 1000);
  const rating = (p.rating !== null && p.rating !== undefined && p.rating !== '') ? Number(p.rating) : null;

  if (!note && !wins && !blockers && !focus) {
    throw new Error('Напишіть хоча б кілька речень у «Запис дня» або підсумок, щоб зробити аналіз');
  }

  const doneHabits = Array.isArray(p.doneHabits) ? p.doneHabits.slice(0, 20) : [];
  const missedHabits = Array.isArray(p.missedHabits) ? p.missedHabits.slice(0, 20) : [];
  const tasksDone = Array.isArray(p.tasksDone) ? p.tasksDone.slice(0, 12) : [];
  const tasksOpen = Array.isArray(p.tasksOpen) ? p.tasksOpen.slice(0, 12) : [];
  const recentDays = Array.isArray(p.recentDays) ? p.recentDays.slice(0, 7) : [];

  const ctxLines = [
    'Дата: ' + (dateStr || 'сьогодні') + (weekday ? ' (' + weekday + ')' : ''),
    rating ? ('Оцінка дня: ' + rating + '/10') : 'Оцінка дня: не вказана',
    focus ? ('Фокус дня: ' + focus) : '',
    monthFocus ? ('Фокус місяця:\n' + monthFocus) : '',
    doneHabits.length ? ('Виконані звички: ' + doneHabits.join(', ')) : '',
    missedHabits.length ? ('Пропущені звички: ' + missedHabits.join(', ')) : '',
    tasksDone.length ? ('Закриті задачі: ' + tasksDone.join('; ')) : '',
    tasksOpen.length ? ('Активні/прострочені задачі: ' + tasksOpen.join('; ')) : '',
    wins ? ('Що вдалося:\n' + wins) : '',
    blockers ? ('Що заважало:\n' + blockers) : '',
    note ? ('Вільний запис дня:\n' + note) : ''
  ].filter(Boolean);

  if (recentDays.length) {
    const histLines = recentDays.map(function(d) {
      const bits = [String(d.date || '')];
      if (d.rating) bits.push('оцінка ' + d.rating + '/10');
      if (d.habits) bits.push('звички ' + d.habits);
      if (d.focus) bits.push('фокус: ' + String(d.focus).slice(0, 80));
      if (d.blockers) bits.push('заважало: ' + String(d.blockers).slice(0, 100));
      if (d.note) bits.push('запис: ' + String(d.note).slice(0, 140));
      return '- ' + bits.join(' | ');
    });
    ctxLines.push('Контекст попередніх днів (для пошуку патернів):\n' + histLines.join('\n'));
  }

  const prompt = [
    'Ти — уважний, чесний і практичний особистий коуч та аналітик щоденника.',
    'Проаналізуй запис користувача за день у контексті його звичок, задач, фокусу місяця та попередніх днів.',
    'Пиши живою українською, на «ти», конкретно, без води, без шаблонних компліментів і канцеляризмів.',
    'Поверни СУВОРО валідний JSON без markdown-обгортки за такою структурою:',
    '{',
    '  "state": "1-2 речення про емоційний/енергетичний стан і головну причину такого тону дня",',
    '  "insight": "2-3 речення: головний інсайт, повторюваний патерн або сліпа зона (спирайся на факти з тексту, звичок, задач чи попередніх днів)",',
    '  "steps": ["1-й конкретний реалістичний крок на завтра", "2-й крок на завтра (за потреби)"],',
    '  "questions": ["1 сильне чесне питання для саморефлексії", "2-ге питання (за потреби)"]',
    '}'
  ].join('\n');

  const parts = [
    { type: 'text', text: prompt },
    { type: 'text', text: ctxLines.join('\n\n') }
  ];

  const result = callGeminiStructured_(apiKey, parts, null);
  const stateTxt = String(result.state || '').trim();
  const insightTxt = String(result.insight || '').trim();
  const steps = Array.isArray(result.steps)
    ? result.steps.map(function(s) { return String(s || '').trim(); }).filter(Boolean).slice(0, 3)
    : [];
  const questions = Array.isArray(result.questions)
    ? result.questions.map(function(q) { return String(q || '').trim(); }).filter(Boolean).slice(0, 3)
    : [];

  const sections = [];
  if (stateTxt) sections.push('Стан і емоції:\n' + stateTxt);
  if (insightTxt) sections.push('Інсайт і патерн:\n' + insightTxt);
  if (steps.length) sections.push('Кроки на завтра:\n' + steps.map(function(s) { return '• ' + s; }).join('\n'));
  if (questions.length) sections.push('Питання для рефлексії:\n' + questions.map(function(q) { return '• ' + q; }).join('\n'));

  const analysis = sections.join('\n\n').trim();
  if (!analysis) throw new Error('Gemini повернув порожній аналіз. Спробуйте ще раз.');
  return { analysis: analysis };
}
