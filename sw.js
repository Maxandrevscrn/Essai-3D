/* Caddie en poche : fonctionnement hors ligne */
const APP='caddie-app-v1', LIB='caddie-lib-v1', TILES='caddie-tiles-v1';
const HOME=new URL('./index.html',self.registration.scope).href;
const EXTRA=['./manifest.json','./apple-touch-icon.png','./icon-192.png'];

async function fetchApp(){
  const r=await fetch(HOME,{cache:'no-cache'});
  if(!r.ok) throw new Error('http '+r.status);
  const body=await r.blob();                       // on attend le fichier complet
  const res=new Response(body,{headers:{'Content-Type':'text/html; charset=utf-8'}});
  await (await caches.open(APP)).put(HOME,res.clone());
  return res;
}
self.addEventListener('install',e=>{e.waitUntil((async()=>{
  await fetchApp();
  const c=await caches.open(APP);
  await Promise.all(EXTRA.map(u=>c.add(u).catch(()=>{})));
  await self.skipWaiting();
})())});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{
  for(const k of await caches.keys()) if(k.startsWith('caddie-') && ![APP,LIB,TILES].includes(k)) await caches.delete(k);
  await self.clients.claim();
})())});

async function cacheFirst(req,name,max){
  const c=await caches.open(name), hit=await c.match(req);
  if(hit) return hit;
  const r=await fetch(req);
  if(r.ok){ await c.put(req,r.clone()); if(max){const k=await c.keys(); for(let i=0;i<k.length-max;i++) await c.delete(k[i]);} }
  return r;
}
self.addEventListener('fetch',e=>{
  const req=e.request; if(req.method!=='GET') return;
  const u=new URL(req.url), base=new URL(self.registration.scope);
  const isApp=req.mode==='navigate' && u.origin===base.origin && (u.pathname===base.pathname || u.pathname===base.pathname+'index.html');
  if(isApp){
    // réseau d'abord ; la copie locale prend le relais après 5 s ou sans réseau
    const net=fetchApp();
    e.waitUntil(net.catch(()=>{}));
    e.respondWith((async()=>{
      const old=await (await caches.open(APP)).match(HOME);
      if(!old) return net;
      return Promise.race([net.catch(()=>old), new Promise(ok=>setTimeout(()=>ok(old),5000))]);
    })());
    return;
  }
  if(u.origin===base.origin && u.pathname.startsWith(base.pathname)){
    e.respondWith((async()=>{ try{return await fetch(req)}catch(err){const h=await caches.match(req,{ignoreSearch:true}); if(h) return h; throw err} })());
    return;
  }
  if(u.hostname==='www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) e.respondWith(cacheFirst(req,LIB));
  else if(u.hostname==='api.mapbox.com' && u.pathname.startsWith('/v4/')) e.respondWith(cacheFirst(req,TILES,200));
  else if(u.hostname==='geoservices.wallonie.be') e.respondWith(cacheFirst(req,TILES,200));
});
