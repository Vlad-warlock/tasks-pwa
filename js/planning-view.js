import { getTodayLocal } from './utils.js';
import { apiPost, hasValidConfig, enqueueOfflineOrSend } from './api.js';
import {
  normalizePlanItem,
  extractPlanContent,
  setPlanStepDone,
  appendImagesToBody,
  removeImageFromBody,
  mergeAiAnalysisIntoNote
} from './planning-store.js';
import { createPlanVoiceDictation, handlePlanReviewAction } from './planning-tools.js';
import {
  uploadPlanImageFile,
  hydratePlanImages,
  openPlanLightbox,
  closePlanLightbox,
  isPlanLightboxOpen,
  renderPlanningView
} from './planning-media.js';

export { renderPlanningView };

const PROMOTE_COLS = ['Sort', 'Short', 'Mid', 'Long', 'Фокус'];

export function createPlanningController(ctx) {
  const { state, render, saveCache, savePlanningCache, syncCallbacks, showToast, ensureConfigured, audioFx, nextTempRow, onPlanProcessed, onSendToKovcheg } = ctx;
  const voiceDictation = createPlanVoiceDictation(ctx);
  let deleteTimer = null;
  let pendingPhotoTargetId = '';

  const ui = () => state.planningUi;
  const findItem = (id) => (state.planning?.items || []).find((it) => it.id === id);

  function upsertItem(nextItem, replaceId = null) {
    const clean = normalizePlanItem(nextItem);
    const list = state.planning.items || [];
    const idx = list.findIndex((it) => it.id === (replaceId || clean.id));
    if (idx !== -1) list[idx] = clean;
    else list.unshift(clean);
    state.planning.items = list;
    savePlanningCache();
  }

  function afterRender() {
    const view = document.querySelector('.planning-view');
    if (view) hydratePlanImages(view, state.config);
  }

  async function loadFromServer(force = false) {
    if (!hasValidConfig(state.config) || !navigator.onLine) return;
    if (ui().loading) return;
    const stale = !state.planning.lastLoadedAt || (Date.now() - state.planning.lastLoadedAt > 60000);
    if (!force && !stale && state.planning.items.length > 0) return;

    ui().loading = true;
    render();
    try {
      const res = await apiPost(state.config, { action: 'listPlanning' });
      const remoteItems = Array.isArray(res.items) ? res.items.map(normalizePlanItem) : [];
      const localOnly = (state.planning.items || []).filter((it) => it.localOnly);
      state.planning.items = [...localOnly, ...remoteItems];
      if (res.folder) state.planning.folder = res.folder;
      state.planning.lastLoadedAt = Date.now();
      savePlanningCache();
      if (force) showToast(`Планування оновлено (${remoteItems.length})`, 'success');
    } catch (err) {
      if (force) showToast(err?.message || 'Не вдалося завантажити Планування', 'error');
    } finally {
      ui().loading = false;
      render();
    }
  }

  async function persistItem(item, replaceId = null) {
    if (!hasValidConfig(state.config) || !navigator.onLine) {
      const local = normalizePlanItem({ ...item, localOnly: true });
      upsertItem(local, replaceId);
      return local;
    }
    const res = await apiPost(state.config, { action: 'savePlanningNote', note: item });
    const saved = normalizePlanItem(res.item || item);
    upsertItem(saved, replaceId || item.id);
    if (ui().openId === (replaceId || item.id)) ui().openId = saved.id;
    return saved;
  }

  async function handleFilesUpload(files, targetItemId = '') {
    const list = [...(files || [])].filter((f) => f && String(f.type || '').startsWith('image/')).slice(0, 4);
    if (!list.length) return;

    if (targetItemId) {
      const item = findItem(targetItemId);
      if (!item) return;
      ui().uploadingId = targetItemId;
      render();
      try {
        const embeds = [];
        for (const file of list) {
          const uploaded = await uploadPlanImageFile(file, state.config);
          embeds.push(uploaded.embed);
        }
        const next = normalizePlanItem({ ...item, body: appendImagesToBody(item.body, embeds) });
        await persistItem(next, item.id);
        audioFx.playSuccess();
        showToast(embeds.length > 1 ? `Додано фото (${embeds.length})` : 'Зображення додано', 'success');
      } catch (err) {
        showToast(err?.message || 'Не вдалося завантажити зображення', 'error');
      } finally {
        ui().uploadingId = '';
        render();
      }
      return;
    }

    ui().composerOpen = true;
    ui().draftUploading = true;
    render();
    try {
      const cur = Array.isArray(ui().draftImages) ? [...ui().draftImages] : [];
      for (const file of list) {
        const uploaded = await uploadPlanImageFile(file, state.config);
        cur.push(uploaded);
      }
      ui().draftImages = cur.slice(0, 6);
      audioFx.playClick();
    } catch (err) {
      showToast(err?.message || 'Не вдалося додати зображення', 'error');
    } finally {
      ui().draftUploading = false;
      render();
    }
  }

  async function saveDraft(withAi = false) {
    const inp = document.getElementById('planDraftInput');
    const rawText = (inp ? inp.value : ui().draftText || '').trim();
    const draftImgs = Array.isArray(ui().draftImages) ? ui().draftImages : [];
    if (!rawText && !draftImgs.length) {
      inp?.focus();
      return showToast('Напишіть думку або додайте зображення', 'error');
    }

    const firstLine = rawText.split('\n')[0].replace(/^[-*#\s]+/, '').trim();
    const today = getTodayLocal().date;
    const bodyWithImgs = appendImagesToBody(rawText, draftImgs.map((im) => im.embed));
    let draft = normalizePlanItem({
      title: firstLine.slice(0, 68) || 'Нотатка із зображенням',
      body: bodyWithImgs,
      stage: 'idea',
      sphere: ui().draftSphere || '',
      date: today,
      created: `${today} ${new Date().toTimeString().slice(0, 5)}`,
      source: 'tasks-pwa-plan'
    });

    ui().composing = true;
    ui().draftText = rawText;
    render();
    try {
      if (withAi) {
        if (!ensureConfigured()) return;
        const firstImg = draftImgs[0];
        const aiPayload = { action: 'aiAnalyzePlanning', title: draft.title, text: rawText || 'Проаналізуй прикріплене зображення' };
        if (firstImg?.data) aiPayload.image = { data: firstImg.data, mimeType: firstImg.mimeType };
        const aiRes = await apiPost(state.config, aiPayload);
        draft = mergeAiAnalysisIntoNote(draft, aiRes.analysis);
      }
      await persistItem(draft);
      ui().draftText = '';
      ui().draftImages = [];
      ui().composerOpen = false;
      audioFx.playSuccess();
      showToast(withAi ? 'Думку записано і розібрано ШІ' : 'Думку збережено в Планування', 'success');
    } catch (err) {
      showToast(err?.message || 'Не вдалося зберегти думку', 'error');
    } finally {
      ui().composing = false;
      render();
    }
  }

  async function analyzeExisting(id) {
    const item = findItem(id);
    if (!item || !ensureConfigured()) return;
    ui().busyId = id;
    render();
    try {
      const { images } = extractPlanContent(item.body);
      const aiPayload = { action: 'aiAnalyzePlanning', title: item.title, text: item.body || item.title };
      const firstObs = images.find((im) => im.kind === 'obsidian' && im.path);
      if (firstObs) aiPayload.imagePath = firstObs.path;
      const res = await apiPost(state.config, aiPayload);
      const merged = mergeAiAnalysisIntoNote(item, res.analysis);
      await persistItem(merged, item.id);
      audioFx.playSuccess();
      showToast(`ШІ розібрав: додано ${res.analysis?.steps?.length || 0} кроків`, 'success');
    } catch (err) {
      showToast(err?.message || 'Помилка ШІ-розбору', 'error');
    } finally {
      ui().busyId = '';
      render();
    }
  }

  async function promoteStepToBoard(id, lineIndex, col) {
    if (!ensureConfigured()) return;
    const item = findItem(id);
    if (!item) return;
    const { steps } = extractPlanContent(item.body);
    const step = steps.find((s) => s.lineIndex === lineIndex);
    if (!step) return;

    const status = PROMOTE_COLS.includes(col) ? col : (ui().promoteCol || 'Sort');
    const sphere = item.sphere || 'Життя';
    const tagsStr = item.tags.map((t) => `#${t}`).join(' ');
    const notes = [`Із планування: ${item.title}`, tagsStr].filter(Boolean).join('\n').trim();

    state.tasks.push({ row: nextTempRow(), done: false, sphere, task: step.text, status, priority: step.suggestedPriority || 'Середній', deadline: '', time: '', notes, inCalendar: false });
    saveCache();
    enqueueOfflineOrSend(state, {
      action: 'create',
      fields: { sphere, task: step.text, status, priority: step.suggestedPriority || 'Середній', deadline: '', time: '', notes, addToCalendar: false },
      successText: `Крок додано у ${status}`
    }, syncCallbacks);

    const updated = normalizePlanItem({ ...item, body: setPlanStepDone(item.body, lineIndex, true) });
    upsertItem(updated, item.id);
    if (onPlanProcessed) onPlanProcessed(item);
    audioFx.playSuccess();
    render();
    persistItem(updated, item.id).catch(() => {});
  }

  async function promoteCardToBoard(id, col) {
    if (!ensureConfigured()) return;
    const item = findItem(id);
    if (!item) return;
    const status = PROMOTE_COLS.includes(col) ? col : (ui().promoteCol || 'Sort');
    const sphere = item.sphere || 'Життя';
    const tagsStr = item.tags.map((t) => `#${t}`).join(' ');
    const notes = [item.body, tagsStr].filter(Boolean).join('\n\n').trim();

    state.tasks.push({ row: nextTempRow(), done: false, sphere, task: item.title, status, priority: 'Середній', deadline: '', time: '', notes, inCalendar: false });
    saveCache();
    enqueueOfflineOrSend(state, {
      action: 'create',
      fields: { sphere, task: item.title, status, priority: 'Середній', deadline: '', time: '', notes, addToCalendar: false },
      successText: `Перенесено на Дошку (${status})`
    }, syncCallbacks);

    const updated = normalizePlanItem({ ...item, stage: 'archived' });
    upsertItem(updated, item.id);
    ui().openId = '';
    if (onPlanProcessed) onPlanProcessed(item);
    audioFx.playSuccess();
    render();
    persistItem(updated, item.id).catch(() => {});
  }

  async function deleteItem(id) {
    const item = findItem(id);
    if (!item) return;
    if (ui().deleteConfirmId !== id) {
      ui().deleteConfirmId = id;
      if (deleteTimer) clearTimeout(deleteTimer);
      deleteTimer = setTimeout(() => { ui().deleteConfirmId = ''; render(); }, 3200);
      render();
      return;
    }
    ui().deleteConfirmId = '';
    if (ui().openId === id) ui().openId = '';
    if (ui().editingId === id) ui().editingId = '';
    state.planning.items = state.planning.items.filter((it) => it.id !== id);
    savePlanningCache();
    audioFx.playClick();
    render();
    if (!item.localOnly && item.path && hasValidConfig(state.config) && navigator.onLine) {
      try {
        await apiPost(state.config, { action: 'deletePlanningNote', path: item.path, sha: item.sha });
        showToast('Нотатку видалено з Obsidian', 'success');
      } catch (err) {
        showToast(err?.message || 'Не вдалося видалити файл у GitHub', 'error');
      }
    }
  }

  function openPhotoPicker(targetId = '') {
    pendingPhotoTargetId = targetId;
    const inp = document.getElementById('planPhotoInput');
    if (inp) { inp.value = ''; inp.click(); }
  }

  document.addEventListener('paste', (e) => {
    if (state.activeView !== 'planning') return;
    const items = e.clipboardData?.items;
    if (!items) return;
    const files = [];
    for (const it of items) {
      if (it.kind === 'file' && String(it.type || '').startsWith('image/')) {
        const f = it.getAsFile();
        if (f) files.push(f);
      }
    }
    if (!files.length) return;
    e.preventDefault();
    handleFilesUpload(files, ui().openId && !ui().editingId ? ui().openId : '');
  });

  function handleBoardSubmit(e) {
    if (e.target.id === 'planComposerForm') {
      e.preventDefault();
      saveDraft(false);
      return true;
    }
    const editForm = e.target.closest('.plan-edit-form');
    if (editForm) {
      e.preventDefault();
      const id = editForm.dataset.planEditId;
      const item = findItem(id);
      if (!item) return true;
      const fd = new FormData(editForm);
      const next = normalizePlanItem({
        ...item,
        title: String(fd.get('title') || '').trim() || item.title,
        stage: String(fd.get('stage') || item.stage),
        sphere: String(fd.get('sphere') || ''),
        tags: String(fd.get('tags') || '').split(/[\s,;]+/).filter(Boolean),
        links: String(fd.get('links') || '').split(/[\r\n,]+/).filter(Boolean),
        body: String(fd.get('body') || '').trim()
      });
      ui().busyId = id;
      render();
      persistItem(next, id)
        .then(() => { ui().editingId = ''; audioFx.playSuccess(); showToast('Збережено', 'success'); })
        .catch((err) => showToast(err?.message || 'Помилка збереження', 'error'))
        .finally(() => { ui().busyId = ''; render(); });
      return true;
    }
    return false;
  }

  function handleAction(act, actEl) {
    if (!act || !act.startsWith('plan-')) return false;
    if (handlePlanReviewAction(act, actEl, ctx, persistItem)) return true;
    const id = actEl.dataset.planId || '';
    if (act === 'plan-expand-composer') {
      ui().composerOpen = true;
      render();
      document.getElementById('planDraftInput')?.focus();
    } else if (act === 'plan-collapse-composer') {
      ui().composerOpen = false;
      render();
    } else if (act === 'plan-draft-photo') openPhotoPicker('');
    else if (act === 'plan-attach-photo') openPhotoPicker(id);
    else if (act === 'plan-draft-img-del') {
      const idx = Number(actEl.dataset.imgIdx);
      ui().draftImages = (ui().draftImages || []).filter((_, i) => i !== idx);
      render();
    } else if (act === 'plan-remove-image') {
      const item = findItem(id);
      const rawEmbed = actEl.dataset.rawEmbed || '';
      if (item && rawEmbed) {
        const next = normalizePlanItem({ ...item, body: removeImageFromBody(item.body, rawEmbed) });
        upsertItem(next, id);
        render();
        persistItem(next, id).catch(() => {});
      }
    } else if (act === 'plan-lightbox') {
      const src = actEl.getAttribute('src');
      if (src) openPlanLightbox(src, actEl.getAttribute('alt') || '');
    } else if (act === 'plan-open-detail') {
      ui().openId = id;
      ui().editingId = '';
      ui().deleteConfirmId = '';
      audioFx.playClick();
      render();
    } else if (act === 'plan-modal-noop') {
      return true;
    } else if (act === 'plan-detail-close' || act === 'plan-detail-backdrop') {
      ui().openId = '';
      ui().editingId = '';
      ui().deleteConfirmId = '';
      render();
    } else if (act === 'plan-voice-toggle') voiceDictation.toggle();
    else if (act === 'plan-refresh') loadFromServer(true);
    else if (act === 'plan-draft-sphere') { ui().draftSphere = actEl.dataset.sphere || ''; audioFx.playClick(); render(); }
    else if (act === 'plan-compose-ai') saveDraft(true);
    else if (act === 'plan-filter-stage') { ui().stage = actEl.dataset.stage || 'active'; audioFx.playClick(); render(); }
    else if (act === 'plan-ai-analyze') analyzeExisting(id);
    else if (act === 'plan-promote-step') promoteStepToBoard(id, Number(actEl.dataset.line), actEl.dataset.col);
    else if (act === 'plan-promote-card') promoteCardToBoard(id, actEl.dataset.col);
    else if (act === 'plan-to-kovcheg') { const it = findItem(id); if (it && onSendToKovcheg) onSendToKovcheg(it.title); }
    else if (act === 'plan-toggle-step') {
      const item = findItem(id);
      if (item) {
        const next = normalizePlanItem({ ...item, body: setPlanStepDone(item.body, Number(actEl.dataset.line)) });
        upsertItem(next, id);
        audioFx.playClick();
        render();
        persistItem(next, id).catch(() => {});
      }
    }
    else if (act === 'plan-edit-open') { ui().openId = id; ui().editingId = id; render(); }
    else if (act === 'plan-edit-cancel') { ui().editingId = ''; render(); }
    else if (act === 'plan-delete') deleteItem(id);
    return true;
  }

  function handleChange(e) {
    if (e.target.id === 'planPhotoInput') {
      const files = e.target.files;
      const tid = pendingPhotoTargetId;
      pendingPhotoTargetId = '';
      handleFilesUpload(files, tid);
      return true;
    }
    const el = e.target.closest('[data-action^="plan-"]');
    if (!el) return false;
    const act = el.dataset.action;
    if (act === 'plan-filter-sphere') { ui().sphere = el.value; render(); return true; }
    if (act === 'plan-promote-col') { ui().promoteCol = el.value; render(); return true; }
    if (act === 'plan-change-stage') {
      const id = el.dataset.planId;
      const item = findItem(id);
      if (item && item.stage !== el.value) {
        const next = normalizePlanItem({ ...item, stage: el.value });
        upsertItem(next, id);
        audioFx.playClick();
        render();
        persistItem(next, id).catch((err) => showToast(err?.message || 'Помилка оновлення стадії', 'error'));
      }
      return true;
    }
    return false;
  }

  function handleInput(e) {
    if (e.target.id === 'planDraftInput') { ui().draftText = e.target.value; return true; }
    if (e.target.dataset?.action === 'plan-search') {
      const pos = e.target.selectionStart;
      ui().query = e.target.value;
      render();
      const nextInp = document.querySelector('.plan-search-inp');
      if (nextInp) { nextInp.focus(); if (pos != null) nextInp.setSelectionRange(pos, pos); }
      return true;
    }
    return false;
  }

  function handleKeydown(e) {
    if (e.target.id === 'planDraftInput' && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      saveDraft(false);
      return true;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('plan-card')) {
      e.preventDefault();
      ui().openId = e.target.dataset.planId || '';
      ui().editingId = '';
      render();
      return true;
    }
    return false;
  }

  function handleEscape() {
    if (isPlanLightboxOpen()) { closePlanLightbox(); return true; }
    if (ui().openId) { ui().openId = ''; ui().editingId = ''; ui().deleteConfirmId = ''; render(); return true; }
    return false;
  }

  return { loadFromServer, afterRender, handleBoardSubmit, handleAction, handleChange, handleInput, handleKeydown, handleEscape };
}
