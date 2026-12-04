import { apiPost, setLastServerSnapshot } from './api.js';
import { audioFx } from './fx.js';
import { showToast } from './ui.js';

const $ = (id) => document.getElementById(id);

export const DEFAULT_OBS_HUBS = [
  'CEX Copilot', 'TeacherDesk', 'NutriTrack UA', 'Сайд-проєкти',
  'Крипта', 'Школа', 'Навчання', 'Фінанси', 'Здоровʼя',
  'Життя', 'Думки', 'Ідеї', 'Плани', 'Люди', 'Книги та відео'
];

export function normalizeObsidianState(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const hubs = Array.isArray(src.hubs) && src.hubs.length ? src.hubs : DEFAULT_OBS_HUBS;
  return {
    hasToken: Boolean(src.hasToken),
    repo: src.repo || 'Vlad-warlock/obsidian-vault',
    folder: src.folder || 'Inbox',
    hubs,
    enabled: Boolean(src.enabled || (src.hasToken && (src.repo || 'Vlad-warlock/obsidian-vault')))
  };
}

export function syncObsidianUi(state) {
  const obs = normalizeObsidianState(state.obsidian);
  const badge = $('obsStatusBadge');
  if (badge) {
    badge.textContent = obs.enabled ? 'Підключено ✓' : 'Не налаштовано';
    badge.classList.toggle('is-ok', obs.enabled);
  }

  const tokenInp = $('fieldObsToken');
  if (tokenInp) {
    tokenInp.value = '';
    tokenInp.placeholder = obs.hasToken
      ? 'PAT збережено (новий — для заміни)'
      : 'github_pat_... (Fine-grained, Contents: Read/Write)';
  }

  const repoInp = $('fieldObsRepo');
  if (repoInp) repoInp.value = obs.repo;

  const folderInp = $('fieldObsFolder');
  if (folderInp) folderInp.value = obs.folder;

  const hubsInp = $('fieldObsHubs');
  if (hubsInp) hubsInp.value = obs.hubs.join(', ');

  const testBtn = $('btnTestObs');
  if (testBtn) testBtn.hidden = !obs.enabled;

  const migrateBtn = $('btnMigrateObs');
  if (migrateBtn) migrateBtn.hidden = !obs.enabled;
}

export function initObsidianSettings(ctx) {
  const { state, saveCache, ensureConfigured, render } = ctx;

  $('btnSaveObs')?.addEventListener('click', async () => {
    if (!ensureConfigured()) return;
    const ghToken = ($('fieldObsToken')?.value || '').trim();
    const repo = ($('fieldObsRepo')?.value || '').trim();
    const folder = ($('fieldObsFolder')?.value || '').trim();
    const hubs = ($('fieldObsHubs')?.value || '').trim();
    const btn = $('btnSaveObs');
    btn.disabled = true;
    btn.textContent = '...';
    try {
      const res = await apiPost(state.config, {
        action: 'saveObsidianConfig',
        ghToken,
        repo,
        folder,
        hubs
      });
      state.obsidian = normalizeObsidianState(res.obsidian);
      saveCache();
      syncObsidianUi(state);
      audioFx.playSuccess();
      showToast(state.obsidian.enabled ? 'Obsidian-міст збережено' : 'Налаштування і хаби збережено (потрібен токен)', 'success');
    } catch (err) {
      showToast(err?.message || 'Не вдалося зберегти налаштування Obsidian', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Зберегти';
    }
  });

  $('btnTestObs')?.addEventListener('click', async () => {
    if (!ensureConfigured()) return;
    const btn = $('btnTestObs');
    btn.disabled = true;
    btn.textContent = '...';
    try {
      const res = await apiPost(state.config, { action: 'testObsidian' });
      audioFx.playSuccess();
      showToast(`Тестову нотатку створено: ${res.path || 'Inbox/'}`, 'success');
    } catch (err) {
      showToast(err?.message || 'Не вдалося створити тестову нотатку', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Тест у Inbox';
    }
  });

  $('btnMigrateObs')?.addEventListener('click', async () => {
    if (!ensureConfigured()) return;
    const btn = $('btnMigrateObs');
    btn.disabled = true;
    btn.textContent = '...';
    try {
      const res = await apiPost(state.config, { action: 'migrateSheetsToObsidian' });
      if (Array.isArray(res.tasks)) {
        state.tasks = res.tasks;
        setLastServerSnapshot(res.tasks);
      }
      if (Array.isArray(res.archivedTasks)) {
        state.archivedTasks = res.archivedTasks;
      }
      saveCache();
      if (typeof render === 'function') render();
      audioFx.playSuccess();
      showToast(`Перенесено в Obsidian: ${res.migrated ?? 0} (пропущено дублікатів: ${res.skipped ?? 0})`, 'success');
    } catch (err) {
      showToast(err?.message || 'Не вдалося імпортувати задачі з Sheets', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Імпорт із Sheets';
    }
  });
}
