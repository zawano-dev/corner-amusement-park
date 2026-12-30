const CACHE='corner-park-independent-100';
const ROOT=new URL('./',self.location.href);
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(['./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./favicon.svg'])).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k.startsWith('corner-park-')&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==ROOT.origin||e.request.mode!=='navigate')return;
if(u.pathname===ROOT.pathname||u.pathname===ROOT.pathname+'index.html')e.respondWith(fetch(e.request).catch(()=>caches.match(new URL('index.html',ROOT).href)));});
// 不快取任何角色或小說資料、登入回應或私人頁面。
