import { escapeHtml, safeUrl, renderRichText } from './utils.js';
import { apiPost, hasValidConfig } from './api.js';
import { compressImageFile } from './ai-companion.js';
import { PLAN_STAGES, extractPlanContent, filterPlanningItems, countPlanStages } from './planning-store.js';
import { renderPlanReviewPanel } from './planning-tools.js';

const SPHERE_OPTIONS = ['', 'Крипта', 'Навчання', 'Життя'];
const STAGE_LABELS = Object.fromEntries(PLAN_STAGES.map((s) => [s.id, s.label]));

export function renderPlanProse(prose) {
  return renderRichText(prose).replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
}

function getPreviewSnippet(prose) {
  const clean = String(prose || '').replace(/\*\*([^*\n]+)\*\*/g, '$1').trim();
  if (!clean) return '';
  const aiMatch = clean.match(/ШІ-суть:\s*([^\n]+)/i);
  return aiMatch ? aiMatch[1].trim() : clean.replace(/\n+/g, ' ');
}

export function renderStepRow(item, step) {
  const col = step.suggestedStatus || 'Sort';
  return `
    <div class="plan-step${step.done ? ' is-done' : ''}">
      <button type="button" class="plan-step-check${step.done ? ' is-checked' : ''}" data-action="plan-toggle-step" data-plan-id="${escapeHtml(item.id)}" data-line="${step.lineIndex}" aria-label="Позначити крок">${step.done ? '✓' : ''}</button>
      <span class="plan-step-text">${escapeHtml(step.text)}</span>
      ${step.done
        ? '<span class="plan-step-sent">Готово</span>'
        : `<button type="button" class="plan-step-promote" data-action="plan-promote-step" data-plan-id="${escapeHtml(item.id)}" data-line="${step.lineIndex}" data-col="${escapeHtml(col)}" title="Створити задачу у колонці ${escapeHtml(col)}">У ${escapeHtml(col)}</button>`}
    </div>`;
}

export function renderPlanCard(item, ui) {
  const isBusy = ui.busyId === item.id;
  const { prose, steps, images } = extractPlanContent(item.body);
  const doneSteps = steps.filter((s) => s.done).length;
  const pct = steps.length ? Math.round((doneSteps / steps.length) * 100) : 0;
  const snippet = getPreviewSnippet(prose);
  const stageLabel = STAGE_LABELS[item.stage] || 'Ідея';
  const cover = images[0] || null;
  const extraImgs = images.length > 1 ? `<span class="plan-cover-more">+${images.length - 1}</span>` : '';
  const spherePill = item.sphere ? `<span class="plan-sphere-pill" data-sphere="${escapeHtml(item.sphere)}">${escapeHtml(item.sphere)}</span>` : '';
  const visibleTags = item.tags.slice(0, 3).map((t) => `<span class="plan-tag">#${escapeHtml(t)}</span>`).join('');
  const moreTags = item.tags.length > 3 ? `<span class="plan-tag is-more">+${item.tags.length - 3}</span>` : '';

  return `
    <article class="plan-card is-stage-${escapeHtml(item.stage)}${isBusy ? ' is-busy' : ''}" data-action="plan-open-detail" data-plan-id="${escapeHtml(item.id)}" tabindex="0" role="button">
      ${cover ? `<div class="plan-card-cover">${renderPlanImgTag(cover, 'plan-cover-img')}${extraImgs}</div>` : ''}
      <div class="plan-card-inner">
        <div class="plan-card-head">
          <div class="plan-card-badges">
            <span class="plan-stage-pill is-${escapeHtml(item.stage)}"><span class="plan-stage-dot"></span>${escapeHtml(stageLabel)}</span>
            ${spherePill}
            ${item.localOnly ? '<span class="plan-local-badge">Локально</span>' : ''}
          </div>
          <span class="plan-date">${escapeHtml(item.date || '')}</span>
        </div>

        <h3 class="plan-card-title">${escapeHtml(item.title)}</h3>
        ${snippet ? `<p class="plan-card-snippet">${escapeHtml(snippet)}</p>` : ''}

        ${steps.length ? `
          <div class="plan-card-progress">
            <div class="plan-progress-bar"><span style="width:${pct}%"></span></div>
            <span class="plan-progress-txt">${doneSteps}/${steps.length}</span>
          </div>` : ''}

        ${(visibleTags || moreTags) ? `<div class="plan-meta-row is-compact">${visibleTags}${moreTags}</div>` : ''}
      </div>
    </article>`;
}
const imageCache = new Map();
const inflightImages = new Map();
let lightboxEl = null;

export function rememberPlanningImage(path, dataUrl) {
  if (path && dataUrl) imageCache.set(String(path), String(dataUrl));
}

export function getCachedPlanningImage(path) {
  return imageCache.get(String(path || '')) || '';
}

export async function uploadPlanImageFile(file, config) {
  const compressed = await compressImageFile(file);
  if (hasValidConfig(config) && navigator.onLine) {
    const res = await apiPost(config, {
      action: 'uploadPlanningImage',
      data: compressed.data,
      mimeType: compressed.mimeType,
      name: file?.name || ''
    });
    const img = res?.image;
    if (!img?.embed || !img?.relPath) throw new Error('Сервер не повернув шлях зображення');
    rememberPlanningImage(img.relPath, compressed.previewUrl);
    if (img.path) rememberPlanningImage(img.path, compressed.previewUrl);
    return {
      relPath: img.relPath,
      embed: img.embed,
      previewUrl: compressed.previewUrl,
      data: compressed.data,
      mimeType: compressed.mimeType
    };
  }
  const embed = `![зображення](${compressed.previewUrl})`;
  return {
    relPath: '',
    embed,
    previewUrl: compressed.previewUrl,
    data: compressed.data,
    mimeType: compressed.mimeType,
    localOnly: true
  };
}

export function renderPlanImgTag(img, className = 'plan-img-el', extraAttrs = '') {
  if (!img) return '';
  if (img.kind === 'url') {
    const clean = img.url.startsWith('data:image/') ? img.url : safeUrl(img.url);
    if (!clean) return '';
    return `<img class="${className}" src="${escapeHtml(clean)}" alt="${escapeHtml(img.alt || 'Зображення')}" loading="lazy"${extraAttrs}>`;
  }
  const cached = getCachedPlanningImage(img.path);
  const srcAttr = cached ? ` src="${escapeHtml(cached)}"` : '';
  return `<img class="${className}${cached ? '' : ' is-loading'}" data-plan-img-path="${escapeHtml(img.path)}"${srcAttr} alt="${escapeHtml(img.alt || 'Зображення')}" loading="lazy"${extraAttrs}>`;
}

export function hydratePlanImages(root, config) {
  if (!root || !hasValidConfig(config) || !navigator.onLine) return;
  const nodes = root.querySelectorAll('img[data-plan-img-path]');
  nodes.forEach((node) => {
    const path = node.dataset.planImgPath;
    if (!path) return;
    const cached = getCachedPlanningImage(path);
    if (cached) {
      if (node.getAttribute('src') !== cached) node.src = cached;
      node.classList.remove('is-loading', 'is-error');
      return;
    }
    let promise = inflightImages.get(path);
    if (!promise) {
      promise = apiPost(config, { action: 'getPlanningImage', path })
        .then((res) => {
          if (res?.dataUrl) {
            rememberPlanningImage(path, res.dataUrl);
            return res.dataUrl;
          }
          return '';
        })
        .catch(() => '')
        .finally(() => inflightImages.delete(path));
      inflightImages.set(path, promise);
    }
    promise.then((url) => {
      if (!node.isConnected) return;
      if (url) {
        node.src = url;
        node.classList.remove('is-loading', 'is-error');
      } else {
        node.classList.remove('is-loading');
        node.classList.add('is-error');
      }
    });
  });
}

export function openPlanLightbox(src, caption = '') {
  if (!src) return;
  if (!lightboxEl) {
    lightboxEl = document.createElement('div');
    lightboxEl.id = 'planLightbox';
    lightboxEl.className = 'plan-lightbox';
    lightboxEl.innerHTML = `
      <div class="plan-lightbox-inner">
        <button type="button" class="plan-lightbox-close" aria-label="Закрити">&times;</button>
        <img class="plan-lightbox-img" alt="">
        <div class="plan-lightbox-cap"></div>
      </div>`;
    lightboxEl.addEventListener('click', (e) => {
      if (e.target === lightboxEl || e.target.closest('.plan-lightbox-close')) closePlanLightbox();
    });
    document.body.appendChild(lightboxEl);
  }
  const img = lightboxEl.querySelector('.plan-lightbox-img');
  const cap = lightboxEl.querySelector('.plan-lightbox-cap');
  if (img) img.src = src;
  if (cap) {
    cap.textContent = caption || '';
    cap.hidden = !caption;
  }
  lightboxEl.hidden = false;
}

export function closePlanLightbox() {
  if (lightboxEl) lightboxEl.hidden = true;
}

export function isPlanLightboxOpen() {
  return Boolean(lightboxEl && !lightboxEl.hidden);
}

export function renderPlanDetailModal(item, ui) {
  if (!item) return '';
  const isEditing = ui.editingId === item.id;
  const isBusy = ui.busyId === item.id;
  const isUploading = ui.uploadingId === item.id;
  const isConfirmDel = ui.deleteConfirmId === item.id;
  const targetCol = ui.promoteCol || 'Sort';
  const { prose, steps, images } = extractPlanContent(item.body);
  const doneSteps = steps.filter((s) => s.done).length;

  const galleryHtml = images.length
    ? `<div class="plan-detail-gallery">
        ${images.map((im, idx) => `
          <div class="plan-gallery-thumb">
            ${renderPlanImgTag(im, 'plan-gallery-img', ` data-action="plan-lightbox" data-img-idx="${idx}"`)}
            <button type="button" class="plan-gallery-del" data-action="plan-remove-image" data-plan-id="${escapeHtml(item.id)}" data-raw-embed="${escapeHtml(im.raw)}" title="Прибрати фото">&times;</button>
          </div>`).join('')}
      </div>`
    : '';

  if (isEditing) {
    return `
      <div class="plan-modal-backdrop" data-action="plan-detail-backdrop">
        <div class="plan-modal-sheet is-editing" data-action="plan-modal-noop" role="dialog" aria-modal="true" aria-label="Редагування думки">
          <div class="plan-modal-head">
            <strong class="plan-modal-kicker">Редагування думки</strong>
            <button type="button" class="icon-btn" data-action="plan-detail-close" aria-label="Закрити">&times;</button>
          </div>
          <form class="plan-edit-form" data-plan-edit-id="${escapeHtml(item.id)}">
            <input type="text" name="title" class="plan-inp" value="${escapeHtml(item.title)}" placeholder="Назва думки або теми" maxlength="120" required>
            <div class="plan-edit-meta">
              <select name="stage" class="plan-select" aria-label="Стадія">
                ${PLAN_STAGES.map((s) => `<option value="${s.id}"${item.stage === s.id ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
              </select>
              <select name="sphere" class="plan-select" aria-label="Сфера">
                ${SPHERE_OPTIONS.map((sp) => `<option value="${escapeHtml(sp)}"${item.sphere === sp ? ' selected' : ''}>${sp || 'Без сфери'}</option>`).join('')}
              </select>
              <input type="text" name="tags" class="plan-inp" value="${escapeHtml(item.tags.join(', '))}" placeholder="Теги через кому">
              <input type="text" name="links" class="plan-inp" value="${escapeHtml(item.links.join(', '))}" placeholder="Хаби Obsidian (Ідеї, Крипта)">
            </div>
            <textarea name="body" class="plan-textarea" rows="8" placeholder="Вільні думки, аргументи або кроки (- [ ] крок)...">${escapeHtml(item.body)}</textarea>
            <div class="plan-card-foot">
              <button type="button" class="btn btn-ghost" data-action="plan-edit-cancel">Скасувати</button>
              <button type="submit" class="btn btn-primary"${isBusy ? ' disabled' : ''}>${isBusy ? 'Збереження…' : 'Зберегти'}</button>
            </div>
          </form>
        </div>
      </div>`;
  }

  const spherePill = item.sphere ? `<span class="plan-sphere-pill" data-sphere="${escapeHtml(item.sphere)}">${escapeHtml(item.sphere)}</span>` : '';
  const tagsHtml = item.tags.map((t) => `<span class="plan-tag">#${escapeHtml(t)}</span>`).join('');
  const linksHtml = item.links.map((l) => `<span class="plan-hub">[[${escapeHtml(l)}]]</span>`).join('');

  return `
    <div class="plan-modal-backdrop" data-action="plan-detail-backdrop">
      <div class="plan-modal-sheet" data-action="plan-modal-noop" role="dialog" aria-modal="true" aria-label="${escapeHtml(item.title)}" data-plan-detail-id="${escapeHtml(item.id)}">
        <div class="plan-modal-head">
          <div class="plan-card-badges">
            <select class="plan-stage-select is-${escapeHtml(item.stage)}" data-action="plan-change-stage" data-plan-id="${escapeHtml(item.id)}" aria-label="Статус думки">
              ${PLAN_STAGES.map((s) => `<option value="${s.id}"${item.stage === s.id ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
            </select>
            ${spherePill}
            ${item.localOnly ? '<span class="plan-local-badge">Локально</span>' : ''}
            <span class="plan-date">${escapeHtml(item.date || '')}</span>
          </div>
          <button type="button" class="icon-btn" data-action="plan-detail-close" aria-label="Закрити">&times;</button>
        </div>

        <div class="plan-modal-body">
          <h3 class="plan-detail-title">${escapeHtml(item.title)}</h3>
          ${galleryHtml}
          ${prose ? `<div class="plan-card-prose is-full">${renderPlanProse(prose)}</div>` : ''}
          ${steps.length ? `
            <div class="plan-steps-wrap">
              <div class="plan-steps-head">
                <span>Кроки</span>
                <span class="plan-steps-count">${doneSteps}/${steps.length}</span>
              </div>
              <div class="plan-steps-list">${steps.map((st) => renderStepRow(item, st)).join('')}</div>
            </div>` : ''}
          ${(tagsHtml || linksHtml) ? `<div class="plan-meta-row">${tagsHtml}${linksHtml}</div>` : ''}
        </div>

        <div class="plan-modal-foot">
          <div class="plan-foot-left">
            <button type="button" class="plan-btn is-ai" data-action="plan-ai-analyze" data-plan-id="${escapeHtml(item.id)}"${isBusy ? ' disabled' : ''}>${isBusy ? 'ШІ розбирає…' : 'Розібрати ШІ'}</button>
            <button type="button" class="plan-btn is-promote" data-action="plan-promote-card" data-plan-id="${escapeHtml(item.id)}" data-col="${escapeHtml(targetCol)}"${isBusy ? ' disabled' : ''}>У задачі</button>
            <button type="button" class="plan-btn" data-action="plan-attach-photo" data-plan-id="${escapeHtml(item.id)}"${isUploading ? ' disabled' : ''}>${isUploading ? 'Завантаження…' : '📷 Фото'}</button>
          </div>
          <div class="plan-foot-right">
            <button type="button" class="plan-btn-icon" data-action="plan-edit-open" data-plan-id="${escapeHtml(item.id)}" title="Редагувати">✎</button>
            <button type="button" class="plan-btn-icon is-danger${isConfirmDel ? ' is-confirming' : ''}" data-action="plan-delete" data-plan-id="${escapeHtml(item.id)}" title="Видалити">${isConfirmDel ? 'Точно?' : '×'}</button>
          </div>
        </div>
      </div>
    </div>`;
}

export function renderPlanningView(state) {
  const plan = state.planning || { items: [], folder: 'Inbox', lastLoadedAt: 0 };
  const ui = state.planningUi || { stage: 'active', sphere: 'Усі', query: '', draftText: '', draftSphere: '', promoteCol: 'Sort', loading: false, busyId: '', editingId: '', deleteConfirmId: '' };
  const counts = countPlanStages(plan.items);
  const filtered = filterPlanningItems(plan.items, ui);
  const obsConnected = Boolean(state.obsidian?.hasToken || state.obsidian?.enabled);
  const draftImgs = Array.isArray(ui.draftImages) ? ui.draftImages : [];
  const isExpanded = Boolean(ui.composerOpen || ui.draftText || draftImgs.length || ui.recording || ui.transcribing);
  const openItem = ui.openId ? (plan.items || []).find((it) => it.id === ui.openId) : null;

  const stageTabs = [
    { id: 'active', label: 'Активні', count: counts.active },
    { id: 'idea', label: 'Ідеї', count: counts.idea },
    { id: 'thinking', label: 'Продумую', count: counts.thinking },
    { id: 'ready', label: 'В задачі', count: counts.ready },
    { id: 'archived', label: 'Розібрано', count: counts.archived }
  ];

  const listHtml = filtered.length
    ? `<div class="plan-grid">${filtered.map((it) => renderPlanCard(it, ui)).join('')}</div>`
    : `<div class="plan-empty">
        <div class="plan-empty-title">${ui.loading ? 'Завантаження нотаток із Obsidian…' : (plan.items.length ? 'За цим фільтром нічого не знайдено' : 'Тут поки порожньо')}</div>
        <p class="plan-empty-sub">${plan.items.length ? 'Спробуйте іншу стадію або очистіть пошук.' : 'Запишіть будь-яку думку або вставте скріншот (Ctrl+V) — ШІ допоможе розкласти її на кроки.'}</p>
      </div>`;

  const draftThumbsHtml = draftImgs.length
    ? `<div class="plan-draft-thumbs">
        ${draftImgs.map((im, idx) => `
          <div class="plan-draft-thumb">
            <img src="${escapeHtml(im.previewUrl)}" alt="Вкладення">
            <button type="button" class="plan-draft-thumb-del" data-action="plan-draft-img-del" data-img-idx="${idx}" aria-label="Прибрати фото">&times;</button>
          </div>`).join('')}
      </div>`
    : '';

  return `
    <section class="planning-view" aria-label="Планування і думки">
      <input type="file" id="planPhotoInput" accept="image/*" multiple hidden>

      <div class="plan-top-bar">
        <div class="plan-top-left">
          <h2 class="plan-heading">Планування і думки</h2>
          <span class="plan-folder-badge" title="Синхронізація з Obsidian">${obsConnected ? `Obsidian · ${escapeHtml(plan.folder || 'Inbox')}/` : 'Локальний режим'}</span>
        </div>
        <div class="plan-top-right">
          <button type="button" class="pill-btn plan-review-btn" data-action="plan-review-run"${ui.reviewing || counts.active < 2 ? ' disabled' : ''} title="Тижневе ШІ-зведення всіх активних думок">${ui.reviewing ? 'ШІ зводить…' : 'Звести думки'}</button>
          <button type="button" class="pill-btn" data-action="plan-refresh"${ui.loading ? ' disabled' : ''}>${ui.loading ? 'Оновлення…' : 'Оновити'}</button>
        </div>
      </div>

      <form class="plan-composer${isExpanded ? ' is-expanded' : ''}" id="planComposerForm">
        <div class="plan-composer-collapsed">
          <button type="button" class="plan-collapsed-trigger" data-action="plan-expand-composer">Записати думку або вставити скріншот (Ctrl+V)…</button>
          <button type="button" class="plan-icon-pill" data-action="plan-draft-photo" title="Додати зображення"${ui.draftUploading ? ' disabled' : ''}>${ui.draftUploading ? '…' : '📷 Фото'}</button>
          <button type="button" class="plan-mic-btn${ui.recording ? ' is-recording' : ''}" data-action="plan-voice-toggle"${ui.transcribing ? ' disabled' : ''}>${ui.transcribing ? '…' : (ui.recording ? '■ Стоп' : '🎙 Голос')}</button>
        </div>
        <textarea id="planDraftInput" class="plan-composer-input" rows="3" placeholder="Запиши думку, встав скріншот (Ctrl+V) або надиктуй… (Ctrl+Enter — зберегти)">${escapeHtml(ui.draftText || '')}</textarea>
        ${draftThumbsHtml}
        <div class="plan-composer-bar">
          <div class="plan-sphere-group" role="group" aria-label="Сфера думки">
            ${SPHERE_OPTIONS.map((sp) => `
              <button type="button" class="plan-sphere-btn${(ui.draftSphere || '') === sp ? ' is-active' : ''}" data-action="plan-draft-sphere" data-sphere="${escapeHtml(sp)}">${sp || 'Будь-яка'}</button>`).join('')}
          </div>
          <div class="plan-composer-actions">
            <button type="button" class="plan-icon-pill" data-action="plan-draft-photo"${ui.draftUploading ? ' disabled' : ''}>${ui.draftUploading ? 'Завантаження…' : '📷 Фото'}</button>
            <button type="button" class="plan-mic-btn${ui.recording ? ' is-recording' : ''}" data-action="plan-voice-toggle"${ui.transcribing ? ' disabled' : ''}>${ui.transcribing ? 'Розшифровка…' : (ui.recording ? '■ Стоп' : '🎙 Голос')}</button>
            <button type="button" class="btn btn-ghost" data-action="plan-collapse-composer">Згорнути</button>
            <button type="submit" class="btn btn-secondary" data-submit-mode="save"${ui.composing || ui.draftUploading ? ' disabled' : ''}>Записати</button>
            <button type="button" class="btn btn-primary" data-action="plan-compose-ai"${ui.composing || ui.draftUploading ? ' disabled' : ''}>${ui.composing ? 'ШІ розбирає…' : 'Записати і розібрати ШІ'}</button>
          </div>
        </div>
      </form>

      ${renderPlanReviewPanel(ui.review)}

      <div class="plan-filters-bar">
        <div class="plan-stage-tabs" role="tablist">
          ${stageTabs.map((t) => `
            <button type="button" class="plan-stage-tab${(ui.stage || 'active') === t.id ? ' is-active' : ''}" data-action="plan-filter-stage" data-stage="${t.id}">
              <span>${escapeHtml(t.label)}</span>
              <span class="tab-badge">${t.count}</span>
            </button>`).join('')}
        </div>
        <div class="plan-filter-right">
          <select class="plan-select" data-action="plan-filter-sphere" aria-label="Фільтр сфери">
            <option value="Усі"${(ui.sphere || 'Усі') === 'Усі' ? ' selected' : ''}>Усі сфери</option>
            <option value="Крипта"${ui.sphere === 'Крипта' ? ' selected' : ''}>Крипта</option>
            <option value="Навчання"${ui.sphere === 'Навчання' ? ' selected' : ''}>Навчання</option>
            <option value="Життя"${ui.sphere === 'Життя' ? ' selected' : ''}>Життя</option>
          </select>
          <input type="search" class="plan-search-inp" data-action="plan-search" value="${escapeHtml(ui.query || '')}" placeholder="Пошук думок або #тег…" autocomplete="off">
        </div>
      </div>

      ${listHtml}
      ${renderPlanDetailModal(openItem, ui)}
    </section>`;
}
