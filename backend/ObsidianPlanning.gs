/**
 * Модуль «Планування» (Thought Inbox + ШІ-розбір) поверх Obsidian vault (папка Inbox/).
 * Читає, створює, оновлює та видаляє .md нотатки через GitHub REST API,
 * зберігаючи YAML frontmatter та секцію «## Зв'язки».
 */

const PLAN_VALID_STAGES = ['idea', 'thinking', 'ready', 'archived'];
const PLAN_MAX_FILES = 40;
const PLAN_CACHE_PREFIX = 'OBS_PLAN_FILE_';

function planNormalizeStage_(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (PLAN_VALID_STAGES.indexOf(s) !== -1) return s;
  if (s === 'ідея' || s === 'новая' || s === 'new') return 'idea';
  if (s === 'думаю' || s === 'продумую' || s === 'in_progress') return 'thinking';
  if (s === 'готово' || s === 'в задачі' || s === 'done') return 'ready';
  if (s === 'архів' || s === 'розібрано' || s === 'archive') return 'archived';
  return 'idea';
}

function planNormalizeSphere_(raw) {
  const s = String(raw || '').trim();
  if (s === 'Крипта' || s === 'Навчання' || s === 'Життя') return s;
  return '';
}

function planDecodeUtf8B64_(b64) {
  const clean = String(b64 || '').replace(/\s+/g, '');
  if (!clean) return '';
  return Utilities.newBlob(Utilities.base64Decode(clean)).getDataAsString('UTF-8');
}

function planGhFetch_(token, url, method, payloadObj) {
  const opts = {
    method: method || 'get',
    headers: obsidianGhHeaders_(token),
    muteHttpExceptions: true
  };
  if (payloadObj != null) {
    opts.contentType = 'application/json';
    opts.payload = JSON.stringify(payloadObj);
  }
  const resp = UrlFetchApp.fetch(url, opts);
  const code = resp.getResponseCode();
  let body = null;
  try { body = JSON.parse(resp.getContentText()); } catch (_) { body = null; }
  return { code: code, body: body };
}

function planParseMarkdown_(content, filePath, sha) {
  const raw = String(content || '').replace(/\r\n/g, '\n');
  let fmLines = [];
  let bodyText = raw;

  const fmMatch = raw.match(/^---\n([\s\S]*?)\n---\n?/);
  if (fmMatch) {
    fmLines = fmMatch[1].split('\n');
    bodyText = raw.slice(fmMatch[0].length);
  }

  const meta = {};
  for (let i = 0; i < fmLines.length; i++) {
    const m = fmLines[i].match(/^([A-Za-zА-Яа-яІіЇїЄєҐґ0-9_-]+)\s*:\s*(.*)$/);
    if (!m) continue;
    meta[m[1].toLowerCase()] = m[2].trim();
  }

  let tags = [];
  if (meta.tags) {
    const inner = meta.tags.replace(/^\[/, '').replace(/\]$/, '');
    tags = normalizeObsidianTagsList_(inner.split(','));
  }

  let links = [];
  const linksSectionRe = /\n##\s*Зв['’ʼ]?язки\s*\n([\s\S]*?)$/;
  const linksMatch = bodyText.match(linksSectionRe);
  if (linksMatch) {
    bodyText = bodyText.slice(0, linksMatch.index);
    const linkLines = linksMatch[1].split('\n');
    for (let i = 0; i < linkLines.length; i++) {
      const lm = linkLines[i].match(/\[\[([^\]]+)\]\]/);
      if (lm && lm[1]) {
        const clean = lm[1].trim();
        if (clean && !/^\d{4}-\d{2}-\d{2}$/.test(clean) && links.indexOf(clean) === -1) {
          links.push(clean);
        }
      }
    }
  }

  bodyText = bodyText.trim();
  let title = '';
  const h1Match = bodyText.match(/^#\s+(.+?)(?:\n|$)/);
  if (h1Match) {
    title = h1Match[1].trim();
    bodyText = bodyText.slice(h1Match[0].length).trim();
  } else {
    const fileName = String(filePath || '').split('/').pop().replace(/\.md$/i, '');
    title = fileName.replace(/^\d{4}-\d{2}-\d{2}_\d{6}_/, '').replace(/[-_]+/g, ' ').trim() || 'Нотатка';
  }

  return {
    id: filePath,
    path: filePath,
    sha: sha || '',
    title: title,
    body: bodyText,
    stage: planNormalizeStage_(meta.plan_stage || meta.stage || 'idea'),
    sphere: planNormalizeSphere_(meta.sphere || ''),
    tags: tags,
    links: links,
    created: meta.created || meta.date || '',
    date: meta.date || String(meta.created || '').slice(0, 10),
    source: meta.source || 'obsidian'
  };
}

function planBuildMarkdown_(note, existingRaw) {
  const title = String((note && note.title) || 'Нотатка').trim();
  const body = String((note && note.body) || '').trim();
  const stage = planNormalizeStage_(note && note.stage);
  const sphere = planNormalizeSphere_(note && note.sphere);
  const tags = normalizeObsidianTagsList_(note && note.tags);
  const rawLinks = Array.isArray(note && note.links) ? note.links : String((note && note.links) || '').split(/[\r\n,]+/);
  const links = normalizeObsidianLinksList_(rawLinks);

  const now = new Date();
  const tz = Session.getScriptTimeZone();
  const createdDefault = Utilities.formatDate(now, tz, 'yyyy-MM-dd HH:mm');
  const createdStr = String((note && note.created) || createdDefault).trim();
  const dateStr = String((note && note.date) || createdStr.slice(0, 10) || createdDefault.slice(0, 10)).slice(0, 10);
  const sourceStr = String((note && note.source) || 'tasks-pwa-plan').trim();

  if (dateStr) {
    const dayLink = '[[' + dateStr + ']]';
    if (links.indexOf(dayLink) === -1) links.push(dayLink);
  }

  // Зберігаємо невідомі поля frontmatter, якщо файл уже існував
  const extraFm = [];
  if (existingRaw) {
    const fmMatch = String(existingRaw).replace(/\r\n/g, '\n').match(/^---\n([\s\S]*?)\n---\n?/);
    if (fmMatch) {
      const managed = { created: 1, date: 1, source: 1, tags: 1, plan_stage: 1, stage: 1, sphere: 1 };
      const lines = fmMatch[1].split('\n');
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(/^([A-Za-zА-Яа-яІіЇїЄєҐґ0-9_-]+)\s*:/);
        if (m && !managed[m[1].toLowerCase()]) extraFm.push(lines[i]);
      }
    }
  }

  const out = [
    '---',
    'created: ' + createdStr,
    'date: ' + dateStr,
    'source: ' + sourceStr,
    'plan_stage: ' + stage
  ];
  if (sphere) out.push('sphere: ' + sphere);
  if (tags.length) out.push('tags: [' + tags.join(', ') + ']');
  for (let i = 0; i < extraFm.length; i++) out.push(extraFm[i]);
  out.push('---', '', '# ' + title, '');
  if (body) out.push(body, '');
  if (links.length) {
    out.push("## Зв'язки");
    for (let i = 0; i < links.length; i++) out.push('- ' + links[i]);
    out.push('');
  }
  return out.join('\n');
}

function planGetAuth_() {
  const props = PropertiesService.getScriptProperties();
  const token = String(props.getProperty(PROP_OBS_TOKEN) || '').trim();
  const cfg = getObsidianConfig_();
  if (!token) throw new Error('Спочатку додайте GitHub токен для Obsidian у Налаштуваннях');
  return { token: token, cfg: cfg };
}

function handleListPlanning_() {
  const auth = planGetAuth_();
  const folder = auth.cfg.folder || 'Inbox';
  const dirUrl = 'https://api.github.com/repos/' + auth.cfg.repo + '/contents/' + encodeGhPath_(folder);
  const dirRes = planGhFetch_(auth.token, dirUrl, 'get', null);

  if (dirRes.code === 404) {
    return { items: [], folder: folder, hubs: auth.cfg.hubs };
  }
  if (dirRes.code < 200 || dirRes.code >= 300 || !Array.isArray(dirRes.body)) {
    const msg = (dirRes.body && dirRes.body.message) ? dirRes.body.message : ('HTTP ' + dirRes.code);
    throw new Error('Не вдалося прочитати папку ' + folder + ' в Obsidian: ' + msg);
  }

  const mdFiles = dirRes.body
    .filter(function(f) { return f && f.type === 'file' && /\.md$/i.test(f.name) && f.size < 120000; })
    .sort(function(a, b) { return String(b.name || '').localeCompare(String(a.name || '')); })
    .slice(0, PLAN_MAX_FILES);

  const cache = CacheService.getScriptCache();
  const items = [];

  for (let i = 0; i < mdFiles.length; i++) {
    const f = mdFiles[i];
    const cacheKey = PLAN_CACHE_PREFIX + Utilities.base64EncodeWebSafe(f.sha).slice(0, 40);
    const cachedJson = cache.get(cacheKey);
    if (cachedJson) {
      try {
        items.push(JSON.parse(cachedJson));
        continue;
      } catch (_) {}
    }

    const fileUrl = 'https://api.github.com/repos/' + auth.cfg.repo + '/contents/' + encodeGhPath_(f.path);
    const fRes = planGhFetch_(auth.token, fileUrl, 'get', null);
    if (fRes.code >= 200 && fRes.code < 300 && fRes.body && fRes.body.content) {
      const md = planDecodeUtf8B64_(fRes.body.content);
      const parsed = planParseMarkdown_(md, f.path, fRes.body.sha || f.sha);
      items.push(parsed);
      try { cache.put(cacheKey, JSON.stringify(parsed), 21600); } catch (_) {}
    }
  }

  items.sort(function(a, b) {
    return String(b.created || b.date || b.path).localeCompare(String(a.created || a.date || a.path));
  });

  return { items: items, folder: folder, hubs: auth.cfg.hubs };
}

function handleSavePlanningNote_(payload) {
  const auth = planGetAuth_();
  const note = (payload && payload.note) || payload || {};
  const title = String(note.title || '').trim();
  const body = String(note.body || '').trim();
  if (!title && !body) throw new Error('Введіть заголовок або текст думки');

  const finalTitle = title || body.split('\n')[0].replace(/^[-*#\s]+/, '').slice(0, 64) || 'Думка';
  let filePath = String(note.path || '').trim();
  let sha = String(note.sha || '').trim();
  let existingRaw = '';

  if (filePath) {
    if (filePath.indexOf('..') !== -1) throw new Error('Некоректний шлях файлу');
    const getUrl = 'https://api.github.com/repos/' + auth.cfg.repo + '/contents/' + encodeGhPath_(filePath);
    const getRes = planGhFetch_(auth.token, getUrl, 'get', null);
    if (getRes.code >= 200 && getRes.code < 300 && getRes.body) {
      sha = getRes.body.sha || sha;
      existingRaw = getRes.body.content ? planDecodeUtf8B64_(getRes.body.content) : '';
    }
  } else {
    filePath = buildObsidianFilePath_(auth.cfg.folder, new Date(), finalTitle, '');
  }

  const markdown = planBuildMarkdown_({
    title: finalTitle,
    body: body,
    stage: note.stage,
    sphere: note.sphere,
    tags: note.tags,
    links: note.links,
    created: note.created,
    date: note.date,
    source: note.source || 'tasks-pwa-plan'
  }, existingRaw);

  const putUrl = 'https://api.github.com/repos/' + auth.cfg.repo + '/contents/' + encodeGhPath_(filePath);
  const putBody = {
    message: (sha ? 'plan update: ' : 'plan: ') + finalTitle.slice(0, 60),
    content: Utilities.base64Encode(markdown, Utilities.Charset.UTF_8)
  };
  if (sha) putBody.sha = sha;

  let res = planGhFetch_(auth.token, putUrl, 'put', putBody);
  if (res.code === 422 && !sha) {
    const uniq = String(Date.now()).slice(-4);
    filePath = filePath.replace(/\.md$/i, '-' + uniq + '.md');
    res = planGhFetch_(
      auth.token,
      'https://api.github.com/repos/' + auth.cfg.repo + '/contents/' + encodeGhPath_(filePath),
      'put',
      putBody
    );
  }
  if (res.code < 200 || res.code >= 300) {
    const msg = (res.body && res.body.message) ? res.body.message : ('HTTP ' + res.code);
    throw new Error('Не вдалося зберегти в Obsidian: ' + msg);
  }

  const newSha = (res.body && res.body.content && res.body.content.sha) ? res.body.content.sha : sha;
  const saved = planParseMarkdown_(markdown, filePath, newSha);
  return { item: saved };
}

function handleDeletePlanningNote_(payload) {
  const auth = planGetAuth_();
  const filePath = String((payload && payload.path) || '').trim();
  if (!filePath || filePath.indexOf('..') !== -1) throw new Error('Некоректний шлях файлу');

  const url = 'https://api.github.com/repos/' + auth.cfg.repo + '/contents/' + encodeGhPath_(filePath);
  let sha = String((payload && payload.sha) || '').trim();
  if (!sha) {
    const getRes = planGhFetch_(auth.token, url, 'get', null);
    if (getRes.code === 404) return { deleted: true, path: filePath };
    if (getRes.code >= 200 && getRes.code < 300 && getRes.body) sha = getRes.body.sha || '';
  }

  const delRes = planGhFetch_(auth.token, url, 'delete', {
    message: 'plan delete: ' + filePath.split('/').pop(),
    sha: sha
  });
  if (delRes.code === 404 || (delRes.code >= 200 && delRes.code < 300)) {
    return { deleted: true, path: filePath };
  }
  const msg = (delRes.body && delRes.body.message) ? delRes.body.message : ('HTTP ' + delRes.code);
  throw new Error('Не вдалося видалити нотатку: ' + msg);
}

function handleAiAnalyzePlanning_(payload) {
  const apiKey = getGeminiKey_();
  if (!apiKey) throw new Error('Додайте Gemini API ключ у Налаштуваннях, щоб ШІ міг розбирати думки');

  const rawText = String((payload && (payload.text || payload.body)) || '').trim();
  const curTitle = String((payload && payload.title) || '').trim();
  let imgData = String((payload && payload.image && payload.image.data) || '').replace(/\s+/g, '');
  let imgMime = normalizeImageMime_(payload && payload.image && payload.image.mimeType);

  if (!imgData && payload && payload.imagePath) {
    try {
      const loaded = handleGetPlanningImage_({ path: payload.imagePath });
      if (loaded && loaded.base64) {
        imgData = loaded.base64;
        imgMime = loaded.mimeType || imgMime;
      }
    } catch (_) {}
  }

  if (!rawText && !curTitle && !imgData) throw new Error('Немає тексту або зображення для аналізу');

  const cfg = getObsidianConfig_();
  const hubsStr = (cfg.hubs || []).join(', ');
  const prompt = [
    'Ти — персональний стратег і редактор думок українською мовою.',
    'Користувач записав сиру думку, ідею або начерк у розділ «Планування».',
    imgData ? 'До думки прикріплене зображення — обовʼязково врахуй його зміст у назві, суті й кроках.' : '',
    'Твоє завдання — дбайливо структурувати її, НЕ втрачаючи сенс, і розбити на конкретні наступні кроки.',
    'Доступні сфери: "Крипта", "Навчання", "Життя" (або "" якщо не підходить).',
    'Доступні хаби Obsidian для звʼязків: ' + hubsStr + '.',
    'Поверни строго JSON:',
    '{',
    '  "title": "Коротка чітка назва думки/теми (до 70 символів)",',
    '  "sphere": "Крипта" | "Навчання" | "Життя" | "",',
    '  "stage": "thinking" | "ready",',
    '  "summary": "1–3 лаконічних речення суті / висновку без води",',
    '  "tags": ["тег1", "тег2"],',
    '  "links": ["Назва хаба з переліку вище"],',
    '  "steps": [',
    '    { "text": "Конкретний перший крок (дієслово + суть)", "status": "Sort" | "Short" | "Mid" | "Long" | "Фокус", "priority": "Високий" | "Середній" | "Низький" }',
    '  ]',
    '}',
    'Правила:',
    '- Якщо це просто роздум без чітких задач — постав stage="thinking" і запропонуй 2–3 дослідницькі кроки.',
    '- Якщо кроки вже зрозумілі — постав stage="ready" і дай 2–6 конкретних кроків.',
    '- Теги короткі українською або англійською, без символу # (до 5 штук).',
    '- У links додавай тільки 1–3 найбільш релевантні хаби.',
    '',
    'Заголовок: ' + (curTitle || '(немає)'),
    'Текст думки:\n' + (rawText || curTitle)
  ].join('\n');

  const schema = {
    type: 'object',
    properties: {
      title: { type: 'string' },
      sphere: { type: 'string' },
      stage: { type: 'string' },
      summary: { type: 'string' },
      tags: { type: 'array', items: { type: 'string' } },
      links: { type: 'array', items: { type: 'string' } },
      steps: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            text: { type: 'string' },
            status: { type: 'string' },
            priority: { type: 'string' }
          },
          required: ['text']
        }
      }
    },
    required: ['title', 'summary', 'steps']
  };

  const inputParts = [{ type: 'text', text: prompt }];
  if (imgData && imgData.length <= MAX_IMAGE_BASE64_LEN) {
    inputParts.push({ type: 'image', data: imgData, mime_type: imgMime });
  }
  const result = callGeminiStructured_(apiKey, inputParts, schema);
  const steps = Array.isArray(result && result.steps)
    ? result.steps
        .map(function(st) {
          const txt = String((st && st.text) || '').trim().slice(0, 180);
          if (!txt) return null;
          const stCol = VALID_STATUSES.indexOf(st.status) !== -1 && st.status !== 'Готово' ? st.status : 'Sort';
          const prio = VALID_PRIORITIES.indexOf(st.priority) !== -1 ? st.priority : 'Середній';
          return { text: txt, status: stCol, priority: prio };
        })
        .filter(Boolean)
        .slice(0, 8)
    : [];

  return {
    analysis: {
      title: String((result && result.title) || curTitle || 'Нотатка').trim().slice(0, 90),
      sphere: planNormalizeSphere_(result && result.sphere),
      stage: planNormalizeStage_(result && result.stage || 'thinking'),
      summary: String((result && result.summary) || '').trim(),
      tags: normalizeObsidianTagsList_(result && result.tags).slice(0, 6),
      links: (Array.isArray(result && result.links) ? result.links : [])
        .map(function(l) { return String(l || '').replace(/\[\[|\]\]/g, '').trim(); })
        .filter(Boolean)
        .slice(0, 4),
      steps: steps
    }
  };
}

function planImageExt_(mime) {
  if (mime === 'image/png') return 'png';
  if (mime === 'image/webp') return 'webp';
  if (mime === 'image/gif') return 'gif';
  return 'jpg';
}

function planGuessMimeFromPath_(path) {
  const low = String(path || '').toLowerCase();
  if (/\.png$/.test(low)) return 'image/png';
  if (/\.webp$/.test(low)) return 'image/webp';
  if (/\.gif$/.test(low)) return 'image/gif';
  return 'image/jpeg';
}

function planResolveImagePath_(rawPath, folder) {
  let clean = String(rawPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').trim();
  if (!clean || clean.indexOf('..') !== -1) throw new Error('Некоректний шлях до зображення');
  if (!/\.(png|jpe?g|webp|gif)$/i.test(clean)) throw new Error('Непідтримуваний формат зображення');
  const baseFolder = String(folder || 'Inbox').replace(/^\/+|\/+$/g, '');
  if (clean.indexOf('/') === -1) return baseFolder + '/attachments/' + clean;
  if (clean.indexOf('attachments/') === 0) return baseFolder + '/' + clean;
  return clean;
}

function handleUploadPlanningImage_(payload) {
  const auth = planGetAuth_();
  const rawData = String((payload && payload.data) || '').replace(/^data:[^;]+;base64,/i, '').replace(/\s+/g, '');
  if (!rawData) throw new Error('Порожнє зображення');
  if (rawData.length > MAX_IMAGE_BASE64_LEN) throw new Error('Зображення завелике (макс. ~1.8 МБ)');

  const mimeType = normalizeImageMime_(payload && payload.mimeType);
  const ext = planImageExt_(mimeType);
  const stamp = Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Europe/Kyiv', 'yyyy-MM-dd-HHmmss');
  const rand = Math.random().toString(36).slice(2, 6);
  const fileName = 'img-' + stamp + '-' + rand + '.' + ext;
  const relPath = 'attachments/' + fileName;
  const fullPath = (auth.cfg.folder || 'Inbox') + '/' + relPath;

  const putUrl = 'https://api.github.com/repos/' + auth.cfg.repo + '/contents/' + encodeGhPath_(fullPath);
  const putRes = planGhFetch_(auth.token, putUrl, 'put', {
    message: 'Tasks PWA: upload planning image ' + fileName,
    content: rawData
  });
  if (putRes.code < 200 || putRes.code >= 300) {
    const msg = (putRes.body && putRes.body.message) ? putRes.body.message : ('HTTP ' + putRes.code);
    throw new Error('Не вдалося зберегти зображення в Obsidian: ' + msg);
  }
  return {
    path: fullPath,
    relPath: relPath,
    embed: '![[' + relPath + ']]',
    name: fileName,
    mimeType: mimeType
  };
}

function handleGetPlanningImage_(payload) {
  const auth = planGetAuth_();
  const fullPath = planResolveImagePath_(payload && payload.path, auth.cfg.folder);
  const mimeType = planGuessMimeFromPath_(fullPath);
  const cache = CacheService.getScriptCache();
  const cacheKey = 'plan_img_' + Utilities.base64EncodeWebSafe(fullPath).slice(0, 44);
  const cached = cache.get(cacheKey);
  if (cached) {
    return { path: fullPath, mimeType: mimeType, base64: cached, dataUrl: 'data:' + mimeType + ';base64,' + cached };
  }

  const getUrl = 'https://api.github.com/repos/' + auth.cfg.repo + '/contents/' + encodeGhPath_(fullPath);
  const res = planGhFetch_(auth.token, getUrl, 'get', null);
  if (res.code < 200 || res.code >= 300 || !res.body) {
    const msg = (res.body && res.body.message) ? res.body.message : ('HTTP ' + res.code);
    throw new Error('Не вдалося завантажити зображення: ' + msg);
  }

  let b64 = String(res.body.content || '').replace(/\s+/g, '');
  if (!b64 && res.body.sha) {
    const blobUrl = 'https://api.github.com/repos/' + auth.cfg.repo + '/git/blobs/' + encodeURIComponent(res.body.sha);
    const blobRes = planGhFetch_(auth.token, blobUrl, 'get', null);
    if (blobRes.code >= 200 && blobRes.code < 300 && blobRes.body && blobRes.body.content) {
      b64 = String(blobRes.body.content || '').replace(/\s+/g, '');
    }
  }
  if (!b64) throw new Error('Зображення порожнє');
  if (b64.length < 90000) {
    try { cache.put(cacheKey, b64, 21600); } catch (_) {}
  }
  return { path: fullPath, mimeType: mimeType, base64: b64, dataUrl: 'data:' + mimeType + ';base64,' + b64 };
}

function handleAiReviewPlanning_(payload) {
  const apiKey = getGeminiKey_();
  if (!apiKey) throw new Error('Додайте Gemini API ключ у Налаштуваннях');

  const rawItems = Array.isArray(payload && payload.items) ? payload.items : [];
  const items = rawItems
    .filter(function(it) { return it && it.stage !== 'archived' && (it.title || it.body); })
    .slice(0, 20);
  if (items.length < 2) throw new Error('Для зведення потрібно щонайменше 2 активні думки');

  const digest = items.map(function(it, idx) {
    const snippet = String(it.body || '').replace(/\s+/g, ' ').trim().slice(0, 220);
    return (idx + 1) + '. [id:' + String(it.id || idx) + '] [' + (it.stage || 'idea') + '] ' +
      (it.sphere ? '(' + it.sphere + ') ' : '') + String(it.title || 'Без назви') +
      (snippet ? ' — ' + snippet : '');
  }).join('\n');

  const prompt = [
    'Ти — персональний стратег-редактор українською мовою.',
    'Перед тобою список активних думок та ідей користувача з розділу «Планування».',
    'Проведи жорстке, але корисне тижневе ревʼю:',
    '1. summary — 1–2 речення про головний вектор думок зараз.',
    '2. focus — 1–3 найсильніші ідеї/кроки, які варто взяти в роботу цього тижня (конкретна назва задачі, чому зараз, сфера "Крипта"|"Навчання"|"Життя", колонка "Фокус"|"Short"|"Mid").',
    '3. merge — які думки дублюються або краще обʼєднати в одну тему (може бути порожнім масивом).',
    '4. drop — що виглядає як шум, неактуальне або зайве і варто відправити в архів (вказуй точний id з [id:...]).',
    'Поверни строго JSON без зайвого тексту.',
    '',
    'Активні думки:\n' + digest
  ].join('\n');

  const schema = {
    type: 'object',
    properties: {
      summary: { type: 'string' },
      focus: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            reason: { type: 'string' },
            sphere: { type: 'string' },
            status: { type: 'string' }
          },
          required: ['title']
        }
      },
      merge: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            titles: { type: 'array', items: { type: 'string' } },
            suggestion: { type: 'string' }
          },
          required: ['suggestion']
        }
      },
      drop: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            reason: { type: 'string' }
          },
          required: ['title']
        }
      }
    },
    required: ['summary', 'focus', 'merge', 'drop']
  };

  const res = callGeminiStructured_(apiKey, [{ type: 'text', text: prompt }], schema);
  return {
    review: {
      summary: String((res && res.summary) || '').trim(),
      focus: (Array.isArray(res && res.focus) ? res.focus : []).slice(0, 3).map(function(f) {
        const st = VALID_STATUSES.indexOf(f.status) !== -1 && f.status !== 'Готово' ? f.status : 'Фокус';
        return {
          title: String(f.title || '').trim().slice(0, 140),
          reason: String(f.reason || '').trim().slice(0, 220),
          sphere: planNormalizeSphere_(f.sphere) || 'Життя',
          status: st
        };
      }).filter(function(f) { return Boolean(f.title); }),
      merge: (Array.isArray(res && res.merge) ? res.merge : []).slice(0, 4).map(function(m) {
        return {
          titles: Array.isArray(m.titles) ? m.titles.map(function(t) { return String(t || '').trim(); }).filter(Boolean).slice(0, 4) : [],
          suggestion: String(m.suggestion || '').trim().slice(0, 240)
        };
      }).filter(function(m) { return Boolean(m.suggestion); }),
      drop: (Array.isArray(res && res.drop) ? res.drop : []).slice(0, 5).map(function(d) {
        return {
          id: String(d.id || '').trim(),
          title: String(d.title || '').trim().slice(0, 120),
          reason: String(d.reason || '').trim().slice(0, 200)
        };
      }).filter(function(d) { return Boolean(d.title); })
    }
  };
}
