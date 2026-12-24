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


// A stable committed-ball event ID deduplicates provider retries across worker
// restarts. Keep a day of receipts; do not discard lower, out-of-order sequences.
async function pushReceipt(id,remove=false){
  const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('krikbuzz-push-receipts',1);r.onupgradeneeded=()=>r.result.createObjectStore('events');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
  try{return await new Promise((resolve,reject)=>{
    const tx=db.transaction('events','readwrite'),store=tx.objectStore('events');let fresh=false;
    const get=store.get(id);get.onsuccess=()=>{if(remove)store.delete(id);else if(!get.result){store.put(Date.now(),id);fresh=true;}};
    const cursor=store.openCursor();cursor.onsuccess=()=>{const c=cursor.result;if(c){if(c.value<Date.now()-86400000)c.delete();c.continue();}};
    tx.oncomplete=()=>resolve(fresh);tx.onerror=()=>reject(tx.error);
  });}finally{db.close();}
}
self.addEventListener('push',event=>{
  event.waitUntil((async()=>{
    let data;try{data=event.data.json();}catch{return;}
    if(!/^wicket-\d+-\d+$/.test(data.eventId||'')||typeof data.body!=='string'||data.body.length>500)return;
    if(!await pushReceipt(data.eventId))return;
    try{await self.registration.showNotification('Wicket! Krikbuzz Live',{body:data.body,icon:'/icon.svg',tag:data.eventId,renotify:false,silent:true,data:{url:'/'}});}
    catch{await pushReceipt(data.eventId,true);}
  })());
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=windows.find(client=>new URL(client.url).origin===self.location.origin);
    if(existing){await existing.navigate('/');await existing.focus();}else await self.clients.openWindow('/');
  })());
});
