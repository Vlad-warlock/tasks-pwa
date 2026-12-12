const STORAGE_SB_COLLAPSED = 'tasks_pwa_sb_collapsed';
const STORAGE_THEME_MODE = 'tasks_pwa_theme_mode';

const VIEW_LABELS = {
  board: 'Дошка',
  day: 'День і Щоденник',
  calendar: 'Календар',
  dashboard: 'Дашборд'
};

const TARGET_PLACEHOLDERS = {
  auto: 'Наприклад: перенеси Bybit на завтра 18:00, встав скрін (Ctrl+V) або запиши голос...',
  task: 'Задача: назва, дата/час, пріоритет або сфера...',
  journal: 'Щоденник: оцінка дня, що вдалося, що заважало або звички...',
  obsidian: 'Нотатка в Obsidian Inbox: ідея, думка, інсайт (ШІ сам додасть [[Хаби]])...'
};

const TARGET_PREFIX = {
  auto: '',
  task: 'Створи задачу: ',
  journal: 'Запиши у щоденник за сьогодні: ',
  obsidian: 'Збережи нотатку в Obsidian Inbox: '
};

const $ = (id) => document.getElementById(id);
let activeAiTarget = 'auto';

function applyCollapsed(collapsed) {
  document.body.classList.toggle('sidebar-collapsed', collapsed);
  const btn = $('btnSbCollapse');
  if (btn) btn.textContent = collapsed ? '»' : '«';
  try { localStorage.setItem(STORAGE_SB_COLLAPSED, collapsed ? '1' : '0'); } catch (_) {}
}

function applyThemeMode(mode) {
  const clean = mode === 'oled' ? 'oled' : 'stealth';
  document.body.dataset.themeMode = clean;
  const sel = $('fieldThemeMode');
  if (sel && sel.value !== clean) sel.value = clean;
  try { localStorage.setItem(STORAGE_THEME_MODE, clean); } catch (_) {}
}

function setAiTarget(target, focusInput = false) {
  const next = ['auto', 'task', 'journal', 'obsidian'].includes(target) ? target : 'auto';
  activeAiTarget = next;
  document.querySelectorAll('#aiTargetBar [data-ai-target]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.aiTarget === next);
  });
  const inp = $('aiCommandInput');
  if (inp) {
    inp.placeholder = TARGET_PLACEHOLDERS[next];
    if (focusInput) {
      const cur = inp.value.trim();
      const knownPrefixes = Object.values(TARGET_PREFIX).filter(Boolean);
      const isOnlyPrefix = !cur || knownPrefixes.some((p) => cur === p.trim());
      if (isOnlyPrefix) inp.value = TARGET_PREFIX[next];
      inp.focus();
    }
  }
}

function openVoiceWithTarget(target) {
  window.dispatchEvent(new CustomEvent('ai-open-assistant'));
  setTimeout(() => setAiTarget(target || 'auto', target && target !== 'auto'), 40);
}

function syncTimerMirror() {
  const src = $('timersBtnLabel');
  const dst = $('sbTimerVal');
  const card = $('btnSbTimer');
  if (!src || !dst || !card) return;
  const txt = (src.textContent || 'Таймер').trim();
  dst.textContent = txt;
  card.classList.toggle('is-running', /\d{1,2}:\d{2}/.test(txt));
}

export function initStealthShell() {
  document.body.classList.add('has-stealth-sidebar');

  let savedCollapsed = false;
  let savedTheme = 'stealth';
  try {
    savedCollapsed = localStorage.getItem(STORAGE_SB_COLLAPSED) === '1';
    savedTheme = localStorage.getItem(STORAGE_THEME_MODE) || 'stealth';
  } catch (_) {}

  applyCollapsed(savedCollapsed);
  applyThemeMode(savedTheme);

  $('btnSbCollapse')?.addEventListener('click', () => {
    applyCollapsed(!document.body.classList.contains('sidebar-collapsed'));
  });

  $('fieldThemeMode')?.addEventListener('change', (e) => applyThemeMode(e.target.value));

  $('stealthSidebar')?.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('[data-sb-view]');
    if (viewBtn) {
      const targetTab = document.querySelector(`#viewSwitcher [data-view="${viewBtn.dataset.sbView}"]`);
      if (targetTab) targetTab.click();
      return;
    }
    const sphereBtn = e.target.closest('[data-sb-sphere]');
    if (sphereBtn) {
      const targetChip = document.querySelector(`#sphereBar [data-sphere="${sphereBtn.dataset.sbSphere}"]`);
      if (targetChip) targetChip.click();
      const boardTab = document.querySelector('#viewSwitcher [data-view="board"]');
      if (boardTab && !boardTab.classList.contains('is-active')) boardTab.click();
    }
  });

  $('btnSbCmdk')?.addEventListener('click', () => $('btnCmdPalette')?.click());
  $('btnSbSettings')?.addEventListener('click', () => $('btnSettings')?.click());
  $('btnSbTimer')?.addEventListener('click', () => $('btnTimers')?.click());
  $('btnSbVoice')?.addEventListener('click', () => openVoiceWithTarget('auto'));
  $('btnMobileVoiceCenter')?.addEventListener('click', () => openVoiceWithTarget('auto'));
  $('btnSbObsidian')?.addEventListener('click', () => openVoiceWithTarget('obsidian'));

  $('aiTargetBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ai-target]');
    if (btn) setAiTarget(btn.dataset.aiTarget, true);
  });

  window.addEventListener('stealth-open-voice', (e) => {
    openVoiceWithTarget(e.detail?.target || 'auto');
  });

  const timerSrc = $('timersBtnLabel');
  if (timerSrc) {
    syncTimerMirror();
    new MutationObserver(syncTimerMirror).observe(timerSrc, { childList: true, characterData: true, subtree: true });
  }
}

export function syncStealthShell(state) {
  if (!state) return;
  const view = state.activeView || 'board';
  const sphere = state.activeSphere || 'Усі';

  document.querySelectorAll('#stealthSidebar [data-sb-view]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.sbView === view);
  });
  document.querySelectorAll('#stealthSidebar [data-sb-sphere]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.sbSphere === sphere);
  });

  const titleEl = $('stealthPageTitle');
  if (titleEl) {
    const vLabel = VIEW_LABELS[view] || 'Дошка';
    titleEl.textContent = view === 'board' ? `${vLabel} · ${sphere === 'Усі' ? 'Усі сфери' : sphere}` : vLabel;
  }

  ['Усі', 'Крипта', 'Навчання', 'Життя'].forEach((sp) => {
    const src = document.querySelector(`#sphereBar [data-sphere-count="${sp}"]`);
    const dst = document.querySelector(`#stealthSidebar [data-sb-sphere-count="${sp}"]`);
    if (src && dst) dst.textContent = src.textContent;
  });

  const activeCnt = $('statActive')?.textContent;
  const boardCnt = $('sbCountBoard');
  if (boardCnt && activeCnt != null) boardCnt.textContent = activeCnt;

  const obsSub = $('sbObsSub');
  if (obsSub) {
    obsSub.textContent = state.obsidian?.hasToken ? 'Inbox ✓ · + Нотатка' : 'Inbox · + Нотатка';
  }
}
