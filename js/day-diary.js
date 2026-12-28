import { MONTHS_SHORT, MONTHS_FULL, escapeHtml, STORAGE_JOURNAL, saveJson, shiftDateStr } from './utils.js';
import { apiPost, hasValidConfig } from './api.js';
import { audioFx } from './fx.js';
import { getOrCreateDayEntry, updateDayEntryFields } from './journal-store.js';
import { createAudioRecorderController, blobToBase64 } from './ai-companion.js';

const SECTION_HEADS = [
  'Стан і емоції:',
  'Інсайт і патерн:',
  'Кроки на завтра:',
  'Питання для рефлексії:'
];

const diaryUi = {
  analyzingDate: '',
  dictatingDate: '',
  transcribingDate: '',
  recTimer: '00:00',
  recorder: null
};

export function getDiaryUiState() {
  return diaryUi;
}

export function renderFormattedAnalysis(rawText) {
  const clean = String(rawText || '').trim();
  if (!clean) return '';

  const blocks = clean.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return blocks.map((block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (!lines.length) return '';
    const first = lines[0];
    const isKnownHead = SECTION_HEADS.some((h) => first.toLowerCase() === h.toLowerCase()) || /^[^•\-]{3,42}:$/.test(first);
    if (isKnownHead && lines.length > 1) {
      const title = first.replace(/:$/, '');
      const bodyLines = lines.slice(1);
      const isList = bodyLines.every((l) => /^[•\-*]\s+/.test(l));
      const bodyHtml = isList
        ? `<ul class="day-analysis-list">${bodyLines.map((l) => `<li>${escapeHtml(l.replace(/^[•\-*]\s+/, ''))}</li>`).join('')}</ul>`
        : `<p class="day-analysis-text">${bodyLines.map((l) => escapeHtml(l)).join('<br>')}</p>`;
      return `<div class="day-analysis-block"><div class="day-analysis-label">${escapeHtml(title)}</div>${bodyHtml}</div>`;
    }
    return `<div class="day-analysis-block"><p class="day-analysis-text">${lines.map((l) => escapeHtml(l)).join('<br>')}</p></div>`;
  }).join('');
}

export function renderDayDiaryCard(entry, dateStr) {
  const noteVal = String(entry?.note || '');
  const analysisVal = String(entry?.analysis || '').trim();
  const isAnalyzing = diaryUi.analyzingDate === dateStr;
  const isDictating = diaryUi.dictatingDate === dateStr;
  const isTranscribing = diaryUi.transcribingDate === dateStr;

  const dictateLabel = isDictating
    ? `⏹ Стоп ${diaryUi.recTimer}`
    : isTranscribing
      ? 'Розшифровка…'
      : '🎙 Надиктувати';

  const analyzeLabel = isAnalyzing
    ? 'Аналізую…'
    : analysisVal
      ? 'Оновити аналіз'
      : 'Проаналізувати';

  const analysisBodyHtml = isAnalyzing
    ? `<div class="day-analysis-empty is-loading">Gemini розбирає день у контексті звичок, задач і попередніх записів…</div>`
    : analysisVal
      ? `<div class="day-analysis-body">${renderFormattedAnalysis(analysisVal)}</div>`
      : `<div class="day-analysis-empty">Напиши або надиктуй, як пройшов день, і натисни «Проаналізувати» — отримаєш розбір стану, патерни за останні дні, 1–2 кроки на завтра й питання для рефлексії.</div>`;

  return `
    <section class="day-card day-diary-card">
      <div class="day-card-head">
        <div class="day-diary-title-wrap">
          <h3 class="day-card-title">Запис дня</h3>
          ${noteVal.trim() ? `<span class="day-hint">${noteVal.trim().length} симв.</span>` : '<span class="day-hint">Вільний щоденник</span>'}
        </div>
        <div class="day-diary-actions">
          <button type="button" class="pill-btn day-dictate-btn${isDictating ? ' is-recording' : ''}" data-action="day-diary-dictate" ${isTranscribing ? 'disabled' : ''} title="Надиктувати текст у «Запис дня»">${escapeHtml(dictateLabel)}</button>
          <button type="button" class="btn btn-primary day-analyze-btn" data-action="day-diary-analyze" ${isAnalyzing ? 'disabled' : ''}>${escapeHtml(analyzeLabel)}</button>
        </div>
      </div>
      <div class="day-diary-grid">
        <div class="day-diary-editor">
          <textarea id="dayNoteInput" rows="7" data-day-field="note" placeholder="Як пройшов день? Думки, події, емоції та спостереження у вільному форматі...">${escapeHtml(noteVal)}</textarea>
        </div>
        <div class="day-diary-analysis">
          <div class="day-analysis-head">
            <span class="day-analysis-title">ШІ-аналіз дня</span>
            ${analysisVal && !isAnalyzing ? '<button type="button" class="pill-btn" data-action="day-diary-clear-analysis" title="Очистити аналіз">Очистити</button>' : ''}
          </div>
          ${analysisBodyHtml}
        </div>
      </div>
    </section>`;
}

export function buildJournalAnalysisPayload(state, dateStr) {
  const journal = state.journal || { habits: [], monthFocus: {}, entries: {} };
  const entry = journal.entries[dateStr] || { date: dateStr, rating: null, focus: '', doneHabits: [], wins: '', blockers: '', note: '' };
  const activeHabits = (journal.habits || []).filter((h) => h.active !== false);
  const doneSet = new Set(entry.doneHabits || []);
  const doneHabits = activeHabits.filter((h) => doneSet.has(h.id)).map((h) => h.name);
  const missedHabits = activeHabits.filter((h) => !doneSet.has(h.id)).map((h) => h.name);

  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const tasksDone = tasks
    .filter((t) => (t.done || t.status === 'Готово') && (!t.deadline || t.deadline === dateStr))
    .slice(0, 10)
    .map((t) => t.task);
  const tasksOpen = tasks
    .filter((t) => !t.done && t.status !== 'Готово' && (t.status === 'Фокус' || (t.deadline && t.deadline <= dateStr)))
    .slice(0, 10)
    .map((t) => `${t.task}${t.deadline && t.deadline < dateStr ? ' (прострочено)' : ''}`);

  const totalActive = Math.max(1, activeHabits.length);
  const recentDays = Object.values(journal.entries || {})
    .filter((e) => e && e.date && e.date < dateStr && (e.note || e.wins || e.blockers || e.focus || e.rating !== null || (e.doneHabits && e.doneHabits.length)))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 7)
    .map((e) => ({
      date: e.date,
      rating: e.rating,
      habits: `${Array.isArray(e.doneHabits) ? e.doneHabits.length : 0}/${totalActive}`,
      focus: String(e.focus || '').slice(0, 100),
      blockers: String(e.blockers || '').slice(0, 140),
      note: String(e.note || '').slice(0, 200)
    }));

  return {
    date: dateStr,
    rating: entry.rating,
    focus: String(entry.focus || ''),
    wins: String(entry.wins || ''),
    blockers: String(entry.blockers || ''),
    note: String(entry.note || ''),
    monthFocus: String((journal.monthFocus && journal.monthFocus[dateStr.slice(0, 7)]) || ''),
    doneHabits,
    missedHabits,
    tasksDone,
    tasksOpen,
    recentDays
  };
}

export async function runDayDiaryAnalysis(state, dateStr, { render, sendDay, onToast }) {
  if (diaryUi.analyzingDate) return;
  if (!hasValidConfig(state.config)) {
    onToast?.('Спочатку підключіть Google Apps Script у Налаштуваннях', 'error');
    return;
  }
  const entry = getOrCreateDayEntry(state.journal, dateStr);
  const hasContent = Boolean(String(entry.note || '').trim() || String(entry.wins || '').trim() || String(entry.blockers || '').trim() || String(entry.focus || '').trim());
  if (!hasContent) {
    onToast?.('Напишіть хоча б кілька речень у «Запис дня» або підсумок', 'info');
    return;
  }

  diaryUi.analyzingDate = dateStr;
  audioFx.playClick();
  render();

  try {
    const payload = buildJournalAnalysisPayload(state, dateStr);
    const res = await apiPost(state.config, { action: 'analyzeJournalDay', ...payload });
    const analysis = String(res.analysis || '').trim();
    if (!analysis) throw new Error('ШІ повернув порожній аналіз');
    updateDayEntryFields(state.journal, dateStr, { analysis });
    saveJson(STORAGE_JOURNAL, state.journal);
    sendDay(dateStr);
    audioFx.playDone?.();
    onToast?.('ШІ-аналіз дня готовий і збережений', 'success');
  } catch (err) {
    onToast?.(err?.message || 'Не вдалося виконати ШІ-аналіз дня', 'error');
  } finally {
    diaryUi.analyzingDate = '';
    render();
  }
}

export function clearDayDiaryAnalysis(state, dateStr, { render, sendDay, onToast }) {
  updateDayEntryFields(state.journal, dateStr, { analysis: '' });
  saveJson(STORAGE_JOURNAL, state.journal);
  sendDay(dateStr);
  audioFx.playClick();
  render();
  onToast?.('Аналіз очищено', 'info');
}

export function toggleDayDiaryDictation(state, dateStr, { render, sendDay, onToast }) {
  if (diaryUi.transcribingDate) return;

  if (diaryUi.recorder && diaryUi.recorder.isRecording()) {
    audioFx.playClick();
    diaryUi.recorder.stop();
    return;
  }

  if (!hasValidConfig(state.config)) {
    onToast?.('Для диктування потрібен підключений бекенд із Gemini API ключем', 'error');
    return;
  }

  const targetDate = dateStr;
  diaryUi.recorder = createAudioRecorderController({
    maxMs: 60000,
    onStart: () => {
      diaryUi.dictatingDate = targetDate;
      diaryUi.recTimer = '00:00';
      audioFx.playClick();
      render();
    },
    onTick: (mmss) => {
      diaryUi.recTimer = mmss;
      const btn = document.querySelector('[data-action="day-diary-dictate"]');
      if (btn) btn.textContent = `⏹ Стоп ${mmss}`;
    },
    onStopData: async (blob, durationMs, mimeType) => {
      diaryUi.dictatingDate = '';
      if (!blob || blob.size < 400 || durationMs < 400) {
        render();
        onToast?.('Запис занадто короткий', 'info');
        return;
      }
      diaryUi.transcribingDate = targetDate;
      render();
      try {
        const audioBase64 = await blobToBase64(blob);
        const res = await apiPost(state.config, { action: 'aiTranscribe', audioBase64, mimeType });
        const text = String(res.transcript || '').trim();
        if (!text) {
          onToast?.('Не вдалося розпізнати мовлення', 'info');
        } else {
          const cur = getOrCreateDayEntry(state.journal, targetDate);
          const prev = String(cur.note || '').trim();
          const nextNote = prev ? `${prev}\n${text}` : text;
          updateDayEntryFields(state.journal, targetDate, { note: nextNote });
          saveJson(STORAGE_JOURNAL, state.journal);
          sendDay(targetDate);
          audioFx.playDone?.();
          onToast?.('Надиктований текст додано у «Запис дня»', 'success');
        }
      } catch (err) {
        onToast?.(err?.message || 'Помилка розшифровки голосу', 'error');
      } finally {
        diaryUi.transcribingDate = '';
        render();
      }
    },
    onError: (msg) => {
      diaryUi.dictatingDate = '';
      diaryUi.transcribingDate = '';
      render();
      onToast?.(msg || 'Помилка мікрофона', 'error');
    }
  });

  diaryUi.recorder.start();
}

export function ratingTone(val) {
  return val <= 4 ? 'low' : val <= 7 ? 'mid' : 'high';
}

export function formatDayLabel(dateStr, todayStr) {
  const p = dateStr.split('-').map(Number);
  const monthWord = MONTHS_SHORT[(p[1] || 1) - 1] || '';
  if (dateStr === todayStr) return `Сьогодні, ${p[2]} ${monthWord}`;
  if (dateStr === shiftDateStr(todayStr, -1)) return `Вчора, ${p[2]} ${monthWord}`;
  if (dateStr === shiftDateStr(todayStr, 1)) return `Завтра, ${p[2]} ${monthWord}`;
  return `${p[2]} ${monthWord} ${p[0]}`;
}

export function renderHabitMatrix(journal, dateStr, todayStr, isOpen) {
  const [year, month] = dateStr.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const ymPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const denom = ymPrefix === todayStr.slice(0, 7)
    ? Math.max(1, Number(todayStr.slice(8, 10)) || daysInMonth)
    : daysInMonth;
  const activeHabits = (journal.habits || []).filter((h) => h.active !== false);

  const dayHeaders = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const cellDate = `${ymPrefix}-${String(d).padStart(2, '0')}`;
    const cls = ['hm-day-btn', cellDate === todayStr ? ' is-today' : '', cellDate === dateStr ? ' is-selected' : ''].join('');
    dayHeaders.push(`<th class="hm-day-head"><button type="button" class="${cls}" data-action="day-select" data-date="${cellDate}" title="Відкрити ${cellDate}">${d}</button></th>`);
  }

  const rowsHtml = activeHabits.map((h) => {
    const cells = [];
    let doneInMonth = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const cellDate = `${ymPrefix}-${String(d).padStart(2, '0')}`;
      const checked = Boolean(journal.entries[cellDate]?.doneHabits.includes(h.id));
      if (checked) doneInMonth += 1;
      const cls = ['hm-cell-btn', checked ? ' is-checked' : '', cellDate === todayStr ? ' is-today' : '', cellDate === dateStr ? ' is-selected' : ''].join('');
      cells.push(`<td><button type="button" class="${cls}" data-action="toggle-habit-cell" data-date="${cellDate}" data-habit-id="${escapeHtml(h.id)}" aria-label="${escapeHtml(h.name)} ${cellDate}" aria-pressed="${checked}">${checked ? '✓' : ''}</button></td>`);
    }
    const pct = Math.min(100, Math.round((doneInMonth / denom) * 100));
    return `<tr><th class="hm-habit-col" scope="row"><div class="hm-habit-cell-wrap"><span class="hm-habit-name">${escapeHtml(h.name)}</span><span class="hm-habit-pct">${pct}%</span></div></th>${cells.join('')}</tr>`;
  }).join('');

  return `
    <details class="day-card day-collapsible day-matrix-card" data-day-section="matrix"${isOpen ? ' open' : ''}>
      <summary class="day-card-head day-collapse-summary">
        <h3 class="day-card-title">Сітка звичок · ${escapeHtml(MONTHS_FULL[month - 1] || '')} ${year}</h3>
        <span class="day-collapse-right">
          <span class="day-hint">Число відкриває день · клітинка ставить ✓</span>
          <span class="day-collapse-chevron" aria-hidden="true">▾</span>
        </span>
      </summary>
      <div class="habit-matrix-wrap">
        <table class="habit-matrix">
          <thead><tr><th class="hm-habit-col">Звичка</th>${dayHeaders.join('')}</tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
    </details>`;
}

export function renderJournalHistory(journal, selectedDate, todayStr, isOpen, expanded = false) {
  const activeCount = Math.max(1, (journal.habits || []).filter((h) => h.active !== false).length);
  const items = Object.values(journal.entries || {})
    .filter((e) => e && (e.focus || e.wins || e.blockers || e.note || e.analysis || e.rating !== null || (e.doneHabits && e.doneHabits.length > 0)))
    .sort((a, b) => b.date.localeCompare(a.date));

  const shown = expanded ? items : items.slice(0, 6);
  const bodyHtml = shown.length
    ? shown.map((e) => {
      const doneCnt = Array.isArray(e.doneHabits) ? e.doneHabits.length : 0;
      const lines = [];
      if (e.focus) lines.push(`<div class="history-line"><strong>Фокус:</strong> ${escapeHtml(e.focus)}</div>`);
      if (e.note) {
        const snippet = e.note.length > 160 ? `${e.note.slice(0, 160).trim()}…` : e.note;
        lines.push(`<div class="history-line"><strong>Запис:</strong> ${escapeHtml(snippet)}</div>`);
      }
      if (e.wins) lines.push(`<div class="history-line"><strong>Вдалося:</strong> ${escapeHtml(e.wins)}</div>`);
      if (e.blockers) lines.push(`<div class="history-line"><strong>Заважало:</strong> ${escapeHtml(e.blockers)}</div>`);
      const tone = e.rating ? ratingTone(e.rating) : 'none';
      const ratingBadge = e.rating
        ? `<span class="day-rating-pill" data-tone="${tone}">${e.rating}/10</span>`
        : '';
      const aiBadge = e.analysis
        ? '<span class="tab-badge day-ai-badge">ШІ</span>'
        : '';
      return `
        <button type="button" class="history-item${e.date === selectedDate ? ' is-selected' : ''}" data-tone="${tone}" data-action="day-select" data-date="${escapeHtml(e.date)}">
          <div class="history-head">
            <strong class="history-date">${escapeHtml(formatDayLabel(e.date, todayStr))}</strong>
            <div class="history-meta">
              ${aiBadge}
              <span class="tab-badge">✓ ${doneCnt}/${activeCount}</span>
              ${ratingBadge}
            </div>
          </div>
          ${lines.length ? `<div class="history-lines">${lines.join('')}</div>` : ''}
        </button>`;
    }).join('')
    : '<p class="dash-empty">Записів за інші дні поки немає.</p>';

  const toggleHtml = items.length > 6
    ? `<div class="history-toggle-wrap"><button type="button" class="pill-btn history-toggle-btn" data-action="journal-history-toggle">${expanded ? 'Згорнути' : `Показати всі ${items.length}`}</button></div>`
    : '';

  return `
    <details class="day-card day-collapsible day-history-card" data-day-section="history"${isOpen ? ' open' : ''}>
      <summary class="day-card-head day-collapse-summary">
        <h3 class="day-card-title">Історія записів <span class="tab-badge">${items.length}</span></h3>
        <span class="day-collapse-right">
          <span class="day-hint">Клік відкриває день для перегляду й правки</span>
          <span class="day-collapse-chevron" aria-hidden="true">▾</span>
        </span>
      </summary>
      <div class="day-history-list">${bodyHtml}</div>
      ${toggleHtml}
    </details>`;
}
