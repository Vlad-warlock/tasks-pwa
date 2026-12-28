import test from 'node:test';
import assert from 'node:assert/strict';

import { computeSkyCameraFraming } from '../js/sky-touch.js';
import { buildPerkTooltipHtml } from '../js/sky-tree-ui.js';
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
