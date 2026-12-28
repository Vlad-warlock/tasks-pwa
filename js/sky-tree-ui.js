// Шар HTML-проєкції поверх WebGL 3D-неба: чіткі підписи зірок та плаваючий Skyrim-тултип обраного перку/горизонту
import { escapeHtml } from './utils.js';
import { STAT_MAP, normalizeRoadmap } from './kovcheg-store.js';

export function resolveSkyLabelLayout(labels, { w, h, safeTop = 48, safeBottom = 152 } = {}) {
  const padX = 12;
  const maxY = Math.max(safeTop + 28, h - safeBottom + 10);
  const items = [];
  for (const lb of labels) {
    if (w < 640 && lb.kind === 'sphere' && lb.dim) continue;
    if (lb.y < safeTop - 10 || lb.y > maxY + 14 || lb.x < 10 || lb.x > w - 10) continue;
    const textLen = String(lb.text || '').length + (lb.sub ? String(lb.sub).length + 2 : 0);
    const boxW = lb.kind === 'goal'
      ? Math.min(172, Math.max(54, 18 + textLen * 6.4))
      : lb.kind === 'sphere'
        ? Math.min(144, Math.max(56, 22 + textLen * 6.6))
        : Math.min(104, Math.max(42, 18 + textLen * 6.8));
    const boxH = lb.kind === 'sphere' ? 24 : 22;
    const prio = (lb.active || lb.hovered) ? 3 : (lb.kind === 'star' ? 2 : (lb.kind === 'goal' ? 1 : 0));
    items.push({ ...lb, rx: lb.x, ry: lb.y, boxW, boxH, prio });
  }
  items.sort((a, b) => (b.prio - a.prio) || (a.ry - b.ry));

  const gap = 6;
  for (let pass = 0; pass < 7; pass++) {
    let moved = false;
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        const minDx = (a.boxW + b.boxW) * 0.5 + gap;
        const minDy = (a.boxH + b.boxH) * 0.5 + gap;
        const dx = b.rx - a.rx;
        const dy = b.ry - a.ry;
        const ox = minDx - Math.abs(dx);
        const oy = minDy - Math.abs(dy);
        if (ox <= 0 || oy <= 0) continue;
        moved = true;
        const wA = a.prio > b.prio ? 0.16 : 0.5;
        const wB = 1 - wA;
        if (oy <= ox * 0.92) {
          const dir = dy === 0 ? (j % 2 === 0 ? 1 : -1) : Math.sign(dy);
          a.ry -= dir * oy * wA;
          b.ry += dir * oy * wB;
        } else {
          const dir = dx === 0 ? (j % 2 === 0 ? 1 : -1) : Math.sign(dx);
          a.rx -= dir * ox * wA;
          b.rx += dir * ox * wB;
        }
      }
    }
    for (const it of items) {
      const hw = it.boxW * 0.5 + padX;
      const hh = it.boxH * 0.5;
      it.rx = Math.max(hw, Math.min(w - hw, it.rx));
      it.ry = Math.max(safeTop + hh, Math.min(maxY - hh, it.ry));
    }
    if (!moved) break;
  }
  return items;
}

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
      <div class="sky-tip-handle" aria-hidden="true"></div>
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
  const goalsListHtml = goals.length ? `
    <div class="sky-tip-goals">
      ${goals.slice(0, 6).map((g) => {
        const gEsc = escapeHtml(g.id);
        const rightBtn = g.sentToBoard
          ? '<span class="sky-tip-mini-sent" title="Уже на Дошці">Дошка</span>'
          : `<button type="button" class="sky-tip-mini-btn" data-action="rm-promote-goal" data-stat="${sEsc}" data-horizon="${hEsc}" data-goal-id="${gEsc}" title="Відправити на Дошку">↗</button>`;
        return `<div class="sky-tip-goal-row${g.done ? ' is-done' : ''}">
          <button type="button" class="sky-tip-check${g.done ? ' is-done' : ''}" data-action="rm-toggle-goal" data-stat="${sEsc}" data-horizon="${hEsc}" data-goal-id="${gEsc}" aria-label="${g.done ? 'Зняти виконання' : 'Виконати ціль'}">${g.done ? '✓' : ''}</button>
          <span class="sky-tip-goal-text">${escapeHtml(g.text)}</span>
          ${rightBtn}
        </div>`;
      }).join('')}
    </div>` : '';
  const isBusy = aiBusyStat === selectedStat;
  return `
    <div class="sky-tip-handle" aria-hidden="true"></div>
    <div class="sky-tip-head">
      <span class="sky-tip-kicker">✦ ${escapeHtml(st.short)} · ${escapeHtml(hObj.label)}</span>
      <button type="button" class="sky-tip-close" data-action="rm-close-perk-tip" aria-label="Закрити підказку">×</button>
    </div>
    ${visionHtml}
    <div class="sky-tip-meta tabular">
      <span>Цілі: <strong>${doneCnt}/${goals.length}</strong></span>
    </div>
    ${goalsListHtml}
    <form class="sky-tip-form" data-rm-form="add-goal" data-stat="${sEsc}" data-horizon="${hEsc}">
      <input type="text" class="sky-tip-input" name="goalText" maxlength="140" placeholder="+ Нова ціль на ${escapeHtml(hObj.short)}…" autocomplete="off">
      <button type="submit" class="sky-tip-btn is-primary" title="Додати ціль">+</button>
    </form>
    <div class="sky-tip-actions">
      <button type="button" class="sky-tip-btn is-sprint" data-action="rm-quick-sprint" data-stat="${sEsc}" title="Запустити 5-хвилинний старт по цій сфері">5-хв старт</button>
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
  let touchStartY = 0;
  let touchCanDismiss = false;

  if (!tipEl.dataset.swipeBound) {
    tipEl.dataset.swipeBound = '1';
    tipEl.addEventListener('touchstart', (e) => {
      if (!tipEl.classList.contains('is-sheet') || e.touches.length !== 1) return;
      const list = tipEl.querySelector('.sky-tip-goals');
      const scrolled = list && list.contains(e.target) && list.scrollTop > 0;
      touchCanDismiss = !scrolled && tipEl.scrollTop <= 0;
      touchStartY = e.touches[0].clientY;
    }, { passive: true });
    tipEl.addEventListener('touchend', (e) => {
      if (!touchCanDismiss || !e.changedTouches?.length) return;
      const dy = e.changedTouches[0].clientY - touchStartY;
      touchCanDismiss = false;
      if (dy > 52) tipEl.querySelector('[data-action="rm-close-perk-tip"]')?.click();
    }, { passive: true });
  }

  function update({ w, h, labels, activeAnchor }, stateOpts) {
    const isSheetMode = w < 768;
    const hud = viewportEl.querySelector('.sky-hud-bottom');
    const safeBottom = (hud && hud.offsetHeight > 20) ? hud.offsetHeight + 18 : (isSheetMode ? 104 : 152);
    const seen = new Set();
    const resolved = resolveSkyLabelLayout(labels, { w, h, safeTop: 48, safeBottom });

    for (const lb of resolved) {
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
      el.classList.toggle('is-dim', Boolean(lb.dim));
      el.style.setProperty('--lbl-color', lb.color || '#e2e8f0');
      const htmlText = lb.sub
        ? `<span class="sky-nlabel-main">${escapeHtml(lb.text)}</span><span class="sky-nlabel-sub">${escapeHtml(lb.sub)}</span>`
        : escapeHtml(lb.text);
      if (el.dataset.sig !== htmlText) {
        el.innerHTML = htmlText;
        el.dataset.sig = htmlText;
      }
      el.style.transform = `translate3d(${Math.round(lb.rx)}px, ${Math.round(lb.ry)}px, 0) translate(-50%, -50%)`;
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
      tipEl.classList.remove('is-sheet');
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
    tipEl.classList.toggle('is-sheet', isSheetMode);
    if (isSheetMode) {
      tipEl.style.transform = '';
      return;
    }
    const tipW = tipEl.offsetWidth || 268;
    const tipH = tipEl.offsetHeight || 168;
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
