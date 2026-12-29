/* 앱 화면 파일을 저장해 두어 와이파이가 끊겨도 열리게 합니다. (악보 그림은 IndexedDB에 따로 저장)
 * 파일을 고쳐 올릴 때는 아래 버전 숫자를 올려 주세요. */
const CACHE = 'hanbit-conti-v7';
const FILES = ['./', 'index.html', 'style.css', 'config.js', 'store.js', 'stage.js', 'extra.js', 'app.js', 'manifest.json', 'logo.webp', 'logo-night.webp',
  'fonts/nanum-squareneo-400.woff2', 'fonts/nanum-squareneo-700.woff2', 'icons/icon-192.png'];

self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('hanbit-conti') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
/* 인터넷이 되면 새 파일, 안 되면 저장해 둔 파일 */
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
