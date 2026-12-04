/**
 * Міст Voice-to-PKM: збереження нотаток у приватний Obsidian vault через GitHub REST API.
 * Токен OBSIDIAN_GH_TOKEN зберігається виключно в ScriptProperties бекенду.
 */

const PROP_OBS_TOKEN = 'OBSIDIAN_GH_TOKEN';
const PROP_OBS_REPO = 'OBSIDIAN_GH_REPO';
const PROP_OBS_FOLDER = 'OBSIDIAN_GH_FOLDER';
const PROP_OBS_HUBS = 'OBSIDIAN_HUBS';

const DEFAULT_OBSIDIAN_REPO = 'Vlad-warlock/obsidian-vault';
const DEFAULT_OBSIDIAN_FOLDER = 'Inbox';
const DEFAULT_OBSIDIAN_HUBS = [
  'CEX Copilot',
  'TeacherDesk',
  'NutriTrack UA',
  'Сайд-проєкти',
  'Крипта',
  'Школа',
  'Навчання',
  'Фінанси',
  'Здоровʼя',
  'Життя',
  'Думки',
  'Ідеї',
  'Плани',
  'Люди',
  'Книги та відео'
];

function parseObsidianHubs_(raw) {
  let items = [];
  if (Array.isArray(raw)) {
    items = raw;
  } else if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (trimmed.indexOf('[') === 0) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) items = parsed;
      } catch (_) {
        items = trimmed.split(/[\r\n,;]+/);
      }
    } else if (trimmed) {
      items = trimmed.split(/[\r\n,;]+/);
    }
  }

  const seen = {};
  const out = [];
  for (let i = 0; i < items.length && out.length < 40; i++) {
    const clean = String(items[i] || '')
      .replace(/\[\[|\]\]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 50);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(clean);
  }
  return out.length ? out : DEFAULT_OBSIDIAN_HUBS.slice();
}

function normalizeObsidianRepo_(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/^\/+|\/+$/g, '');
  if (!cleaned) return DEFAULT_OBSIDIAN_REPO;
  if (!/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(cleaned)) {
    throw new Error('Вкажіть репозиторій у форматі owner/repo');
  }
  return cleaned;
}

function normalizeObsidianFolder_(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+|\/+$/g, '');
  if (!cleaned) return DEFAULT_OBSIDIAN_FOLDER;
  if (cleaned.indexOf('..') !== -1) {
    throw new Error('Некоректний шлях до папки в Obsidian');
  }
  return cleaned;
}

function getObsidianConfig_() {
  const props = PropertiesService.getScriptProperties();
  const hasToken = Boolean(String(props.getProperty(PROP_OBS_TOKEN) || '').trim());
  const rawRepo = props.getProperty(PROP_OBS_REPO);
  const rawFolder = props.getProperty(PROP_OBS_FOLDER);
  const rawHubs = props.getProperty(PROP_OBS_HUBS);

  let repo = DEFAULT_OBSIDIAN_REPO;
  try {
    repo = normalizeObsidianRepo_(rawRepo);
  } catch (_) {
    repo = DEFAULT_OBSIDIAN_REPO;
  }

  let folder = DEFAULT_OBSIDIAN_FOLDER;
  try {
    folder = normalizeObsidianFolder_(rawFolder);
  } catch (_) {
    folder = DEFAULT_OBSIDIAN_FOLDER;
  }

  return {
    hasToken: hasToken,
    repo: repo,
    folder: folder,
    hubs: parseObsidianHubs_(rawHubs),
    enabled: Boolean(hasToken && repo)
  };
}

function handleSaveObsidianConfig_(payload) {
  const props = PropertiesService.getScriptProperties();
  const clearToken = Boolean(payload && payload.clearToken);
  const ghToken = String((payload && payload.ghToken) || '').trim();
  const repo = normalizeObsidianRepo_(payload && payload.repo);
  const folder = normalizeObsidianFolder_(payload && payload.folder);
  const hubs = parseObsidianHubs_(payload && payload.hubs);

  if (clearToken) {
    props.deleteProperty(PROP_OBS_TOKEN);
  } else if (ghToken) {
    props.setProperty(PROP_OBS_TOKEN, ghToken);
  }
  props.setProperty(PROP_OBS_REPO, repo);
  props.setProperty(PROP_OBS_FOLDER, folder);
  props.setProperty(PROP_OBS_HUBS, JSON.stringify(hubs));

  return getObsidianConfig_();
}

function transliterateUkToSlug_(text) {
  const map = {
    'а': 'a', 'б': 'b', 'в': 'v', 'г': 'h', 'ґ': 'g', 'д': 'd', 'е': 'e', 'є': 'ie',
    'ж': 'zh', 'з': 'z', 'и': 'y', 'і': 'i', 'ї': 'i', 'й': 'i', 'к': 'k', 'л': 'l',
    'м': 'm', 'н': 'n', 'о': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u',
    'ф': 'f', 'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ь': '', 'ю': 'iu',
    'я': 'ia', 'ы': 'y', 'э': 'e', 'ё': 'io', 'ъ': ''
  };
  const src = String(text || '').toLowerCase();
  let out = '';
  for (let i = 0; i < src.length; i++) {
    const ch = src.charAt(i);
    out += Object.prototype.hasOwnProperty.call(map, ch) ? map[ch] : ch;
  }
  const slug = out
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  return slug || 'note';
}

function normalizeObsidianLinksList_(rawLinks) {
  const arr = Array.isArray(rawLinks) ? rawLinks : String(rawLinks || '').split(/[\r\n,]+/);
  const seen = {};
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const clean = String(arr[i] || '').replace(/\[\[|\]\]/g, '').trim().slice(0, 60);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push('[[' + clean + ']]');
  }
  return out;
}

function normalizeObsidianTagsList_(rawTags) {
  const arr = Array.isArray(rawTags) ? rawTags : String(rawTags || '').split(/[\s,;]+/);
  const seen = {};
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const clean = String(arr[i] || '').replace(/^#+/, '').replace(/[\[\],]/g, '').trim().slice(0, 32);
    if (!clean) continue;
    const key = clean.toLowerCase();
    if (seen[key]) continue;
    seen[key] = true;
    out.push(clean);
  }
  return out;
}

function buildObsidianMarkdown_(note, createdAtStr) {
  const title = String((note && note.title) || 'Нотатка').trim();
  const body = String((note && note.body) || '').trim();
  const dateStr = String(createdAtStr || '').slice(0, 10);
  const tags = normalizeObsidianTagsList_(note && note.tags);
  const links = normalizeObsidianLinksList_(note && note.links);
  if (dateStr) {
    const dayLink = '[[' + dateStr + ']]';
    if (links.indexOf(dayLink) === -1) links.push(dayLink);
  }

  const lines = [
    '---',
    'created: ' + createdAtStr,
    'date: ' + dateStr,
    'source: tasks-pwa-voice'
  ];
  if (tags.length) {
    lines.push('tags: [' + tags.join(', ') + ']');
  }
  lines.push('---', '', '# ' + title, '');
  if (body) {
    lines.push(body, '');
  }
  if (links.length) {
    lines.push("## Зв'язки");
    for (let i = 0; i < links.length; i++) {
      lines.push('- ' + links[i]);
    }
    lines.push('');
  }
  return lines.join('\n');
}

function buildObsidianFilePath_(folder, now, title, suffix) {
  const tz = Session.getScriptTimeZone();
  const stamp = Utilities.formatDate(now, tz, 'yyyy-MM-dd_HHmmss');
  const slug = transliterateUkToSlug_(title);
  const tail = suffix ? '-' + suffix : '';
  return (folder ? folder + '/' : '') + stamp + '_' + slug + tail + '.md';
}

function encodeGhPath_(p) {
  return String(p || '')
    .split('/')
    .filter(Boolean)
    .map(function(seg) { return encodeURIComponent(seg); })
    .join('/');
}

function obsidianGhHeaders_(token) {
  return {
    'Authorization': 'Bearer ' + token,
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'tasks-pwa-gas-bridge'
  };
}

function putFileToGitHub_(token, repo, filePath, markdown, commitMsg) {
  const url = 'https://api.github.com/repos/' + repo + '/contents/' + encodeGhPath_(filePath);
  const contentB64 = Utilities.base64Encode(markdown, Utilities.Charset.UTF_8);

  const resp = UrlFetchApp.fetch(url, {
    method: 'put',
    contentType: 'application/json',
    headers: obsidianGhHeaders_(token),
    payload: JSON.stringify({
      message: commitMsg,
      content: contentB64
    }),
    muteHttpExceptions: true
  });

  const code = resp.getResponseCode();
  let body = null;
  try { body = JSON.parse(resp.getContentText()); } catch (_) { body = null; }
  return { code: code, body: body };
}

function pushMarkdownToGitHub_(token, repo, filePath, markdown, commitMsg) {
  let targetPath = filePath;
  let res = putFileToGitHub_(token, repo, targetPath, markdown, commitMsg);

  if (res.code === 422) {
    const uniq = String(Date.now()).slice(-4);
    targetPath = targetPath.replace(/\.md$/i, '-' + uniq + '.md');
    res = putFileToGitHub_(token, repo, targetPath, markdown, commitMsg);
  }

  if (res.code >= 200 && res.code < 300) {
    return { path: targetPath };
  }

  const ghMsg = (res.body && res.body.message) ? String(res.body.message) : ('HTTP ' + res.code);
  if (res.code === 401 || res.code === 403) {
    throw new Error('GitHub відхилив токен Obsidian (401/403). Перевірте Fine-grained PAT та дозвіл Contents: Read and write.');
  }
  if (res.code === 404) {
    throw new Error('Репозиторій Obsidian "' + repo + '" не знайдено або токен не має до нього доступу.');
  }
  if (res.code === 422) {
    throw new Error('GitHub не зміг створити файл у "' + targetPath + '": ' + ghMsg);
  }
  throw new Error('Помилка GitHub (' + res.code + '): ' + ghMsg);
}

function handleCreateObsidianNote_(payload) {
  const props = PropertiesService.getScriptProperties();
  const token = String(props.getProperty(PROP_OBS_TOKEN) || '').trim();
  const cfg = getObsidianConfig_();

  if (!token) {
    throw new Error('Спочатку додайте GitHub токен для Obsidian у Налаштуваннях');
  }

  const title = String((payload && (payload.title || payload.noteTitle)) || '').trim();
  const body = String((payload && (payload.body || payload.noteBody)) || '').trim();
  if (!title && !body) {
    throw new Error('Порожня нотатка для Obsidian');
  }

  const finalTitle = title || body.slice(0, 60);
  const now = new Date();
  const tz = Session.getScriptTimeZone();
  const createdAtStr = Utilities.formatDate(now, tz, 'yyyy-MM-dd HH:mm');
  const markdown = buildObsidianMarkdown_({
    title: finalTitle,
    body: body,
    tags: payload && (payload.tags || payload.noteTags),
    links: payload && (payload.links || payload.noteLinks)
  }, createdAtStr);

  const filePath = buildObsidianFilePath_(cfg.folder, now, finalTitle, '');
  const pushRes = pushMarkdownToGitHub_(
    token,
    cfg.repo,
    filePath,
    markdown,
    'voice: ' + finalTitle.slice(0, 60)
  );

  return {
    path: pushRes.path,
    title: finalTitle
  };
}

function handleTestObsidian_() {
  const props = PropertiesService.getScriptProperties();
  const token = String(props.getProperty(PROP_OBS_TOKEN) || '').trim();
  const cfg = getObsidianConfig_();
  if (!token) {
    throw new Error('Спочатку збережіть GitHub PAT для Obsidian');
  }

  const now = new Date();
  const tz = Session.getScriptTimeZone();
  const createdAtStr = Utilities.formatDate(now, tz, 'yyyy-MM-dd HH:mm');
  const markdown = buildObsidianMarkdown_({
    title: 'Тест містка tasks-pwa → Obsidian',
    body: 'Звʼязок між tasks-pwa та GitHub-сховищем Obsidian працює коректно.',
    tags: ['тест', 'tasks-pwa'],
    links: ['[[Думки]]']
  }, createdAtStr);

  const filePath = buildObsidianFilePath_(cfg.folder, now, 'test-tasks-pwa', '');
  const pushRes = pushMarkdownToGitHub_(
    token,
    cfg.repo,
    filePath,
    markdown,
    'test: tasks-pwa obsidian bridge'
  );
  return { path: pushRes.path };
}
