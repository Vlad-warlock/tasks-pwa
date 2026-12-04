/**
 * Синхронізація задач та Канбан-дошок з Obsidian vault
 * (Дневник/Задачи/Kanban доски/Работа.md, Жизнь.md, Датируемые.md) через GitHub REST API.
 * Сумісний з форматом плагінів obsidian-kanban та obsidian-tasks-plugin.
 */

const OBST_DIR = 'Дневник/Задачи/Kanban доски';
const OBST_BOARDS = {
  work: {
    key: 'work',
    path: OBST_DIR + '/Работа.md',
    rowBase: 10000,
    defaultSphere: 'Крипта',
    focusCol: 'Фокус'
  },
  life: {
    key: 'life',
    path: OBST_DIR + '/Жизнь.md',
    rowBase: 20000,
    defaultSphere: 'Життя',
    focusCol: 'Focus'
  }
};
const OBST_DATED_PATH = OBST_DIR + '/Датируемые.md';
const OBST_TAG_RE = /(?:^|\s)(#[a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_\/-]{1,40})/g;

/* ======================== Чистий парсер і серіалізатор ======================== */

function obsTNormalizeRepeat_(rawText) {
  const s = String(rawText || '').trim().toLowerCase();
  if (!s) return '';
  if (/every\s+day/.test(s)) return '[repeat:daily]';
  const everyN = s.match(/every\s+(\d+)\s+days?/);
  if (everyN) return '[repeat:every_n:' + everyN[1] + ']';
  if (/every\s+week/.test(s)) return '[repeat:weekly]';
  if (/every\s+month/.test(s)) return '[repeat:monthly]';
  return '';
}

function obsTCollectTags_(str) {
  const tags = [];
  const seen = {};
  OBST_TAG_RE.lastIndex = 0;
  let m;
  const src = String(str || '');
  while ((m = OBST_TAG_RE.exec(src)) !== null) {
    const tag = m[1];
    const low = tag.toLowerCase();
    if (!seen[low]) {
      seen[low] = true;
      tags.push(tag);
    }
  }
  return tags;
}

function obsTParseCard_(rawLines, lineNo, colName, boardCfg) {
  const first = String((rawLines && rawLines[0]) || '');
  const m = first.match(/^-\s*\[([ xX])\]\s*(.*)$/);
  const done = m ? m[1].toLowerCase() === 'x' : false;
  let head = m ? m[2] : first;

  let completedDate = '';
  const cm = head.match(/✅\s*(\d{4}-\d{2}-\d{2})/);
  if (cm) {
    completedDate = cm[1];
    head = head.replace(/✅\s*\d{4}-\d{2}-\d{2}/g, ' ');
  }

  let deadline = '';
  const dm = head.match(/📅\s*(\d{4}-\d{2}-\d{2})/);
  if (dm) {
    deadline = dm[1];
    head = head.replace(/📅\s*\d{4}-\d{2}-\d{2}/g, ' ');
  }

  let time = '';
  const tm = head.match(/⏰\s*(\d{1,2}):(\d{2})/);
  if (tm) {
    time = String(Math.min(23, Math.max(0, Number(tm[1])))).padStart(2, '0') + ':' + tm[2];
    head = head.replace(/⏰\s*\d{1,2}:\d{2}/g, ' ');
  }

  let priority = 'Середній';
  if (head.indexOf('⏫') !== -1) priority = 'Високий';
  else if (head.indexOf('🔽') !== -1) priority = 'Низький';
  head = head.replace(/[⏫🔼🔽]/g, ' ');

  let mappedRepeat = '';
  const rm = head.match(/🔁\s*([^#\n]+)/);
  if (rm) {
    mappedRepeat = obsTNormalizeRepeat_(rm[1]);
    head = head.replace(/🔁\s*[^#\n]+/g, ' ');
  }

  const inlineTags = obsTCollectTags_(head);
  if (inlineTags.length) {
    head = head.replace(OBST_TAG_RE, ' ');
  }
  const task = head.replace(/\s{2,}/g, ' ').trim();

  let inCalendar = false;
  const noteLines = [];
  for (let i = 1; i < rawLines.length; i++) {
    const stripped = String(rawLines[i] || '').replace(/^(?:\t|  ?)/, '');
    if (stripped.trim() === '[cal]') {
      inCalendar = true;
      continue;
    }
    noteLines.push(stripped);
  }

  while (noteLines.length && !noteLines[0].trim()) noteLines.shift();
  while (noteLines.length && !noteLines[noteLines.length - 1].trim()) noteLines.pop();

  const existingNotesStr = noteLines.join('\n');
  const existingTags = obsTCollectTags_(existingNotesStr);
  const existingTagSet = {};
  for (let i = 0; i < existingTags.length; i++) {
    existingTagSet[existingTags[i].toLowerCase()] = true;
  }

  const missingTags = [];
  for (let i = 0; i < inlineTags.length; i++) {
    if (!existingTagSet[inlineTags[i].toLowerCase()]) {
      existingTagSet[inlineTags[i].toLowerCase()] = true;
      missingTags.push(inlineTags[i]);
    }
  }
  if (missingTags.length) {
    noteLines.push(missingTags.join(' '));
  }
  if (mappedRepeat && !/\[repeat:/i.test(existingNotesStr)) {
    noteLines.push(mappedRepeat);
  }

  const notes = noteLines.join('\n').trim();
  const lowCol = String(colName || '').trim().toLowerCase();

  let sphere = boardCfg ? boardCfg.defaultSphere : 'Крипта';
  if ((boardCfg && boardCfg.key === 'life') || lowCol === 'жизнь') {
    sphere = 'Життя';
  } else if (/#(Навчання|Програмування)/i.test(notes)) {
    sphere = 'Навчання';
  }

  let status = 'Sort';
  if (lowCol === 'archive') status = 'Archive';
  else if (done) status = 'Готово';
  else if (lowCol === 'focus' || lowCol === 'фокус') status = 'Фокус';
  else if (colName === 'Short' || colName === 'Mid' || colName === 'Long' || colName === 'Sort') status = colName;

  const base = boardCfg ? boardCfg.rowBase : 10000;
  return {
    row: base + lineNo,
    done: done,
    sphere: sphere,
    task: task,
    status: status,
    priority: priority,
    deadline: deadline,
    time: time,
    notes: notes,
    inCalendar: inCalendar,
    completedDate: completedDate,
    colName: colName
  };
}

function obsTFormatCard_(item, todayStr) {
  const title = String((item && item.task) || '').replace(/\r?\n/g, ' ').trim();
  let first = '- [' + (item && item.done ? 'x' : ' ') + '] ' + title;
  if (item && item.priority === 'Високий') first += ' ⏫';
  else if (item && item.priority === 'Низький') first += ' 🔽';
  if (item && item.time) first += ' ⏰ ' + item.time;
  if (item && item.deadline) first += ' 📅 ' + item.deadline;
  if (item && item.done) {
    first += ' ✅ ' + (item.completedDate || todayStr);
  }

  const rawNotes = String((item && item.notes) || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const noteLines = rawNotes ? rawNotes.split('\n') : [];
  while (noteLines.length && !noteLines[0].trim()) noteLines.shift();
  while (noteLines.length && !noteLines[noteLines.length - 1].trim()) noteLines.pop();

  if (item && item.sphere === 'Навчання') {
    const hasEduTag = noteLines.some(function(l) { return /#(Навчання|Програмування)/i.test(l); });
    if (!hasEduTag) noteLines.push('#Навчання');
  }
  if (item && item.inCalendar) {
    noteLines.push('[cal]');
  }

  const out = [first];
  for (let i = 0; i < noteLines.length; i++) {
    out.push('\t' + noteLines[i]);
  }
  return out;
}

function obsTTrimOtherLines_(lines) {
  const copy = lines.slice();
  while (copy.length && !copy[0].trim()) copy.shift();
  while (copy.length && !copy[copy.length - 1].trim()) copy.pop();
  return copy;
}

function obsTParseBoard_(text, boardCfg) {
  let src = String(text == null ? '' : text);
  const bom = src.charCodeAt(0) === 0xFEFF ? '\uFEFF' : '';
  if (bom) src = src.slice(1);
  const eol = src.indexOf('\r\n') !== -1 ? '\r\n' : '\n';
  const lines = src.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  let settingsStart = lines.length;
  for (let i = 0; i < lines.length; i++) {
    if (/^%%\s*kanban:settings/.test(lines[i])) {
      settingsStart = i;
      break;
    }
  }

  const preambleLines = [];
  const sections = [];
  let archiveSection = null;
  let hasArchiveSep = false;
  let curSec = null;

  for (let i = 0; i < settingsStart; i++) {
    const line = lines[i];
    const hm = line.match(/^##\s+(.+)$/);
    if (hm) {
      if (curSec) curSec.otherLines = obsTTrimOtherLines_(curSec.otherLines);
      const name = hm[1].trim();
      curSec = {
        name: name,
        headerLine: line,
        cards: [],
        otherLines: []
      };
      if (name.toLowerCase() === 'archive') archiveSection = curSec;
      else sections.push(curSec);
      continue;
    }

    if (!curSec) {
      preambleLines.push(line);
      continue;
    }

    if (line.trim() === '***') {
      hasArchiveSep = true;
      continue;
    }

    if (/^-\s*\[([ xX])\]\s/.test(line)) {
      const startIdx = i;
      const rawLines = [line];
      while (i + 1 < settingsStart && /^(?:\t|  +)/.test(lines[i + 1])) {
        i++;
        rawLines.push(lines[i]);
      }
      curSec.cards.push({
        rawLines: rawLines,
        lineNo: startIdx + 1,
        parsed: obsTParseCard_(rawLines, startIdx + 1, curSec.name, boardCfg)
      });
      continue;
    }

    curSec.otherLines.push(line);
  }
  if (curSec) curSec.otherLines = obsTTrimOtherLines_(curSec.otherLines);

  const footerLines = lines.slice(settingsStart);
  return {
    bom: bom,
    eol: eol,
    preambleLines: preambleLines,
    sections: sections,
    hasArchiveSep: hasArchiveSep,
    archiveSection: archiveSection,
    footerLines: footerLines
  };
}

function obsTUpdateFooterCollapse_(footerLines, activeColCount) {
  const out = footerLines.slice();
  for (let i = 0; i < out.length; i++) {
    if (out[i].indexOf('"list-collapse"') === -1) continue;
    try {
      const obj = JSON.parse(out[i].trim());
      if (obj && Array.isArray(obj['list-collapse'])) {
        while (obj['list-collapse'].length < activeColCount) {
          obj['list-collapse'].push(false);
        }
        out[i] = JSON.stringify(obj);
      }
    } catch (_) {}
    break;
  }
  return out;
}

function obsTSerializeBoard_(board) {
  const out = board.preambleLines.slice();
  while (out.length && !out[out.length - 1].trim()) out.pop();
  if (out.length) out.push('');

  for (let i = 0; i < board.sections.length; i++) {
    const sec = board.sections[i];
    out.push(sec.headerLine, '');
    for (let j = 0; j < sec.cards.length; j++) {
      Array.prototype.push.apply(out, sec.cards[j].rawLines);
    }
    if (sec.otherLines && sec.otherLines.length) {
      Array.prototype.push.apply(out, sec.otherLines);
    }
    out.push('', '');
  }

  if (board.archiveSection || board.hasArchiveSep) {
    out.push('***', '');
    const arch = board.archiveSection || { headerLine: '## Archive', cards: [], otherLines: [] };
    out.push(arch.headerLine, '');
    for (let j = 0; j < arch.cards.length; j++) {
      Array.prototype.push.apply(out, arch.cards[j].rawLines);
    }
    if (arch.otherLines && arch.otherLines.length) {
      Array.prototype.push.apply(out, arch.otherLines);
    }
    out.push('');
  }

  if (board.footerLines && board.footerLines.length) {
    const footer = obsTUpdateFooterCollapse_(board.footerLines, board.sections.length);
    Array.prototype.push.apply(out, footer);
  }

  const joined = out.join('\n');
  return (board.bom || '') + (board.eol === '\r\n' ? joined.replace(/\n/g, '\r\n') : joined);
}

function obsTEnsureSection_(board, colName, insertBeforeName) {
  const targetLow = String(colName || '').trim().toLowerCase();
  for (let i = 0; i < board.sections.length; i++) {
    const secLow = board.sections[i].name.toLowerCase();
    if (secLow === targetLow) return board.sections[i];
    if ((targetLow === 'focus' || targetLow === 'фокус') && (secLow === 'focus' || secLow === 'фокус')) {
      return board.sections[i];
    }
  }
  const sec = { name: colName, headerLine: '## ' + colName, cards: [], otherLines: [] };
  if (insertBeforeName) {
    const beforeLow = String(insertBeforeName).toLowerCase();
    for (let i = 0; i < board.sections.length; i++) {
      if (board.sections[i].name.toLowerCase() === beforeLow) {
        board.sections.splice(i, 0, sec);
        return sec;
      }
    }
  }
  board.sections.push(sec);
  return sec;
}

function obsTFindCardInBoard_(board, row, expectedTask) {
  const numRow = Number(row);
  const exp = String(expectedTask || '').trim();
  for (let i = 0; i < board.sections.length; i++) {
    const sec = board.sections[i];
    for (let j = 0; j < sec.cards.length; j++) {
      const c = sec.cards[j];
      if (c.parsed.row === numRow && (!exp || c.parsed.task === exp)) {
        return { section: sec, cardIdx: j, card: c };
      }
    }
  }
  if (exp) {
    for (let i = 0; i < board.sections.length; i++) {
      const sec = board.sections[i];
      for (let j = 0; j < sec.cards.length; j++) {
        if (sec.cards[j].parsed.task === exp) {
          return { section: sec, cardIdx: j, card: sec.cards[j] };
        }
      }
    }
  }
  return null;
}

function obsTColForStatus_(status, boardCfg, fallbackCol) {
  if (status === 'Фокус') return boardCfg.focusCol;
  if (status === 'Sort' || status === 'Short' || status === 'Mid' || status === 'Long') return status;
  if (status === 'Готово') return fallbackCol || 'Short';
  return 'Sort';
}

/* ======================== GitHub REST API і кеш дошок ======================== */

function isObsidianTasksEnabled_() {
  return Boolean(obsJToken_());
}

function obsTToday_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');
}

function obsTFileCacheKeys_(repo, filePath) {
  const base = 'OBST_F_' + repo + ':' + filePath;
  return { data: base, fresh: base + ':FRESH' };
}

function obsTGetFile_(token, repo, filePath, useCache, allowMissing) {
  const cache = CacheService.getScriptCache();
  const keys = obsTFileCacheKeys_(repo, filePath);
  let cached = null;

  if (useCache) {
    const raw = cache.get(keys.data);
    if (raw) {
      try { cached = JSON.parse(raw); } catch (_) { cached = null; }
    }
    if (cache.get(keys.fresh) && cached && typeof cached.text === 'string') {
      return { exists: Boolean(cached.exists), sha: cached.sha || '', text: cached.text };
    }
  }

  const apiPath = '/repos/' + repo + '/contents/' + encodeGhPath_(filePath);
  const res = obsJGh_(token, 'get', apiPath, {
    etag: useCache && cached && cached.etag ? cached.etag : ''
  });

  if (useCache && res.code === 304 && cached && typeof cached.text === 'string') {
    try { cache.put(keys.fresh, '1', 30); } catch (_) {}
    return { exists: Boolean(cached.exists), sha: cached.sha || '', text: cached.text };
  }

  if (res.code === 404 && allowMissing) {
    const empty = { exists: false, sha: '', text: '', etag: '' };
    if (useCache) {
      try {
        cache.put(keys.data, JSON.stringify(empty), 21600);
        cache.put(keys.fresh, '1', 30);
      } catch (_) {}
    }
    return { exists: false, sha: '', text: '' };
  }

  if (res.code !== 200 || !res.body) {
    obsJThrow_(res, 'читання ' + filePath);
  }

  const text = obsJDecode_(res.body.content);
  const sha = String(res.body.sha || '');
  if (useCache) {
    try {
      cache.put(keys.data, JSON.stringify({ exists: true, sha: sha, text: text, etag: res.etag || '' }), 21600);
      cache.put(keys.fresh, '1', 30);
    } catch (_) {}
  }
  return { exists: true, sha: sha, text: text };
}

function obsTPutFile_(token, repo, filePath, text, sha, message) {
  const apiPath = '/repos/' + repo + '/contents/' + encodeGhPath_(filePath);
  const payload = {
    message: message,
    content: Utilities.base64Encode(text, Utilities.Charset.UTF_8)
  };
  if (sha) payload.sha = sha;

  const res = obsJGh_(token, 'put', apiPath, { payload: payload });
  if (res.code === 200 || res.code === 201) {
    const cache = CacheService.getScriptCache();
    const keys = obsTFileCacheKeys_(repo, filePath);
    const newSha = (res.body && res.body.content && res.body.content.sha) ? String(res.body.content.sha) : '';
    try {
      cache.put(keys.data, JSON.stringify({ exists: true, sha: newSha, text: text, etag: '' }), 21600);
      cache.put(keys.fresh, '1', 30);
    } catch (_) {}
  }
  return res;
}

function obsTCollectFromBoard_(board, tasksOut, archivedOut) {
  for (let i = 0; i < board.sections.length; i++) {
    const sec = board.sections[i];
    for (let j = 0; j < sec.cards.length; j++) {
      const p = sec.cards[j].parsed;
      tasksOut.push({
        row: p.row,
        done: p.done,
        sphere: p.sphere,
        task: p.task,
        status: p.status,
        priority: p.priority,
        deadline: p.deadline,
        time: p.time,
        notes: p.notes,
        inCalendar: p.inCalendar,
        completedDate: p.completedDate || ''
      });
    }
  }
  if (board.archiveSection) {
    const cards = board.archiveSection.cards;
    for (let j = 0; j < cards.length; j++) {
      const p = cards[j].parsed;
      archivedOut.push({
        archivedDate: p.completedDate || p.deadline || '',
        sphere: p.sphere,
        task: p.task,
        deadline: p.deadline,
        notes: p.notes
      });
    }
  }
}

function obsTReadAll_(useCache) {
  const token = obsJToken_();
  const repo = getObsidianConfig_().repo;
  const tasks = [];
  const archived = [];

  const workFile = obsTGetFile_(token, repo, OBST_BOARDS.work.path, useCache, false);
  if (workFile.exists) {
    obsTCollectFromBoard_(obsTParseBoard_(workFile.text, OBST_BOARDS.work), tasks, archived);
  }

  const lifeFile = obsTGetFile_(token, repo, OBST_BOARDS.life.path, useCache, true);
  if (lifeFile.exists) {
    obsTCollectFromBoard_(obsTParseBoard_(lifeFile.text, OBST_BOARDS.life), tasks, archived);
  }

  const datedFile = obsTGetFile_(token, repo, OBST_DATED_PATH, useCache, true);
  if (datedFile.exists) {
    const datedBoard = obsTParseBoard_(datedFile.text, OBST_BOARDS.work);
    const datedActive = [];
    obsTCollectFromBoard_({ sections: [], archiveSection: datedBoard.archiveSection }, datedActive, archived);
  }

  return { tasks: tasks, archived: archived };
}

function obsTFindCardAcrossBoards_(token, repo, row, expectedTask) {
  const order = Number(row) >= OBST_BOARDS.life.rowBase
    ? [OBST_BOARDS.life, OBST_BOARDS.work]
    : [OBST_BOARDS.work, OBST_BOARDS.life];
  const files = {};
  const boards = {};

  for (let i = 0; i < order.length; i++) {
    const cfg = order[i];
    const f = obsTGetFile_(token, repo, cfg.path, false, cfg.key === 'life');
    files[cfg.key] = f;
    if (f.exists) {
      const b = obsTParseBoard_(f.text, cfg);
      boards[cfg.key] = b;
      const found = obsTFindCardInBoard_(b, row, expectedTask);
      if (found) {
        return { cfg: cfg, file: f, board: b, found: found, files: files, boards: boards };
      }
    }
  }
  return null;
}

function obsTCreateTask_(payload) {
  const rawTitle = String((payload && payload.task) || '').trim();
  if (!rawTitle) throw new Error('Назва задачі не може бути порожньою');

  const sphere = sanitizeEnum_(payload.sphere, VALID_SPHERES, 'Життя');
  const priority = sanitizeEnum_(payload.priority, VALID_PRIORITIES, 'Середній');
  const rawStatus = normalizeStatus_(payload.status, 'Sort');
  const synced = reconcileDoneStatus_(
    Boolean(payload.done), rawStatus, false, 'Sort',
    payload.done !== undefined, payload.status !== undefined
  );
  const deadline = normalizeDateInput_(payload.deadline);
  const time = normalizeTimeInput_(payload.time);
  const rawNotes = String(payload.notes || '').trim();
  const wantCalendar = Boolean(payload.addToCalendar);
  if (wantCalendar && !deadline) throw new Error('Вкажіть дедлайн, щоб додати задачу в Календар');

  let inCalendar = Boolean(payload.inCalendar);
  if (wantCalendar) {
    createCalendarEvent_({
      sphere: sphere, task: rawTitle, priority: priority,
      deadline: deadline, time: time, notes: rawNotes
    });
    inCalendar = true;
  }

  const token = obsJToken_();
  const repo = getObsidianConfig_().repo;
  const cfg = sphere === 'Життя' ? OBST_BOARDS.life : OBST_BOARDS.work;
  const todayStr = obsTToday_();
  const cardData = {
    done: synced.done,
    sphere: sphere,
    task: rawTitle,
    status: synced.status,
    priority: priority,
    deadline: deadline,
    time: time,
    notes: rawNotes,
    inCalendar: inCalendar,
    completedDate: synced.done ? todayStr : ''
  };
  const rawLines = obsTFormatCard_(cardData, todayStr);

  for (let attempt = 0; attempt < 2; attempt++) {
    const file = obsTGetFile_(token, repo, cfg.path, false, false);
    const board = obsTParseBoard_(file.text, cfg);
    const colName = obsTColForStatus_(synced.status, cfg, 'Sort');
    const sec = obsTEnsureSection_(board, colName, colName === cfg.focusCol ? 'Sort' : '');
    sec.cards.push({ rawLines: rawLines, lineNo: 0, parsed: cardData });

    const nextText = obsTSerializeBoard_(board);
    const putRes = obsTPutFile_(token, repo, cfg.path, nextText, file.sha, 'tasks: + ' + rawTitle.slice(0, 50));
    if (putRes.code === 200 || putRes.code === 201) {
      const reParsed = obsTParseBoard_(nextText, cfg);
      const added = obsTFindCardInBoard_(reParsed, -1, rawTitle);
      return {
        row: added ? added.card.parsed.row : cfg.rowBase + 1,
        tasks: obsTReadAll_(true).tasks
      };
    }
    if ((putRes.code === 409 || putRes.code === 422) && attempt === 0) continue;
    obsJThrow_(putRes, 'створення задачі в ' + cfg.path);
  }
}

function obsTUpdateTask_(payload) {
  const token = obsJToken_();
  const repo = getObsidianConfig_().repo;
  const tz = Session.getScriptTimeZone();
  const todayStr = obsTToday_();

  for (let attempt = 0; attempt < 2; attempt++) {
    const hit = obsTFindCardAcrossBoards_(token, repo, payload.row, payload.expectedTask);
    if (!hit) {
      return {
        mismatch: 'Порядок карток у Kanban змінився. Список оновлено.',
        tasks: obsTReadAll_(true).tasks
      };
    }

    const prev = hit.found.card.parsed;
    const hasDone = payload.done !== undefined;
    const hasStatus = payload.status !== undefined;
    const synced = reconcileDoneStatus_(
      hasDone ? Boolean(payload.done) : prev.done,
      hasStatus ? normalizeStatus_(payload.status, prev.status) : prev.status,
      prev.done, prev.status, hasDone, hasStatus
    );

    const nextTask = payload.task !== undefined ? String(payload.task || '').trim() : prev.task;
    if (!nextTask) throw new Error('Назва задачі не може бути порожньою');

    const nextSphere = payload.sphere !== undefined ? sanitizeEnum_(payload.sphere, VALID_SPHERES, prev.sphere) : prev.sphere;
    const nextPriority = payload.priority !== undefined ? sanitizeEnum_(payload.priority, VALID_PRIORITIES, prev.priority) : prev.priority;
    const nextDeadline = payload.deadline !== undefined ? normalizeDateInput_(payload.deadline) : prev.deadline;
    const nextTime = payload.time !== undefined ? normalizeTimeInput_(payload.time) : prev.time;
    const nextNotes = payload.notes !== undefined ? String(payload.notes || '').trim() : prev.notes;
    let nextInCalendar = payload.inCalendar !== undefined ? Boolean(payload.inCalendar) : prev.inCalendar;

    if (payload.addToCalendar === true && !nextInCalendar) {
      if (!nextDeadline) throw new Error('Вкажіть дедлайн, щоб додати задачу в Календар');
      createCalendarEvent_({
        sphere: nextSphere, task: nextTask, priority: nextPriority,
        deadline: nextDeadline, time: nextTime, notes: nextNotes
      });
      nextInCalendar = true;
    }

    const nextData = {
      done: synced.done,
      sphere: nextSphere,
      task: nextTask,
      status: synced.status,
      priority: nextPriority,
      deadline: nextDeadline,
      time: nextTime,
      notes: nextNotes,
      inCalendar: nextInCalendar,
      completedDate: synced.done ? (prev.completedDate || todayStr) : ''
    };
    const nextRawLines = obsTFormatCard_(nextData, todayStr);

    let spawnedDate = '';
    let spawnCard = null;
    if (!prev.done && synced.done) {
      spawnedDate = computeNextRepeatDate_(nextNotes, nextDeadline, tz);
      if (spawnedDate) {
        const resetNotes = nextNotes.replace(/^(\s*-\s*)\[[xX]\]/gm, '$1[ ]');
        const spawnData = {
          done: false, sphere: nextSphere, task: nextTask, status: 'Short',
          priority: nextPriority, deadline: spawnedDate, time: nextTime,
          notes: resetNotes, inCalendar: false, completedDate: ''
        };
        spawnCard = { rawLines: obsTFormatCard_(spawnData, todayStr), lineNo: 0, parsed: spawnData };
      }
    }

    const destCfg = nextSphere === 'Життя' ? OBST_BOARDS.life : OBST_BOARDS.work;
    if (destCfg.key !== hit.cfg.key) {
      const destFile = hit.files[destCfg.key] && hit.files[destCfg.key].exists
        ? hit.files[destCfg.key]
        : obsTGetFile_(token, repo, destCfg.path, false, false);
      const destBoard = hit.boards[destCfg.key] || obsTParseBoard_(destFile.text, destCfg);
      const destCol = obsTColForStatus_(synced.status, destCfg, 'Sort');
      const destSec = obsTEnsureSection_(destBoard, destCol, destCol === destCfg.focusCol ? 'Sort' : '');
      destSec.cards.push({ rawLines: nextRawLines, lineNo: 0, parsed: nextData });
      if (spawnCard) {
        obsTEnsureSection_(destBoard, 'Short', '').cards.push(spawnCard);
      }

      const destRes = obsTPutFile_(token, repo, destCfg.path, obsTSerializeBoard_(destBoard), destFile.sha, 'tasks: move ' + nextTask.slice(0, 45));
      if (destRes.code !== 200 && destRes.code !== 201) {
        if ((destRes.code === 409 || destRes.code === 422) && attempt === 0) continue;
        obsJThrow_(destRes, 'переміщення в ' + destCfg.path);
      }

      for (let rmTry = 0; rmTry < 2; rmTry++) {
        const srcFile = rmTry === 0 ? hit.file : obsTGetFile_(token, repo, hit.cfg.path, false, false);
        const srcBoard = rmTry === 0 ? hit.board : obsTParseBoard_(srcFile.text, hit.cfg);
        const srcHit = rmTry === 0
          ? hit.found
          : obsTFindCardInBoard_(srcBoard, payload.row, prev.task);
        if (!srcHit) break;
        srcHit.section.cards.splice(srcHit.cardIdx, 1);
        const srcRes = obsTPutFile_(token, repo, hit.cfg.path, obsTSerializeBoard_(srcBoard), srcFile.sha, 'tasks: moved out ' + prev.task.slice(0, 40));
        if (srcRes.code === 200 || srcRes.code === 201) break;
        if ((srcRes.code === 409 || srcRes.code === 422) && rmTry === 0) continue;
        obsJThrow_(srcRes, 'видалення після переміщення з ' + hit.cfg.path);
      }
      return { spawnedDate: spawnedDate, tasks: obsTReadAll_(true).tasks };
    }

    const colName = obsTColForStatus_(synced.status, hit.cfg, hit.found.section.name);
    const targetSec = obsTEnsureSection_(hit.board, colName, colName === hit.cfg.focusCol ? 'Sort' : '');
    const updatedCard = { rawLines: nextRawLines, lineNo: hit.found.card.lineNo, parsed: nextData };

    if (targetSec === hit.found.section) {
      targetSec.cards[hit.found.cardIdx] = updatedCard;
    } else {
      hit.found.section.cards.splice(hit.found.cardIdx, 1);
      targetSec.cards.push(updatedCard);
    }
    if (spawnCard) {
      obsTEnsureSection_(hit.board, 'Short', '').cards.push(spawnCard);
    }

    const putRes = obsTPutFile_(token, repo, hit.cfg.path, obsTSerializeBoard_(hit.board), hit.file.sha, 'tasks: ~ ' + nextTask.slice(0, 50));
    if (putRes.code === 200 || putRes.code === 201) {
      return { spawnedDate: spawnedDate, tasks: obsTReadAll_(true).tasks };
    }
    if ((putRes.code === 409 || putRes.code === 422) && attempt === 0) continue;
    obsJThrow_(putRes, 'оновлення задачі в ' + hit.cfg.path);
  }
}

function obsTDeleteTask_(payload) {
  const token = obsJToken_();
  const repo = getObsidianConfig_().repo;

  for (let attempt = 0; attempt < 2; attempt++) {
    const hit = obsTFindCardAcrossBoards_(token, repo, payload.row, payload.expectedTask);
    if (!hit) {
      return {
        mismatch: 'Порядок карток у Kanban змінився. Список оновлено.',
        tasks: obsTReadAll_(true).tasks
      };
    }
    const title = hit.found.card.parsed.task;
    hit.found.section.cards.splice(hit.found.cardIdx, 1);
    const putRes = obsTPutFile_(token, repo, hit.cfg.path, obsTSerializeBoard_(hit.board), hit.file.sha, 'tasks: - ' + title.slice(0, 50));
    if (putRes.code === 200 || putRes.code === 201) {
      return { tasks: obsTReadAll_(true).tasks };
    }
    if ((putRes.code === 409 || putRes.code === 422) && attempt === 0) continue;
    obsJThrow_(putRes, 'видалення задачі з ' + hit.cfg.path);
  }
}

function obsTArchiveDone_() {
  const token = obsJToken_();
  const repo = getObsidianConfig_().repo;
  const todayStr = obsTToday_();
  const cfgs = [OBST_BOARDS.work, OBST_BOARDS.life];
  let totalArchived = 0;

  for (let bIdx = 0; bIdx < cfgs.length; bIdx++) {
    const cfg = cfgs[bIdx];
    for (let attempt = 0; attempt < 2; attempt++) {
      const file = obsTGetFile_(token, repo, cfg.path, false, cfg.key === 'life');
      if (!file.exists) break;
      const board = obsTParseBoard_(file.text, cfg);
      const moved = [];

      for (let i = 0; i < board.sections.length; i++) {
        const sec = board.sections[i];
        const kept = [];
        for (let j = 0; j < sec.cards.length; j++) {
          const c = sec.cards[j];
          if (c.parsed.done) {
            const p = c.parsed;
            if (!p.completedDate) {
              p.completedDate = todayStr;
              c.rawLines = obsTFormatCard_(p, todayStr);
            }
            moved.push(c);
          } else {
            kept.push(c);
          }
        }
        sec.cards = kept;
      }

      if (!moved.length) break;
      board.hasArchiveSep = true;
      if (!board.archiveSection) {
        board.archiveSection = { name: 'Archive', headerLine: '## Archive', cards: [], otherLines: [] };
      }
      board.archiveSection.cards = moved.concat(board.archiveSection.cards);

      const putRes = obsTPutFile_(token, repo, cfg.path, obsTSerializeBoard_(board), file.sha, 'tasks: archive ' + moved.length);
      if (putRes.code === 200 || putRes.code === 201) {
        totalArchived += moved.length;
        break;
      }
      if ((putRes.code === 409 || putRes.code === 422) && attempt === 0) continue;
      obsJThrow_(putRes, 'архівація в ' + cfg.path);
    }
  }

  const all = obsTReadAll_(true);
  return { archived: totalArchived, archivedTasks: all.archived, tasks: all.tasks };
}

function obsTSyncCalendar_(payload) {
  const token = obsJToken_();
  const repo = getObsidianConfig_().repo;
  const todayStr = obsTToday_();
  const hasRow = payload && payload.row !== undefined && payload.row !== null && payload.row !== '';

  if (hasRow) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const hit = obsTFindCardAcrossBoards_(token, repo, payload.row, payload.expectedTask);
      if (!hit) {
        return {
          mismatch: 'Порядок карток у Kanban змінився. Список оновлено.',
          tasks: obsTReadAll_(true).tasks
        };
      }
      const p = hit.found.card.parsed;
      if (!p.deadline) throw new Error('Вкажіть дедлайн перед відправкою в Календар');
      if (p.inCalendar) return { synced: 0, tasks: obsTReadAll_(true).tasks };

      createCalendarEvent_({
        sphere: p.sphere, task: p.task, priority: p.priority,
        deadline: p.deadline, time: p.time, notes: p.notes
      });
      p.inCalendar = true;
      hit.found.card.rawLines = obsTFormatCard_(p, todayStr);

      const putRes = obsTPutFile_(token, repo, hit.cfg.path, obsTSerializeBoard_(hit.board), hit.file.sha, 'tasks: cal ' + p.task.slice(0, 45));
      if (putRes.code === 200 || putRes.code === 201) {
        return { synced: 1, tasks: obsTReadAll_(true).tasks };
      }
      if ((putRes.code === 409 || putRes.code === 422) && attempt === 0) continue;
      obsJThrow_(putRes, 'синхронізація календаря в ' + hit.cfg.path);
    }
  }

  let syncedCount = 0;
  const cfgs = [OBST_BOARDS.work, OBST_BOARDS.life];
  for (let bIdx = 0; bIdx < cfgs.length; bIdx++) {
    const cfg = cfgs[bIdx];
    for (let attempt = 0; attempt < 2; attempt++) {
      const file = obsTGetFile_(token, repo, cfg.path, false, cfg.key === 'life');
      if (!file.exists) break;
      const board = obsTParseBoard_(file.text, cfg);
      let boardCount = 0;

      for (let i = 0; i < board.sections.length; i++) {
        const sec = board.sections[i];
        for (let j = 0; j < sec.cards.length; j++) {
          const c = sec.cards[j];
          const p = c.parsed;
          if (p.done || p.inCalendar || !p.task || !p.deadline) continue;
          createCalendarEvent_({
            sphere: p.sphere, task: p.task, priority: p.priority,
            deadline: p.deadline, time: p.time, notes: p.notes
          });
          p.inCalendar = true;
          c.rawLines = obsTFormatCard_(p, todayStr);
          boardCount++;
        }
      }

      if (!boardCount) break;
      const putRes = obsTPutFile_(token, repo, cfg.path, obsTSerializeBoard_(board), file.sha, 'tasks: cal batch ' + boardCount);
      if (putRes.code === 200 || putRes.code === 201) {
        syncedCount += boardCount;
        break;
      }
      if ((putRes.code === 409 || putRes.code === 422) && attempt === 0) continue;
      obsJThrow_(putRes, 'масовий календар у ' + cfg.path);
    }
  }

  return { synced: syncedCount, tasks: obsTReadAll_(true).tasks };
}

function obsTMigrateFromSheets_(ss) {
  const token = obsJToken_();
  if (!token) throw new Error('Спочатку додайте GitHub токен для Obsidian');
  const repo = getObsidianConfig_().repo;
  const todayStr = obsTToday_();
  const sheetTasks = readTasks_(getTasksSheet_(ss)).filter(function(t) { return !t.done && t.task; });

  let migrated = 0;
  let skipped = 0;

  for (let attempt = 0; attempt < 2; attempt++) {
    const workFile = obsTGetFile_(token, repo, OBST_BOARDS.work.path, false, false);
    const lifeFile = obsTGetFile_(token, repo, OBST_BOARDS.life.path, false, true);
    const workBoard = obsTParseBoard_(workFile.text, OBST_BOARDS.work);
    const lifeBoard = lifeFile.exists ? obsTParseBoard_(lifeFile.text, OBST_BOARDS.life) : null;

    const existing = {};
    const collectExisting = function(b) {
      if (!b) return;
      for (let i = 0; i < b.sections.length; i++) {
        for (let j = 0; j < b.sections[i].cards.length; j++) {
          const key = b.sections[i].cards[j].parsed.task.toLowerCase().trim();
          if (key) existing[key] = true;
        }
      }
    };
    collectExisting(workBoard);
    collectExisting(lifeBoard);

    let workAdded = 0;
    let lifeAdded = 0;
    let curSkipped = 0;

    for (let i = 0; i < sheetTasks.length; i++) {
      const t = sheetTasks[i];
      const key = t.task.toLowerCase().trim();
      if (!key || existing[key]) {
        curSkipped++;
        continue;
      }
      existing[key] = true;

      const isLife = t.sphere === 'Життя' && Boolean(lifeBoard);
      const cfg = isLife ? OBST_BOARDS.life : OBST_BOARDS.work;
      const targetBoard = isLife ? lifeBoard : workBoard;
      const colName = obsTColForStatus_(t.status, cfg, 'Sort');
      const sec = obsTEnsureSection_(targetBoard, colName, colName === cfg.focusCol ? 'Sort' : '');
      sec.cards.push({ rawLines: obsTFormatCard_(t, todayStr), lineNo: 0, parsed: t });
      if (isLife) lifeAdded++;
      else workAdded++;
    }

    let retryNeeded = false;
    if (workAdded > 0) {
      const resW = obsTPutFile_(token, repo, OBST_BOARDS.work.path, obsTSerializeBoard_(workBoard), workFile.sha, 'migrate: ' + workAdded + ' tasks from Sheets');
      if (resW.code !== 200 && resW.code !== 201) {
        if ((resW.code === 409 || resW.code === 422) && attempt === 0) retryNeeded = true;
        else obsJThrow_(resW, 'міграція в Работа.md');
      }
    }
    if (!retryNeeded && lifeAdded > 0 && lifeBoard) {
      const resL = obsTPutFile_(token, repo, OBST_BOARDS.life.path, obsTSerializeBoard_(lifeBoard), lifeFile.sha, 'migrate: ' + lifeAdded + ' tasks from Sheets');
      if (resL.code !== 200 && resL.code !== 201) {
        if ((resL.code === 409 || resL.code === 422) && attempt === 0) retryNeeded = true;
        else obsJThrow_(resL, 'міграція в Жизнь.md');
      }
    }
    if (retryNeeded) continue;

    migrated = workAdded + lifeAdded;
    skipped = curSkipped;
    break;
  }

  const all = obsTReadAll_(true);
  return { migrated: migrated, skipped: skipped, tasks: all.tasks, archived: all.archived };
}
