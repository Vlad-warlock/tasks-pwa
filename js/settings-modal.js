import {
  STORAGE_CONFIG,
  STORAGE_CACHE,
  STORAGE_QUEUE,
  saveJson,
  safeApiUrl,
  safeSheetUrl
} from './utils.js';
import { audioFx } from './fx.js';
import { apiPost, setLastServerSnapshot, savePendingQueue, enqueueOfflineOrSend } from './api.js';
import { setSyncIndicator, updateLastSyncText, showToast, openModal, closeModal } from './ui.js';
import { syncTelegramUi, initTelegramSettings } from './telegram-ui.js';
import { syncObsidianUi, initObsidianSettings } from './obsidian-ui.js';

const $ = (id) => document.getElementById(id);

export function setSettingsTab(tabKey = 'conn') {
  const valid = ['conn', 'integrations', 'appearance'].includes(tabKey) ? tabKey : 'conn';
  document.querySelectorAll('#settingsTabs [data-settings-tab]').forEach((btn) => {
    const active = btn.dataset.settingsTab === valid;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('#settingsForm [data-settings-panel]').forEach((panel) => {
    panel.hidden = panel.dataset.settingsPanel !== valid;
  });
}

export function resetLogoutConfirm(state) {
  if (state.logoutConfirmTimer) clearTimeout(state.logoutConfirmTimer);
  state.logoutConfirmTimer = null;
  const btn = $('btnLogoutDevice');
  if (btn) {
    btn.classList.remove('is-confirming');
    btn.textContent = 'Вийти і очистити пристрій';
  }
}

export function syncGeminiKeyBadge(state) {
  const el = $('geminiKeyStatus');
  if (!el) return;
  const ok = Boolean(state.hasGeminiKey);
  el.textContent = ok ? 'Підключено ✓' : 'Не налаштовано';
  el.classList.toggle('is-ok', ok);
}

export function openSettingsModal(ctx) {
  const { state } = ctx;
  $('fieldApiUrl').value = state.config.url || '';
  $('fieldPin').value = state.config.pin || '';
  $('fieldSheetUrl').value = state.config.sheetUrl || '';
  $('fieldGeminiKey').value = '';
  $('fieldSoundEnabled').checked = Boolean(state.prefs.soundEnabled);
  if ($('fieldBotSkin')) $('fieldBotSkin').value = state.prefs.botSkin || 'svg';
  if ($('fieldBotCompanion')) $('fieldBotCompanion').checked = state.prefs.botCompanion !== false;
  syncGeminiKeyBadge(state);
  syncTelegramUi(state);
  syncObsidianUi(state);
  resetLogoutConfirm(state);
  updateLastSyncText(state.lastSyncAt);
  setSettingsTab('conn');
  openModal('settingsModal');
}

export function initSettingsModal(ctx) {
  const { state, saveCache, render, ensureConfigured, refreshFromServer, syncCallbacks } = ctx;

  $('settingsTabs')?.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-settings-tab]');
    if (tabBtn) {
      audioFx.playClick();
      setSettingsTab(tabBtn.dataset.settingsTab);
    }
  });

  $('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const cleanUrl = safeApiUrl($('fieldApiUrl').value);
    const pin = $('fieldPin').value.trim();
    const manualSheet = safeSheetUrl($('fieldSheetUrl').value);
    if (!cleanUrl) { setSettingsTab('conn'); $('fieldApiUrl').focus(); return showToast('Вкажіть URL Google Apps Script (script.google.com)', 'error'); }
    if (!pin) { setSettingsTab('conn'); $('fieldPin').focus(); return showToast('Введіть секретний PIN', 'error'); }

    state.config = { url: cleanUrl, pin, sheetUrl: manualSheet || state.config.sheetUrl || '' };
    saveJson(STORAGE_CONFIG, state.config);

    const btn = $('btnSaveSettings');
    btn.disabled = true; btn.textContent = 'Перевірка...';
    const ok = await refreshFromServer(true);
    btn.disabled = false; btn.textContent = 'Зберегти і підключити';
    if (ok) {
      render(); closeModal('settingsModal', () => resetLogoutConfirm(state));
      audioFx.playSuccess(); showToast('Таблицю підключено', 'success');
    }
  });

  $('btnSyncAllCalendar').addEventListener('click', () => {
    if (!ensureConfigured()) return;
    const pendingCount = state.tasks.filter((t) => !t.done && !t.inCalendar && t.deadline).length;
    if (!pendingCount) return showToast('Немає активних задач із дедлайном без Календаря');
    state.tasks.forEach((t) => { if (!t.done && !t.inCalendar && t.deadline) t.inCalendar = true; });
    saveCache(); render(); closeModal('settingsModal', () => resetLogoutConfirm(state));
    enqueueOfflineOrSend(state, { action: 'syncCalendar', targetRow: null, fields: {}, successText: `Додано подій у Календар: ${pendingCount}` }, syncCallbacks);
  });

  $('btnLogoutDevice').addEventListener('click', () => {
    const btn = $('btnLogoutDevice');
    if (!btn.classList.contains('is-confirming')) {
      btn.classList.add('is-confirming');
      btn.textContent = 'Підтвердити очищення?';
      state.logoutConfirmTimer = setTimeout(() => resetLogoutConfirm(state), 3200);
      return;
    }
    localStorage.removeItem(STORAGE_CONFIG);
    localStorage.removeItem(STORAGE_CACHE);
    localStorage.removeItem(STORAGE_QUEUE);
    state.config = { url: '', pin: '', sheetUrl: '' };
    state.tasks = []; state.pendingQueue = []; state.lastSyncAt = null;
    setLastServerSnapshot(null); savePendingQueue([]); render();
    openSettingsModal(ctx);
    setSyncIndicator('', 'Не підключено');
    showToast('Дані та PIN видалено з цього пристрою', 'success');
  });

  $('btnTogglePin').addEventListener('click', (e) => {
    const input = $('fieldPin');
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    e.currentTarget.textContent = show ? 'Сховати' : 'Показати';
  });

  $('btnSaveGeminiKey')?.addEventListener('click', async () => {
    if (!ensureConfigured()) return;
    const key = $('fieldGeminiKey').value.trim();
    const btn = $('btnSaveGeminiKey');
    btn.disabled = true; btn.textContent = '...';
    try {
      const res = await apiPost(state.config, { action: 'setGeminiKey', geminiApiKey: key });
      state.hasGeminiKey = Boolean(res.hasGeminiKey);
      saveCache(); syncGeminiKeyBadge(state);
      $('fieldGeminiKey').value = '';
      audioFx.playSuccess();
      showToast(state.hasGeminiKey ? 'Gemini API ключ збережено' : 'Gemini API ключ видалено', 'success');
    } catch (err) {
      showToast(err?.message || 'Не вдалося зберегти Gemini ключ', 'error');
    } finally {
      btn.disabled = false; btn.textContent = 'Зберегти';
    }
  });

  initTelegramSettings(ctx);
  initObsidianSettings(ctx);
}
