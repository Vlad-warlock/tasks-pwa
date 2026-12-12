import { getTodayLocal, STORAGE_PREFS, saveJson } from './utils.js';
import { apiPost } from './api.js';
import { audioFx } from './fx.js';
import { openModal, closeModal, showToast } from './ui.js';
import { openSettingsModal } from './modals.js';
import { buildAiContextPayload, applyAiActions } from './ai-actions.js';
import { buildAiUndoToastOpts } from './ai-undo.js';
import { BOT_STAGE_HTML, setBotMood, setBotSkin, pokeBot, startBotEyeTracking, stopBotEyeTracking, startVoiceVisualizer, stopVoiceVisualizer } from './voice-bot.js';
import { applyBotSettings } from './bot-roam.js';
import {
  spawnBotSparks, createAiStickyNote, pinTodayChecklistSticky, isAutoTtsEnabled, setAutoTtsEnabled,
  speakAiText, stopAiSpeech, collectCompressedImages, loadAiHistory, saveAiHistory,
  renderAttachBarHtml, renderMemorySubpanelHtml, renderHistorySubpanelHtml, blobToBase64, createAudioRecorderController
} from './ai-companion.js';
import {
  loadChatMessages, saveChatMessages, isWideDrawer, setWideDrawer, renderChatStreamHtml, renderQuickBarHtml,
  createLiveSpeechController, transcribeAudioToDraft, fetchAiCommandReply, bindChatStreamActions, bindSubpanelEvents, bindMobileInputUx
} from './ai-chat-ui.js';

const $ = (id) => document.getElementById(id);
const MAX_RECORD_MS = 60000;
const MAX_AUDIO_BYTES = 4.2 * 1024 * 1024;
const MAX_IMAGES = 4;
const SKIN_ORDER = ['svg', 'byte', 'cat', 'goose', 'ghost'];
const SKIN_LABELS = { svg: 'SVG-робот', byte: 'Байт', cat: 'Кіт', goose: 'Гусак', ghost: 'Привид' };

const voice = {
  ctx: null,
  minimized: false,
  wide: isWideDrawer(),
  isRecording: false,
  isProcessing: false,
  rec: null,
  liveSpeech: null,
  liveTranscript: '',
  sendImmediately: false,
  messages: loadChatMessages(),
  pendingImages: [],
  history: loadAiHistory(),
  memoryOpen: false,
  historyOpen: false
};

const isModalOpen = () => Boolean($('voiceModal') && !$('voiceModal').hidden);

function syncMiniControls() {
  if ($('voiceMiniRec')) $('voiceMiniRec').hidden = !voice.isRecording;
  if ($('btnVoiceMiniMic')) $('btnVoiceMiniMic').hidden = voice.isRecording || voice.isProcessing;
  if ($('voiceMiniBusy')) $('voiceMiniBusy').hidden = !voice.isProcessing;
  if ($('voiceRecBar')) $('voiceRecBar').hidden = !voice.isRecording;
  if ($('aiComposeInputs')) $('aiComposeInputs').hidden = voice.isRecording;
  if ($('aiQuickBar')) $('aiQuickBar').hidden = voice.isRecording;
  if ($('voiceLivePreview')) $('voiceLivePreview').hidden = !voice.isRecording;
}

function setVoiceMinimized(next) {
  voice.minimized = Boolean(next);
  $('voiceModal')?.classList.toggle('is-minimized', voice.minimized);
  const btn = $('btnToggleVoiceMin');
  if (btn) {
    btn.title = voice.minimized ? 'Розгорнути панель асистента' : 'Згорнути, щоб бачити дошку';
    btn.setAttribute('aria-label', voice.minimized ? 'Розгорнути' : 'Згорнути');
  }
  $('voiceMinIconPath')?.setAttribute('d', voice.minimized ? 'M5 12.5l5-5 5 5' : 'M4.5 11.5h11');
  if (voice.minimized) stopBotEyeTracking();
  else if (isModalOpen()) startBotEyeTracking();
  syncMiniControls();
}

function syncToolbarState() {
  const memCount = Array.isArray(voice.ctx?.state?.aiMemories) ? voice.ctx.state.aiMemories.length : 0;
  const memBadge = $('voiceMemBadge');
  if (memBadge) { memBadge.textContent = String(memCount); memBadge.hidden = memCount === 0; }
  $('btnVoiceMemory')?.classList.toggle('is-active', voice.memoryOpen);
  $('btnVoiceHistory')?.classList.toggle('is-active', voice.historyOpen);
  $('btnVoiceWide')?.classList.toggle('is-active', voice.wide);
  $('voiceModal')?.classList.toggle('is-wide', voice.wide);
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

function renderChatStream() {
  const host = $('aiChatStream');
  if (!host) return;
  host.innerHTML = renderChatStreamHtml(voice.messages, voice.ctx.state, { isProcessing: voice.isProcessing });
  host.scrollTop = host.scrollHeight;
  syncMiniControls();
}

function renderAttachBar() {
  const bar = $('aiAttachBar');
  if (!bar) return;
  bar.hidden = voice.pendingImages.length === 0;
  bar.innerHTML = voice.pendingImages.length ? renderAttachBarHtml(voice.pendingImages) : '';
}

async function addImagesFromFiles(files) {
  if (await collectCompressedImages(files, voice.pendingImages, MAX_IMAGES, showToast)) {
    audioFx.playClick();
    renderAttachBar();
  }
}

function pushMessage(msg) {
  voice.messages.push(msg);
  if (voice.messages.length > 30) voice.messages = voice.messages.slice(-30);
  saveChatMessages(voice.messages);
  renderChatStream();
}

async function sendAiCommand(payloadData, skipUserAppend = false) {
  const { text = '', audioBase64 = '', mimeType = '', images = [] } = payloadData;
  if (voice.isProcessing) return;
  voice.memoryOpen = false;
  voice.historyOpen = false;
  renderSubpanels();
  stopAiSpeech();
  if (!skipUserAppend) {
    pushMessage({ role: 'user', text: text || (audioBase64 ? '' : 'Аналіз скріншоту'), hasAudio: Boolean(audioBase64), imageCount: images.length });
    if ($('aiCommandInput')) { $('aiCommandInput').value = ''; $('aiCommandInput').style.height = ''; }
    voice.pendingImages = [];
    renderAttachBar();
  }
  voice.isProcessing = true;
  setBotMood('processing', 'Аналізую дошку й готую відповідь...');
  renderChatStream();
  try {
    const { transcript, reply, actions, nextHistory } = await fetchAiCommandReply({
      apiPost, buildAiContextPayload, getTodayLocal, state: voice.ctx.state,
      payloadData, messages: voice.messages, history: voice.history
    });
    voice.history = nextHistory;
    saveAiHistory(voice.history);
    voice.isProcessing = false;
    const sticker = actions.length ? { icon: '⚡', title: `ПЛАН · ${actions.length}`, accent: 'green' } : { icon: '💬', title: 'ВІДПОВІДЬ', accent: 'cyan' };
    setBotMood('review', actions.length ? 'План змін готовий! Підтвердь у стрічці' : 'Відповідь готова!', sticker);
    pushMessage({ role: 'assistant', text: reply, transcript, actions, applied: false });
    audioFx.playSuccess();
    if (isAutoTtsEnabled() && reply) {
      const idx = voice.messages.length - 1;
      setTimeout(() => speakAiText(reply, document.querySelector(`[data-speak-msg="${idx}"]`)), 80);
    }
  } catch (err) {
    voice.isProcessing = false;
    const msg = err?.message || 'Не вдалося обробити команду';
    setBotMood('error', 'Щось пішло не так... Можеш повторити запит');
    pushMessage({ role: 'assistant', text: msg, isError: true, needsKey: msg.includes('Gemini API ключ'), retryPayload: { text, audioBase64, mimeType, images } });
    audioFx.playAlert();
  }
}

async function processAudioBlob(blob, durationMs, activeMime) {
  if (durationMs < 400 || !blob || blob.size === 0) {
    setBotMood('error', 'Запис занадто короткий');
    return showToast('Запис занадто короткий. Спробуйте сказати довше.', 'error');
  }
  if (blob.size > MAX_AUDIO_BYTES) {
    setBotMood('error', 'Запис завеликий');
    return showToast('Запис завеликий (максимум 1 хвилина).', 'error');
  }
  const inp = $('aiCommandInput');
  const existing = String(inp?.value || '').trim();
  const live = voice.liveTranscript.trim();
  if (!voice.sendImmediately && live) {
    if (inp) { inp.value = existing ? `${existing} ${live}` : live; inp.focus(); }
    return setBotMood('compose', 'Текст у чернетці — перевір і натисни Надіслати');
  }
  if (!voice.sendImmediately) {
    voice.isProcessing = true;
    setBotMood('processing', 'Розшифровую голос у чернетку...');
    renderChatStream();
    try {
      const nextText = await transcribeAudioToDraft({ apiPost, config: voice.ctx.state.config, blob, activeMime, existingText: existing });
      voice.isProcessing = false;
      if (inp && nextText) { inp.value = nextText; inp.focus(); }
      setBotMood('compose', nextText ? 'Текст у чернетці — перевір і натисни Надіслати' : 'Мову не розпізнано');
    } catch (err) {
      voice.isProcessing = false;
      setBotMood('error', err?.message || 'Помилка розшифровки');
      showToast(err?.message || 'Помилка розшифровки', 'error');
    }
    return renderChatStream();
  }
  const audioBase64 = await blobToBase64(blob);
  await sendAiCommand({ text: existing, audioBase64, mimeType: blob.type || activeMime || 'audio/mp4', images: [...voice.pendingImages] });
}

export function openAiAssistant() {
  const { state, ensureConfigured } = voice.ctx;
  if (!ensureConfigured()) return;
  if (!state.hasGeminiKey) {
    openModal('voiceModal');
    setVoiceMinimized(false);
    setBotMood('error', 'Додай безкоштовний Gemini API ключ у Налаштуваннях');
    if (!voice.messages.some((m) => m.needsKey)) {
      pushMessage({ role: 'assistant', text: 'Додайте безкоштовний Gemini API ключ у Налаштуваннях, щоб користуватись ШІ-асистентом.', isError: true, needsKey: true });
    }
    return;
  }

  if (isModalOpen() && voice.minimized) {
    setVoiceMinimized(false);
    audioFx.playClick();
    if (window.innerWidth > 720) setTimeout(() => $('aiCommandInput')?.focus(), 60);
    return;
  }

  voice.memoryOpen = false;
  voice.historyOpen = false;
  renderAttachBar();
  renderSubpanels();
  renderChatStream();
  setVoiceMinimized(false);
  if (!voice.isRecording && !voice.isProcessing) setBotMood('compose');
  openModal('voiceModal');
  startBotEyeTracking();
  audioFx.playClick();
  if (window.innerWidth > 720) setTimeout(() => $('aiCommandInput')?.focus(), 60);
}

export async function startVoiceRecording() {
  const { state, ensureConfigured } = voice.ctx;
  if (!ensureConfigured()) return;
  if (!state.hasGeminiKey) return openAiAssistant();
  stopAiSpeech();
  await voice.rec?.start();
}

function stopRecording() {
  audioFx.playClick();
  voice.rec?.stop();
}

function cancelRecording() {
  voice.isRecording = false;
  voice.liveSpeech?.stop();
  voice.rec?.cancel();
  stopVoiceVisualizer();
  setBotMood('compose');
  syncMiniControls();
  audioFx.playClick();
}

export function closeVoiceModal() {
  voice.isRecording = false;
  voice.liveSpeech?.stop();
  voice.rec?.cancel();
  stopVoiceVisualizer();
  stopAiSpeech();
  stopBotEyeTracking();
  setVoiceMinimized(false);
  closeModal('voiceModal');
}

function submitTextCommand(overrideText = null) {
  const inp = $('aiCommandInput');
  const text = String(overrideText !== null ? overrideText : (inp?.value || '')).trim();
  if (!text && !voice.pendingImages.length) {
    inp?.focus();
    return showToast('Введіть команду, вставте скрін або запишіть голос', 'error');
  }
  audioFx.playClick();
  sendAiCommand({ text, images: [...voice.pendingImages] });
}

function startNewChat() {
  audioFx.playClick();
  voice.messages = [];
  saveChatMessages([]);
  voice.memoryOpen = false;
  voice.historyOpen = false;
  renderSubpanels();
  renderChatStream();
  setBotMood('compose', 'Новий чат! Починаємо з чистого аркуша');
  if (window.innerWidth > 720) $('aiCommandInput')?.focus();
}

function cycleBotSkin() {
  const { prefs } = voice.ctx.state;
  const next = SKIN_ORDER[(SKIN_ORDER.indexOf(prefs.botSkin || 'svg') + 1) % SKIN_ORDER.length];
  prefs.botSkin = next;
  saveJson(STORAGE_PREFS, prefs);
  setBotSkin(next);
  applyBotSettings(prefs);
  audioFx.playClick();
  showToast(`Скін бота: ${SKIN_LABELS[next]}`, 'info');
}

async function handleMemoryAction(action, payload) {
  try {
    const res = await apiPost(voice.ctx.state.config, { action, ...payload });
    voice.ctx.state.aiMemories = Array.isArray(res.aiMemories) ? res.aiMemories : [];
    voice.ctx.saveCache();
    renderSubpanels();
    audioFx[action === 'saveAiMemory' ? 'playSuccess' : 'playClick']();
    if (action === 'saveAiMemory') showToast('Правило збережено в памʼять ШІ', 'success');
  } catch (err) { showToast(err?.message || 'Помилка оновлення памʼяті', 'error'); }
}

function handleQuickTrigger(el) {
  if (!el) return false;
  if (el.dataset.qp) { submitTextCommand(el.dataset.qp); return true; }
  if (el.dataset.qbAction === 'sticky') {
    pinTodayChecklistSticky(voice.ctx.state);
    audioFx.playSuccess();
    showToast('Нагадування закріплено стікером', 'success');
    return true;
  }
  if (el.dataset.qbPrefill) {
    const inp = $('aiCommandInput');
    if (inp) { inp.value = el.dataset.qbPrefill; inp.focus(); }
    audioFx.playClick();
    return true;
  }
  return false;
}

function bindChatStreamEvents() {
  bindChatStreamActions($('aiChatStream'), {
    getMessages: () => voice.messages,
    onQuickTrigger: handleQuickTrigger,
    onOpenSettings: () => { closeVoiceModal(); openSettingsModal(voice.ctx); },
    onPin: (idx, btn) => {
      const msg = voice.messages[idx];
      if (!msg?.text) return;
      const r = btn.getBoundingClientRect();
      createAiStickyNote({ badge: '🤖 ШІ-ПОРАДА', title: msg.transcript || 'Відповідь ШІ', body: msg.text });
      spawnBotSparks(r.left + r.width / 2, r.top + r.height / 2, '#fbbf24', 12);
      audioFx.playSuccess();
      showToast('Закріплено стікером поверх дошки', 'success');
    },
    onSpeak: (idx, btn) => speakAiText(voice.messages[idx]?.text || '', btn),
    onRetry: (idx) => {
      const rp = voice.messages[idx]?.retryPayload;
      if (!rp || voice.isProcessing) return;
      voice.messages.splice(idx, 1);
      saveChatMessages(voice.messages);
      sendAiCommand(rp, true);
    },
    onApply: (idx) => {
      const msg = voice.messages[idx];
      if (!msg?.actions?.length || msg.applied) return;
      const res = applyAiActions(msg.actions, voice.ctx);
      msg.applied = true;
      saveChatMessages(voice.messages);
      renderChatStream();
      audioFx.playSuccess();
      const undoOpts = buildAiUndoToastOpts(res, msg, voice.ctx, () => { saveChatMessages(voice.messages); renderChatStream(); });
      showToast(res.appliedCount > 0 ? `Застосовано змін: ${res.appliedCount}` : 'Ціль не знайдено', res.appliedCount > 0 ? 'success' : 'error', undoOpts);
    },
    onDraftChange: () => { audioFx.playClick(); renderChatStream(); }
  });
}

export function initVoice(ctx) {
  voice.ctx = ctx;
  voice.liveSpeech = createLiveSpeechController({
    onUpdate: (txt) => {
      voice.liveTranscript = txt;
      const pv = $('voiceLivePreview');
      if (pv) pv.textContent = txt || 'Слухаю...';
    }
  });
  voice.rec = createAudioRecorderController({
    maxMs: MAX_RECORD_MS,
    onStart: (stream) => {
      voice.isRecording = true;
      voice.liveTranscript = '';
      voice.sendImmediately = false;
      const pv = $('voiceLivePreview');
      const liveOn = voice.liveSpeech.start();
      if (pv) pv.textContent = liveOn ? 'Слухаю... говоріть' : 'Запис аудіо (після «У чернетку» розшифрується в текст)';
      setBotMood('recording');
      openModal('voiceModal');
      setVoiceMinimized(false);
      startBotEyeTracking();
      startVoiceVisualizer(stream);
      syncMiniControls();
      audioFx.playClick();
    },
    onTick: (t) => { if ($('voiceTimer')) $('voiceTimer').textContent = t; if ($('voiceMiniTimer')) $('voiceMiniTimer').textContent = t; },
    onStopData: (blob, ms, mime) => {
      const liveDone = voice.liveSpeech?.stop() || '';
      if (liveDone) voice.liveTranscript = liveDone;
      voice.isRecording = false;
      stopVoiceVisualizer();
      syncMiniControls();
      processAudioBlob(blob, ms, mime);
    },
    onError: (msg) => { voice.liveSpeech?.stop(); voice.isRecording = false; stopVoiceVisualizer(); syncMiniControls(); setBotMood('error', msg); showToast(msg, 'error'); }
  });

  const mount = $('voiceBotMount');
  if (mount) {
    mount.innerHTML = BOT_STAGE_HTML;
    $('voiceBotBtn')?.addEventListener('click', () => { audioFx.playClick(); pokeBot(); });
  }

  syncToolbarState();
  renderChatStream();
  const qBar = $('aiQuickBar');
  if (qBar) { qBar.innerHTML = renderQuickBarHtml(); qBar.addEventListener('click', (e) => handleQuickTrigger(e.target.closest('button'))); }

  const onClick = (id, fn) => $(id)?.addEventListener('click', fn);
  onClick('btnVoice', openAiAssistant);
  onClick('btnAiSend', () => submitTextCommand());
  onClick('btnAiMic', startVoiceRecording);
  onClick('btnAiAttach', () => $('aiImageInput')?.click());
  onClick('btnVoiceSkin', cycleBotSkin);
  onClick('btnVoiceNewChat', startNewChat);
  onClick('btnVoiceWide', () => { voice.wide = !voice.wide; setWideDrawer(voice.wide); audioFx.playClick(); syncToolbarState(); });
  onClick('btnVoiceMemory', () => { voice.memoryOpen = !voice.memoryOpen; voice.historyOpen = false; audioFx.playClick(); renderSubpanels(); });
  onClick('btnVoiceHistory', () => { voice.historyOpen = !voice.historyOpen; voice.memoryOpen = false; audioFx.playClick(); renderSubpanels(); });
  onClick('btnVoiceTts', () => {
    const next = !isAutoTtsEnabled();
    setAutoTtsEnabled(next); if (!next) stopAiSpeech();
    audioFx.playClick(); syncToolbarState();
    showToast(next ? 'Авто-озвучка відповідей увімкнена' : 'Авто-озвучка вимкнена', 'info');
  });
  onClick('btnVoiceStop', () => { voice.sendImmediately = false; stopRecording(); });
  onClick('btnVoiceQuickSend', () => { voice.sendImmediately = true; stopRecording(); });
  onClick('btnVoiceMiniStop', () => { voice.sendImmediately = false; stopRecording(); });
  onClick('btnVoiceMiniMic', startVoiceRecording);
  onClick('btnVoiceCancel', cancelRecording);
  onClick('btnToggleVoiceMin', () => { audioFx.playClick(); setVoiceMinimized(!voice.minimized); });
  onClick('btnCloseVoiceModal', closeVoiceModal);

  $('aiCommandInput')?.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submitTextCommand(); } });
  $('aiImageInput')?.addEventListener('change', (e) => { addImagesFromFiles(e.target.files); e.target.value = ''; });
  $('aiAttachBar')?.addEventListener('click', (e) => {
    const rm = e.target.closest('[data-img-rm]');
    if (!rm) return;
    voice.pendingImages.splice(Number(rm.dataset.imgRm), 1);
    audioFx.playClick();
    renderAttachBar();
  });

  bindSubpanelEvents({
    memPanel: $('aiMemoryPanel'),
    histPanel: $('aiHistoryPanel'),
    onSaveMem: (text) => handleMemoryAction('saveAiMemory', { text }),
    onDelMem: (id) => handleMemoryAction('deleteAiMemory', { id }),
    onClearHist: () => { voice.history = []; saveAiHistory([]); renderSubpanels(); audioFx.playClick(); },
    onUseHist: (idx) => {
      const item = voice.history[idx];
      if (!item?.query) return;
      voice.historyOpen = false;
      renderSubpanels();
      const inp = $('aiCommandInput');
      if (inp) { inp.value = item.query; inp.focus(); }
    }
  });

  bindChatStreamEvents();
  bindMobileInputUx($('aiCommandInput'), $('voiceModal'));

  document.addEventListener('paste', (e) => {
    if (!isModalOpen() || voice.minimized) return;
    const files = [...(e.clipboardData?.items || [])].filter((it) => it.type?.startsWith('image/')).map((it) => it.getAsFile()).filter(Boolean);
    if (files.length) { e.preventDefault(); addImagesFromFiles(files); }
  });
  document.addEventListener('focusin', (e) => {
    if (!isModalOpen() || voice.minimized || voice.isRecording || voice.isProcessing) return;
    if (e.target?.matches?.('input, textarea') && !e.target.closest('#voiceModal')) setVoiceMinimized(true);
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyJ') {
      e.preventDefault();
      if (!isModalOpen()) openAiAssistant();
      else if (voice.minimized) setVoiceMinimized(false);
      else closeVoiceModal();
    } else if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === 'KeyV') {
      e.preventDefault();
      if (voice.isRecording) stopRecording();
      else startVoiceRecording();
    }
  });
  window.addEventListener('ai-memories-updated', renderSubpanels);
  window.addEventListener('ai-open-assistant', openAiAssistant);
}
