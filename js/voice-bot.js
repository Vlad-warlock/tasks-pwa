import { escapeHtml } from './utils.js';
import { spawnBotSparks } from './ai-companion.js';
import { getBotSpriteSrc, BOT_SKIN_SPRITES } from './bot-roam.js';

const COMPOSE_GREETINGS = [
  'Напиши, встав скрін (Ctrl+V) або надиктуй команду — розберусь із дошкою',
  'На зв’язку! Створити, змінити, підсумувати день чи зберегти правило?',
  'Опиши, що поміняти — спочатку покажу прев’ю без ризику'
];

const REC_GREETINGS = [
  'Слухаю тебе! Диктуй команду або список задач',
  'Мікрофон активний! Кажи, що додати чи змінити',
  'Готовий! Кажи голосом — зберу план дій'
];

const POKE_LINES = [
  'Хей! Можеш писати, диктувати або вставити скрін через Ctrl+V',
  'Піп-біп! Жодного видалення без твого підтвердження',
  'Я тут! Кидай команду — і полетіли',
  'Ого, скільки енергії! Поїхали наводити порядок на дошці'
];

let greetIdx = 0;
let composeIdx = 0;
let pokeIdx = 0;
let pokeCount = 0;
let lastPokeAt = 0;
let pokeTimer = null;
let audioCtx = null;
let analyser = null;
let sourceNode = null;
let rafId = 0;
let smoothLevel = 0;
const smoothBars = [0.35, 0.5, 0.65, 0.5, 0.35];

let eyeListening = false;
let eyeRaf = 0;
let lastPointer = { x: 0, y: 0 };
let currentSkin = 'svg';
let currentMood = 'compose';

export const BOT_STAGE_HTML = `
  <div class="voice-bot-stage" id="voiceBotStage" data-mood="compose">
    <button type="button" class="voice-bot-btn" id="voiceBotBtn" aria-label="Натисни на бота">
      <span class="voice-bot-halo" aria-hidden="true"></span>
      <img class="voice-bot-sprite" id="voiceBotSprite" alt="ШІ-бот" hidden>
      <svg class="voice-bot-svg" viewBox="0 0 96 96" width="84" height="84" aria-hidden="true">
        <line x1="48" y1="20" x2="48" y2="10" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>
        <circle class="vb-antenna" cx="48" cy="8" r="4.5"/>
        <rect x="11" y="42" width="7" height="18" rx="3.5" fill="#253246" stroke="#384b68" stroke-width="1.5"/>
        <rect x="78" y="42" width="7" height="18" rx="3.5" fill="#253246" stroke="#384b68" stroke-width="1.5"/>
        <rect class="vb-shell" x="18" y="20" width="60" height="58" rx="16" fill="#161f2d" stroke="#384b68" stroke-width="2.2"/>
        <rect x="25" y="30" width="46" height="36" rx="10" fill="#0c1018" stroke="#253246" stroke-width="1.5"/>
        <rect class="vb-eye vb-eye-l" x="34" y="39" width="8" height="10" rx="4"/>
        <rect class="vb-eye vb-eye-r" x="54" y="39" width="8" height="10" rx="4"/>
        <g class="vb-mouth">
          <rect class="vb-bar vb-b1" x="33" y="55" width="4" height="6" rx="2"/>
          <rect class="vb-bar vb-b2" x="40" y="54" width="4" height="8" rx="2"/>
          <rect class="vb-bar vb-b3" x="47" y="53" width="4" height="10" rx="2"/>
          <rect class="vb-bar vb-b4" x="54" y="54" width="4" height="8" rx="2"/>
          <rect class="vb-bar vb-b5" x="61" y="55" width="4" height="6" rx="2"/>
        </g>
      </svg>
    </button>
    <div class="voice-bot-bubble-wrap">
      <div class="vb-sticker" id="voiceBotSticker" hidden></div>
      <div class="voice-bot-bubble" id="voiceBotBubble">Напиши, встав скрін або надиктуй команду — розберусь із дошкою</div>
      <div class="vb-bubble-actions" id="voiceBotActions" hidden>
        <button type="button" class="vb-act-btn" id="btnBotPinNote" title="Закріпити відповідь стікером поверх дошки">📌 На екран</button>
        <button type="button" class="vb-act-btn" id="btnBotSpeak" title="Озвучити відповідь">🔊</button>
      </div>
    </div>
  </div>
`;

function renderBotSticker(sticker) {
  const el = document.getElementById('voiceBotSticker');
  if (!el) return;
  if (!sticker || !sticker.title) {
    el.hidden = true;
    el.innerHTML = '';
    el.className = 'vb-sticker';
    return;
  }
  const accent = String(sticker.accent || 'cyan').replace(/[^a-z-]/g, '') || 'cyan';
  el.className = `vb-sticker is-${accent}`;
  el.innerHTML = `<span>${escapeHtml(sticker.icon || '⚡')}</span><strong>${escapeHtml(sticker.title)}</strong>`;
  el.hidden = false;
}

export function setBotBubbleActionsVisible(visible) {
  const el = document.getElementById('voiceBotActions');
  if (el) el.hidden = !visible;
}

function syncBotSkinVisual(mood = currentMood) {
  const sprite = document.getElementById('voiceBotSprite');
  const svg = document.querySelector('#voiceBotBtn .voice-bot-svg');
  const src = getBotSpriteSrc(currentSkin, mood);
  if (sprite) {
    sprite.hidden = !src;
    if (src) sprite.src = src;
  }
  if (svg) svg.style.display = src ? 'none' : '';
}

export function setBotSkin(skinId) {
  currentSkin = BOT_SKIN_SPRITES[skinId] ? skinId : 'svg';
  syncBotSkinVisual(currentMood);
}

export function setBotMood(mood, customLine = '', sticker = null) {
  const stage = document.getElementById('voiceBotStage');
  const bubble = document.getElementById('voiceBotBubble');
  if (!stage || !bubble) return;

  const nextMood = mood || 'compose';
  currentMood = nextMood;
  stage.dataset.mood = nextMood;
  syncBotSkinVisual(nextMood);

  let effectiveSticker = sticker;
  if (!effectiveSticker) {
    if (nextMood === 'recording') effectiveSticker = { icon: '🎙️', title: 'СЛУХАЮ', accent: 'red' };
    else if (nextMood === 'processing') effectiveSticker = { icon: '⚡', title: 'АНАЛІЗУЮ', accent: 'amber' };
    else if (nextMood === 'review') effectiveSticker = { icon: '✅', title: 'ГОТОВО', accent: 'green' };
    else if (nextMood === 'error') effectiveSticker = { icon: '🚨', title: 'ПОМИЛКА', accent: 'red' };
  }
  renderBotSticker(effectiveSticker);

  if (nextMood !== 'review') setBotBubbleActionsVisible(false);

  if (customLine) {
    bubble.textContent = customLine;
    return;
  }

  if (nextMood === 'compose') {
    bubble.textContent = COMPOSE_GREETINGS[composeIdx++ % COMPOSE_GREETINGS.length];
  } else if (nextMood === 'recording') {
    bubble.textContent = REC_GREETINGS[greetIdx++ % REC_GREETINGS.length];
  } else if (nextMood === 'processing') {
    bubble.textContent = 'Хм, аналізую дошку й готую план змін...';
  } else if (nextMood === 'review') {
    bubble.textContent = 'План готовий! Перевір і підтвердь зміни';
  } else if (nextMood === 'error') {
    bubble.textContent = 'Ой, щось пішло не так... Спробуємо ще?';
  }
}

export function pokeBot() {
  const stage = document.getElementById('voiceBotStage');
  const btn = document.getElementById('voiceBotBtn');
  const bubble = document.getElementById('voiceBotBubble');
  if (!stage) return;

  const now = Date.now();
  pokeCount = now - lastPokeAt < 2500 ? pokeCount + 1 : 1;
  lastPokeAt = now;

  stage.classList.remove('is-poked');
  void stage.offsetWidth;
  stage.classList.add('is-poked');

  if (btn) {
    const r = btn.getBoundingClientRect();
    spawnBotSparks(r.left + r.width / 2, r.top + r.height / 2, pokeCount >= 4 ? '#f59e0b' : '#38bdf8', pokeCount >= 4 ? 14 : 9);
  }

  const mood = stage.dataset.mood;
  if (pokeCount >= 4 && (mood === 'compose' || mood === 'recording')) {
    stage.dataset.mood = 'shock';
    syncBotSkinVisual('shock');
    renderBotSticker({ icon: '😵', title: 'ЛОСКОТНО!', accent: 'amber' });
    if (bubble) bubble.textContent = 'Ей, не тицяй так швидко! Мікросхеми лоскотно реагують!';
    setTimeout(() => {
      if (stage.dataset.mood === 'shock') {
        stage.dataset.mood = mood;
        syncBotSkinVisual(mood);
        renderBotSticker(mood === 'recording' ? { icon: '🎙️', title: 'СЛУХАЮ', accent: 'red' } : null);
      }
    }, 1800);
  } else if (bubble && (mood === 'recording' || mood === 'compose')) {
    bubble.textContent = POKE_LINES[pokeIdx++ % POKE_LINES.length];
  }

  if (pokeTimer) clearTimeout(pokeTimer);
  pokeTimer = setTimeout(() => stage.classList.remove('is-poked'), 520);
}

function updateEyeLook() {
  eyeRaf = 0;
  const stage = document.getElementById('voiceBotStage');
  const btn = document.getElementById('voiceBotBtn');
  if (!stage || !btn) return;
  const r = btn.getBoundingClientRect();
  if (!r.width || !r.height) return;
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const nx = Math.max(-1, Math.min(1, (lastPointer.x - cx) / 260));
  const ny = Math.max(-1, Math.min(1, (lastPointer.y - cy) / 220));
  stage.style.setProperty('--vb-look-x', `${(nx * 3).toFixed(2)}px`);
  stage.style.setProperty('--vb-look-y', `${(ny * 2).toFixed(2)}px`);
  stage.style.setProperty('--vb-tilt', `${(nx * 5).toFixed(2)}deg`);
}

function onPointerMove(e) {
  lastPointer.x = e.clientX;
  lastPointer.y = e.clientY;
  if (!eyeRaf) eyeRaf = requestAnimationFrame(updateEyeLook);
}

export function startBotEyeTracking() {
  if (eyeListening) return;
  eyeListening = true;
  document.addEventListener('pointermove', onPointerMove, { passive: true });
}

export function stopBotEyeTracking() {
  if (!eyeListening) return;
  eyeListening = false;
  document.removeEventListener('pointermove', onPointerMove);
  if (eyeRaf) { cancelAnimationFrame(eyeRaf); eyeRaf = 0; }
  const stage = document.getElementById('voiceBotStage');
  if (stage) {
    stage.style.setProperty('--vb-look-x', '0px');
    stage.style.setProperty('--vb-look-y', '0px');
    stage.style.setProperty('--vb-tilt', '0deg');
  }
}

function applyLevelVars(stage, vals) {
  stage.style.setProperty('--vb-lvl', vals.lvl.toFixed(3));
  stage.style.setProperty('--vb-b1', vals.b1.toFixed(2));
  stage.style.setProperty('--vb-b2', vals.b2.toFixed(2));
  stage.style.setProperty('--vb-b3', vals.b3.toFixed(2));
  stage.style.setProperty('--vb-b4', vals.b4.toFixed(2));
  stage.style.setProperty('--vb-b5', vals.b5.toFixed(2));
}

export function startVoiceVisualizer(stream) {
  stopVoiceVisualizer();
  const stage = document.getElementById('voiceBotStage');
  if (!stage || !stream) return;

  const Ctx = window.AudioContext || window.webkitAudioContext;
  let bins = null;

  if (Ctx && typeof stream.getAudioTracks === 'function' && stream.getAudioTracks().length > 0) {
    try {
      audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      sourceNode = audioCtx.createMediaStreamSource(stream);
      analyser = audioCtx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.85;
      sourceNode.connect(analyser);
      bins = new Uint8Array(analyser.frequencyBinCount);
    } catch (_) {
      stopVoiceVisualizer();
    }
  }

  const loop = (ts) => {
    const curStage = document.getElementById('voiceBotStage');
    if (!curStage || curStage.dataset.mood !== 'recording') {
      rafId = 0;
      return;
    }

    let target = 0.12 + 0.05 * Math.sin(ts / 450);
    const wave = (phase) => 0.32 + 0.12 * Math.sin(ts / 340 + phase);
    const targets = [wave(0.0), wave(0.9), wave(1.8), wave(2.7), wave(3.6)];

    if (analyser && bins) {
      analyser.getByteFrequencyData(bins);
      let sum = 0;
      for (let i = 1; i < 16; i++) sum += bins[i] || 0;
      const avg = sum / (15 * 255);
      target = Math.min(1, Math.max(0.06, avg * 2.2));
      const idxMap = [2, 4, 6, 9, 12];
      for (let k = 0; k < 5; k++) {
        targets[k] = Math.max(targets[k], Math.min(1, (bins[idxMap[k]] || 0) / 155));
      }
    }

    smoothLevel += (target - smoothLevel) * 0.14;
    for (let k = 0; k < 5; k++) {
      smoothBars[k] += (targets[k] - smoothBars[k]) * 0.16;
    }

    applyLevelVars(curStage, {
      lvl: smoothLevel,
      b1: smoothBars[0],
      b2: smoothBars[1],
      b3: smoothBars[2],
      b4: smoothBars[3],
      b5: smoothBars[4]
    });

    rafId = requestAnimationFrame(loop);
  };

  rafId = requestAnimationFrame(loop);
}

export function stopVoiceVisualizer() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  smoothLevel = 0;
  try { sourceNode?.disconnect(); } catch (_) {}
  sourceNode = null;
  analyser = null;
  if (audioCtx) {
    try { audioCtx.close(); } catch (_) {}
    audioCtx = null;
  }
  const stage = document.getElementById('voiceBotStage');
  if (stage) applyLevelVars(stage, { lvl: 0, b1: 0.4, b2: 0.55, b3: 0.7, b4: 0.55, b5: 0.4 });
}
