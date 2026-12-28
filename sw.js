const CACHE_NAME = 'tasks-pwa-v120';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css?v=65',
  './board-views.css?v=56',
  './day-view.css?v=73',
  './rules-view.css?v=64',
  './planning-view.css?v=52',
  './mobile.css?v=54',
  './ai-companion.css?v=49',
  './responsive.css?v=48',
  './stealth-sidebar.css?v=66',
  './kovcheg.css?v=78',
  './greenhouse.css?v=4',
  './grimoire-theme.css?v=3',
  './assets/greenhouse/crypto-1.webp',
  './assets/greenhouse/crypto-2.webp',
  './assets/greenhouse/crypto-3.webp',
  './assets/greenhouse/crypto-4.webp',
  './assets/greenhouse/study-1.webp',
  './assets/greenhouse/study-2.webp',
  './assets/greenhouse/study-3.webp',
  './assets/greenhouse/study-4.webp',
  './assets/greenhouse/life-1.webp',
  './assets/greenhouse/life-2.webp',
  './assets/greenhouse/life-3.webp',
  './assets/greenhouse/life-4.webp',
  './assets/greenhouse/life-1-3d.glb?v=3',
  './assets/kovcheg/sky-backdrop.webp',
  './assets/kovcheg/storm-backdrop.webp',
  './assets/kovcheg/skyship.webp',
  './assets/kovcheg/ark-ship.glb?v=3',
  './assets/kovcheg/citadel.glb?v=1',
  './assets/kovcheg/observatory.glb?v=1',
  './assets/kovcheg/campfire.glb?v=1',
  './assets/kovcheg/forge.glb?v=1',
  './assets/kovcheg/workshop.glb?v=1',
  './assets/kovcheg/arena.glb?v=1',
  './assets/kovcheg/garden.glb?v=1',
  './assets/kovcheg/dock.glb?v=1',
  './assets/kovcheg/sky-island-citadel.glb?v=1',
  './assets/kovcheg/sky-island-spire.glb?v=1',
  './assets/kovcheg/ark-deck-map.webp',
  './assets/kovcheg/garden-banner.webp',
  './assets/kovcheg/buildings/body.webp',
  './assets/kovcheg/buildings/finance.webp',
  './assets/kovcheg/buildings/intellect.webp',
  './assets/kovcheg/buildings/discipline.webp',
  './assets/kovcheg/buildings/craft.webp',
  './assets/kovcheg/buildings/home.webp',
  './assets/kovcheg/buildings/social.webp',
  './assets/kovcheg/buildings/energy.webp',
  './assets/kovcheg/companions/body.webp',
  './assets/kovcheg/companions/finance.webp',
  './assets/kovcheg/companions/intellect.webp',
  './assets/kovcheg/companions/discipline.webp',
  './assets/kovcheg/companions/craft.webp',
  './assets/kovcheg/companions/home.webp',
  './assets/kovcheg/companions/social.webp',
  './assets/kovcheg/companions/energy.webp',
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
  './vendor/GLTFLoader.js',
  './vendor/BufferGeometryUtils.js',
  './js/stealth-shell.js',
  './js/grimoire-ui.js',
  './js/ark-3d-ship.js',
  './js/ark-world-shaders.js',
  './js/ark-world-env.js',
  './js/ark-scene.js',
  './js/kovcheg-store.js',
  './js/kovcheg-3d.js',
  './js/kovcheg-deck.js',
  './js/kovcheg-raids.js',
  './js/kovcheg-bridge.js',
  './js/greenhouse-view.js',
  './js/greenhouse-fx.js',
  './js/greenhouse-3d.js',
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
  './js/roadmap-view.js',
  './js/app.js?v=95',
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
