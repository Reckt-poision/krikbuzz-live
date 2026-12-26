function failure(code){const error=new Error(code);error.code=code;return error;}

export function applicationServerKey(text){
  if(typeof text!=='string'||!(/^[A-Za-z0-9_-]{87}$/).test(text))throw failure('PUSH_CONFIGURATION');
  const bytes=Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
  if(bytes.length!==65||bytes[0]!==4)throw failure('PUSH_CONFIGURATION');
  return bytes;
}

export function subscriptionKeyMatches(subscription,key){
  const existing=subscription?.options?.applicationServerKey;
  if(!existing)return true; // Older browsers do not expose the subscription key.
  const bytes=new Uint8Array(existing);
  return bytes.length===key.length&&bytes.every((value,index)=>value===key[index]);
}

export async function notificationRegistration(container,{timeoutMs=10000}={}){
  let timer,worker,changed,cancelled=false;
  try{
    return await Promise.race([
      (async()=>{
        let registration=await container.getRegistration();
        if(cancelled)throw failure('PUSH_WORKER_UNAVAILABLE');
        if(!registration?.active)registration=await container.ready;
        if(cancelled)throw failure('PUSH_WORKER_UNAVAILABLE');
        worker=registration.active;
        if(!worker)throw failure('PUSH_WORKER_UNAVAILABLE');
        if(worker.state!=='activated')await new Promise((resolve,reject)=>{
          changed=()=>{if(worker.state==='activated')resolve();else if(worker.state==='redundant')reject(failure('PUSH_WORKER_UNAVAILABLE'));};
          worker.addEventListener('statechange',changed);changed();
        });
        return registration;
      })(),
      new Promise((_,reject)=>{timer=setTimeout(()=>reject(failure('PUSH_WORKER_UNAVAILABLE')),timeoutMs);})
    ]);
  }finally{cancelled=true;clearTimeout(timer);if(worker&&changed)worker.removeEventListener('statechange',changed);}
}

export async function browserSubscription(registration,key,{delay=ms=>new Promise(resolve=>setTimeout(resolve,ms)),onRetry=()=>{}}={}){
  for(let attempt=0;attempt<2;attempt++){
    const existing=await registration.pushManager.getSubscription();
    if(existing){if(!subscriptionKeyMatches(existing,key))throw failure('PUSH_KEY_CHANGED');return {subscription:existing,created:false};}
    try{return {subscription:await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key}),created:true};}
    catch(error){
      const transient=error.name==='AbortError'||/push service/i.test(error.message||'');
      if(!transient||attempt===1)throw error;
      onRetry();await delay(800);
    }
  }
}

export function notificationFailure(error,stage='subscribe'){
  const code=error.response?.data?.code||error.code;
  if(code==='PUSH_CONFIGURATION'||code==='PUSH_UNAVAILABLE')return {code:'configuration',title:'Notification setup is unavailable',description:'The server notification configuration is not ready. Refresh settings before trying again.'};
  if(code==='PUSH_WORKER_UNAVAILABLE')return {code:'worker',title:'Notification service is still starting',description:'Wait a moment, then retry setup. If this persists, reload the app. Your saved scorecards are preserved.'};
  if(code==='PUSH_PERMISSION'||error.name==='NotAllowedError'||error.name==='SecurityError')return {code:'permission',title:'Notifications need your permission',description:'Allow notifications for this site in your browser settings, then retry. Private browsing and managed browsers may prevent permission.'};
  if(code==='PUSH_KEY_CHANGED'||error.name==='InvalidStateError')return {code:'reset',title:'This device needs a fresh alert setup',description:'Notification settings changed. Reset alerts on this device, then enable them again. Saved scorecards will stay available.'};
  if(code==='PUSH_ALREADY_REGISTERED')return {code:'reset',title:'This browser already has an alert connection',description:'Disconnect the existing subscription before changing matches or accounts. Resetting affects alerts on this browser only.'};
  if(code==='PUSH_MATCH_FINISHED')return {code:'match',title:'This match has finished',description:'Choose the current live match, then enable alerts for its future wickets.'};
  if(error.response?.status===401)return {code:'account',title:'Sign in again to enable alerts',description:'Your session expired. Sign in as a fan, then retry setup.'};
  if(code==='PUSH_DEVICE_LIMIT')return {code:'devices',title:'Device limit reached',description:'Disable alerts on one of your other devices before adding this one.'};
  if(stage==='subscribe'&&(error.name==='AbortError'||error.name==='NetworkError'||/push service/i.test(error.message||'')))return {code:'service',title:'Your browser could not connect to its push service',description:'No new background alert subscription was saved. Check the browser setup below, then retry. You can use in-app alerts while this page is open.'};
  if(stage==='server')return {code:'server',title:'Could not connect this device to the match',description:'Check your connection and retry. Alerts are enabled only after the server confirms this subscription.'};
  return {code:'unavailable',title:'Notifications could not be enabled',description:'Check your connection and site notification permissions, then retry setup.'};
}
