/* EVA V4 PWA Service Worker — Shell, Fonts & Offline Support */
const CACHE_NAME = 'eva-v4-pwa-v4';
const CORE_ASSETS = [
  '/chat',
  '/chat.html',
  '/manifest.json',
  '/assets/styles/fonts.css',
  '/assets/styles/chat.css',
  '/assets/styles/cloudworks.css',
  '/assets/images/eva-logo.png',
  '/assets/images/eva-icon.png'
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS).catch(() => {}))
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = req.url || '';
  // Never intercept APIs or HuggingFace/GitHub model weights
  if (/googleapis\.com|firebaseio\.com|pollinations\.ai|duckduckgo\.com|wikipedia\.org|huggingface\.co|xethub\.hf\.co|raw\.githubusercontent\.com/i.test(url)) return;

  // Cache-first for local fonts, images & WebLLM ESM CDN
  if (/\/assets\/fonts\/|esm\.run\/@mlc-ai\/web-llm|cdn\.jsdelivr\.net\/npm\/@mlc-ai\/web-llm/i.test(url)) {
    event.respondWith(
      caches.open(CACHE_NAME).then((cache) =>
        cache.match(req).then((hit) => hit || fetch(req).then((res) => {
          if (res && res.ok) cache.put(req, res.clone()).catch(() => {});
          return res;
        }))
      )
    );
    return;
  }

  // Network-first with offline fallback for same-origin app assets
  if (url.startsWith(self.location.origin)) {
    event.respondWith(
      fetch(req).then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((c) => c.put(req, clone)).catch(() => {});
        }
        return res;
      }).catch(() => caches.match(req))
    );
  }
});
