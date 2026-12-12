// Швидкий локальний парсер задач (природні дати, час, пріоритет, сфера, #теги) без виклику ШІ
import { getTodayLocal, shiftDateStr } from './utils.js';

const WEEKDAY_MAP = {
  'пн': 1, 'пон': 1, 'понеділок': 1, 'mon': 1,
  'вт': 2, 'вівт': 2, 'вівторок': 2, 'tue': 2,
  'ср': 3, 'серед': 3, 'середа': 3, 'wed': 3,
  'чт': 4, 'четв': 4, 'четвер': 4, 'thu': 4,
  'пт': 5, 'пят': 5, 'пʼятниця': 5, 'пятниця': 5, 'fri': 5,
  'сб': 6, 'суб': 6, 'субота': 6, 'sat': 6,
  'нд': 0, 'нед': 0, 'неділя': 0, 'вс': 0, 'sun': 0
};

function nextWeekdayDate(baseDateStr, targetDay) {
  const [y, m, d] = baseDateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  let diff = (targetDay - dt.getDay() + 7) % 7;
  if (diff === 0) diff = 7;
  return shiftDateStr(baseDateStr, diff);
}

function detectSphereFromText(raw, tags) {
  const hay = `${raw} ${tags.join(' ')}`.toLowerCase();
  if (/(^|\s)@крипт|#крипт|\b(bybit|binance|okx|btc|eth|sol|usdt|airdrop|аірдроп|крипт|трейд|фʼюч)/i.test(hay)) {
    return 'Крипта';
  }
  if (/(^|\s)@навч|#навч|\b(англ|english|курс|конспект|урок|код|js|python|навчання|лекц)/i.test(hay)) {
    return 'Навчання';
  }
  if (/(^|\s)@житт|#житт|\b(спорт|тренуван|зал|біг|лікар|дім|покупк|сімʼя|життя)/i.test(hay)) {
    return 'Життя';
  }
  return '';
}

export function parseQuickTaskInput(raw, nowDate = getTodayLocal().date) {
  let text = String(raw || '').trim();
  let deadline = '';
  let dateLabel = '';
  let time = '';
  let priority = '';
  let explicitSphere = '';

  // 1. Час: "о 18:00", "в 9:30" або просто "18:00"
  const timeMatch = text.match(/(?:^|\s)(?:[ов]\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/i);
  if (timeMatch) {
    time = `${String(Number(timeMatch[1])).padStart(2, '0')}:${timeMatch[2]}`;
    text = text.replace(timeMatch[0], ' ');
  }

  // 2. Явна дата YYYY-MM-DD або DD.MM
  const isoMatch = text.match(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?=\s|$)/);
  if (isoMatch) {
    deadline = isoMatch[1];
    dateLabel = deadline;
    text = text.replace(isoMatch[0], ' ');
  } else {
    const dmMatch = text.match(/(?:^|\s)(\d{1,2})\.(\d{1,2})(?:\.(\d{2,4}))?(?=\s|$)/);
    if (dmMatch) {
      const dd = Number(dmMatch[1]);
      const mm = Number(dmMatch[2]);
      if (dd >= 1 && dd <= 31 && mm >= 1 && mm <= 12) {
        const curYear = Number(nowDate.slice(0, 4));
        let yy = dmMatch[3] ? Number(dmMatch[3]) : curYear;
        if (yy < 100) yy += 2000;
        deadline = `${yy}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
        dateLabel = `${String(dd).padStart(2, '0')}.${String(mm).padStart(2, '0')}`;
        text = text.replace(dmMatch[0], ' ');
      }
    }
  }

  // 3. Відносні дати: сьогодні / завтра / післязавтра / дні тижня
  if (!deadline) {
    if (/(?:^|\s)(післязавтра|послезавтра)(?=\s|$)/i.test(text)) {
      deadline = shiftDateStr(nowDate, 2);
      dateLabel = 'Післязавтра';
      text = text.replace(/(?:^|\s)(післязавтра|послезавтра)(?=\s|$)/i, ' ');
    } else if (/(?:^|\s)(завтра|tomorrow)(?=\s|$)/i.test(text)) {
      deadline = shiftDateStr(nowDate, 1);
      dateLabel = 'Завтра';
      text = text.replace(/(?:^|\s)(завтра|tomorrow)(?=\s|$)/i, ' ');
    } else if (/(?:^|\s)(сьогодні|сегодня|today)(?=\s|$)/i.test(text)) {
      deadline = nowDate;
      dateLabel = 'Сьогодні';
      text = text.replace(/(?:^|\s)(сьогодні|сегодня|today)(?=\s|$)/i, ' ');
    } else {
      const wdMatch = text.match(/(?:^|\s)(?:у\s+|в\s+|на\s+)?(пн|вт|ср|чт|пт|сб|нд|вс|понеділок|вівторок|середа|четвер|пʼятниця|пятниця|субота|неділя|mon|tue|wed|thu|fri|sat|sun)(?=\s|$)/i);
      if (wdMatch) {
        const key = wdMatch[1].toLowerCase();
        if (WEEKDAY_MAP[key] !== undefined) {
          deadline = nextWeekdayDate(nowDate, WEEKDAY_MAP[key]);
          dateLabel = wdMatch[1].toUpperCase();
          text = text.replace(wdMatch[0], ' ');
        }
      }
    }
  }

  // Якщо вказали лише час без дати — ставимо сьогодні
  if (time && !deadline) {
    deadline = nowDate;
    dateLabel = 'Сьогодні';
  }

  // 4. Пріоритет: !в / !1 / !high, !с / !2 / !mid, !н / !3 / !low
  const prioMatch = text.match(/(?:^|\s)!(в|1|high|високий|с|2|mid|середній|н|3|low|низький)(?=\s|$)/i);
  if (prioMatch) {
    const token = prioMatch[1].toLowerCase();
    if (token === 'в' || token === '1' || token === 'high' || token === 'високий') priority = 'Високий';
    else if (token === 'с' || token === '2' || token === 'mid' || token === 'середній') priority = 'Середній';
    else priority = 'Низький';
    text = text.replace(prioMatch[0], ' ');
  }

  // 5. Явна сфера @крипта / @навчання / @життя
  const sphereMatch = text.match(/(?:^|\s)@(крипта|крипт|навчання|навч|життя|житт)(?=\s|$)/i);
  if (sphereMatch) {
    const s = sphereMatch[1].toLowerCase();
    explicitSphere = s.startsWith('крипт') ? 'Крипта' : s.startsWith('навч') ? 'Навчання' : 'Життя';
    text = text.replace(sphereMatch[0], ' ');
  }

  // 6. Теги #tag
  const tags = [];
  const tagRe = /(?:^|\s)(#[\p{L}\d_-]{1,32})/gu;
  let m;
  while ((m = tagRe.exec(text)) !== null) {
    if (!tags.includes(m[1])) tags.push(m[1]);
  }
  if (tags.length) {
    text = text.replace(tagRe, ' ');
  }

  const sphere = explicitSphere || detectSphereFromText(raw, tags);
  const cleanTask = text.replace(/\s+/g, ' ').trim();

  return {
    task: cleanTask || String(raw || '').trim(),
    deadline,
    dateLabel,
    time,
    priority,
    sphere,
    tags,
    notes: tags.join(' '),
    hasTokens: Boolean(deadline || time || priority || sphere || tags.length)
  };
}
