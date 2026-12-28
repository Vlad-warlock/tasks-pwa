// Шар HTML-проєкції поверх WebGL 3D-неба: чіткі підписи зірок та плаваючий Skyrim-тултип обраного перку/горизонту
import { escapeHtml } from './utils.js';
import { STAT_MAP, normalizeRoadmap } from './kovcheg-store.js';

export function clampTooltipPosition(anchorX, anchorY, vw, vh, tipW = 248, tipH = 148, safeBottom = 150) {
  const pad = 16;
  const safeTop = 58;
  const maxY = Math.max(safeTop + 10, vh - safeBottom - tipH - 12);
  // На широких екранах відсуваємо тултип у вільну бічну зону, щоб не перекривати сусідні зірки сузірʼя
  let x;
  if (vw >= 820) {
    x = anchorX <= vw * 0.54 ? vw - tipW - pad - 12 : pad + 12;
  } else {
    x = anchorX + 34;
    if (x + tipW > vw - pad) x = anchorX - tipW - 34;
  }
  x = Math.max(pad, Math.min(vw - tipW - pad, x));
  let y = anchorY - tipH * 0.46;
  y = Math.max(safeTop, Math.min(maxY, y));
  return { x: Math.round(x), y: Math.round(y) };
}

export function buildPerkTooltipHtml({ kov, horizons, selectedStat, selectedHorizon, selectedGoalId, aiBusyStat }) {
  const st = STAT_MAP[selectedStat];
  if (!st) return '';
  const rm = normalizeRoadmap(kov?.roadmap);
  const hObj = horizons.find((h) => h.id === selectedHorizon) || horizons[0];
  if (!hObj) return '';
  const cell = rm[selectedStat]?.[hObj.id] || { vision: '', goals: [] };
  const goals = Array.isArray(cell.goals) ? cell.goals : [];
  const sEsc = escapeHtml(selectedStat);
  const hEsc = escapeHtml(hObj.id);

  if (selectedGoalId) {
    const goal = goals.find((g) => g.id === selectedGoalId);
    if (!goal) return '';
    const gEsc = escapeHtml(goal.id);
    const promoBtn = goal.sentToBoard
      ? '<span class="sky-tip-badge is-sent">На Дошці</span>'
      : `<button type="button" class="sky-tip-btn" data-action="rm-promote-goal" data-stat="${sEsc}" data-horizon="${hEsc}" data-goal-id="${gEsc}">У задачі</button>`;
    return `
      <div class="sky-tip-head">
        <span class="sky-tip-kicker">✦ ${escapeHtml(st.short)} · ${escapeHtml(hObj.short)}</span>
        <button type="button" class="sky-tip-close" data-action="rm-close-perk-tip" aria-label="Закрити підказку">×</button>
      </div>
      <div class="sky-tip-title">${escapeHtml(goal.text)}</div>
      <div class="sky-tip-meta">
        <span class="sky-tip-status${goal.done ? ' is-done' : ''}">${goal.done ? 'Зірку запалено' : 'Активний перк'}</span>
      </div>
      <div class="sky-tip-actions">
        <button type="button" class="sky-tip-btn is-primary" data-action="rm-toggle-goal" data-stat="${sEsc}" data-horizon="${hEsc}" data-goal-id="${gEsc}">${goal.done ? 'Зняти ✓' : '✓ Виконати'}</button>
        ${promoBtn}
        <button type="button" class="sky-tip-btn" data-action="rm-open-inspector">Редагувати</button>
      </div>`;
  }

  const doneCnt = goals.filter((g) => g.done).length;
  const visionText = String(cell.vision || '').trim();
  const visionHtml = visionText
    ? `<div class="sky-tip-vision">${escapeHtml(visionText.slice(0, 120))}${visionText.length > 120 ? '…' : ''}</div>`
    : '<div class="sky-tip-vision is-empty">Візія горизонту ще не описана</div>';
  const isBusy = aiBusyStat === selectedStat;
  return `
    <div class="sky-tip-head">
      <span class="sky-tip-kicker">✦ ${escapeHtml(st.short)} · ${escapeHtml(hObj.label)}</span>
      <button type="button" class="sky-tip-close" data-action="rm-close-perk-tip" aria-label="Закрити підказку">×</button>
    </div>
    ${visionHtml}
    <div class="sky-tip-meta tabular">
      <span>Цілі: <strong>${doneCnt}/${goals.length}</strong></span>
    </div>
    <form class="sky-tip-form" data-rm-form="add-goal" data-stat="${sEsc}" data-horizon="${hEsc}">
      <input type="text" class="sky-tip-input" name="goalText" maxlength="140" placeholder="+ Нова ціль на ${escapeHtml(hObj.short)}…" autocomplete="off">
      <button type="submit" class="sky-tip-btn is-primary" title="Додати ціль">+</button>
    </form>
    <div class="sky-tip-actions">
      <button type="button" class="sky-tip-btn" data-action="rm-open-inspector">Редагувати</button>
      <button type="button" class="sky-tip-btn" data-action="rm-ai-decompose" data-stat="${sEsc}"${isBusy ? ' disabled' : ''}>${isBusy ? 'ШІ…' : 'Розкласти ШІ'}</button>
    </div>`;
}

export function createSkyOverlayController(viewportEl) {
  let labelsLayer = viewportEl.querySelector('.sky-node-labels');
  if (!labelsLayer) {
    labelsLayer = document.createElement('div');
    labelsLayer.className = 'sky-node-labels';
    labelsLayer.setAttribute('aria-hidden', 'true');
    viewportEl.appendChild(labelsLayer);
  }
  let tipEl = viewportEl.querySelector('.sky-perk-tooltip');
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'sky-perk-tooltip';
    tipEl.hidden = true;
    viewportEl.appendChild(tipEl);
  }

  const pool = new Map();
  let lastTipSig = '';

  function update({ w, h, labels, activeAnchor }, stateOpts) {
    const hud = viewportEl.querySelector('.sky-hud-bottom');
    const safeBottom = (hud && hud.offsetHeight > 20) ? hud.offsetHeight + 18 : (w < 640 ? 114 : 152);
    const seen = new Set();

    for (const lb of labels) {
      if (lb.y < 46 || lb.y > h - safeBottom + 16 || lb.x < 18 || lb.x > w - 18) continue;
      const key = `${lb.kind}:${lb.stat}:${lb.horizon || lb.goalId || ''}`;
      seen.add(key);
      let el = pool.get(key);
      if (!el) {
        el = document.createElement('div');
        el.className = `sky-nlabel is-${lb.kind}`;
        labelsLayer.appendChild(el);
        pool.set(key, el);
      }
      el.classList.toggle('is-active', Boolean(lb.active));
      el.classList.toggle('is-done', Boolean(lb.done));
      el.style.setProperty('--lbl-color', lb.color || '#e2e8f0');
      const htmlText = lb.sub
        ? `<span class="sky-nlabel-main">${escapeHtml(lb.text)}</span><span class="sky-nlabel-sub">${escapeHtml(lb.sub)}</span>`
        : escapeHtml(lb.text);
      if (el.dataset.sig !== htmlText) {
        el.innerHTML = htmlText;
        el.dataset.sig = htmlText;
      }
      el.style.transform = `translate3d(${Math.round(lb.x)}px, ${Math.round(lb.y)}px, 0) translate(-50%, -50%)`;
    }
    for (const [k, el] of pool.entries()) {
      if (!seen.has(k)) { el.remove(); pool.delete(k); }
    }

    const showTip = Boolean(
      activeAnchor
      && stateOpts.inspectorCollapsed
      && (stateOpts.selectedGoalId || stateOpts.perkTipOpen)
    );
    if (!showTip) {
      tipEl.hidden = true;
      return;
    }

    const sig = `${stateOpts.selectedStat}|${stateOpts.selectedHorizon}|${stateOpts.selectedGoalId || ''}|${stateOpts.kov?.updatedAt || 0}|${stateOpts.aiBusyStat || ''}`;
    const typingInTip = typeof document !== 'undefined' && document.activeElement && tipEl.contains(document.activeElement);
    if (sig !== lastTipSig && !typingInTip) {
      const html = buildPerkTooltipHtml(stateOpts);
      if (!html) { tipEl.hidden = true; return; }
      tipEl.innerHTML = html;
      tipEl.style.setProperty('--st-color', STAT_MAP[stateOpts.selectedStat]?.color || '#38bdf8');
      lastTipSig = sig;
    }
    tipEl.hidden = false;
    const tipW = tipEl.offsetWidth || 248;
    const tipH = tipEl.offsetHeight || 144;
    const pos = clampTooltipPosition(activeAnchor.x, activeAnchor.y, w, h, tipW, tipH, safeBottom);
    tipEl.style.transform = `translate3d(${pos.x}px, ${pos.y}px, 0)`;
  }

  function clear() {
    labelsLayer.innerHTML = '';
    pool.clear();
    tipEl.hidden = true;
    lastTipSig = '';
  }

  return { update, clear };
}
