import { escapeHtml, loadJson, saveJson, getTodayLocal, isTaskOverdue } from './utils.js';

export const STORAGE_AI_STICKIES = 'tasks_pwa_ai_stickies_v1';
export const STORAGE_AI_HISTORY = 'tasks_pwa_ai_history_v1';
export const STORAGE_AI_TTS = 'tasks_pwa_ai_autotts_v1';

export const QUICK_PROMPTS = [
  { id: 'ark', title: '⛵ Курс Ковчега', desc: 'Доповідь Штурмана', q: 'Доповідай тактичний стан Ковчега: рівень, ресурси, статус Шторму чи Щита, прогрес активного Острова й Вартового, та порадь 1 найвигідніший крок прямо зараз.' },
  { id: 'today', title: '☀️ Брифінг дня', desc: 'Фокус і прострочені', q: 'Які обовʼязкові справи на сьогодні: покажи прострочені, задачі у Фокусі та дедлайни на сьогодні, і запропонуй зафіксувати Фокус дня у Щоденнику.' },
  { id: 'sticky', title: '🧭 Нотатка', desc: 'Стікер на екран', action: 'sticky' },
  { id: 'habits', title: '✅ Ритуали', desc: 'Звички на сьогодні', q: 'Перевір мої активні звички за сьогодні: які ще не відмічені, щоб зберегти Попутний вітер, і допоможи відмітити виконані.' },
  { id: 'summary', title: '🌙 Вахта дня', desc: 'Бортовий щоденник', q: 'Допоможи підсумувати сьогоднішній день у Щоденнику: подивись виконані задачі, запитай оцінку 1–10, що вдалося/заважало, і запропонуй 1–3 головні задачі на завтра.' },
  { id: 'triage', title: '⚡ Шторм-розбір', desc: 'Порядок у колонках', q: 'Проаналізуй мою дошку, знайди завислі чи прострочені задачі (причини Шторму Інерції) й запропонуй, що перенести або закрити.' },
  { id: 'idea', title: '💡 Ідея', desc: 'Нотатка в Obsidian', prefill: 'Запиши в Obsidian ідею: ' }
];

const MAX_STICKIES = 5;
const MAX_HISTORY = 12;

export function spawnBotSparks(x, y, color = '#38bdf8', count = 10) {
  if (typeof window === 'undefined' || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const cx = Number(x);
  const cy = Number(y);
  if (!Number.isFinite(cx) || !Number.isFinite(cy)) return;

  for (let i = 0; i < count; i++) {
    const spark = document.createElement('span');
    spark.className = 'bot-spark';
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const dist = 18 + Math.random() * 28;
    const dx = Math.cos(angle) * dist;
    const dy = Math.sin(angle) * dist;
    spark.style.left = `${cx}px`;
    spark.style.top = `${cy}px`;
    spark.style.background = color;
    spark.style.setProperty('--sx', `${dx.toFixed(1)}px`);
    spark.style.setProperty('--sy', `${dy.toFixed(1)}px`);
    document.body.appendChild(spark);
    requestAnimationFrame(() => spark.classList.add('is-flying'));
    setTimeout(() => spark.remove(), 520);
  }
}

function loadStickies() {
  const raw = loadJson(STORAGE_AI_STICKIES, []);
  return Array.isArray(raw) ? raw.filter((s) => s && s.id && s.body) : [];
}

function saveStickies(list) {
  saveJson(STORAGE_AI_STICKIES, (Array.isArray(list) ? list : []).slice(0, MAX_STICKIES));
}

function clampStickyCoords(x, y, w = 236, h = 130) {
  const maxX = Math.max(12, window.innerWidth - w - 12);
  const maxY = Math.max(60, window.innerHeight - h - 12);
  return {
    x: Math.max(12, Math.min(maxX, Math.round(x))),
    y: Math.max(58, Math.min(maxY, Math.round(y)))
  };
}

function mountStickyElement(item) {
  if (!item || document.querySelector(`.ai-sticky-note[data-sticky-id="${CSS.escape(item.id)}"]`)) return;
  const el = document.createElement('div');
  el.className = 'ai-sticky-note';
  el.dataset.stickyId = item.id;
  const pos = clampStickyCoords(item.x ?? (window.innerWidth - 270), item.y ?? 84);
  el.style.left = `${pos.x}px`;
  el.style.top = `${pos.y}px`;
  el.innerHTML = `
    <div class="ai-sticky-head">
      <span class="ai-sticky-badge">${escapeHtml(item.badge || '🧭 ШТУРМАН')}</span>
      <button type="button" class="ai-sticky-close" aria-label="Прибрати стікер">&times;</button>
    </div>
    ${item.title ? `<div class="ai-sticky-title">${escapeHtml(item.title)}</div>` : ''}
    <div class="ai-sticky-body">${escapeHtml(item.body)}</div>
  `;

  el.querySelector('.ai-sticky-close')?.addEventListener('click', (e) => {
    e.stopPropagation();
    const r = el.getBoundingClientRect();
    spawnBotSparks(r.left + r.width / 2, r.top + r.height / 2, '#38bdf8', 10);
    el.remove();
    saveStickies(loadStickies().filter((s) => s.id !== item.id));
  });

  let dragging = false;
  let ox = 0;
  let oy = 0;
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.ai-sticky-close')) return;
    dragging = true;
    const r = el.getBoundingClientRect();
    ox = e.clientX - r.left;
    oy = e.clientY - r.top;
    el.classList.add('is-dragging');
    el.setPointerCapture?.(e.pointerId);
  });
  el.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const p = clampStickyCoords(e.clientX - ox, e.clientY - oy, el.offsetWidth || 236, el.offsetHeight || 120);
    el.style.left = `${p.x}px`;
    el.style.top = `${p.y}px`;
  });
  const endDrag = () => {
    if (!dragging) return;
    dragging = false;
    el.classList.remove('is-dragging');
    const r = el.getBoundingClientRect();
    const list = loadStickies().map((s) => (s.id === item.id ? { ...s, x: Math.round(r.left), y: Math.round(r.top) } : s));
    saveStickies(list);
  };
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);

  document.body.appendChild(el);
  return el;
}

export function pinTodayChecklistSticky(state) {
  const nowInfo = getTodayLocal();
  const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  const mustDo = tasks.filter((t) => !t.done && (isTaskOverdue(t, nowInfo) || t.deadline === nowInfo.date || t.status === 'Фокус'));
  const lines = mustDo.slice(0, 6).map((t) => `• ${t.task}${t.time ? ` (${t.time})` : ''}`);
  const habits = (state?.journal?.habits || []).filter((h) => h.active !== false);
  const doneSet = new Set(state?.journal?.entries?.[nowInfo.date]?.doneHabits || []);
  const undoneHabits = habits.filter((h) => !doneSet.has(h.id)).map((h) => h.name);
  if (undoneHabits.length) lines.push(`✅ Звички: ${undoneHabits.slice(0, 4).join(', ')}`);
  const body = lines.length ? lines.join('\n') : 'Усі обовʼязкові справи на сьогодні закриті!';
  return createAiStickyNote({ badge: '📌 ОБОВʼЯЗКОВО СЬОГОДНІ', title: `План на ${nowInfo.date}`, body });
}

const AUTO_STICKY_BADGES = new Set(['🔥 ПРОСТРОЧЕНО', '⏰ СЬОГОДНІ', '🎯 ФОКУС ДНЯ']);

export function initAiStickies() {
  const all = loadStickies();
  const kept = all.filter((s) => s.manual === true || !AUTO_STICKY_BADGES.has(s.badge));
  if (kept.length !== all.length) saveStickies(kept);
  kept.forEach((item) => mountStickyElement(item));
}

export function createAiStickyNote({ title = '', body = '', badge = '🤖 ШІ-ПОРАДА', x = null, y = null, manual = true } = {}) {
  const cleanBody = String(body || '').trim().slice(0, 600);
  if (!cleanBody) return null;

  const list = loadStickies();
  const existing = list.find((s) => s.body === cleanBody);
  if (existing) {
    const existingEl = document.querySelector(`.ai-sticky-note[data-sticky-id="${CSS.escape(existing.id)}"]`);
    if (existingEl) {
      existingEl.classList.remove('is-pulsing');
      void existingEl.offsetWidth;
      existingEl.classList.add('is-pulsing');
    }
    return existingEl;
  }

  const offset = (list.length % 4) * 22;
  const coords = clampStickyCoords(
    typeof x === 'number' ? x : window.innerWidth - 278 - offset,
    typeof y === 'number' ? y : 82 + offset
  );
  const item = {
    id: `st_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    badge: String(badge || '🤖 ШІ-ПОРАДА').slice(0, 32),
    title: String(title || '').trim().slice(0, 80),
    body: cleanBody,
    x: coords.x,
    y: coords.y,
    manual: Boolean(manual)
  };
  const next = [item, ...list].slice(0, MAX_STICKIES);
  saveStickies(next);
  document.querySelectorAll('.ai-sticky-note').forEach((node) => {
    if (!next.some((s) => s.id === node.dataset.stickyId)) node.remove();
  });
  return mountStickyElement(item);
}

let activeSpeakBtn = null;

export function isAutoTtsEnabled() {
  try { return localStorage.getItem(STORAGE_AI_TTS) === '1'; } catch (_) { return false; }
}

export function setAutoTtsEnabled(enabled) {
  try { localStorage.setItem(STORAGE_AI_TTS, enabled ? '1' : '0'); } catch (_) {}
}

export function stopAiSpeech() {
  if (typeof window !== 'undefined' && window.speechSynthesis) {
    try { window.speechSynthesis.cancel(); } catch (_) {}
  }
  if (activeSpeakBtn) {
    activeSpeakBtn.classList.remove('is-speaking');
    activeSpeakBtn = null;
  }
}

function cleanSpeechText(raw) {
  return String(raw || '')
    .replace(/```[\s\S]*?```/g, ' блок коду ')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/https?:\/\/\S+/g, ' посилання ')
    .replace(/[#*_|\[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
}

export function speakAiText(text, btnEl = null) {
  const samePlaying = btnEl && activeSpeakBtn === btnEl && window.speechSynthesis?.speaking;
  stopAiSpeech();
  if (samePlaying) return false;
  if (typeof window === 'undefined' || !window.speechSynthesis) return false;

  const clean = cleanSpeechText(text);
  if (!clean) return false;

  const utter = new SpeechSynthesisUtterance(clean);
  const voices = window.speechSynthesis.getVoices?.() || [];
  const ukVoice = voices.find((v) => /^uk/i.test(v.lang)) || voices.find((v) => /uk/i.test(v.lang));
  if (ukVoice) utter.voice = ukVoice;
  utter.lang = ukVoice?.lang || 'uk-UA';
  utter.rate = 1.04;

  activeSpeakBtn = btnEl || null;
  if (btnEl) btnEl.classList.add('is-speaking');
  utter.onend = () => { if (activeSpeakBtn === btnEl) stopAiSpeech(); };
  utter.onerror = () => { if (activeSpeakBtn === btnEl) stopAiSpeech(); };
  window.speechSynthesis.speak(utter);
  return true;
}

export function compressImageFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !String(file.type || '').startsWith('image/')) {
      return reject(new Error('Підтримуються лише зображення'));
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Не вдалося прочитати зображення'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const maxSide = 1600;
        const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const outUrl = canvas.toDataURL('image/jpeg', 0.82);
        const comma = outUrl.indexOf(',');
        resolve({
          data: comma >= 0 ? outUrl.slice(comma + 1) : outUrl,
          mimeType: 'image/jpeg',
          previewUrl: outUrl
        });
      };
      img.onerror = () => reject(new Error('Не вдалося обробити зображення'));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export function updateVoiceFabBadge(state) {
  const badge = document.getElementById('voiceFabBadge');
  const btn = document.getElementById('btnVoice');
  if (!badge || !btn) return;
  const nowInfo = getTodayLocal();
  const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  let overdueCount = 0;
  let todayCount = 0;
  let focusCount = 0;
  for (const t of tasks) {
    if (t.done) continue;
    if (isTaskOverdue(t, nowInfo)) overdueCount++;
    else if (t.deadline === nowInfo.date) todayCount++;
    else if (t.status === 'Фокус') focusCount++;
  }
  const urgent = overdueCount + todayCount;
  const total = urgent + focusCount;
  badge.hidden = total === 0;
  badge.textContent = total > 99 ? '99+' : String(total);
  badge.classList.toggle('is-danger', overdueCount > 0);
  badge.classList.toggle('is-amber', overdueCount === 0 && todayCount > 0);
  badge.classList.toggle('is-focus', urgent === 0 && focusCount > 0);
  btn.classList.toggle('has-urgent', urgent > 0);
}

export function loadAiHistory() {
  const raw = loadJson(STORAGE_AI_HISTORY, []);
  return Array.isArray(raw) ? raw.filter((h) => h && (h.query || h.reply)) : [];
}

export function saveAiHistory(items) {
  saveJson(STORAGE_AI_HISTORY, (Array.isArray(items) ? items : []).slice(0, MAX_HISTORY));
}

export function renderAiHistoryHtml(items) {
  if (!items || !items.length) {
    return '<div class="ai-subpanel-empty">Історія діалогу порожня. Надішліть першу команду.</div>';
  }
  return items.map((item, idx) => `
    <div class="ai-hist-item">
      <button type="button" class="ai-hist-use" data-hist-idx="${idx}" title="Повторити цей запит">
        <span class="ai-hist-q">${escapeHtml(item.query || 'Голосовий запит')}</span>
        <span class="ai-hist-a">${escapeHtml(item.reply || '')}</span>
      </button>
    </div>`).join('');
}

export function renderQuickPromptsHtml() {
  return QUICK_PROMPTS.map((p) => `
    <button type="button" class="ai-qp-card" data-qp="${escapeHtml(p.q)}">
      <strong>${escapeHtml(p.title)}</strong>
      <span>${escapeHtml(p.desc)}</span>
    </button>`).join('');
}

export function renderAttachBarHtml(images) {
  return (images || []).map((img, idx) => `
    <div class="ai-attach-thumb">
      <img src="${img.previewUrl}" alt="Скрін ${idx + 1}">
      <button type="button" class="ai-attach-rm" data-img-rm="${idx}" aria-label="Прибрати скрін">&times;</button>
    </div>`).join('');
}

export function renderAiMemoriesHtml(memories) {
  if (!memories || !memories.length) {
    return '<div class="ai-subpanel-empty">Правил поки немає. Наприклад: «Усе про Bybit клади у сферу Крипта».</div>';
  }
  return memories.map((m) => `
    <div class="ai-mem-row">
      <span class="ai-mem-text">${escapeHtml(m.text)}</span>
      <button type="button" class="ai-mem-del" data-mem-del="${escapeHtml(m.id)}" aria-label="Видалити правило">&times;</button>
    </div>`).join('');
}

export function renderMemorySubpanelHtml(memories) {
  return `
    <div class="ai-subpanel-head">
      <strong>Постійна памʼять правил</strong>
      <span class="ai-subpanel-hint">Враховується в кожній команді</span>
    </div>
    <div class="ai-mem-add-row">
      <input type="text" id="aiMemInput" class="ai-mem-input" placeholder="Нове правило (напр. Bybit → Крипта)..." autocomplete="off">
      <button type="button" class="btn btn-secondary ai-mem-save-btn" id="btnAiMemAdd">+</button>
    </div>
    <div class="ai-subpanel-list">${renderAiMemoriesHtml(memories)}</div>`;
}

export function renderHistorySubpanelHtml(history) {
  return `
    <div class="ai-subpanel-head">
      <strong>Недавні запити</strong>
      ${history?.length ? '<button type="button" class="ai-subpanel-clear" id="btnAiHistClear">Очистити</button>' : ''}
    </div>
    <div class="ai-subpanel-list">${renderAiHistoryHtml(history)}</div>`;
}

export function buildApiHistory(history) {
  const out = [];
  (history || []).slice(0, 3).reverse().forEach((item) => {
    if (item.query) out.push({ role: 'user', text: item.query });
    if (item.reply) out.push({ role: 'assistant', text: item.reply });
  });
  return out;
}

const MIME_CANDIDATES_DEFAULT = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
const MIME_CANDIDATES_APPLE = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];

export function pickAudioMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isAppleSafari = /iPad|iPhone|iPod/.test(ua) || (/safari/i.test(ua) && !/chrome|chromium|android/i.test(ua));
  const candidates = isAppleSafari ? MIME_CANDIDATES_APPLE : MIME_CANDIDATES_DEFAULT;
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      const comma = res.indexOf(',');
      resolve(comma >= 0 ? res.slice(comma + 1) : res);
    };
    reader.onerror = () => reject(new Error('Не вдалося прочитати аудіофайл'));
    reader.readAsDataURL(blob);
  });
}

export function createAudioRecorderController({ maxMs = 60000, onStart, onTick, onStopData, onError }) {
  let recorder = null;
  let stream = null;
  let chunks = [];
  let activeMime = '';
  let startedAt = 0;
  let timerId = null;
  let canceled = false;

  const stopTracks = () => {
    if (timerId) { clearInterval(timerId); timerId = null; }
    if (stream) {
      stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
      stream = null;
    }
  };

  const stop = () => {
    if (recorder && recorder.state !== 'inactive') recorder.stop();
    else stopTracks();
  };

  const cancel = () => {
    canceled = true;
    if (recorder && recorder.state !== 'inactive') { try { recorder.stop(); } catch (_) {} }
    stopTracks();
  };

  const start = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return onError?.('Ваш браузер не підтримує запис аудіо з мікрофона.');
    }
    try {
      canceled = false;
      chunks = [];
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      }).catch(() => navigator.mediaDevices.getUserMedia({ audio: true }));
      activeMime = pickAudioMime();
      const opts = activeMime ? { mimeType: activeMime, audioBitsPerSecond: 48000 } : { audioBitsPerSecond: 48000 };
      try {
        recorder = new MediaRecorder(stream, opts);
      } catch (_) {
        recorder = activeMime ? new MediaRecorder(stream, { mimeType: activeMime }) : new MediaRecorder(stream);
      }
      activeMime = recorder.mimeType || activeMime || 'audio/mp4';
      recorder.addEventListener('dataavailable', (e) => { if (e.data?.size > 0) chunks.push(e.data); });
      recorder.addEventListener('stop', () => {
        const durationMs = Date.now() - startedAt;
        const blob = new Blob(chunks, { type: activeMime || 'audio/mp4' });
        recorder = null;
        chunks = [];
        stopTracks();
        if (!canceled) onStopData?.(blob, durationMs, activeMime);
      });
      startedAt = Date.now();
      onStart?.(stream);
      onTick?.('00:00');
      if (activeMime.startsWith('audio/mp4')) recorder.start();
      else recorder.start(500);
      timerId = setInterval(() => {
        const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
        onTick?.(`${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`);
        if (Date.now() - startedAt >= maxMs) stop();
      }, 250);
    } catch (err) {
      stopTracks();
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError';
      onError?.(denied ? 'Доступ до мікрофона заборонено. Дозвольте мікрофон у налаштуваннях браузера.' : 'Не вдалося увімкнути мікрофон.');
    }
  };

  return { start, stop, cancel, isRecording: () => Boolean(recorder && recorder.state === 'recording') };
}

export async function collectCompressedImages(files, currentList, maxImages = 4, onWarn) {
  const imgs = [...(files || [])].filter((f) => f && String(f.type || '').startsWith('image/'));
  if (!imgs.length) return false;
  for (const f of imgs) {
    if (currentList.length >= maxImages) {
      onWarn?.(`Максимум ${maxImages} скріншоти за команду`, 'info');
      break;
    }
    try { currentList.push(await compressImageFile(f)); }
    catch (err) { onWarn?.(err?.message || 'Не вдалося обробити зображення', 'error'); }
  }
  return true;
}

