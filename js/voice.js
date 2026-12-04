import { getTodayLocal } from './utils.js';
import { apiPost } from './api.js';
import { audioFx } from './fx.js';
import { openModal, closeModal, showToast } from './ui.js';
import { openSettingsModal } from './modals.js';
import { buildAiContextPayload, renderAiActionCards, applyAiActions } from './ai-actions.js';
import {
  BOT_STAGE_HTML, setBotMood, setBotBubbleActionsVisible, pokeBot,
  startBotEyeTracking, stopBotEyeTracking, startVoiceVisualizer, stopVoiceVisualizer
} from './voice-bot.js';
import {
  spawnBotSparks, createAiStickyNote, isAutoTtsEnabled, setAutoTtsEnabled,
  speakAiText, stopAiSpeech, compressImageFile, loadAiHistory, saveAiHistory,
  renderQuickPromptsHtml, renderAttachBarHtml, renderMemorySubpanelHtml,
  renderHistorySubpanelHtml, buildApiHistory, blobToBase64, createAudioRecorderController
} from './ai-companion.js';

const $ = (id) => document.getElementById(id);
const MAX_RECORD_MS = 60000;
const MAX_AUDIO_BYTES = 4.2 * 1024 * 1024;
const MAX_IMAGES = 4;

const voice = {
  ctx: null,
  mode: 'idle',
  minimized: false,
  rec: null,
  transcript: '',
  reply: '',
  actions: [],
  pendingImages: [],
  history: loadAiHistory(),
  lastPayload: null,
  memoryOpen: false,
  historyOpen: false
};

const isModalOpen = () => Boolean($('voiceModal') && !$('voiceModal').hidden);

function syncMiniControls() {
  const isRec = voice.mode === 'recording';
  const isBusy = voice.mode === 'processing';
  if ($('voiceMiniRec')) $('voiceMiniRec').hidden = !isRec;
  if ($('btnVoiceMiniMic')) $('btnVoiceMiniMic').hidden = isRec || isBusy;
  if ($('voiceMiniBusy')) $('voiceMiniBusy').hidden = !isBusy;
}

function setVoiceMinimized(next) {
  voice.minimized = Boolean(next);
  $('voiceModal')?.classList.toggle('is-minimized', voice.minimized);
  const btn = $('btnToggleVoiceMin');
  if (btn) {
    btn.title = voice.minimized ? 'Розгорнути ШІ-асистента' : 'Згорнути, щоб бачити дошку';
    btn.setAttribute('aria-label', voice.minimized ? 'Розгорнути' : 'Згорнути');
  }
  $('voiceMinIconPath')?.setAttribute('d', voice.minimized ? 'M5 12.5l5-5 5 5' : 'M4.5 11.5h11');
  if (voice.minimized) stopBotEyeTracking();
  else if (isModalOpen()) startBotEyeTracking();
  syncMiniControls();
}

function setVoiceView(nextMode, titleText, botLine = '', sticker = null) {
  voice.mode = nextMode;
  $('voiceModalTitle').textContent = titleText;
  if ($('voiceComposeView')) $('voiceComposeView').hidden = nextMode !== 'compose';
  $('voiceRecView').hidden = nextMode !== 'recording';
  $('voiceBusyView').hidden = nextMode !== 'processing';
  $('voiceReviewView').hidden = nextMode !== 'review';
  $('voiceErrorView').hidden = nextMode !== 'error';
  $('voiceBotMount')?.classList.toggle('is-compact', nextMode === 'review');
  setBotMood(nextMode, botLine, sticker);
  setBotBubbleActionsVisible(nextMode === 'review' && Boolean(voice.reply));
  if (nextMode === 'review' || nextMode === 'error') setVoiceMinimized(false);
  else syncMiniControls();
}

function syncToolbarState() {
  const memCount = Array.isArray(voice.ctx?.state?.aiMemories) ? voice.ctx.state.aiMemories.length : 0;
  const memBadge = $('voiceMemBadge');
  if (memBadge) {
    memBadge.textContent = String(memCount);
    memBadge.hidden = memCount === 0;
  }
  $('btnVoiceMemory')?.classList.toggle('is-active', voice.memoryOpen);
  $('btnVoiceHistory')?.classList.toggle('is-active', voice.historyOpen);
  const ttsOn = isAutoTtsEnabled();
  const ttsBtn = $('btnVoiceTts');
  if (ttsBtn) {
    ttsBtn.classList.toggle('is-active', ttsOn);
    ttsBtn.title = ttsOn ? 'Авто-озвучка відповідей увімкнена' : 'Увімкнути авто-озвучку відповідей';
  }
}

function renderSubpanels() {
  const memPanel = $('aiMemoryPanel');
  if (memPanel) {
    memPanel.hidden = !voice.memoryOpen;
    if (voice.memoryOpen) memPanel.innerHTML = renderMemorySubpanelHtml(voice.ctx?.state?.aiMemories || []);
  }
  const histPanel = $('aiHistoryPanel');
  if (histPanel) {
    histPanel.hidden = !voice.historyOpen;
    if (voice.historyOpen) histPanel.innerHTML = renderHistorySubpanelHtml(voice.history);
  }
  syncToolbarState();
}

function renderAttachBar() {
  const bar = $('aiAttachBar');
  if (!bar) return;
  bar.hidden = voice.pendingImages.length === 0;
  bar.innerHTML = voice.pendingImages.length ? renderAttachBarHtml(voice.pendingImages) : '';
}

async function addImagesFromFiles(files) {
  const imgs = [...(files || [])].filter((f) => f && String(f.type || '').startsWith('image/'));
  if (!imgs.length) return;
  for (const f of imgs) {
    if (voice.pendingImages.length >= MAX_IMAGES) {
      showToast(`Максимум ${MAX_IMAGES} скріншоти за команду`, 'info');
      break;
    }
    try { voice.pendingImages.push(await compressImageFile(f)); }
    catch (err) { showToast(err?.message || 'Не вдалося обробити зображення', 'error'); }
  }
  audioFx.playClick();
  renderAttachBar();
}

function showVoiceError(msg, showSettingsBtn = false) {
  setVoiceView('error', 'ШІ-асистент');
  $('voiceErrorText').textContent = msg;
  $('btnVoiceOpenSettings').hidden = !showSettingsBtn;
  if ($('btnVoiceRetrySame')) $('btnVoiceRetrySame').hidden = !voice.lastPayload;
  openModal('voiceModal');
  startBotEyeTracking();
}

function renderActionPreview() {
  const trEl = $('voiceTranscript');
  if (trEl) {
    trEl.hidden = !voice.transcript;
    trEl.textContent = voice.transcript ? `«${voice.transcript}»` : '';
  }
  const listEl = $('voiceDraftList');
  if (listEl) listEl.innerHTML = renderAiActionCards(voice.actions, voice.ctx.state);
  const saveBtn = $('btnVoiceSave');
  if (saveBtn) {
    saveBtn.hidden = voice.actions.length === 0;
    saveBtn.textContent = voice.actions.length > 1 ? `Застосувати (${voice.actions.length})` : 'Застосувати';
  }
}

async function sendAiCommand(payloadData) {
  const { text = '', audioBase64 = '', mimeType = '', images = [] } = payloadData;
  const { state } = voice.ctx;
  voice.lastPayload = { text, audioBase64, mimeType, images };
  voice.memoryOpen = false;
  voice.historyOpen = false;
  renderSubpanels();
  stopAiSpeech();
  setVoiceView('processing', 'Аналізую команду');

  try {
    const defStatus = state.activeStatus === 'Готово' ? 'Фокус' : state.activeStatus;
    const res = await apiPost(state.config, {
      action: 'aiCommand',
      text,
      audioBase64,
      mimeType,
      images: images.map((img) => ({ data: img.data, mimeType: img.mimeType })),
      history: buildApiHistory(voice.history),
      todayDate: getTodayLocal().date,
      defaultStatus: defStatus,
      context: buildAiContextPayload(state)
    });

    voice.transcript = String(res.transcript || '').trim();
    voice.reply = String(res.reply || '').trim();
    voice.actions = Array.isArray(res.actions) ? res.actions : [];
    voice.pendingImages = [];
    renderAttachBar();

    const querySummary = text || voice.transcript || (images.length ? `Скріншот (×${images.length})` : 'Голосовий запит');
    if (querySummary || voice.reply) {
      voice.history = [{ query: querySummary.slice(0, 200), reply: voice.reply.slice(0, 280) }, ...voice.history].slice(0, 12);
      saveAiHistory(voice.history);
    }

    const title = voice.actions.length ? `План змін (${voice.actions.length})` : 'Відповідь ШІ';
    const sticker = voice.actions.length
      ? { icon: '⚡', title: `ПЛАН · ${voice.actions.length}`, accent: 'green' }
      : { icon: '💬', title: 'ВІДПОВІДЬ', accent: 'cyan' };
    setVoiceView('review', title, voice.reply || 'План готовий! Перевір перед застосуванням', sticker);
    renderActionPreview();
    audioFx.playSuccess();
    if (isAutoTtsEnabled() && voice.reply) {
      setTimeout(() => speakAiText(voice.reply, $('btnBotSpeak')), 80);
    }
  } catch (err) {
    const msg = err?.message || 'Не вдалося обробити команду';
    showVoiceError(msg, msg.includes('Gemini API ключ'));
    audioFx.playAlert();
  }
}

async function processAudioBlob(blob, durationMs, activeMime) {
  if (durationMs < 400 || !blob || blob.size === 0) {
    return showVoiceError('Запис занадто короткий. Натисніть «Говорити» і продиктуйте команду.');
  }
  if (blob.size > MAX_AUDIO_BYTES) {
    return showVoiceError('Запис завеликий. Спробуйте записати коротше (до 1 хвилини).');
  }
  const audioBase64 = await blobToBase64(blob);
  const text = String($('aiCommandInput')?.value || '').trim();
  await sendAiCommand({ text, audioBase64, mimeType: blob.type || activeMime || 'audio/mp4', images: [...voice.pendingImages] });
}

export function openAiAssistant(keepInput = false) {
  const { state, ensureConfigured } = voice.ctx;
  if (!ensureConfigured()) return;
  if (!state.hasGeminiKey) {
    return showVoiceError('Додайте безкоштовний Gemini API ключ у Налаштуваннях, щоб користуватись ШІ-асистентом.', true);
  }
  if (isModalOpen() && voice.minimized) {
    setVoiceMinimized(false);
    audioFx.playClick();
    if (voice.mode === 'compose' && window.innerWidth > 720) setTimeout(() => $('aiCommandInput')?.focus(), 60);
    return;
  }

  voice.transcript = '';
  voice.reply = '';
  voice.actions = [];
  voice.memoryOpen = false;
  voice.historyOpen = false;
  const inp = $('aiCommandInput');
  if (inp && !keepInput) {
    inp.value = '';
    voice.pendingImages = [];
  }
  renderAttachBar();
  renderSubpanels();
  setVoiceMinimized(false);
  setVoiceView('compose', 'ШІ-асистент');
  openModal('voiceModal');
  startBotEyeTracking();
  audioFx.playClick();
  if (window.innerWidth > 720) setTimeout(() => inp?.focus(), 60);
}

export async function startVoiceRecording() {
  const { state, ensureConfigured } = voice.ctx;
  if (!ensureConfigured()) return;
  if (!state.hasGeminiKey) {
    return showVoiceError('Додайте безкоштовний Gemini API ключ у Налаштуваннях, щоб розпізнавати голос.', true);
  }
  stopAiSpeech();
  await voice.rec?.start();
}

function stopRecording() {
  audioFx.playClick();
  voice.rec?.stop();
}

function cancelRecordingToCompose() {
  voice.rec?.cancel();
  stopVoiceVisualizer();
  setVoiceView('compose', 'ШІ-асистент');
  audioFx.playClick();
}

export function closeVoiceModal() {
  voice.rec?.cancel();
  stopVoiceVisualizer();
  stopAiSpeech();
  stopBotEyeTracking();
  voice.mode = 'idle';
  setVoiceMinimized(false);
  closeModal('voiceModal');
}

function submitTextCommand(overrideText = null) {
  const inp = $('aiCommandInput');
  const text = String(overrideText !== null ? overrideText : (inp?.value || '')).trim();
  if (!text && !voice.pendingImages.length) {
    inp?.focus();
    return showToast('Введіть команду, вставте скрін або натисніть «Говорити»', 'error');
  }
  audioFx.playClick();
  sendAiCommand({ text, images: [...voice.pendingImages] });
}

function confirmAndApplyActions() {
  if (!voice.actions.length) return closeVoiceModal();
  const res = applyAiActions(voice.actions, voice.ctx);
  closeVoiceModal();
  audioFx.playSuccess();
  showToast(res.appliedCount > 0 ? `Застосовано змін: ${res.appliedCount}` : 'Зміни не застосовано (ціль не знайдено)', res.appliedCount > 0 ? 'success' : 'error');
}

async function handleSaveMemoryRule(text) {
  const clean = String(text || '').trim();
  if (!clean) return;
  try {
    const res = await apiPost(voice.ctx.state.config, { action: 'saveAiMemory', text: clean });
    voice.ctx.state.aiMemories = Array.isArray(res.aiMemories) ? res.aiMemories : [];
    voice.ctx.saveCache();
    renderSubpanels();
    audioFx.playSuccess();
    showToast('Правило збережено в памʼять ШІ', 'success');
  } catch (err) {
    showToast(err?.message || 'Не вдалося зберегти правило', 'error');
  }
}

async function handleDeleteMemoryRule(id) {
  try {
    const res = await apiPost(voice.ctx.state.config, { action: 'deleteAiMemory', id });
    voice.ctx.state.aiMemories = Array.isArray(res.aiMemories) ? res.aiMemories : [];
    voice.ctx.saveCache();
    renderSubpanels();
    audioFx.playClick();
  } catch (err) {
    showToast(err?.message || 'Не вдалося видалити правило', 'error');
  }
}

function bindPanelAndInputEvents() {
  $('aiQuickPrompts')?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-qp]');
    if (card) submitTextCommand(card.dataset.qp);
  });
  $('btnAiAttach')?.addEventListener('click', () => $('aiImageInput')?.click());
  $('aiImageInput')?.addEventListener('change', (e) => { addImagesFromFiles(e.target.files); e.target.value = ''; });
  $('aiAttachBar')?.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-img-rm]');
    if (!rm) return;
    voice.pendingImages.splice(Number(rm.dataset.imgRm), 1);
    audioFx.playClick();
    renderAttachBar();
  });

  $('aiMemoryPanel')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnAiMemAdd')) return handleSaveMemoryRule($('aiMemInput')?.value);
    const del = e.target.closest('[data-mem-del]');
    if (del) handleDeleteMemoryRule(del.dataset.memDel);
  });
  $('aiMemoryPanel')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.id === 'aiMemInput') { e.preventDefault(); handleSaveMemoryRule(e.target.value); }
  });

  $('aiHistoryPanel')?.addEventListener('click', (e) => {
    if (e.target.closest('#btnAiHistClear')) {
      voice.history = [];
      saveAiHistory([]);
      renderSubpanels();
      return audioFx.playClick();
    }
    const item = voice.history[Number(e.target.closest('[data-hist-idx]')?.dataset.histIdx)];
    if (!item?.query) return;
    voice.historyOpen = false;
    renderSubpanels();
    setVoiceView('compose', 'ШІ-асистент');
    const inp = $('aiCommandInput');
    if (inp) { inp.value = item.query; inp.focus(); }
  });

  const list = $('voiceDraftList');
  list?.addEventListener('input', (e) => {
    const a = voice.actions;
    const t = e.target.closest('[data-vd-title]');
    if (t && a[Number(t.dataset.vdTitle)]) return void (a[Number(t.dataset.vdTitle)].task = t.value);
    const nt = e.target.closest('[data-vn-title]');
    if (nt && a[Number(nt.dataset.vnTitle)]) return void (a[Number(nt.dataset.vnTitle)].noteTitle = nt.value);
    const nb = e.target.closest('[data-vn-body]');
    if (nb && a[Number(nb.dataset.vnBody)]) return void (a[Number(nb.dataset.vnBody)].noteBody = nb.value);
    const nl = e.target.closest('[data-vn-links]');
    if (nl && a[Number(nl.dataset.vnLinks)]) {
      a[Number(nl.dataset.vnLinks)].noteLinks = nl.value.split(',').map((s) => s.replace(/\[\[|\]\]/g, '').trim()).filter(Boolean).map((s) => `[[${s}]]`);
    }
  });
  list?.addEventListener('change', (e) => {
    const sel = e.target.closest('select');
    if (!sel) return;
    if (sel.dataset.vdSphere !== undefined) voice.actions[Number(sel.dataset.vdSphere)].sphere = sel.value;
    else if (sel.dataset.vdStatus !== undefined) voice.actions[Number(sel.dataset.vdStatus)].status = sel.value;
    else if (sel.dataset.vdPrio !== undefined) voice.actions[Number(sel.dataset.vdPrio)].priority = sel.value;
  });
  list?.addEventListener('click', (e) => {
    const del = e.target.closest('[data-ai-del]');
    if (!del) return;
    voice.actions.splice(Number(del.dataset.aiDel), 1);
    audioFx.playClick();
    if (!voice.actions.length && !voice.reply) openAiAssistant(true);
    else renderActionPreview();
  });
}

export function initVoice(ctx) {
  voice.ctx = ctx;
  voice.rec = createAudioRecorderController({
    maxMs: MAX_RECORD_MS,
    onStart: (stream) => {
      setVoiceView('recording', 'Голосовий запис');
      openModal('voiceModal');
      startBotEyeTracking();
      startVoiceVisualizer(stream);
      audioFx.playClick();
    },
    onTick: (t) => { if ($('voiceTimer')) $('voiceTimer').textContent = t; if ($('voiceMiniTimer')) $('voiceMiniTimer').textContent = t; },
    onStopData: (blob, ms, mime) => { stopVoiceVisualizer(); processAudioBlob(blob, ms, mime); },
    onError: (msg) => { stopVoiceVisualizer(); showVoiceError(msg); }
  });

  const mount = $('voiceBotMount');
  if (mount) {
    mount.innerHTML = BOT_STAGE_HTML;
    $('voiceBotBtn')?.addEventListener('click', () => { audioFx.playClick(); pokeBot(); });
    $('btnBotPinNote')?.addEventListener('click', () => {
      if (!voice.reply) return;
      const r = $('btnBotPinNote')?.getBoundingClientRect();
      createAiStickyNote({ badge: '🤖 ШІ-ПОРАДА', title: voice.transcript || 'Відповідь ШІ', body: voice.reply });
      if (r) spawnBotSparks(r.left + r.width / 2, r.top + r.height / 2, '#fbbf24', 12);
      audioFx.playSuccess();
      showToast('Закріплено стікером поверх дошки', 'success');
    });
    $('btnBotSpeak')?.addEventListener('click', () => speakAiText(voice.reply, $('btnBotSpeak')));
  }

  if ($('aiQuickPrompts')) $('aiQuickPrompts').innerHTML = renderQuickPromptsHtml();
  syncToolbarState();

  $('btnVoice')?.addEventListener('click', () => openAiAssistant(false));
  $('btnAiSend')?.addEventListener('click', () => submitTextCommand());
  $('btnAiMic')?.addEventListener('click', startVoiceRecording);
  $('aiCommandInput')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitTextCommand(); } });
  $('btnVoiceMemory')?.addEventListener('click', () => { voice.memoryOpen = !voice.memoryOpen; voice.historyOpen = false; audioFx.playClick(); renderSubpanels(); });
  $('btnVoiceHistory')?.addEventListener('click', () => { voice.historyOpen = !voice.historyOpen; voice.memoryOpen = false; audioFx.playClick(); renderSubpanels(); });
  $('btnVoiceTts')?.addEventListener('click', () => {
    const next = !isAutoTtsEnabled();
    setAutoTtsEnabled(next);
    if (!next) stopAiSpeech();
    audioFx.playClick();
    syncToolbarState();
    showToast(next ? 'Авто-озвучка відповідей увімкнена' : 'Авто-озвучка вимкнена', 'info');
  });

  $('btnVoiceStop')?.addEventListener('click', stopRecording);
  $('btnVoiceMiniStop')?.addEventListener('click', stopRecording);
  $('btnVoiceMiniMic')?.addEventListener('click', startVoiceRecording);
  $('btnToggleVoiceMin')?.addEventListener('click', () => { audioFx.playClick(); setVoiceMinimized(!voice.minimized); });
  $('btnVoiceCancel')?.addEventListener('click', cancelRecordingToCompose);
  $('btnCloseVoiceModal')?.addEventListener('click', closeVoiceModal);
  $('btnVoiceRetry')?.addEventListener('click', () => openAiAssistant(false));
  $('btnVoiceRetryErr')?.addEventListener('click', () => openAiAssistant(true));
  $('btnVoiceRetrySame')?.addEventListener('click', () => { if (voice.lastPayload) sendAiCommand(voice.lastPayload); });
  $('btnVoiceSave')?.addEventListener('click', confirmAndApplyActions);
  $('btnVoiceOpenSettings')?.addEventListener('click', () => { closeVoiceModal(); openSettingsModal(ctx); });

  bindPanelAndInputEvents();

  document.addEventListener('paste', (e) => {
    if (!isModalOpen() || voice.minimized) return;
    const files = [...(e.clipboardData?.items || [])].filter((it) => it.type?.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
    if (files.length) { e.preventDefault(); addImagesFromFiles(files); }
  });
  document.addEventListener('focusin', (e) => {
    if (!isModalOpen() || voice.minimized || voice.mode !== 'compose') return;
    if (e.target?.matches?.('input, textarea') && !e.target.closest('#voiceModal')) setVoiceMinimized(true);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyJ') {
      e.preventDefault();
      if (!isModalOpen()) openAiAssistant(false);
      else if (voice.minimized) setVoiceMinimized(false);
      else closeVoiceModal();
    } else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyV') {
      e.preventDefault();
      if (voice.mode === 'recording') stopRecording();
      else startVoiceRecording();
    }
  });
  window.addEventListener('ai-memories-updated', renderSubpanels);
}
