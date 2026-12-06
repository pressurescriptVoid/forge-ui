const DB_NAME = 'forge-preview-db';
const STORE_NAME = 'files';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

function getFileFromDB(relPath) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE_NAME)) {
        req.result.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => {
      const tx = req.result.transaction(STORE_NAME, 'readonly');
      const getReq = tx.objectStore(STORE_NAME).get(relPath);
      getReq.onsuccess = () => resolve(getReq.result);
      getReq.onerror = () => reject(getReq.error);
    };
    req.onerror = () => reject(req.error);
  });
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  const marker = '/__preview__/';
  const idx = url.pathname.indexOf(marker);
  if (idx === -1) return;

  let relPath = decodeURIComponent(url.pathname.slice(idx + marker.length));
  if (!relPath || relPath.endsWith('/')) relPath += 'index.html';

  event.respondWith(
    (async () => {
      try {
        const data = await getFileFromDB(relPath);
        if (!data) return new Response(`File not found: ${relPath}`, { status: 404 });
        const dot = relPath.lastIndexOf('.');
        const ext = dot >= 0 ? relPath.slice(dot).toLowerCase() : '';
        return new Response(data, {
          status: 200,
          headers: { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-store' }
        });
      } catch (err) {
        return new Response(String(err), { status: 500 });
      }
    })()
  );
});
