import { initArkScene, setArkSceneMode, getArkSceneMode, syncArkSceneState } from './ark-scene.js';

const STORAGE_SB_COLLAPSED = 'tasks_pwa_sb_collapsed';
const STORAGE_THEME_MODE = 'tasks_pwa_theme_mode_v3';
const STORAGE_LAST_VIEW = 'tasks_pwa_last_view';
const VALID_VIEWS = ['day', 'board', 'planning', 'rules', 'calendar', 'dashboard', 'kovcheg'];
const BG3D_LABELS = { live: '3D: Живий', dim: '3D: Тихий', off: '3D: Вимк' };

export function getInitialView(urlViewParam) {
  if (VALID_VIEWS.includes(urlViewParam)) return urlViewParam;
  try {
    const saved = localStorage.getItem(STORAGE_LAST_VIEW);
    if (VALID_VIEWS.includes(saved)) return saved;
  } catch (_) {}
  return 'kovcheg';
}

function saveLastView(view) {
  if (!VALID_VIEWS.includes(view)) return;
  try { localStorage.setItem(STORAGE_LAST_VIEW, view); } catch (_) {}
}

const VIEW_LABELS = {
  board: 'Дошка',
  planning: 'Планування',
  day: 'День і Щоденник',
  rules: 'Правила',
  calendar: 'Календар',
  dashboard: 'Дашборд',
  kovcheg: 'Оранжерея'
};

const TARGET_PLACEHOLDERS = {
  auto: 'Наприклад: перенеси Bybit на завтра 18:00, встав скрін (Ctrl+V) або запиши голос...',
  task: 'Задача: назва, дата/час, пріоритет або сфера...',
  cycle: 'Цикл: повторювана задача (напр. щотижня в неділю — бекап портфеля)...',
  journal: 'Щоденник: оцінка дня, що вдалося, що заважало або звички...',
  obsidian: 'Нотатка в Obsidian Inbox: ідея, думка, інсайт (ШІ сам додасть [[Хаби]])...'
};

const TARGET_PREFIX = {
  auto: '',
  task: 'Створи задачу: ',
  cycle: 'Створи повторювану задачу (цикл): ',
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
  let clean = mode;
  if (clean === 'stealth') clean = 'obsidian';
  else if (clean === 'atlas') clean = 'parchment';
  if (!['obsidian', 'brass', 'parchment', 'oled'].includes(clean)) clean = 'obsidian';
  document.body.dataset.themeMode = clean;
  const sel = $('fieldThemeMode');
  if (sel && sel.value !== clean) sel.value = clean;
  document.querySelectorAll('[data-theme-pick]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.themePick === clean);
  });
  try { localStorage.setItem(STORAGE_THEME_MODE, clean); } catch (_) {}
  syncArkSceneState({ themeMode: clean });
}

function syncBg3dButton() {
  const btn = $('btnSbBg3d');
  if (!btn) return;
  const mode = getArkSceneMode();
  btn.textContent = BG3D_LABELS[mode] || '3D: Живий';
  btn.classList.toggle('is-active', mode === 'live');
  btn.classList.toggle('is-dim', mode === 'dim');
}

function hasWord(text, pattern) {
  return new RegExp(`(?:^|[^\\p{L}\\p{N}_])(?:${pattern})(?=$|[^\\p{L}\\p{N}_])`, 'iu').test(text);
}

function detectAutoRoute(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (hasWord(text, 'обсідіан|обсидиан|obsidian|vault|волт|інбокс|инбокс|ідея|идея|нотатка в|заметка в')) return '◆ Obsidian';
  if (hasWord(text, 'щоденник|дневник|сьогодні було|сегодня было|підсумок|итог|настрій|настроение|оцінка дня|оценка дня|вдалося|заважало|відчуваю|чувствую')) return '☀ Щоденник';
  if (hasWord(text, 'щодня|кожен день|каждый день|щотижня|кожного тижня|каждую неделю|щомісяця|кожного місяця|каждый месяц|раз на|кожні \\d+|каждые \\d+|цикл|повтор\\p{L}*')) return '↻ Цикл';
  if (hasWord(text, 'задача|зробити|сделать|купити|купить|нагадати|напомни|дедлайн|завтра|післязавтра|о \\d{1,2}[:.]\\d{2}|в \\d{1,2}[:.]\\d{2}|bybit|okx|окх|перенес\\p{L}*|закрий|видали')) return '▦ Задача';
  return '';
}

function syncAutoRouteLabel() {
  const opt = $('aiTargetSelect')?.querySelector('option[value="auto"]');
  if (!opt) return;
  const detected = activeAiTarget === 'auto' ? detectAutoRoute($('aiCommandInput')?.value) : '';
  opt.textContent = detected ? `✦ Авто · ${detected}` : '✦ Авто';
}

function setAiTarget(target, focusInput = false) {
  const next = ['auto', 'task', 'cycle', 'journal', 'obsidian'].includes(target) ? target : 'auto';
  activeAiTarget = next;
  const sel = $('aiTargetSelect');
  if (sel && sel.value !== next) sel.value = next;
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
  syncAutoRouteLabel();
}

function syncAiQuickBarVisibility() {
  const stream = $('aiChatStream');
  const qBar = $('aiQuickBar');
  if (!stream || !qBar) return;
  const hasMessages = Boolean(stream.querySelector('.ai-chat-msg'));
  qBar.classList.toggle('is-chat-active', hasMessages);
}

const MOOD_STATUS_LABELS = {
  compose: 'Готовий',
  listening: 'Слухаю…',
  thinking: 'Аналізую…',
  success: 'Готово',
  error: 'Помилка',
  idle: 'Готовий'
};

function syncVoiceHeadStatus() {
  const stage = $('voiceBotStage');
  const statusEl = $('voiceHeadStatus');
  if (statusEl) {
    const mood = stage?.dataset?.mood || 'compose';
    statusEl.textContent = MOOD_STATUS_LABELS[mood] || 'Готовий';
  }
  syncAutoRouteLabel();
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
  initArkScene();

  let savedCollapsed = false;
  let savedTheme = 'obsidian';
  try {
    savedCollapsed = localStorage.getItem(STORAGE_SB_COLLAPSED) === '1';
    savedTheme = localStorage.getItem(STORAGE_THEME_MODE) || 'obsidian';
  } catch (_) {}

  applyCollapsed(savedCollapsed);
  applyThemeMode(savedTheme);
  syncBg3dButton();

  $('btnSbCollapse')?.addEventListener('click', () => {
    applyCollapsed(!document.body.classList.contains('sidebar-collapsed'));
  });

  $('fieldThemeMode')?.addEventListener('change', (e) => applyThemeMode(e.target.value));
  $('sbThemeSwatches')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme-pick]');
    if (btn) applyThemeMode(btn.dataset.themePick);
  });
  $('mobileMoreThemes')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-theme-pick]');
    if (btn) applyThemeMode(btn.dataset.themePick);
  });
  $('btnSbBg3d')?.addEventListener('click', () => {
    const order = ['live', 'dim', 'off'];
    const next = order[(order.indexOf(getArkSceneMode()) + 1) % order.length];
    setArkSceneMode(next);
    syncBg3dButton();
  });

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
  $('btnTopAdd')?.addEventListener('click', () => $('btnAdd')?.click());
  $('btnSbTimer')?.addEventListener('click', (e) => {
    e.stopPropagation();
    $('btnTimers')?.click();
  });
  $('btnSbVoice')?.addEventListener('click', () => openVoiceWithTarget('auto'));
  $('btnMobileVoiceCenter')?.addEventListener('click', () => openVoiceWithTarget('auto'));
  $('btnSbObsidian')?.addEventListener('click', () => openVoiceWithTarget('obsidian'));

  $('aiTargetSelect')?.addEventListener('change', (e) => {
    setAiTarget(e.target.value, true);
  });
  $('aiCommandInput')?.addEventListener('input', syncAutoRouteLabel);
  $('aiCommandInput')?.addEventListener('focus', syncAutoRouteLabel);

  const menuBtn = $('btnVoiceMenu');
  const menuEl = $('voiceToolsMenu');
  const closeVoiceMenu = () => {
    if (!menuEl || menuEl.hidden) return;
    menuEl.hidden = true;
    menuBtn?.setAttribute('aria-expanded', 'false');
  };
  menuBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!menuEl) return;
    menuEl.hidden = !menuEl.hidden;
    menuBtn.setAttribute('aria-expanded', String(!menuEl.hidden));
  });
  menuEl?.addEventListener('click', () => closeVoiceMenu());
  document.addEventListener('click', (e) => {
    if (menuEl && !menuEl.hidden && !menuEl.contains(e.target) && e.target !== menuBtn) closeVoiceMenu();
  });

  const chatStream = $('aiChatStream');
  if (chatStream) {
    syncAiQuickBarVisibility();
    new MutationObserver(syncAiQuickBarVisibility).observe(chatStream, { childList: true, subtree: true });
  }
  const botMount = $('voiceBotMount');
  if (botMount) {
    syncVoiceHeadStatus();
    new MutationObserver(syncVoiceHeadStatus).observe(botMount, { childList: true, attributes: true, attributeFilter: ['data-mood'], subtree: true });
  }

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
  const view = state.activeView || 'kovcheg';
  const sphere = state.activeSphere || 'Усі';
  saveLastView(view);
  const isWorld3d = view === 'kovcheg' && (state.kovchegUi?.subtab || 'world') === 'world';
  syncArkSceneState({
    activeView: view,
    interactive: isWorld3d,
    selectedStat: state.kovchegUi?.selectedStat || 'discipline',
    themeMode: document.body.dataset.themeMode || 'obsidian',
    hasStorm: Number($('statOverdue')?.textContent || 0) > 0,
    hasActiveIsland: (state.kovcheg?.islands || []).some((i) => i && i.status === 'active')
  });

  document.querySelectorAll('#stealthSidebar [data-sb-view]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.sbView === view);
  });
  if (['planning', 'rules', 'dashboard'].includes(view)) {
    const more = $('sbMoreGroup');
    if (more && !more.open) more.open = true;
  }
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

  const planCnt = $('sbCountPlanning');
  if (planCnt) {
    const activePlans = (state.planning?.items || []).filter((it) => it.stage !== 'archived').length;
    planCnt.textContent = String(activePlans);
  }

  const obsSub = $('sbObsSub');
  if (obsSub) {
    obsSub.textContent = state.obsidian?.hasToken ? 'Inbox ✓ · + Нотатка' : 'Inbox · + Нотатка';
  }
}
