import { MONTHS_SHORT, MONTHS_FULL, escapeHtml } from './utils.js';
import { createDefaultJournal } from './journal-store.js';
import { getDiaryUiState, renderFormattedAnalysis, renderHabitMatrix, ratingTone, formatDayLabel } from './day-diary.js';

const WEEKDAYS_SHORT = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Нд'];

function shiftMonthYm(ymKey, delta) {
  const [y, m] = ymKey.split('-').map(Number);
  const d = new Date(y, (m || 1) - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getMonthStats(journal, ymKey, todayStr) {
  const [year, month] = ymKey.split('-').map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const denom = ymKey === todayStr.slice(0, 7)
    ? Math.max(1, Number(todayStr.slice(8, 10)) || daysInMonth)
    : daysInMonth;
  const activeHabits = (journal.habits || []).filter((h) => h.active !== false);
  return activeHabits.map((h) => {
    let done = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const ds = `${ymKey}-${String(d).padStart(2, '0')}`;
      if (journal.entries?.[ds]?.doneHabits?.includes(h.id)) done += 1;
    }
    return { id: h.id, name: h.name, done, denom, pct: Math.min(100, Math.round((done / denom) * 100)) };
  });
}

export function renderMiniCalendar(journal, selectedDate, todayStr, calYm) {
  const ymKey = /^\d{4}-\d{2}$/.test(String(calYm || '')) ? calYm : selectedDate.slice(0, 7);
  const [year, month] = ymKey.split('-').map(Number);
  const monthName = MONTHS_FULL[month - 1] || '';
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDow = (new Date(year, month - 1, 1).getDay() + 6) % 7;

  const cells = [];
  for (let i = 0; i < firstDow; i++) {
    cells.push('<span class="jrn-cal-pad" aria-hidden="true"></span>');
  }
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${ymKey}-${String(d).padStart(2, '0')}`;
    const e = journal.entries?.[ds];
    const hasRating = e && e.rating !== null && e.rating !== undefined;
    const tone = hasRating ? ratingTone(e.rating) : '';
    const hasText = Boolean(e && (e.note || e.wins || e.blockers || e.focus));
    const cls = [
      'jrn-cal-day',
      tone ? `tone-${tone}` : '',
      hasText ? 'has-entry' : '',
      ds === todayStr ? 'is-today' : '',
      ds === selectedDate ? 'is-selected' : ''
    ].filter(Boolean).join(' ');
    const title = hasRating ? `${ds} · оцінка ${e.rating}/10` : ds;
    cells.push(`<button type="button" class="${cls}" data-action="day-select" data-date="${ds}" title="${title}">${d}</button>`);
  }

  return `
    <div class="jrn-mini-cal">
      <div class="jrn-cal-head">
        <button type="button" class="jrn-cal-nav" data-action="journal-cal-prev" data-ym="${shiftMonthYm(ymKey, -1)}" aria-label="Попередній місяць">&lsaquo;</button>
        <span class="jrn-cal-title">${escapeHtml(monthName)} ${year}</span>
        <button type="button" class="jrn-cal-nav" data-action="journal-cal-next" data-ym="${shiftMonthYm(ymKey, 1)}" aria-label="Наступний місяць">&rsaquo;</button>
      </div>
      <div class="jrn-cal-dow">${WEEKDAYS_SHORT.map((w) => `<span>${w}</span>`).join('')}</div>
      <div class="jrn-cal-grid">${cells.join('')}</div>
    </div>`;
}

export function renderCompactHistory(journal, selectedDate, todayStr, searchQuery = '', expanded = false) {
  const q = String(searchQuery || '').trim().toLowerCase();
  const activeCount = Math.max(1, (journal.habits || []).filter((h) => h.active !== false).length);
  const allItems = Object.values(journal.entries || {})
    .filter((e) => e && (e.focus || e.wins || e.blockers || e.note || e.analysis || e.rating !== null || (e.doneHabits && e.doneHabits.length > 0)))
    .sort((a, b) => b.date.localeCompare(a.date));

  const filtered = q
    ? allItems.filter((e) => `${e.date} ${e.focus || ''} ${e.note || ''} ${e.wins || ''} ${e.blockers || ''}`.toLowerCase().includes(q))
    : allItems;

  const shown = (expanded || q) ? filtered : filtered.slice(0, 14);
  const listHtml = shown.length
    ? shown.map((e) => {
      const doneCnt = Array.isArray(e.doneHabits) ? e.doneHabits.length : 0;
      const rawSnippet = String(e.note || e.wins || e.focus || e.blockers || '').replace(/\s+/g, ' ').trim();
      const snippet = rawSnippet.length > 110 ? `${rawSnippet.slice(0, 110).trim()}…` : rawSnippet;
      const tone = e.rating ? ratingTone(e.rating) : 'none';
      return `
        <button type="button" class="jrn-hist-item${e.date === selectedDate ? ' is-selected' : ''}" data-tone="${tone}" data-action="day-select" data-date="${escapeHtml(e.date)}">
          <div class="jrn-hist-top">
            <span class="jrn-hist-date">${escapeHtml(formatDayLabel(e.date, todayStr))}</span>
            <span class="jrn-hist-badges">
              ${e.analysis ? '<span class="jrn-badge-ai">ШІ</span>' : ''}
              <span class="jrn-badge-hab">✓ ${doneCnt}/${activeCount}</span>
              ${e.rating ? `<span class="day-rating-pill" data-tone="${tone}">${e.rating}</span>` : ''}
            </span>
          </div>
          ${snippet ? `<div class="jrn-hist-snippet">${escapeHtml(snippet)}</div>` : ''}
        </button>`;
    }).join('')
    : `<div class="jrn-hist-empty">${q ? 'За цим запитом записів не знайдено.' : 'Записів за інші дні поки немає.'}</div>`;

  const moreBtn = !q && filtered.length > 14
    ? `<button type="button" class="pill-btn jrn-more-btn" data-action="journal-history-toggle">${expanded ? 'Згорнути' : `Показати всі (${filtered.length})`}</button>`
    : '';

  return `
    <div class="jrn-search-wrap">
      <input type="search" class="jrn-search-input" data-journal-search value="${escapeHtml(searchQuery || '')}" placeholder="Пошук у записах…" autocomplete="off" aria-label="Пошук у щоденнику">
      <span class="jrn-search-count">${filtered.length}</span>
    </div>
    <div class="jrn-history-list">${listHtml}</div>
    ${moreBtn}`;
}

export function renderJournalWorkspace(state, nowInfo) {
  const journal = state.journal || createDefaultJournal();
  const dateStr = state.dayDate || nowInfo.date;
  const ymKey = dateStr.slice(0, 7);
  const monthIdx = Number(ymKey.split('-')[1]) - 1;
  const monthTitle = MONTHS_FULL[monthIdx] || '';
  const entry = journal.entries?.[dateStr] || { date: dateStr, rating: null, focus: '', doneHabits: [], wins: '', blockers: '', note: '', analysis: '' };
  const monthFocusVal = journal.monthFocus?.[ymKey] || '';
  const monthReviewVal = journal.monthReview?.[ymKey] || '';

  const activeHabits = (journal.habits || []).filter((h) => h.active !== false);
  const doneSet = new Set(entry.doneHabits || []);
  const doneCount = activeHabits.filter((h) => doneSet.has(h.id)).length;

  const diaryUi = getDiaryUiState();
  const noteVal = String(entry.note || '');
  const analysisVal = String(entry.analysis || '').trim();
  const isAnalyzing = diaryUi.analyzingDate === dateStr;
  const isDictating = diaryUi.dictatingDate === dateStr;
  const isTranscribing = diaryUi.transcribingDate === dateStr;

  const dictateLabel = isDictating ? `⏹ ${diaryUi.recTimer}` : isTranscribing ? 'Розшифровка…' : '🎙 Голос';
  const analyzeLabel = isAnalyzing ? 'Аналізую…' : analysisVal ? 'Оновити ШІ' : 'ШІ-розбір';

  const ratingButtonsHtml = Array.from({ length: 10 }, (_, idx) => {
    const n = idx + 1;
    const isActive = entry.rating === n;
    return `<button type="button" class="jrn-rate-btn${isActive ? ' is-active' : ''}" data-tone="${ratingTone(n)}" data-action="set-day-rating" data-rating="${n}" aria-pressed="${isActive}">${n}</button>`;
  }).join('');

  const habitChipsHtml = activeHabits.map((h) => {
    const isDone = doneSet.has(h.id);
    return `<button type="button" class="jrn-habit-chip${isDone ? ' is-done' : ''}" data-action="toggle-habit" data-habit-id="${escapeHtml(h.id)}" aria-pressed="${isDone}"><span class="jrn-chip-tick">${isDone ? '✓' : ''}</span>${escapeHtml(h.name)}</button>`;
  }).join('');

  const summaryOpen = Boolean(entry.wins || entry.blockers || state.journalSummaryOpen);
  const sideTab = state.journalSideTab === 'month' ? 'month' : 'history';
  const mobileTab = ['entry', 'history', 'month'].includes(state.journalMobileTab) ? state.journalMobileTab : 'entry';
  const calYm = state.journalCalYm || ymKey;
  const monthHabits = getMonthStats(journal, ymKey, nowInfo.date);

  const analysisHtml = isAnalyzing
    ? '<div class="jrn-ai-empty is-loading">Gemini розбирає день у контексті звичок, задач і попередніх записів…</div>'
    : analysisVal
      ? `<div class="day-analysis-body">${renderFormattedAnalysis(analysisVal)}</div>`
      : '<div class="jrn-ai-empty">Напиши або надиктуй кілька речень і натисни «ШІ-розбір» — отримаєш патерни за тиждень, 1–2 кроки на завтра й питання для рефлексії.</div>';

  const monthPanelHtml = `
    <div class="jrn-month-panel">
      <div class="jrn-month-section">
        <div class="jrn-month-head">
          <span class="jrn-section-label">Фокус місяця · ${escapeHtml(monthTitle)}</span>
        </div>
        <textarea id="dayMonthFocusInput" rows="3" data-day-field="monthFocus" data-ym="${ymKey}" placeholder="3–5 головних цілей місяця з нового рядка…">${escapeHtml(monthFocusVal)}</textarea>
      </div>
      <details class="jrn-month-review"${monthReviewVal ? ' open' : ''}>
        <summary>Висновки місяця (${escapeHtml(monthTitle)})</summary>
        <textarea id="dayMonthReviewInput" rows="2" data-day-field="monthReview" data-ym="${ymKey}" placeholder="Підсумки та інсайти за місяць…">${escapeHtml(monthReviewVal)}</textarea>
      </details>
      <div class="jrn-month-section">
        <div class="jrn-month-head">
          <span class="jrn-section-label">Звички за ${escapeHtml(MONTHS_SHORT[monthIdx] || '')}</span>
          <button type="button" class="pill-btn jrn-matrix-open-btn" data-action="journal-matrix-open">Сітка 31 дн</button>
        </div>
        <div class="jrn-month-habits">
          ${monthHabits.map((h) => `
            <div class="jrn-mh-row">
              <div class="jrn-mh-top">
                <span class="jrn-mh-name">${escapeHtml(h.name)}</span>
                <span class="jrn-mh-val">${h.done}/${h.denom} · ${h.pct}%</span>
              </div>
              <div class="jrn-mh-bar"><span style="width:${h.pct}%"></span></div>
            </div>`).join('')}
        </div>
      </div>
    </div>`;

  const matrixModalHtml = state.journalMatrixOpen
    ? `
      <div class="jrn-matrix-backdrop" data-action="journal-matrix-close" role="dialog" aria-modal="true" aria-label="Сітка звичок за місяць">
        <div class="jrn-matrix-sheet" data-action="journal-modal-noop">
          <div class="jrn-matrix-sheet-head">
            <h3>Сітка звичок · ${escapeHtml(monthTitle)} ${ymKey.slice(0, 4)}</h3>
            <button type="button" class="icon-btn" data-action="journal-matrix-close" aria-label="Закрити">&times;</button>
          </div>
          <div class="jrn-matrix-sheet-body">
            ${renderHabitMatrix(journal, dateStr, nowInfo.date, true)}
          </div>
        </div>
      </div>`
    : '';

  return `
    <div class="jrn-mobile-tabs" role="tablist" aria-label="Розділи щоденника">
      <button type="button" class="jrn-mtab${mobileTab === 'entry' ? ' is-active' : ''}" data-action="journal-mobile-tab" data-tab="entry">Запис</button>
      <button type="button" class="jrn-mtab${mobileTab === 'history' ? ' is-active' : ''}" data-action="journal-mobile-tab" data-tab="history">Історія</button>
      <button type="button" class="jrn-mtab${mobileTab === 'month' ? ' is-active' : ''}" data-action="journal-mobile-tab" data-tab="month">Місяць</button>
    </div>

    <div class="jrn-layout" data-mobile-tab="${mobileTab}">
      <section class="day-card jrn-editor-card">
        <div class="jrn-editor-head">
          <div class="jrn-head-title">
            <h3 class="day-card-title">${escapeHtml(formatDayLabel(dateStr, nowInfo.date))}</h3>
            <span class="day-hint">${noteVal.trim() ? `${noteVal.trim().length} симв.` : 'Щоденник дня'}</span>
          </div>
          <div class="jrn-head-actions">
            <button type="button" class="pill-btn day-dictate-btn${isDictating ? ' is-recording' : ''}" data-action="day-diary-dictate" ${isTranscribing ? 'disabled' : ''} title="Надиктувати текст у запис дня">${escapeHtml(dictateLabel)}</button>
            <button type="button" class="btn btn-primary jrn-analyze-btn" data-action="day-diary-analyze" ${isAnalyzing ? 'disabled' : ''}>${escapeHtml(analyzeLabel)}</button>
          </div>
        </div>

        <div class="jrn-meta-strip">
          <div class="jrn-rating-wrap">
            <span class="jrn-strip-label">Оцінка</span>
            <div class="jrn-rating-row" role="group" aria-label="Оцінка дня від 1 до 10">${ratingButtonsHtml}</div>
          </div>
          <div class="jrn-habits-wrap">
            <span class="jrn-strip-label">Звички ${doneCount}/${activeHabits.length}</span>
            <div class="jrn-habit-chips">${habitChipsHtml}</div>
          </div>
        </div>

        <div class="jrn-note-wrap">
          <textarea id="dayNoteInput" rows="8" data-day-field="note" placeholder="Як пройшов день? Думки, події, емоції та спостереження у вільному форматі…">${escapeHtml(noteVal)}</textarea>
        </div>

        <details class="jrn-summary-details"${summaryOpen ? ' open' : ''}>
          <summary class="jrn-summary-toggle">
            <span>Підсумок дня: Вдалося / Заважало</span>
            <span class="day-collapse-chevron" aria-hidden="true">▾</span>
          </summary>
          <div class="jrn-summary-grid">
            <div class="field day-field-wins">
              <label for="dayWinsInput">Що вдалося</label>
              <textarea id="dayWinsInput" rows="2" data-day-field="wins" placeholder="1–2 головні перемоги або виконані кроки…">${escapeHtml(entry.wins)}</textarea>
            </div>
            <div class="field day-field-blockers">
              <div class="jrn-blocker-head">
                <label for="dayBlockersInput">Що заважало</label>
                <button type="button" class="pill-btn" data-action="plan-from-blocker" title="Перенести в «Планування», щоб розібрати пізніше">У Планування</button>
              </div>
              <textarea id="dayBlockersInput" rows="2" data-day-field="blockers" placeholder="Де злився фокус або що змінити завтра…">${escapeHtml(entry.blockers)}</textarea>
            </div>
          </div>
        </details>

        <div class="jrn-ai-box${analysisVal ? ' has-analysis' : ''}">
          <div class="jrn-ai-head">
            <span class="day-analysis-title">ШІ-аналіз дня</span>
            ${analysisVal && !isAnalyzing ? '<button type="button" class="pill-btn" data-action="day-diary-clear-analysis">Очистити</button>' : ''}
          </div>
          ${analysisHtml}
        </div>
      </section>

      <aside class="day-card jrn-side-col">
        <div class="jrn-side-tabs" role="tablist" aria-label="Панель щоденника">
          <button type="button" class="jrn-stab${sideTab === 'history' ? ' is-active' : ''}" data-action="journal-side-tab" data-tab="history">Історія</button>
          <button type="button" class="jrn-stab${sideTab === 'month' ? ' is-active' : ''}" data-action="journal-side-tab" data-tab="month">Місяць</button>
          <button type="button" class="pill-btn jrn-side-matrix-btn" data-action="journal-matrix-open" title="Відкрити 31-денну сітку звичок">Сітка 31</button>
        </div>
        <div class="jrn-side-pane jrn-pane-history${sideTab === 'history' ? ' is-active' : ''}">
          ${renderMiniCalendar(journal, dateStr, nowInfo.date, calYm)}
          ${renderCompactHistory(journal, dateStr, nowInfo.date, state.journalSearch || '', Boolean(state.dayHistoryExpanded))}
        </div>
        <div class="jrn-side-pane jrn-pane-month${sideTab === 'month' ? ' is-active' : ''}">
          ${monthPanelHtml}
        </div>
      </aside>
    </div>
    ${matrixModalHtml}`;
}
