// Service worker : appli consultable hors ligne + notification des résultats (Firebase Cloud Messaging).
importScripts('firebase-config.js?v=4');
const V='aslm-v63';
const CORE=['./','index.html','app.js?v=63','live.js?v=63','firebase-config.js?v=4','manifest.webmanifest','data.json','creneaux.json','icons/logo.png','icons/icon-192.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(CORE)).catch(()=>{}).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const r=e.request;if(r.method!=='GET')return;
  const u=new URL(r.url);
  if(u.origin!==location.origin){
    // polices et bibliothèques Firebase : on garde une copie
    if(/^https:\/\/(fonts\.googleapis\.com|fonts\.gstatic\.com|www\.gstatic\.com\/firebasejs)/.test(u.href))
      e.respondWith(caches.open(V).then(async c=>{const hit=await c.match(r);if(hit)return hit;const n=await fetch(r);if(n.ok||n.type==='opaque')c.put(r,n.clone());return n}));
    return;
  }
  // fichiers de l'appli : réseau d'abord (toujours à jour), copie locale si pas de réseau
  e.respondWith(fetch(r).then(n=>{if(n.ok){const cp=n.clone();caches.open(V).then(c=>c.put(r,cp))}return n})
    .catch(()=>caches.match(r,{ignoreSearch:true}).then(hit=>hit||caches.match('index.html'))));
});
if(self.FIREBASE_CONFIG&&self.FIREBASE_VAPID){
  importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js','https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
  firebase.initializeApp(self.FIREBASE_CONFIG);
  firebase.messaging();
}
