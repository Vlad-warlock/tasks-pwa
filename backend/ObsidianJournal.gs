/**
 * Двостороння синхронізація щоденника «День» з Obsidian vault
 * (Дневник/Ежедневник/YYYY-MM-DD.md) через GitHub REST API.
 * Non-destructive merge: зберігає всі ручні секції та невідомі YAML-поля.
 */

const OBSJ_FOLDER = 'Дневник/Ежедневник';
const OBSJ_SCAN_LIMIT = 120;
const OBSJ_SECTION = '## Підсумок (PWA)';
const OBSJ_WINS = '### Що вдалося';
const OBSJ_BLOCKERS = '### Що заважало';
const OBSJ_ANALYSIS = '### ШІ-аналіз';
const OBSJ_THOUGHTS = '# Рассуждения';

/* ======================== Чисті парсери й генератори ======================== */

function obsJYamlScalar_(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (s.charAt(0) === '"') {
    try {
      const parsed = JSON.parse(s);
      if (typeof parsed === 'string') return parsed;
    } catch (_) {}
    if (s.length >= 2 && s.charAt(s.length - 1) === '"') return s.slice(1, -1);
  }
  if (s.length >= 2 && s.charAt(0) === "'" && s.charAt(s.length - 1) === "'") {
    return s.slice(1, -1).replace(/''/g, "'");
  }
  return s;
}

function obsJSplitNote_(text) {
  let src = String(text == null ? '' : text);
  const bom = src.charCodeAt(0) === 0xFEFF ? '\uFEFF' : '';
  if (bom) src = src.slice(1);
  const eol = src.indexOf('\r\n') !== -1 ? '\r\n' : '\n';
  const lines = src.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  if (lines.length > 0 && lines[0].trim() === '---') {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === '---') {
        return {
          bom: bom,
          eol: eol,
          fm: lines.slice(1, i),
          body: lines.slice(i + 1)
        };
      }
    }
  }
  return { bom: bom, eol: eol, fm: null, body: lines };
}

function obsJFmIndex_(fm, key) {
  if (!Array.isArray(fm)) return -1;
  const escaped = String(key || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp('^' + escaped + '\\s*:');
  for (let i = 0; i < fm.length; i++) {
    if (re.test(fm[i])) return i;
  }
  return -1;
}

function obsJFmVal_(line) {
  const s = String(line || '');
  const idx = s.indexOf(':');
  return idx === -1 ? '' : s.slice(idx + 1);
}

function obsJFmBlockEnd_(fm, idx) {
  let end = idx + 1;
  while (end < fm.length && (/^\s*-\s/.test(fm[end]) || /^\s+\S/.test(fm[end]))) {
    end++;
  }
  return end;
}

function obsJParseRating_(raw) {
  const s = obsJYamlScalar_(raw);
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n <= 0) return null;
  const scaled = n <= 10 ? Math.round(n) : Math.round(n / 10);
  return Math.max(1, Math.min(10, scaled));
}

function obsJFindSection_(body) {
  for (let i = 0; i < body.length; i++) {
    if (body[i].trim() === OBSJ_SECTION) {
      let end = i + 1;
      while (end < body.length && !/^#{1,2}\s/.test(body[end])) {
        end++;
      }
      return { start: i, end: end };
    }
  }
  return null;
}

function obsJFindThoughts_(body) {
  for (let i = 0; i < body.length; i++) {
    if (body[i].trim() === OBSJ_THOUGHTS) {
      let end = i + 1;
      while (end < body.length && !/^#{1,2}\s/.test(body[end])) {
        end++;
      }
      return { start: i, end: end };
    }
  }
  return null;
}

function obsJParseNote_(text) {
  const parsed = obsJSplitNote_(text);
  const out = { rating: null };

  if (parsed.fm) {
    const rIdx = obsJFmIndex_(parsed.fm, 'самоощущение');
    if (rIdx !== -1) {
      out.rating = obsJParseRating_(obsJFmVal_(parsed.fm[rIdx]));
    }

    const fIdx = obsJFmIndex_(parsed.fm, 'pwa_focus');
    if (fIdx !== -1) {
      out.focus = obsJYamlScalar_(obsJFmVal_(parsed.fm[fIdx]));
    }

    const hIdx = obsJFmIndex_(parsed.fm, 'pwa_habits');
    if (hIdx !== -1) {
      const rawVal = obsJFmVal_(parsed.fm[hIdx]).trim();
      const hEnd = obsJFmBlockEnd_(parsed.fm, hIdx);
      const habits = [];

      if (hEnd > hIdx + 1) {
        for (let i = hIdx + 1; i < hEnd; i++) {
          const item = obsJYamlScalar_(parsed.fm[i].replace(/^\s*-\s*/, ''));
          if (item) habits.push(item);
        }
      } else if (rawVal && rawVal !== '[]') {
        if (rawVal.charAt(0) === '[' && rawVal.charAt(rawVal.length - 1) === ']') {
          let arr = null;
          try { arr = JSON.parse(rawVal); } catch (_) { arr = null; }
          if (Array.isArray(arr)) {
            for (let i = 0; i < arr.length; i++) {
              const s = String(arr[i] || '').trim();
              if (s) habits.push(s);
            }
          } else {
            const parts = rawVal.slice(1, -1).split(',');
            for (let i = 0; i < parts.length; i++) {
              const s = obsJYamlScalar_(parts[i]);
              if (s) habits.push(s);
            }
          }
        } else {
          const single = obsJYamlScalar_(rawVal);
          if (single) habits.push(single);
        }
      }
      out.habits = habits;
    }
  }

  const thoughtsSec = obsJFindThoughts_(parsed.body);
  if (thoughtsSec) {
    out.note = parsed.body.slice(thoughtsSec.start + 1, thoughtsSec.end).join('\n').trim();
  }

  const sec = obsJFindSection_(parsed.body);
  if (sec) {
    let mode = '';
    const wLines = [];
    const bLines = [];
    const aLines = [];
    for (let i = sec.start + 1; i < sec.end; i++) {
      const line = parsed.body[i];
      const tr = line.trim();
      if (tr === OBSJ_WINS) { mode = 'w'; continue; }
      if (tr === OBSJ_BLOCKERS) { mode = 'b'; continue; }
      if (tr === OBSJ_ANALYSIS) { mode = 'a'; continue; }
      if (/^###\s/.test(tr)) { mode = ''; continue; }
      if (mode === 'w') wLines.push(line);
      else if (mode === 'b') bLines.push(line);
      else if (mode === 'a') aLines.push(line);
    }
    out.wins = wLines.join('\n').trim();
    out.blockers = bLines.join('\n').trim();
    out.analysis = aLines.join('\n').trim();
  }

  return out;
}

function obsJSetFmKey_(fm, key, linesOrNull) {
  const idx = obsJFmIndex_(fm, key);
  if (idx !== -1) {
    const end = obsJFmBlockEnd_(fm, idx);
    if (linesOrNull && linesOrNull.length) {
      Array.prototype.splice.apply(fm, [idx, end - idx].concat(linesOrNull));
    } else {
      fm.splice(idx, end - idx);
    }
  } else if (linesOrNull && linesOrNull.length) {
    Array.prototype.push.apply(fm, linesOrNull);
  }
}

function obsJSanitizeSectionLines_(text) {
  const tr = String(text || '').trim();
  if (!tr) return [];
  return tr
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map(function(l) { return l.replace(/^#+\s*/, ''); });
}

function obsJApplyPwa_(text, dateStr, d) {
  const data = d || {};
  let bom = '';
  let eol = '\n';
  let fm;
  let body;

  if (text == null) {
    fm = ['самоощущение:', 'желание действовать: false', 'date: ' + dateStr];
    body = ['# Рассуждения', ''];
  } else {
    const split = obsJSplitNote_(text);
    bom = split.bom;
    eol = split.eol;
    fm = split.fm ? split.fm.slice() : ['date: ' + dateStr];
    body = split.body.slice();
  }

  if (data.rating != null) {
    const curIdx = obsJFmIndex_(fm, 'самоощущение');
    const curRating = curIdx !== -1 ? obsJParseRating_(obsJFmVal_(fm[curIdx])) : null;
    if (curRating !== data.rating) {
      obsJSetFmKey_(fm, 'самоощущение', ['самоощущение: ' + (data.rating * 10)]);
    }
  }

  const focus = String(data.focus || '').trim();
  obsJSetFmKey_(fm, 'pwa_focus', focus ? ['pwa_focus: ' + JSON.stringify(focus)] : null);

  const habits = Array.isArray(data.habits)
    ? data.habits.map(function(h) { return String(h || '').trim(); }).filter(Boolean)
    : [];
  const habitLines = habits.length
    ? ['pwa_habits:'].concat(habits.map(function(h) { return '  - ' + JSON.stringify(h); }))
    : ['pwa_habits: []'];
  obsJSetFmKey_(fm, 'pwa_habits', habitLines);

  const monthFocus = String(data.monthFocus || '').trim();
  obsJSetFmKey_(fm, 'pwa_month_focus', monthFocus ? ['pwa_month_focus: ' + JSON.stringify(monthFocus)] : null);

  if (data.note !== undefined) {
    const noteLines = obsJSanitizeSectionLines_(data.note);
    const thoughtsSec = obsJFindThoughts_(body);
    if (thoughtsSec) {
      const repl = [OBSJ_THOUGHTS].concat(noteLines, ['']);
      Array.prototype.splice.apply(body, [thoughtsSec.start, thoughtsSec.end - thoughtsSec.start].concat(repl));
    } else if (noteLines.length) {
      const head = [OBSJ_THOUGHTS].concat(noteLines, ['']);
      body = head.concat(body);
    }
  }

  const winsLines = obsJSanitizeSectionLines_(data.wins);
  const blockersLines = obsJSanitizeSectionLines_(data.blockers);
  const analysisLines = obsJSanitizeSectionLines_(data.analysis);
  const secLines = (winsLines.length || blockersLines.length || analysisLines.length)
    ? [OBSJ_SECTION, OBSJ_WINS].concat(
        winsLines,
        ['', OBSJ_BLOCKERS],
        blockersLines,
        analysisLines.length ? ['', OBSJ_ANALYSIS].concat(analysisLines) : [],
        ['']
      )
    : [];

  const sec = obsJFindSection_(body);
  if (sec) {
    Array.prototype.splice.apply(body, [sec.start, sec.end - sec.start].concat(secLines));
  } else if (secLines.length) {
    while (body.length && body[body.length - 1].trim() === '') {
      body.pop();
    }
    if (body.length) body.push('');
    Array.prototype.push.apply(body, secLines);
  }

  const joined = ['---'].concat(fm, ['---'], body).join('\n');
  return bom + (eol === '\r\n' ? joined.replace(/\n/g, '\r\n') : joined);
}

/* ======================== GitHub REST API і кеш ======================== */

function obsJToken_() {
  return String(PropertiesService.getScriptProperties().getProperty(PROP_OBS_TOKEN) || '').trim();
}

function obsJGh_(token, method, apiPath, opts) {
  const o = opts || {};
  const headers = obsidianGhHeaders_(token);
  if (o.etag) headers['If-None-Match'] = o.etag;
  const req = {
    method: method,
    headers: headers,
    muteHttpExceptions: true
  };
  if (o.payload !== undefined) {
    req.contentType = 'application/json';
    req.payload = JSON.stringify(o.payload);
  }
  const resp = UrlFetchApp.fetch('https://api.github.com' + apiPath, req);
  const code = resp.getResponseCode();
  const respHeaders = resp.getHeaders() || {};
  let body = null;
  if (code !== 304) {
    try { body = JSON.parse(resp.getContentText()); } catch (_) { body = null; }
  }
  return {
    code: code,
    body: body,
    etag: respHeaders.ETag || respHeaders.etag || ''
  };
}

function obsJThrow_(res, what) {
  if (res.code === 401 || res.code === 403) {
    throw new Error('GitHub відхилив токен Obsidian (401/403). Перевірте Fine-grained PAT та дозвіл Contents: Read and write.');
  }
  const msg = (res.body && res.body.message) ? String(res.body.message) : ('HTTP ' + res.code);
  throw new Error('GitHub (' + res.code + ') ' + what + ': ' + msg);
}

function obsJDecode_(b64) {
  const clean = String(b64 || '').replace(/\s/g, '');
  if (!clean) return '';
  return Utilities.newBlob(Utilities.base64Decode(clean)).getDataAsString('UTF-8');
}

function obsJListFiles_(token, repo) {
  const cache = CacheService.getScriptCache();
  const dirKey = 'OBSJ_DIR_' + repo;
  const freshKey = dirKey + '_FRESH';
  let cached = null;
  const rawDir = cache.get(dirKey);
  if (rawDir) {
    try { cached = JSON.parse(rawDir); } catch (_) { cached = null; }
  }

  if (cache.get(freshKey) && cached && Array.isArray(cached.files)) {
    return cached.files;
  }

  const apiPath = '/repos/' + repo + '/contents/' + encodeGhPath_(OBSJ_FOLDER);
  const res = obsJGh_(token, 'get', apiPath, { etag: cached && cached.etag ? cached.etag : '' });

  if (res.code === 304 && cached && Array.isArray(cached.files)) {
    cache.put(freshKey, '1', 60);
    return cached.files;
  }
  if (res.code !== 200 || !Array.isArray(res.body)) {
    obsJThrow_(res, 'список щоденника');
  }

  const files = res.body
    .filter(function(item) {
      return item && item.type === 'file' && /^\d{4}-\d{2}-\d{2}\.md$/.test(String(item.name || ''));
    })
    .map(function(item) {
      return { d: String(item.name).slice(0, 10), s: String(item.sha || '') };
    })
    .sort(function(a, b) {
      return b.d > a.d ? 1 : (b.d < a.d ? -1 : 0);
    })
    .slice(0, OBSJ_SCAN_LIMIT);

  cache.put(dirKey, JSON.stringify({ etag: res.etag || '', files: files }), 21600);
  cache.put(freshKey, '1', 60);
  return files;
}

function obsJReadDays_(token, repo) {
  const files = obsJListFiles_(token, repo);
  if (!files.length) return {};

  const cache = CacheService.getScriptCache();
  const keys = files.map(function(f) { return 'OBSJ_B_' + f.s; });
  const cachedMap = cache.getAll(keys) || {};
  const days = {};
  const missing = [];

  for (let i = 0; i < files.length; i++) {
    const f = files[i];
    const raw = cachedMap['OBSJ_B_' + f.s];
    if (raw) {
      try {
        days[f.d] = JSON.parse(raw);
        continue;
      } catch (_) {}
    }
    missing.push(f);
  }

  if (missing.length) {
    const hdrs = obsidianGhHeaders_(token);
    const reqs = missing.map(function(f) {
      return {
        url: 'https://api.github.com/repos/' + repo + '/git/blobs/' + encodeURIComponent(f.s),
        method: 'get',
        headers: hdrs,
        muteHttpExceptions: true
      };
    });
    const resps = UrlFetchApp.fetchAll(reqs);
    const toCache = {};

    for (let i = 0; i < missing.length; i++) {
      const f = missing[i];
      const r = resps[i];
      const code = r.getResponseCode();
      let body = null;
      try { body = JSON.parse(r.getContentText()); } catch (_) { body = null; }
      if (code !== 200 || !body || body.content === undefined) {
        obsJThrow_({ code: code, body: body }, 'читання дня ' + f.d);
      }
      const parsed = obsJParseNote_(obsJDecode_(body.content));
      days[f.d] = parsed;
      toCache['OBSJ_B_' + f.s] = JSON.stringify(parsed);
    }
    if (Object.keys(toCache).length) {
      cache.putAll(toCache, 21600);
    }
  }

  return days;
}

function obsJMergeInto_(journal, days) {
  if (!journal || !days) return;
  if (!journal.entries) journal.entries = {};
  const habits = Array.isArray(journal.habits) ? journal.habits : [];
  const dates = Object.keys(days);

  for (let i = 0; i < dates.length; i++) {
    const d = dates[i];
    const p = days[d];
    if (!p) continue;
    const entry = journal.entries[d] || {
      date: d,
      rating: null,
      focus: '',
      doneHabits: [],
      wins: '',
      blockers: '',
      note: '',
      analysis: ''
    };
    if (p.rating != null) entry.rating = p.rating;
    if (p.focus !== undefined) entry.focus = p.focus;
    if (p.habits !== undefined) entry.doneHabits = habitTokensToIds_(p.habits.join(','), habits);
    if (p.wins !== undefined) entry.wins = p.wins;
    if (p.blockers !== undefined) entry.blockers = p.blockers;
    if (p.note !== undefined) entry.note = p.note;
    if (p.analysis !== undefined) entry.analysis = p.analysis;
    journal.entries[d] = entry;
  }
}

function obsJSyncDay_(token, repo, dateStr, journal) {
  if (!dateStr) return;
  const entry = (journal && journal.entries && journal.entries[dateStr]) || {
    rating: null,
    focus: '',
    doneHabits: [],
    wins: '',
    blockers: ''
  };
  const jHabits = (journal && Array.isArray(journal.habits)) ? journal.habits : [];
  const nameById = {};
  for (let i = 0; i < jHabits.length; i++) {
    nameById[jHabits[i].id] = jHabits[i].name;
  }

  const doneIds = Array.isArray(entry.doneHabits) ? entry.doneHabits : [];
  const habitNames = [];
  const seen = {};
  for (let i = 0; i < doneIds.length; i++) {
    const id = String(doneIds[i] || '').trim();
    if (!id || seen[id]) continue;
    seen[id] = true;
    habitNames.push(nameById[id] || id);
  }

  const d = {
    rating: entry.rating != null ? entry.rating : null,
    focus: String(entry.focus || '').trim(),
    habits: habitNames,
    wins: String(entry.wins || '').trim(),
    blockers: String(entry.blockers || '').trim(),
    note: String(entry.note || '').trim(),
    analysis: String(entry.analysis || '').trim(),
    monthFocus: String((journal && journal.monthFocus && journal.monthFocus[dateStr.slice(0, 7)]) || '').trim()
  };

  const apiPath = '/repos/' + repo + '/contents/' + encodeGhPath_(OBSJ_FOLDER + '/' + dateStr + '.md');
  const cache = CacheService.getScriptCache();
  const freshKey = 'OBSJ_DIR_' + repo + '_FRESH';

  for (let attempt = 0; attempt < 2; attempt++) {
    const getRes = obsJGh_(token, 'get', apiPath);
    if (getRes.code !== 200 && getRes.code !== 404) {
      obsJThrow_(getRes, 'читання ' + dateStr);
    }

    const exists = getRes.code === 200 && getRes.body;
    const oldText = exists ? obsJDecode_(getRes.body.content) : null;
    const nextText = obsJApplyPwa_(oldText, dateStr, d);
    if (exists && nextText === oldText) return;

    const payload = {
      message: 'journal: ' + dateStr + ' (tasks-pwa)',
      content: Utilities.base64Encode(nextText, Utilities.Charset.UTF_8)
    };
    if (exists && getRes.body.sha) payload.sha = getRes.body.sha;

    const putRes = obsJGh_(token, 'put', apiPath, { payload: payload });
    if (putRes.code === 200 || putRes.code === 201) {
      cache.remove(freshKey);
      const newSha = putRes.body && putRes.body.content && putRes.body.content.sha;
      if (newSha) {
        cache.put('OBSJ_B_' + newSha, JSON.stringify(obsJParseNote_(nextText)), 21600);
      }
      return;
    }

    if ((putRes.code === 409 || putRes.code === 422) && attempt === 0) {
      continue;
    }
    obsJThrow_(putRes, 'запис ' + dateStr);
  }
}

/* ======================== Публічні обгортки для Code.gs ======================== */

function attachObsidianJournal_(journal) {
  try {
    const token = obsJToken_();
    if (!token || !journal) return '';
    const cfg = getObsidianConfig_();
    const days = obsJReadDays_(token, cfg.repo);
    obsJMergeInto_(journal, days);
    return '';
  } catch (err) {
    return err && err.message ? err.message : String(err);
  }
}

function syncObsidianJournalDay_(dateStr, journal) {
  try {
    const token = obsJToken_();
    if (!token || !dateStr) return '';
    const cfg = getObsidianConfig_();
    obsJSyncDay_(token, cfg.repo, dateStr, journal);
    return '';
  } catch (err) {
    return err && err.message ? err.message : String(err);
  }
}
