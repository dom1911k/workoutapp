// §11.1 the website opens without internet too: the browser keeps a copy of the program (never of
// my data, that's in its database). With internet the newest version always comes first; the copy is
// only for when there's none, or when it takes too long. Only in the website, not on the phone.
// The build fills in the names of its files (vite.config.ts).
const FILES = __FILES__;
const PAGE = './';
const KEPT = 'rack-program-__BUILD__';
const PATIENCE_MS = 5000;

self.addEventListener('install', (e) => {
  e.waitUntil(
    (async () => {
      const kept = await caches.open(KEPT);
      await kept.addAll([new Request(PAGE, { cache: 'reload' }), ...FILES]);
      // The page and its files must be from the same version. If not, the next visit tries again.
      const page = await (await kept.match(PAGE)).text();
      if (!page.includes('__MAIN__')) {
        await caches.delete(KEPT);
        throw new Error('The page and its files are from two versions.');
      }
    })(),
  );
});

// Runs once no page uses the last version any more.
self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const name of await caches.keys()) if (name.startsWith('rack-program-') && name !== KEPT) await caches.delete(name);
    await self.clients.claim();
  })());
});

const inTime = async (request) => {
  const answer = await fetch(request, { signal: AbortSignal.timeout(PATIENCE_MS) });
  if (!answer.ok) throw new Error(String(answer.status));
  return answer;
};

self.addEventListener('fetch', (e) => {
  const { request } = e;
  // Google, Drive and Open Food Facts are none of its business.
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  const kept = (what) => caches.open(KEPT).then((c) => c.match(what, { ignoreSearch: true, ignoreVary: true }));
  if (request.mode === 'navigate') e.respondWith(inTime(request).catch(async () => (await kept(PAGE)) ?? fetch(request)));
  // The other files have their version in their name, so a kept one is never out of date.
  else e.respondWith(kept(request).then((k) => k ?? fetch(request)));
});
