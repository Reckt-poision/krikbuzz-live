const VERSION='__BUILD_VERSION__';
const SHELL=/*__SHELL__*/[];
const CACHE=`krikbuzz-shell-${VERSION}`;
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('krikbuzz-shell-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  // Private/authenticated requests and every API response bypass all caches.
  if(request.method!=='GET'||url.origin!==self.location.origin||request.headers.has('Authorization')||url.pathname.startsWith('/api/')||url.pathname==='/ws')return;
  if(request.mode==='navigate'&&url.pathname==='/'){
    event.respondWith((async()=>{
      try{
        const response=await fetch(request,{signal:AbortSignal.timeout(3000)});
        if(response.ok){const cache=await caches.open(CACHE);await cache.put('/',response.clone());}
        return response;
      }catch{return await caches.match('/',{ignoreVary:true})||Response.error();}
    })());return;
  }
  // CORS middleware adds Vary: Origin even to immutable public assets. Install
  // fetches and module fetches can differ in that header; this allowlist contains
  // only the public shell, so those variants share the same immutable resource.
  if(SHELL.includes(url.pathname)&&url.pathname!=='/')event.respondWith(caches.match(request,{ignoreVary:true}).then(cached=>cached||fetch(request)));
});
