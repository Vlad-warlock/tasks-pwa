import { escapeHtml, loadJson, saveJson } from './utils.js';
import { renderQuickPromptsHtml } from './ai-companion.js';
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
      const v = e.target.value.trim();
      if (v) onSaveMem?.(v);
    }
  });
  histPanel?.addEventListener('click', (e) => {
    if (e.target.closest('#btnAiHistClear')) return onClearHist?.();
    const btn = e.target.closest('[data-hist-idx]');
    if (btn) onUseHist?.(Number(btn.dataset.histIdx));
  });
}
