/* App-shell cache only. Tracker data is NEVER cached by the service worker (it comes from Supabase after login). */
const C='pws-shell-v62',SHELL=['./','index.html','style.css','app.js','auth.js','combo.js','intake.js','estimates.js','field.js','scan.js','config.js','vendor/supabase.js','manifest.webmanifest','icon-192.png','jose_axis_data_spec.md'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(SHELL)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))));self.clients.claim()});
self.addEventListener('fetch',e=>{const u=new URL(e.request.url);if(e.request.method!=='GET'||u.origin!==location.origin||u.pathname.includes('/data/'))return;
 e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request)))});
