import {
  STORAGE_CONFIG,
  STORAGE_PREFS,
  saveJson,
  safeApiUrl,
  safeSheetUrl
} from './utils.js';
import { audioFx } from './fx.js';
import { setSyncIndicator, updatePendingBadge, showToast } from './ui.js';
import { setBotSkin } from './voice-bot.js';
import { applyBotSettings } from './bot-roam.js';

const $ = (id) => document.getElementById(id);
const ALLOWED_SKINS = new Set(['svg', 'byte', 'cat', 'goose', 'ghost']);

export function updateOfflineIndicator(state) {
  const banner = $('offlineBanner');
  const textEl = $('offlineBannerText');
  const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
  const isBlocked = Boolean(state?.queueBlocked);
  const qLen = state?.pendingQueue?.length || 0;
  const showBanner = isOffline || (isBlocked && qLen > 0);

  if (banner) {
    banner.hidden = !showBanner;
    if (showBanner && textEl) {
      if (isOffline) {
        textEl.textContent = qLen > 0
          ? `Офлайн-режим · у черзі змін: ${qLen}`
          : 'Офлайн-режим · показано локальний кеш';
      } else {
        textEl.textContent = `Немає зв’язку із сервером · у черзі змін: ${qLen}`;
      }
    }
  }
  updatePendingBadge(qLen, isBlocked);
}

function sanitizeImportedPrefs(rawPrefs, currentPrefs) {
  const next = { ...currentPrefs };
  if (!rawPrefs || typeof rawPrefs !== 'object') return next;
  if (typeof rawPrefs.soundEnabled === 'boolean') next.soundEnabled = rawPrefs.soundEnabled;
  if (typeof rawPrefs.skySoundEnabled === 'boolean') next.skySoundEnabled = rawPrefs.skySoundEnabled;
  if (typeof rawPrefs.fx3d === 'boolean') next.fx3d = rawPrefs.fx3d;
  if (typeof rawPrefs.botCompanion === 'boolean') next.botCompanion = rawPrefs.botCompanion;
  if (typeof rawPrefs.hideFocusBanner === 'boolean') next.hideFocusBanner = rawPrefs.hideFocusBanner;
  if (typeof rawPrefs.botSkin === 'string' && ALLOWED_SKINS.has(rawPrefs.botSkin)) next.botSkin = rawPrefs.botSkin;
  if (typeof rawPrefs.sortBy === 'string') next.sortBy = rawPrefs.sortBy.slice(0, 32);
  return next;
}

function syncSettingsFields(state) {
  if ($('fieldApiUrl')) $('fieldApiUrl').value = state.config.url || '';
  if ($('fieldPin')) $('fieldPin').value = state.config.pin || '';
  if ($('fieldSheetUrl')) $('fieldSheetUrl').value = state.config.sheetUrl || '';
  if ($('fieldSoundEnabled')) $('fieldSoundEnabled').checked = state.prefs.soundEnabled !== false;
  if ($('fieldBotSkin')) $('fieldBotSkin').value = state.prefs.botSkin || 'svg';
  if ($('fieldBotCompanion')) $('fieldBotCompanion').checked = state.prefs.botCompanion !== false;
}

export function initPwaTools(ctx) {
  const { state, refreshFromServer, render } = ctx;

  window.addEventListener('offline', () => {
    setSyncIndicator('error', 'Офлайн: зміни в черзі');
    updateOfflineIndicator(state);
    showToast('З’єднання втрачено. Перехід в офлайн-режим', 'error');
  });
  window.addEventListener('online', () => updateOfflineIndicator(state));
  updateOfflineIndicator(state);

  let deferredPrompt = null;
  const installBtn = $('btnInstallPwa');
  const iosHint = $('pwaIosHint');
  const ua = typeof navigator !== 'undefined' ? (navigator.userAgent || '') : '';
  const isIos = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = () => Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true
  );

  const syncInstallUi = () => {
    if (!installBtn) return;
    if (isStandalone()) {
      installBtn.hidden = true;
      if (iosHint) iosHint.hidden = true;
      return;
    }
    installBtn.hidden = !(deferredPrompt || isIos);
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    syncInstallUi();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    syncInstallUi();
    showToast('Додаток встановлено', 'success');
  });
  window.matchMedia?.('(display-mode: standalone)')?.addEventListener?.('change', syncInstallUi);

  installBtn?.addEventListener('click', async () => {
    audioFx.playClick();
    if (deferredPrompt) {
      deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice.catch(() => null);
      deferredPrompt = null;
      syncInstallUi();
      if (choice?.outcome === 'accepted') showToast('Встановлення підтверджено', 'success');
      return;
    }
    if (isIos && iosHint) iosHint.hidden = !iosHint.hidden;
  });
  syncInstallUi();

  $('btnExportConfig')?.addEventListener('click', () => {
    const payload = {
      version: 1,
      exportedAt: new Date().toISOString(),
      config: {
        url: state.config.url || '',
        pin: state.config.pin || '',
        sheetUrl: state.config.sheetUrl || ''
      },
      prefs: state.prefs || {}
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), {
      href: url,
      download: 'tasks-pwa-config.json'
    });
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    audioFx.playSuccess();
    showToast('Конфігурацію експортовано в JSON', 'success');
  });

  const importInput = $('fieldImportConfigFile');
  $('btnImportConfig')?.addEventListener('click', () => {
    audioFx.playClick();
    importInput?.click();
  });
  importInput?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const cleanUrl = safeApiUrl(parsed?.config?.url);
      const pin = String(parsed?.config?.pin || '').trim();
      if (!cleanUrl || !pin) {
        return showToast('Некоректний файл конфігурації (потрібні URL і PIN)', 'error');
      }
      const cleanSheet = safeSheetUrl(parsed?.config?.sheetUrl || '');
      state.config = { url: cleanUrl, pin, sheetUrl: cleanSheet };
      saveJson(STORAGE_CONFIG, state.config);

      state.prefs = sanitizeImportedPrefs(parsed?.prefs, state.prefs);
      saveJson(STORAGE_PREFS, state.prefs);
      audioFx.setEnabled(state.prefs.soundEnabled !== false);
      setBotSkin(state.prefs.botSkin || 'svg');
      applyBotSettings(state.prefs);
      syncSettingsFields(state);

      audioFx.playSuccess();
      showToast('Налаштування імпортовано', 'success');
      await refreshFromServer(true);
      render();
    } catch (_) {
      showToast('Не вдалося прочитати JSON-файл конфігурації', 'error');
    }
  });
}
