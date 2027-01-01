const CACHE_NAME = 'tasks-pwa-v128';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=67',
  './board-views.css?v=56',
  './day-view.css?v=74',
  './rules-view.css?v=64',
  './planning-view.css?v=52',
  './mobile.css?v=54',
  './ai-companion.css?v=49',
  './responsive.css?v=48',
  './stealth-sidebar.css?v=67',
  './kovcheg.css?v=84',
  './grimoire-theme.css?v=4',
  './js/utils.js',
  './js/notes-meta.js',
  './js/fx.js',
  './js/timers-dock.js',
  './js/api.js',
  './js/journal-store.js',
  './js/day-view.js',
  './js/day-glass.js',
  './js/day-feed.js',
  './js/day-diary.js',
  './js/day-journal.js',
  './js/rules-store.js',
  './js/rules-view.js',
  './js/planning-store.js',
  './js/planning-tools.js',
  './js/planning-media.js',
  './js/planning-view.js',
  './js/analytics.js',
  './js/weekly-review.js',
  './js/views.js',
  './js/mobile-ux.js',
  './js/pwa-tools.js',
  './js/ai-companion.js',
  './js/ai-chat-ui.js',
  './js/bot-roam.js',
  './js/voice-bot.js',
  './js/ai-undo.js',
  './js/ai-actions.js',
  './js/voice.js',
  './js/telegram-ui.js',
  './js/obsidian-ui.js',
  './js/ui.js',
  './js/modals.js',
  './js/settings-modal.js',
  './js/reorder.js',
  './js/quick-parser.js',
  './js/command-palette.js',
  './js/day-timeline.js',
  './vendor/three.module.min.js',
  './js/stealth-shell.js',
  './js/grimoire-ui.js',
  './js/kovcheg-store.js',
  './js/kovcheg-raids.js',
  './js/kovcheg-bridge.js',
  './js/kovcheg-view.js',
  './js/constellation-map.js',
  './js/sky-backdrop.js',
  './js/sky-constellation-fx.js',
  './assets/constellations/body.webp',
  './assets/constellations/finance.webp',
  './assets/constellations/craft.webp',
  './assets/constellations/intellect.webp',
  './assets/constellations/discipline.webp',
  './assets/constellations/social.webp',
  './assets/constellations/home.webp',
  './assets/constellations/energy.webp',
  './js/sky-fx.js',
  './js/sky-shaders.js',
  './js/sky-touch.js',
  './js/sky-webgl-scene.js',
  './js/sky-webgl.js',
  './js/sky-tree-ui.js',
  './js/skyrim-sky.js',
  './js/undo-stack.js',
  './js/roadmap-helpers.js',
  './js/horizons-import.js',
  './js/horizons-view.js',
  './js/roadmap-view.js',
  './js/app.js?v=100',
  './manifest.json',
  './icons/favicon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const isCodeAsset =
    req.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname.endsWith('/') ||
    /\.(html|css|js)$/i.test(url.pathname);

  // Network-first із ревалідацією (cache: 'no-cache'), щоб JS-модулі не розсинхронізовувались через HTTP-кеш GitHub Pages
  if (isCodeAsset) {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() =>
          caches.match(req, { ignoreSearch: true }).then((c) => c || (req.mode === 'navigate' ? caches.match('./index.html', { ignoreSearch: true }) : undefined))
        )
    );
    return;
  }

  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then((cached) => {
      const networkFetch = fetch(req)
        .then((res) => {
          if (res && res.status === 200 && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
          }
          return res;
        })
        .catch(() => cached);

      return cached || networkFetch;
    })
  );
});
