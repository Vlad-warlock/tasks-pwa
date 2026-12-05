import { escapeHtml, loadJson, saveJson } from './utils.js';
import { QUICK_PROMPTS, renderQuickPromptsHtml } from './ai-companion.js';
import { renderAiActionCards } from './ai-actions.js';

export const STORAGE_AI_MESSAGES = 'tasks_pwa_ai_messages_v1';
export const STORAGE_AI_WIDE = 'tasks_pwa_ai_wide_v1';

const MAX_MESSAGES = 30;

export function loadChatMessages() {
  const raw = loadJson(STORAGE_AI_MESSAGES, []);
  return Array.isArray(raw) ? raw.filter((m) => m && m.role) : [];
}

export function saveChatMessages(msgs) {
  const clean = (Array.isArray(msgs) ? msgs : []).slice(-MAX_MESSAGES).map((m) => ({
    role: m.role,
    text: String(m.text || ''),
    transcript: String(m.transcript || ''),
    actions: Array.isArray(m.actions) ? m.actions : [],
    applied: Boolean(m.applied),
    isError: Boolean(m.isError),
    needsKey: Boolean(m.needsKey),
    hasAudio: Boolean(m.hasAudio),
    imageCount: Number(m.imageCount || 0)
  }));
  saveJson(STORAGE_AI_MESSAGES, clean);
}

export function isWideDrawer() {
  try { return localStorage.getItem(STORAGE_AI_WIDE) === '1'; } catch (_) { return false; }
}

export function setWideDrawer(wide) {
  try { localStorage.setItem(STORAGE_AI_WIDE, wide ? '1' : '0'); } catch (_) {}
}

function formatSafeLines(text) {
  return escapeHtml(String(text || '').trim()).replace(/\r?\n/g, '<br>');
}

function renderUserMsgHtml(m) {
  const badges = [
    m.hasAudio ? '<span class="ai-msg-tag">🎙️ Голос</span>' : '',
    m.imageCount > 0 ? `<span class="ai-msg-tag">🖼️ Скрін ×${m.imageCount}</span>` : ''
  ].filter(Boolean).join('');

  return `
    <div class="ai-chat-msg is-user">
      ${badges ? `<div class="ai-msg-tags">${badges}</div>` : ''}
      ${m.text ? `<div class="ai-msg-text">${formatSafeLines(m.text)}</div>` : ''}
    </div>`;
}

function renderAssistantMsgHtml(m, idx, state) {
  const hasActions = Array.isArray(m.actions) && m.actions.length > 0;
  const cardsHtml = hasActions
    ? `<div class="ai-msg-actions" data-midx="${idx}">${renderAiActionCards(m.actions, state)}</div>`
    : '';

  const applyBar = hasActions
    ? (m.applied
      ? '<div class="ai-msg-applied">✅ Зміни застосовано</div>'
      : `<div class="ai-msg-apply-row"><button type="button" class="btn btn-primary ai-msg-apply-btn" data-apply-msg="${idx}">${m.actions.length > 1 ? `Застосувати (${m.actions.length})` : 'Застосувати'}</button></div>`)
    : '';

  const errBtns = m.isError
    ? `${m.needsKey ? '<button type="button" class="ai-msg-btn" data-open-settings="1">Налаштування</button>' : ''}${m.retryPayload ? `<button type="button" class="ai-msg-btn is-accent" data-retry-msg="${idx}">↻ Повторити</button>` : ''}`
    : '';

  const replyBtns = !m.isError && m.text
    ? `<button type="button" class="ai-msg-btn" data-pin-msg="${idx}" title="Закріпити стікером поверх дошки">📌 На екран</button><button type="button" class="ai-msg-btn" data-speak-msg="${idx}" title="Озвучити відповідь">🔊</button>`
    : '';

  return `
    <div class="ai-chat-msg is-bot${m.isError ? ' is-error' : ''}" data-msg-idx="${idx}">
      ${m.transcript ? `<div class="ai-msg-transcript">«${escapeHtml(m.transcript)}»</div>` : ''}
      ${m.text ? `<div class="ai-msg-text">${formatSafeLines(m.text)}</div>` : ''}
      ${cardsHtml}
      ${applyBar}
      ${(errBtns || replyBtns) ? `<div class="ai-msg-foot">${replyBtns}${errBtns}</div>` : ''}
    </div>`;
}

export function renderChatStreamHtml(messages, state, { isProcessing = false } = {}) {
  const list = Array.isArray(messages) ? messages : [];
  if (!list.length && !isProcessing) {
    return `
      <div class="ai-empty-chat">
        <p class="ai-empty-hint">Напиши, встав скрін через <b>Ctrl+V</b>, запиши голос (<b>Alt+V</b>) або обери швидкий сценарій:</p>
        <div class="ai-quick-prompts">${renderQuickPromptsHtml()}</div>
      </div>`;
  }

  const parts = list.map((m, idx) => (m.role === 'user' ? renderUserMsgHtml(m) : renderAssistantMsgHtml(m, idx, state)));
  if (isProcessing) {
    parts.push(`
      <div class="ai-chat-msg is-bot is-pending">
        <span class="ai-pending-dot" aria-hidden="true"></span>
        <span>Аналізую дошку й готую відповідь…</span>
      </div>`);
  }
  return parts.join('');
}

export function bindChatDraftEditors(stream, getMessages, onDelete) {
  if (!stream) return;
  stream.addEventListener('click', (e) => {
    const del = e.target.closest('[data-ai-del]');
    const midx = Number(e.target.closest('[data-midx]')?.dataset.midx);
    const msgs = getMessages();
    if (!del || !Number.isInteger(midx) || !msgs[midx]?.actions) return;
    msgs[midx].actions.splice(Number(del.dataset.aiDel), 1);
    saveChatMessages(msgs);
    onDelete?.();
  });

  stream.addEventListener('input', (e) => {
    const midx = Number(e.target.closest('[data-midx]')?.dataset.midx);
    const msgs = getMessages();
    const acts = Number.isInteger(midx) ? msgs[midx]?.actions : null;
    if (!acts) return;
    const t = e.target.closest('[data-vd-title]');
    if (t && acts[Number(t.dataset.vdTitle)]) acts[Number(t.dataset.vdTitle)].task = t.value;
    const nt = e.target.closest('[data-vn-title]');
    if (nt && acts[Number(nt.dataset.vnTitle)]) acts[Number(nt.dataset.vnTitle)].noteTitle = nt.value;
    const nb = e.target.closest('[data-vn-body]');
    if (nb && acts[Number(nb.dataset.vnBody)]) acts[Number(nb.dataset.vnBody)].noteBody = nb.value;
    const nl = e.target.closest('[data-vn-links]');
    if (nl && acts[Number(nl.dataset.vnLinks)]) {
      acts[Number(nl.dataset.vnLinks)].noteLinks = nl.value.split(',').map((s) => s.replace(/\[\[|\]\]/g, '').trim()).filter(Boolean).map((s) => `[[${s}]]`);
    }
    saveChatMessages(msgs);
  });

  stream.addEventListener('change', (e) => {
    const sel = e.target.closest('select');
    const midx = Number(e.target.closest('[data-midx]')?.dataset.midx);
    const msgs = getMessages();
    const acts = Number.isInteger(midx) ? msgs[midx]?.actions : null;
    if (!sel || !acts) return;
    if (sel.dataset.vdSphere !== undefined) acts[Number(sel.dataset.vdSphere)].sphere = sel.value;
    else if (sel.dataset.vdStatus !== undefined) acts[Number(sel.dataset.vdStatus)].status = sel.value;
    else if (sel.dataset.vdPrio !== undefined) acts[Number(sel.dataset.vdPrio)].priority = sel.value;
    saveChatMessages(msgs);
  });
}

export function bindSubpanelEvents({ memPanel, histPanel, onSaveMem, onDelMem, onClearHist, onUseHist }) {
  memPanel?.addEventListener('click', (e) => {
    if (e.target.closest('#btnAiMemAdd')) {
      const v = document.getElementById('aiMemInput')?.value?.trim();
      if (v) onSaveMem?.(v);
    }
    const del = e.target.closest('[data-mem-del]');
    if (del) onDelMem?.(del.dataset.memDel);
  });
  memPanel?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'aiMemInput') {
      e.preventDefault();
      const v = e.target.value?.trim();
      if (v) onSaveMem?.(v);
    }
  });
  histPanel?.addEventListener('click', (e) => {
    if (e.target.closest('#btnAiHistClear')) onClearHist?.();
    const use = e.target.closest('[data-hist-idx]');
    if (use) onUseHist?.(Number(use.dataset.histIdx));
  });
}

export function renderQuickBarHtml() {
  return QUICK_PROMPTS.map((p) => {
    const attrs = p.action
      ? `data-qb-action="${escapeHtml(p.action)}"`
      : p.prefill
        ? `data-qb-prefill="${escapeHtml(p.prefill)}"`
        : `data-qp="${escapeHtml(p.q)}"`;
    return `<button type="button" class="ai-qb-btn" ${attrs} title="${escapeHtml(p.desc)}">${escapeHtml(p.title)}</button>`;
  }).join('');
}

export function createLiveSpeechController({ lang = 'uk-UA', onUpdate } = {}) {
  const isTouchMobile = typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent || '');
  const SR = !isTouchMobile && typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition);
  let rec = null;
  let active = false;
  let liveText = '';

  const start = () => {
    liveText = '';
    if (!SR) return false;
    active = true;
    try {
      rec = new SR();
      rec.lang = lang;
      rec.continuous = true;
      rec.interimResults = true;
      rec.onresult = (e) => {
        let committed = '';
        let interim = '';
        for (let i = 0; i < e.results.length; i++) {
          const t = String(e.results[i][0]?.transcript || '').trim();
          if (!t) continue;
          if (e.results[i].isFinal) committed += (committed ? ' ' : '') + t;
          else interim += (interim ? ' ' : '') + t;
        }
        liveText = [committed, interim].filter(Boolean).join(' ').trim();
        onUpdate?.(liveText);
      };
      rec.onerror = () => {};
      rec.onend = () => { if (active) { try { rec.start(); } catch (_) {} } };
      rec.start();
      return true;
    } catch (_) {
      active = false;
      return false;
    }
  };

  const stop = () => {
    active = false;
    try { rec?.stop(); } catch (_) {}
    rec = null;
    return liveText.trim();
  };

  return { isSupported: () => Boolean(SR), start, stop, getText: () => liveText.trim() };
}

export async function transcribeAudioToDraft({ apiPost, config, blob, activeMime, existingText = '' }) {
  const reader = new FileReader();
  const audioBase64 = await new Promise((resolve, reject) => {
    reader.onload = () => {
      const s = String(reader.result || '');
      const i = s.indexOf(',');
      resolve(i >= 0 ? s.slice(i + 1) : s);
    };
    reader.onerror = () => reject(new Error('Не вдалося прочитати аудіофайл'));
    reader.readAsDataURL(blob);
  });
  const res = await apiPost(config, {
    action: 'aiTranscribe',
    audioBase64,
    mimeType: blob.type || activeMime || 'audio/mp4'
  });
  const tr = String(res.transcript || '').trim();
  return tr ? (existingText ? `${existingText} ${tr}` : tr) : existingText;
}

export function buildContextHistory(messages) {
  return (messages || [])
    .filter((m) => !m.isError && m.text)
    .slice(-6)
    .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', text: m.text }));
}

export async function fetchAiCommandReply({ apiPost, buildAiContextPayload, getTodayLocal, state, payloadData, messages, history }) {
  const { text = '', audioBase64 = '', mimeType = '', images = [] } = payloadData;
  const defStatus = state.activeStatus === 'Готово' ? 'Фокус' : state.activeStatus;
  const res = await apiPost(state.config, {
    action: 'aiCommand',
    text,
    audioBase64,
    mimeType,
    images: images.map((img) => ({ data: img.data, mimeType: img.mimeType })),
    history: buildContextHistory(messages),
    todayDate: getTodayLocal().date,
    defaultStatus: defStatus,
    context: buildAiContextPayload(state)
  });
  const transcript = String(res.transcript || '').trim();
  const reply = String(res.reply || '').trim() || 'Готово.';
  const actions = Array.isArray(res.actions) ? res.actions : [];
  const querySummary = text || transcript || (images.length ? `Скріншот (×${images.length})` : 'Голосовий запит');
  const nextHistory = (querySummary || reply)
    ? [{ query: querySummary.slice(0, 200), reply: reply.slice(0, 280) }, ...(history || [])].slice(0, 12)
    : history;
  return { transcript, reply, actions, nextHistory };
}

export function bindChatStreamActions(stream, handlers) {
  if (!stream) return;
  stream.addEventListener('click', (e) => {
    const qt = e.target.closest('[data-qp], [data-qb-action], [data-qb-prefill]');
    if (qt && handlers.onQuickTrigger(qt)) return;
    if (e.target.closest('[data-open-settings]')) return handlers.onOpenSettings();
    const pinBtn = e.target.closest('[data-pin-msg]');
    if (pinBtn) return handlers.onPin(Number(pinBtn.dataset.pinMsg), pinBtn);
    const speakBtn = e.target.closest('[data-speak-msg]');
    if (speakBtn) return handlers.onSpeak(Number(speakBtn.dataset.speakMsg), speakBtn);
    const retryBtn = e.target.closest('[data-retry-msg]');
    if (retryBtn) return handlers.onRetry(Number(retryBtn.dataset.retryMsg));
    const applyBtn = e.target.closest('[data-apply-msg]');
    if (applyBtn) return handlers.onApply(Number(applyBtn.dataset.applyMsg));
  });
  bindChatDraftEditors(stream, handlers.getMessages, handlers.onDraftChange);
}

export function bindMobileInputUx(input, modal) {
  if (!input) return;
  const syncHeight = () => {
    input.style.height = 'auto';
    input.style.height = `${Math.min(Math.max(input.scrollHeight, 44), 130)}px`;
  };
  input.addEventListener('input', syncHeight);
  input.addEventListener('focus', () => {
    modal?.classList.add('is-typing');
    setTimeout(() => input.scrollIntoView({ block: 'nearest' }), 180);
  });
  input.addEventListener('blur', () => {
    setTimeout(() => {
      if (document.activeElement !== input) modal?.classList.remove('is-typing');
    }, 120);
  });
}
