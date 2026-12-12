/* The build injects the version and allowlisted shell assets above this line. */
const prefix="panel-ferry-shell:"+self.registration.scope+":";
const cacheName=prefix+version;
const shell=new URL("index.html",self.registration.scope).href;
const localAssets=new Set(assets.map(file=>new URL(file,self.registration.scope).href));

self.addEventListener("install",event=>{
  event.waitUntil((async()=>{
    const cache=await caches.open(cacheName);
    await cache.addAll([...localAssets].map(url=>new Request(url,{cache:"reload"})));
    await self.skipWaiting();
  })());
});
self.addEventListener("activate",event=>{
  event.waitUntil((async()=>{
    await self.clients.claim();
    const keys=await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith(prefix)&&key!==cacheName).map(key=>caches.delete(key)));
  })());
});
self.addEventListener("fetch",event=>{
  const {request}=event;
  if(request.method!=="GET")return;
  const scope=self.registration.scope;
  const url=new URL(request.url);
  const entry=request.mode==="navigate"&&(url.origin+url.pathname===scope||url.origin+url.pathname===shell);
  if(!entry&&!localAssets.has(url.href))return;
  event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(entry?shell:request))||fetch(request)));
});
