const CACHE='corner-park-v1491-reader155';
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./favicon.svg'])));self.skipWaiting()});
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('corner-park-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
// 不快取登入、資料庫請求或私人資料；離線編輯不支援。
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==self.location.origin)return;if(e.request.mode==='navigate'&& !new URL(e.request.url).pathname.includes('/studio/')&&!new URL(e.request.url).pathname.includes('/reader/'))e.respondWith(fetch(e.request).catch(()=>caches.match('./index.html')));});
