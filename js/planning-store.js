export const STORAGE_PLANNING = 'tasks_pwa_planning_v1';

export const PLAN_STAGES = [
  { id: 'idea', label: 'Ідея' },
  { id: 'thinking', label: 'Продумую' },
  { id: 'ready', label: 'Готово в задачі' },
  { id: 'archived', label: 'Розібрано' }
];

const VALID_STAGE_IDS = new Set(PLAN_STAGES.map((s) => s.id));
const VALID_SPHERES = new Set(['Крипта', 'Навчання', 'Життя']);
const VALID_COLS = new Set(['Sort', 'Short', 'Mid', 'Long', 'Фокус']);

export function normalizePlanStage(raw) {
  const s = String(raw || '').trim().toLowerCase();
  return VALID_STAGE_IDS.has(s) ? s : 'idea';
}

export function normalizePlanItem(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const id = String(src.id || src.path || `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
  const tags = Array.isArray(src.tags)
    ? src.tags.map((t) => String(t || '').replace(/^#+/, '').trim()).filter(Boolean)
    : [];
  const links = Array.isArray(src.links)
    ? src.links.map((l) => String(l || '').replace(/\[\[|\]\]/g, '').trim()).filter(Boolean)
    : [];
  return {
    id,
    path: String(src.path || ''),
    sha: String(src.sha || ''),
    title: String(src.title || 'Думка').trim(),
    body: String(src.body || '').replace(/\r\n/g, '\n').trim(),
    stage: normalizePlanStage(src.stage),
    sphere: VALID_SPHERES.has(src.sphere) ? src.sphere : '',
    tags,
    links,
    created: String(src.created || ''),
    date: String(src.date || String(src.created || '').slice(0, 10)),
    source: String(src.source || 'tasks-pwa-plan'),
    localOnly: Boolean(src.localOnly)
  };
}

export function normalizePlanningState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const items = Array.isArray(src.items) ? src.items.map(normalizePlanItem) : [];
  return {
    items,
    folder: String(src.folder || 'Inbox'),
    lastLoadedAt: Number(src.lastLoadedAt) || 0
  };
}

const OBS_IMG_RE = /!\[\[([^\]|]+?\.(?:png|jpe?g|webp|gif))(?:\|[^\]]*)?\]\]/gi;
const MD_IMG_RE = /!\[([^\]]*)\]\((https?:\/\/[^\s)]+|data:image\/[a-z0-9+.-]+;base64,[A-Za-z0-9+/=]+)\)/gi;

export function extractPlanContent(body) {
  const lines = String(body || '').replace(/\r\n/g, '\n').split('\n');
  const proseLines = [];
  const steps = [];
  const images = [];
  const seenImg = new Set();

  lines.forEach((line, idx) => {
    const m = line.match(/^\s*-\s*\[([ xX])\]\s*(.+)$/);
    if (m) {
      const done = m[1].toLowerCase() === 'x';
      let text = m[2].trim();
      let suggestedStatus = 'Sort';
      let suggestedPriority = 'Середній';

      const colMatch = text.match(/\s*\[(Sort|Short|Mid|Long|Фокус)\]\s*$/i);
      if (colMatch) {
        const found = [...VALID_COLS].find((c) => c.toLowerCase() === colMatch[1].toLowerCase());
        if (found) suggestedStatus = found;
        text = text.replace(colMatch[0], '').trim();
      }
      if (text.includes('⏫')) {
        suggestedPriority = 'Високий';
        text = text.replace(/⏫/g, '').trim();
      } else if (text.includes('🔽')) {
        suggestedPriority = 'Низький';
        text = text.replace(/🔽/g, '').trim();
      }

      if (text) {
        steps.push({ lineIndex: idx, done, text, suggestedStatus, suggestedPriority });
      }
      return;
    }

    let cleanedLine = line.replace(OBS_IMG_RE, (full, rawPath) => {
      const path = String(rawPath || '').trim();
      if (path && !seenImg.has(path)) {
        seenImg.add(path);
        images.push({ kind: 'obsidian', path, raw: full, alt: path.split('/').pop() || 'Зображення' });
      }
      return '';
    });
    cleanedLine = cleanedLine.replace(MD_IMG_RE, (full, alt, url) => {
      const cleanUrl = String(url || '').trim();
      if (cleanUrl && !seenImg.has(cleanUrl)) {
        seenImg.add(cleanUrl);
        images.push({ kind: 'url', url: cleanUrl, raw: full, alt: String(alt || '').trim() || 'Зображення' });
      }
      return '';
    });

    if (cleanedLine.trim() || !line.trim()) {
      proseLines.push(cleanedLine);
    }
  });

  const cleanProseLines = steps.length
    ? proseLines.filter((line) => !/^\s*##\s*Кроки\s*$/i.test(line))
    : proseLines;
  const prose = cleanProseLines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  return { prose, steps, images };
}

export function appendImagesToBody(body, embeds = []) {
  const cleanEmbeds = (Array.isArray(embeds) ? embeds : []).map((e) => String(e || '').trim()).filter(Boolean);
  if (!cleanEmbeds.length) return String(body || '').trim();
  const base = String(body || '').replace(/\r\n/g, '\n').trim();
  return base ? `${base}\n\n${cleanEmbeds.join('\n')}` : cleanEmbeds.join('\n');
}

export function removeImageFromBody(body, rawEmbed) {
  const target = String(rawEmbed || '').trim();
  if (!target) return String(body || '').trim();
  return String(body || '')
    .replace(/\r\n/g, '\n')
    .split(target)
    .join('')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function setPlanStepDone(body, lineIndex, forceDone = null) {
  const lines = String(body || '').replace(/\r\n/g, '\n').split('\n');
  if (lineIndex < 0 || lineIndex >= lines.length) return body;
  lines[lineIndex] = lines[lineIndex].replace(/^(\s*-\s*\[)([ xX])(\]\s*)/, (_, a, mark, b) => {
    const nextDone = forceDone === null ? mark.toLowerCase() !== 'x' : Boolean(forceDone);
    return `${a}${nextDone ? 'x' : ' '}${b}`;
  });
  return lines.join('\n').trim();
}

export function mergeAiAnalysisIntoNote(item, analysis) {
  const baseBody = String(item.body || '').trim();
  const { steps: existingSteps } = extractPlanContent(baseBody);
  const existingSet = new Set(existingSteps.map((s) => s.text.toLowerCase()));

  const parts = [];
  if (baseBody) parts.push(baseBody);

  const summary = String(analysis?.summary || '').trim();
  if (summary && !baseBody.toLowerCase().includes(summary.toLowerCase().slice(0, 32))) {
    parts.push(`**ШІ-суть:** ${summary}`);
  }

  const aiSteps = Array.isArray(analysis?.steps) ? analysis.steps : [];
  const newStepLines = [];
  for (const st of aiSteps) {
    const txt = String(st?.text || '').trim();
    if (!txt || existingSet.has(txt.toLowerCase())) continue;
    existingSet.add(txt.toLowerCase());
    const prio = st.priority === 'Високий' ? ' ⏫' : (st.priority === 'Низький' ? ' 🔽' : '');
    const col = VALID_COLS.has(st.status) && st.status !== 'Sort' ? ` [${st.status}]` : '';
    newStepLines.push(`- [ ] ${txt}${prio}${col}`);
  }

  if (newStepLines.length) {
    const hasHeading = /(?:^|\n)##\s*Кроки/i.test(baseBody);
    parts.push((hasHeading ? '' : '## Кроки\n') + newStepLines.join('\n'));
  }

  const mergedTags = [...new Set([...(item.tags || []), ...(analysis?.tags || [])])].slice(0, 8);
  const mergedLinks = [...new Set([...(item.links || []), ...(analysis?.links || [])])].slice(0, 6);

  return normalizePlanItem({
    ...item,
    title: analysis?.title || item.title,
    sphere: analysis?.sphere || item.sphere,
    stage: item.stage === 'archived' ? 'archived' : normalizePlanStage(analysis?.stage || 'thinking'),
    tags: mergedTags,
    links: mergedLinks,
    body: parts.filter(Boolean).join('\n\n').trim()
  });
}

export function filterPlanningItems(items, filter) {
  const stage = filter?.stage || 'active';
  const sphere = filter?.sphere || 'Усі';
  const q = String(filter?.query || '').trim().toLowerCase();

  return (items || []).filter((item) => {
    if (stage === 'active' && item.stage === 'archived') return false;
    if (stage !== 'active' && stage !== 'all' && item.stage !== stage) return false;
    if (sphere !== 'Усі' && item.sphere !== sphere) return false;
    if (q) {
      const hay = `${item.title} ${item.body} ${item.tags.join(' ')} ${item.links.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export function countPlanStages(items) {
  const counts = { active: 0, idea: 0, thinking: 0, ready: 0, archived: 0 };
  for (const it of items || []) {
    const st = normalizePlanStage(it.stage);
    counts[st] = (counts[st] || 0) + 1;
    if (st !== 'archived') counts.active += 1;
  }
  return counts;
}
