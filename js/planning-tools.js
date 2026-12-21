import { escapeHtml } from './utils.js';
import { apiPost, enqueueOfflineOrSend } from './api.js';
import { normalizePlanItem } from './planning-store.js';

function pickSupportedAudioMime() {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
  return candidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const idx = res.indexOf(',');
      resolve(idx !== -1 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(new Error('Не вдалося прочитати аудіо'));
    reader.readAsDataURL(blob);
  });
}

export function createPlanVoiceDictation(ctx) {
  const { state, render, showToast, ensureConfigured, audioFx } = ctx;
  let recorder = null;
  let stream = null;
  let chunks = [];
  let maxTimer = null;

  function cleanupStream() {
    if (maxTimer) { clearTimeout(maxTimer); maxTimer = null; }
    if (stream) {
      stream.getTracks().forEach((t) => { try { t.stop(); } catch (_) {} });
      stream = null;
    }
    recorder = null;
  }

  async function toggle() {
    const ui = state.planningUi;
    if (ui.transcribing) return;

    if (ui.recording && recorder && recorder.state === 'recording') {
      try { recorder.stop(); } catch (_) { cleanupStream(); ui.recording = false; render(); }
      return;
    }

    if (!ensureConfigured()) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return showToast('Запис голосу не підтримується цим браузером', 'error');
    }

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = pickSupportedAudioMime();
      recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      chunks = [];

      recorder.ondataavailable = (ev) => { if (ev.data && ev.data.size > 0) chunks.push(ev.data); };
      recorder.onstop = async () => {
        const finalMime = recorder?.mimeType || mime || 'audio/webm';
        const blob = new Blob(chunks, { type: finalMime });
        chunks = [];
        cleanupStream();
        ui.recording = false;
        if (!blob.size) { render(); return; }

        ui.transcribing = true;
        render();
        try {
          const audioBase64 = await blobToBase64(blob);
          const res = await apiPost(state.config, {
            action: 'aiTranscribe',
            audioBase64,
            mimeType: finalMime
          });
          const text = String(res.transcript || '').trim();
          if (text) {
            const cur = String(ui.draftText || '').trim();
            ui.draftText = cur ? `${cur}\n${text}` : text;
            audioFx.playSuccess();
            showToast('Голос розшифровано у поле думки', 'success');
          } else {
            showToast('Не вдалося розпізнати мовлення', 'error');
          }
        } catch (err) {
          showToast(err?.message || 'Помилка розшифровки голосу', 'error');
        } finally {
          ui.transcribing = false;
          render();
          document.getElementById('planDraftInput')?.focus();
        }
      };

      recorder.start();
      ui.recording = true;
      audioFx.playClick();
      render();
      maxTimer = setTimeout(() => {
        if (recorder && recorder.state === 'recording') recorder.stop();
      }, 90000);
    } catch (err) {
      cleanupStream();
      ui.recording = false;
      render();
      showToast(err?.name === 'NotAllowedError' ? 'Доступ до мікрофона заборонено' : 'Не вдалося увімкнути мікрофон', 'error');
    }
  }

  return { toggle };
}

export function renderPlanReviewPanel(review) {
  if (!review) return '';
  const focusHtml = (review.focus || []).map((f, idx) => `
    <div class="plan-rev-item">
      <div class="plan-rev-item-body">
        <strong>${escapeHtml(f.title)}</strong>
        ${f.reason ? `<p>${escapeHtml(f.reason)}</p>` : ''}
      </div>
      <button type="button" class="plan-step-promote" data-action="plan-review-focus" data-rev-idx="${idx}">У ${escapeHtml(f.status || 'Фокус')}</button>
    </div>`).join('');

  const mergeHtml = (review.merge || []).map((m) => `
    <div class="plan-rev-item">
      <div class="plan-rev-item-body">
        ${m.titles?.length ? `<div class="plan-rev-tags">${m.titles.map((t) => `<span class="plan-tag">${escapeHtml(t)}</span>`).join('')}</div>` : ''}
        <p>${escapeHtml(m.suggestion)}</p>
      </div>
    </div>`).join('');

  const dropHtml = (review.drop || []).map((d) => `
    <div class="plan-rev-item">
      <div class="plan-rev-item-body">
        <strong>${escapeHtml(d.title)}</strong>
        ${d.reason ? `<p>${escapeHtml(d.reason)}</p>` : ''}
      </div>
      ${d.id ? `<button type="button" class="plan-btn" data-action="plan-review-archive" data-plan-id="${escapeHtml(d.id)}">В архів</button>` : ''}
    </div>`).join('');

  return `
    <section class="plan-review-panel" aria-label="Тижневе ШІ-зведення думок">
      <div class="plan-review-head">
        <div class="plan-review-title-wrap">
          <span class="plan-folder-badge">ШІ-ревʼю</span>
          <h3 class="plan-review-title">Зведення активних думок</h3>
        </div>
        <button type="button" class="plan-btn-icon" data-action="plan-review-close" aria-label="Закрити зведення">×</button>
      </div>
      ${review.summary ? `<p class="plan-review-summary">${escapeHtml(review.summary)}</p>` : ''}
      <div class="plan-review-cols">
        ${focusHtml ? `<div class="plan-review-block"><h4>Взяти у фокус</h4>${focusHtml}</div>` : ''}
        ${mergeHtml ? `<div class="plan-review-block"><h4>Обʼєднати / згрупувати</h4>${mergeHtml}</div>` : ''}
        ${dropHtml ? `<div class="plan-review-block"><h4>Можна в архів</h4>${dropHtml}</div>` : ''}
      </div>
    </section>`;
}

export async function runPlanWeeklyReview(ctx) {
  const { state, render, showToast, ensureConfigured, audioFx } = ctx;
  const ui = state.planningUi;
  if (ui.reviewing || !ensureConfigured()) return;
  const active = (state.planning?.items || []).filter((it) => it.stage !== 'archived');
  if (active.length < 2) return showToast('Додайте хоча б 2 активні думки для зведення', 'error');

  ui.reviewing = true;
  render();
  try {
    const res = await apiPost(state.config, {
      action: 'aiReviewPlanning',
      items: active.slice(0, 20).map((it) => ({ id: it.id, title: it.title, stage: it.stage, sphere: it.sphere, body: it.body }))
    });
    ui.review = res.review || null;
    audioFx.playSuccess();
    showToast('ШІ-зведення думок готове', 'success');
  } catch (err) {
    showToast(err?.message || 'Не вдалося звести думки', 'error');
  } finally {
    ui.reviewing = false;
    render();
  }
}

export function handlePlanReviewAction(act, actEl, ctx, persistItem) {
  const { state, render, saveCache, syncCallbacks, showToast, ensureConfigured, audioFx, nextTempRow } = ctx;
  const ui = state.planningUi;
  if (act === 'plan-review-run') { runPlanWeeklyReview(ctx); return true; }
  if (act === 'plan-review-close') { ui.review = null; render(); return true; }
  if (act === 'plan-review-focus') {
    if (!ensureConfigured()) return true;
    const item = ui.review?.focus?.[Number(actEl.dataset.revIdx)];
    if (!item) return true;
    const status = item.status || 'Фокус';
    const sphere = item.sphere || 'Життя';
    const notes = item.reason ? `Із ШІ-зведення планування: ${item.reason}` : 'Із ШІ-зведення планування';
    state.tasks.push({ row: nextTempRow(), done: false, sphere, task: item.title, status, priority: 'Високий', deadline: '', time: '', notes, inCalendar: false });
    saveCache();
    enqueueOfflineOrSend(state, {
      action: 'create',
      fields: { sphere, task: item.title, status, priority: 'Високий', deadline: '', time: '', notes, addToCalendar: false },
      successText: `Додано у ${status}`
    }, syncCallbacks);
    ui.review.focus.splice(Number(actEl.dataset.revIdx), 1);
    audioFx.playSuccess();
    render();
    return true;
  }
  if (act === 'plan-review-archive') {
    const id = actEl.dataset.planId;
    const found = (state.planning?.items || []).find((it) => it.id === id);
    if (!found) return true;
    const next = normalizePlanItem({ ...found, stage: 'archived' });
    state.planning.items = state.planning.items.map((it) => (it.id === id ? next : it));
    if (ui.review?.drop) ui.review.drop = ui.review.drop.filter((d) => d.id !== id);
    ctx.savePlanningCache();
    audioFx.playClick();
    render();
    persistItem(next, id).catch(() => {});
    showToast(`Перенесено в архів: ${found.title}`, 'success');
    return true;
  }
  if (act === 'plan-from-blocker') {
    const inp = document.getElementById('dayBlockersInput');
    const dateStr = state.dayDate || new Date().toISOString().slice(0, 10);
    const raw = (inp ? inp.value : state.journal?.entries?.[dateStr]?.blockers || '').trim();
    if (!raw) {
      inp?.focus();
      showToast('Спочатку напишіть щось у «Що заважало»', 'error');
      return true;
    }
    const firstLine = raw.split('\n')[0].replace(/^[-*#\s]+/, '').trim();
    const note = normalizePlanItem({
      title: `Розібрати: ${firstLine.slice(0, 56)}`,
      body: `Із вечірнього підсумку за ${dateStr}:\n${raw}`,
      stage: 'idea',
      sphere: 'Життя',
      tags: ['рефлексія'],
      links: ['Думки'],
      date: dateStr,
      created: `${dateStr} ${new Date().toTimeString().slice(0, 5)}`,
      source: 'tasks-pwa-day'
    });
    persistItem(note)
      .then(() => {
        audioFx.playSuccess();
        render();
        showToast('Перенесено в «Планування»', 'success', {
          label: 'Відкрити',
          onClick: () => { state.activeView = 'planning'; render(); }
        });
      })
      .catch((err) => showToast(err?.message || 'Не вдалося перенести в Планування', 'error'));
    return true;
  }
  return false;
}
