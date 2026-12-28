export const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

const CHECK_LINE_RE = /^\s*-\s*\[([ xX])\]\s*(.+)$/;
const REPEAT_RE = /\[repeat:(daily|weekly|monthly|every_n)(?::([0-9,]+))?\]/g;
const PIN_RE = /\[pin\]/gi;
const POS_RE = /\[pos:(-?\d+(?:\.\d+)?)\]/gi;
const STAR_RE = /\[star:([a-z]+):([a-z0-9_-]+):([a-z0-9_-]+)\]/i;
const STAR_STRIP_RE = /\[star:[a-z]+:[a-z0-9_-]+:[a-z0-9_-]+\]/gi;
const TAG_RE = /(?:^|\s)(#[a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_\/-]{1,40})/g;

export function extractTags(str) {
  const found = [];
  const seen = new Set();
  let m;
  TAG_RE.lastIndex = 0;
  while ((m = TAG_RE.exec(String(str || ''))) !== null) {
    const tag = m[1];
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      found.push(tag);
    }
  }
  return found;
}

export function parseTaskMeta(rawNotes) {
  const raw = String(rawNotes || '');
  const pinned = /\[pin\]/i.test(raw);
  POS_RE.lastIndex = 0;
  const posMatch = POS_RE.exec(raw);
  const pos = posMatch ? Number(posMatch[1]) : null;
  const starMatch = raw.match(STAR_RE);
  const starLink = starMatch ? { stat: starMatch[1].toLowerCase(), horizon: starMatch[2], goalId: starMatch[3] } : null;

  REPEAT_RE.lastIndex = 0;
  const repMatch = REPEAT_RE.exec(raw);
  const repeat = repMatch
    ? { type: repMatch[1], value: repMatch[2] || '' }
    : { type: 'none', value: '' };

  const checklist = [];
  const noteLines = [];

  for (const line of raw.split(/\r?\n/)) {
    const cm = line.match(CHECK_LINE_RE);
    if (cm) {
      checklist.push({ done: cm[1].toLowerCase() === 'x', text: cm[2].trim() });
      continue;
    }
    const cleaned = line
      .replace(PIN_RE, '')
      .replace(POS_RE, '')
      .replace(STAR_STRIP_RE, '')
      .replace(/\[repeat:(daily|weekly|monthly|every_n)(?::([0-9,]+))?\]/g, '')
      .replace(/\s{2,}/g, ' ')
      .trimEnd();
    if (cleaned.trim() || noteLines.length > 0) {
      noteLines.push(cleaned);
    }
  }

  while (noteLines.length && !noteLines[noteLines.length - 1].trim()) {
    noteLines.pop();
  }

  const joinedNotes = noteLines.join('\n').trim();
  const tags = extractTags(joinedNotes);

  // Якщо останній рядок складається виключно з #тегів — відділяємо їх у поле тегів без дублювання в тексті
  let cleanNotes = joinedNotes;
  const splitOut = cleanNotes ? cleanNotes.split('\n') : [];
  if (splitOut.length > 0) {
    const lastLine = splitOut[splitOut.length - 1].trim();
    if (lastLine && /^(#[a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_\/-]{1,40}\s*)+$/.test(lastLine)) {
      splitOut.pop();
      cleanNotes = splitOut.join('\n').trim();
    }
  }

  return { cleanNotes, checklist, tags, pinned, repeat, pos, starLink };
}

export function serializeTaskMeta({ cleanNotes = '', checklist = [], tags = [], pinned = false, repeat = null, pos = null, starLink = null }) {
  const blocks = [];
  const baseText = String(cleanNotes || '').trim();
  if (baseText) blocks.push(baseText);

  const inlineTags = new Set(extractTags(baseText).map((t) => t.toLowerCase()));
  const extraTags = [];
  for (const rawTag of tags) {
    const norm = rawTag.startsWith('#') ? rawTag.trim() : `#${rawTag.trim()}`;
    if (norm.length > 1 && !inlineTags.has(norm.toLowerCase())) {
      inlineTags.add(norm.toLowerCase());
      extraTags.push(norm);
    }
  }
  if (extraTags.length) blocks.push(extraTags.join(' '));

  const validChecks = checklist
    .map((c) => ({ done: Boolean(c.done), text: String(c.text || '').trim() }))
    .filter((c) => c.text);
  if (validChecks.length) {
    blocks.push(validChecks.map((c) => `- [${c.done ? 'x' : ' '}] ${c.text}`).join('\n'));
  }

  const markers = [];
  if (pinned) markers.push('[pin]');
  if (pos !== null && pos !== undefined && Number.isFinite(Number(pos))) {
    markers.push(`[pos:${Math.round(Number(pos))}]`);
  }
  if (repeat && repeat.type && repeat.type !== 'none') {
    markers.push(repeat.value ? `[repeat:${repeat.type}:${repeat.value}]` : `[repeat:${repeat.type}]`);
  }
  if (starLink && starLink.stat && starLink.horizon && starLink.goalId) {
    markers.push(`[star:${starLink.stat}:${starLink.horizon}:${starLink.goalId}]`);
  }
  if (markers.length) blocks.push(markers.join(' '));

  return blocks.join('\n');
}

export function toggleChecklistItemInRaw(rawNotes, itemIndex) {
  const parsed = parseTaskMeta(rawNotes);
  if (!parsed.checklist[itemIndex]) return rawNotes;
  parsed.checklist[itemIndex].done = !parsed.checklist[itemIndex].done;
  return serializeTaskMeta(parsed);
}

export function formatRepeatBadge(repeat) {
  if (!repeat || !repeat.type || repeat.type === 'none') return '';
  if (repeat.type === 'daily') return 'щодня';
  if (repeat.type === 'every_n') return `кожні ${repeat.value || 1} дн`;
  if (repeat.type === 'monthly') return `щомісяця ${repeat.value || 1}-го`;
  if (repeat.type === 'weekly') {
    const days = String(repeat.value || '')
      .split(',')
      .map((n) => WEEKDAYS[Number(n) - 1])
      .filter(Boolean)
      .join(',');
    return days ? `щотижня: ${days}` : 'щотижня';
  }
  return '';
}

function parseIsoParts(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function doesRepeatOccurOnDate(baseDeadline, repeat, dateStr, todayStr = '') {
  if (!repeat || !repeat.type || repeat.type === 'none') return false;
  const target = parseIsoParts(dateStr);
  if (!target) return false;
  const baseStr = baseDeadline || todayStr;
  if (!baseStr) return false;
  if (baseDeadline ? dateStr <= baseDeadline : dateStr < baseStr) return false;

  const base = parseIsoParts(baseStr);
  if (!base) return false;
  const targetUtc = Date.UTC(target[0], target[1] - 1, target[2]);
  const baseUtc = Date.UTC(base[0], base[1] - 1, base[2]);
  const diffDays = Math.round((targetUtc - baseUtc) / 86400000);
  if (baseDeadline ? diffDays <= 0 : diffDays < 0) return false;

  if (repeat.type === 'daily') return true;
  if (repeat.type === 'every_n') {
    const step = Math.max(1, parseInt(repeat.value, 10) || 1);
    return diffDays % step === 0;
  }
  if (repeat.type === 'weekly') {
    const dt = new Date(targetUtc);
    const isoWd = dt.getUTCDay() === 0 ? 7 : dt.getUTCDay();
    const days = String(repeat.value || '').split(',').map(Number).filter((d) => d >= 1 && d <= 7);
    if (days.length) return days.includes(isoWd);
    const baseDt = new Date(baseUtc);
    const baseWd = baseDt.getUTCDay() === 0 ? 7 : baseDt.getUTCDay();
    return isoWd === baseWd;
  }
  if (repeat.type === 'monthly') {
    const wantedDay = Math.max(1, Math.min(31, parseInt(repeat.value, 10) || base[2]));
    const lastDay = new Date(Date.UTC(target[0], target[1], 0)).getUTCDate();
    return target[2] === Math.min(wantedDay, lastDay);
  }
  return false;
}
