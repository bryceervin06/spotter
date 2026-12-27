// Saves the whole app on the phone, so it works offline after the first load.
const V = 'spotter-4';           // app files: change on every release
const BIG = 'spotter-tracking-1'; // tracking files (15 MB): change only when they change
const APP = ['./', 'speed.html', 'privacy.html', 'web/app.css', 'web/app.js', 'web/speedtest.js', 'web/tracker.js', 'web/camera.js', 'web/awake.js', 'web/awake.mp4', 'web/voice.js', 'web/store.js', 'web/draw.js',
  'core/pose.js', 'core/reps.js', 'core/lifts.js', 'core/analyzer.js', 'core/coach.js', 'core/framing.js', 'core/session.js', 'manifest.webmanifest',
  'icons/icon-180.png', 'icons/icon-192.png', 'fonts/barlow-condensed-latin-600-normal.woff2', 'fonts/barlow-condensed-latin-800-normal.woff2'];
const TRACK = ['vendor/vision_bundle.mjs', 'vendor/wasm/vision_wasm_internal.js', 'vendor/wasm/vision_wasm_internal.wasm', 'model/pose_landmarker_lite.task'];
self.addEventListener('install', (e) => e.waitUntil((async () => {
  await (await caches.open(V)).addAll(APP.map((u) => new Request(u, { cache: 'reload' })));
  const big = await caches.open(BIG);
  for (const u of TRACK) if (!(await big.match(u))) await big.add(u);
  self.skipWaiting();
})()));
self.addEventListener('activate', (e) => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('spotter-') && k !== V && k !== BIG) await caches.delete(k);
  await self.clients.claim();
})()));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const hit = await caches.match(e.request, { ignoreSearch: true });
    if (!hit) return fetch(e.request);
    const range = /bytes=(\d+)-(\d*)/.exec(e.request.headers.get('range') || '');
    if (!range) return hit;
    // iPhones ask for videos in pieces and refuse a whole file
    const body = await hit.arrayBuffer(), from = +range[1], to = range[2] ? Math.min(+range[2], body.byteLength - 1) : body.byteLength - 1;
    return new Response(body.slice(from, to + 1), { status: 206, headers: { 'Content-Type': hit.headers.get('Content-Type'), 'Content-Range': `bytes ${from}-${to}/${body.byteLength}`, 'Content-Length': String(to - from + 1), 'Accept-Ranges': 'bytes' } });
  })());
});
