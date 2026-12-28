import test from 'node:test';
import assert from 'node:assert/strict';

import { computeSkyCameraFraming, stepSkyKeyboardNavigation } from '../js/sky-touch.js';
import { buildPerkTooltipHtml, resolveSkyLabelLayout } from '../js/sky-tree-ui.js';
import { ROADMAP_HORIZONS } from '../js/roadmap-view.js';

test('computeSkyCameraFraming adapts portrait camera distance and framing', () => {
  const desktop = computeSkyCameraFraming({ w: 1440, h: 900, skyMode: 'panorama', ringR: 23.5 });
  const portrait = computeSkyCameraFraming({ w: 375, h: 812, skyMode: 'panorama', ringR: 23.5 });

  assert.equal(desktop.isPortrait, false);
  assert.equal(portrait.isPortrait, true);
  assert.equal(portrait.isMobile, true);
  assert.ok(portrait.camPos[2] > desktop.camPos[2] + 4, 'portrait panorama pulls camera further back');

  const zoomDesk = computeSkyCameraFraming({ w: 1440, h: 900, skyMode: 'zoom', ringR: 23.5 });
  const zoomPort = computeSkyCameraFraming({ w: 375, h: 812, skyMode: 'zoom', ringR: 23.5 });
  assert.ok(zoomPort.camPos[2] > zoomDesk.camPos[2] + 4, 'portrait zoom keeps whole branch in frame');

  const ovDesk = computeSkyCameraFraming({ w: 1440, h: 900, skyMode: 'overview', ringR: 23.5 });
  const ovPort = computeSkyCameraFraming({ w: 375, h: 812, skyMode: 'overview', ringR: 23.5 });
  assert.ok(ovPort.camPos[2] > ovDesk.camPos[2] + 4, 'portrait overview fits 8 constellations');
});

test('buildPerkTooltipHtml renders interactive goals list, 5-min sprint, and escapes XSS', () => {
  const kov = {
    roadmap: {
      finance: {
        '6m': {
          vision: 'Стабільний дохід і подушка',
          goals: [
            { id: 'g1', text: 'Закрити <script>alert(1)</script> ціль', done: false, sentToBoard: false },
            { id: 'g2', text: 'Сформувати резерв', done: true, sentToBoard: true }
          ]
        }
      }
    }
  };
  const html = buildPerkTooltipHtml({
    kov,
    horizons: ROADMAP_HORIZONS,
    selectedStat: 'finance',
    selectedHorizon: '6m',
    selectedGoalId: '',
    aiBusyStat: ''
  });

  assert.match(html, /class="sky-tip-handle"/);
  assert.match(html, /class="sky-tip-goals"/);
  assert.match(html, /data-action="rm-toggle-goal"[^>]*data-goal-id="g1"/);
  assert.match(html, /data-action="rm-promote-goal"[^>]*data-goal-id="g1"/);
  assert.match(html, /data-action="rm-quick-sprint"[^>]*data-stat="finance"/);
  assert.match(html, /5-хв старт/);
  assert.ok(!html.includes('<script>alert(1)</script>'), 'XSS payload must be escaped');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('resolveSkyLabelLayout separates overlapping constellation labels inside safe bounds', () => {
  const crowded = [
    { kind: 'star', stat: 'body', horizon: '1y', x: 500, y: 300, text: '1 рік', active: true },
    { kind: 'goal', stat: 'body', goalId: 'g1', x: 502, y: 296, text: 'Скласти розклад тренув…' },
    { kind: 'goal', stat: 'body', goalId: 'g2', x: 504, y: 298, text: 'Провести контроль ваги…' },
    { kind: 'goal', stat: 'body', goalId: 'g3', x: 498, y: 302, text: 'Обрати абонемент у спо…' },
    { kind: 'goal', stat: 'body', goalId: 'g4', x: 505, y: 304, text: 'Додати овочі до кожног…' }
  ];
  const resolved = resolveSkyLabelLayout(crowded, { w: 1000, h: 700, safeTop: 48, safeBottom: 150 });
  assert.equal(resolved.length, crowded.length);

  for (let i = 0; i < resolved.length; i++) {
    const a = resolved[i];
    assert.ok(a.rx >= a.boxW * 0.5 && a.rx <= 1000 - a.boxW * 0.5, 'label stays within horizontal bounds');
    assert.ok(a.ry >= 48 + a.boxH * 0.5 && a.ry <= 700 - 150 + 10 - a.boxH * 0.5, 'label stays within vertical safe area');
    for (let j = i + 1; j < resolved.length; j++) {
      const b = resolved[j];
      const ox = (a.boxW + b.boxW) * 0.5 - Math.abs(b.rx - a.rx);
      const oy = (a.boxH + b.boxH) * 0.5 - Math.abs(b.ry - a.ry);
      assert.ok(ox <= 1 || oy <= 1, `labels ${i} and ${j} must not overlap (ox=${ox.toFixed(1)}, oy=${oy.toFixed(1)})`);
    }
  }
});

test('computeSkyCameraFraming and stepSkyKeyboardNavigation support free 3D panning and continuous zoom', () => {
  const base = computeSkyCameraFraming({ w: 1280, h: 800, zoomLevel: 1, ringR: 23.5, panX: 0, panY: 0 });
  const panned = computeSkyCameraFraming({ w: 1280, h: 800, zoomLevel: 1, ringR: 23.5, panX: 3.2, panY: -1.8 });
  assert.ok(Math.abs((panned.camPos[0] - base.camPos[0]) - 3.2) < 1e-6, 'zoom camPos X shifts by panX');
  assert.ok(Math.abs((panned.lookAt[0] - base.lookAt[0]) - 3.2) < 1e-6, 'zoom lookAt X shifts by panX');
  assert.ok(Math.abs((panned.camPos[1] - base.camPos[1]) - (-1.8)) < 1e-6, 'zoom camPos Y shifts by panY');
  assert.ok(Math.abs((panned.lookAt[1] - base.lookAt[1]) - (-1.8)) < 1e-6, 'zoom lookAt Y shifts by panY');

  const mid = computeSkyCameraFraming({ w: 1280, h: 800, zoomLevel: 0.5, ringR: 23.5 });
  const far = computeSkyCameraFraming({ w: 1280, h: 800, zoomLevel: -1, ringR: 23.5 });
  assert.ok(mid.zm > 0.4 && mid.zm < 0.6 && mid.ov === 0, 'positive zoomLevel blends smoothly into stars');
  assert.equal(far.ov, 1, 'negative zoomLevel blends smoothly into full-sky overview');

  const glMock = {
    zoomLevel: 0,
    targetZoomLevel: 0,
    heldKeys: new Set(['KeyD', 'KeyW', 'Equal']),
    targetPanX: 0, targetPanY: 0
  };
  stepSkyKeyboardNavigation(glMock, 0.2);
  assert.ok(glMock.targetPanX > 0, 'holding D pans right');
  assert.ok(glMock.targetPanY > 0, 'holding W pans up');
  assert.ok(glMock.targetZoomLevel > 0, 'holding + zooms closer');
});
