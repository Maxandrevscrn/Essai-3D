/* Caddie en poche : fonctionnement hors ligne */
const APP='caddie-app-v1', LIB='caddie-lib-v1', TILES='caddie-tiles-v2';
const HOME=new URL('./index.html',self.registration.scope).href;
const EXTRA=['./manifest.json','./apple-touch-icon.png','./icon-192.png'];

async function fetchApp(){
  const r=await fetch(HOME,{cache:'no-cache'});
  if(!r.ok) throw new Error('http '+r.status);
  const c=await caches.open(APP);
  const tag=r.headers.get('etag')||r.headers.get('last-modified')||'';
  const old=await c.match(HOME);
  if(old && tag && old.headers.get('x-tag')===tag){ if(r.body) r.body.cancel(); return old; }   // rien de neuf
  const body=await r.blob();                       // on attend le fichier complet
  const res=new Response(body,{headers:{'Content-Type':'text/html; charset=utf-8','x-tag':tag}});
  await c.put(HOME,res.clone());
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
    // la copie locale s'affiche tout de suite ; la mise à jour se fait ensuite
    // et sera visible à l'ouverture suivante
    const copie=caches.open(APP).then(c=>c.match(HOME));
    e.respondWith(copie.then(old=>old||fetchApp()));
    e.waitUntil(copie.then(old=>old && new Promise(ok=>setTimeout(ok,3000)).then(fetchApp)).catch(()=>{}));
    return;
  }
  if(u.origin===base.origin && u.pathname.startsWith(base.pathname)){
    e.respondWith((async()=>{ try{return await fetch(req)}catch(err){const h=await caches.match(req,{ignoreSearch:true}); if(h) return h; throw err} })());
    return;
  }
  if(u.hostname==='www.gstatic.com' && u.pathname.startsWith('/firebasejs/')) e.respondWith(cacheFirst(req,LIB));
  else if(u.hostname==='api.mapbox.com' && u.pathname.startsWith('/v4/')) e.respondWith(cacheFirst(req,TILES,200));
  // geoservices.wallonie.be n'est pas gardé : l'adresse contient la position de la balle, et le service peut répondre une erreur avec un code 200
});
