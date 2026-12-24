import {useEffect,useState} from 'react';
import api from '../services/api';
const savedKey='krikbuzz-push-device';
function saved(){try{return JSON.parse(localStorage.getItem(savedKey)||'null');}catch{return null;}}
function keyBytes(text){return Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(text.length/4)*4,'=')),c=>c.charCodeAt(0));}
export default function WicketNotifications({user}){
  const supported=typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const [view,setView]=useState({loading:true,enabled:false,publicKey:null,active:false}),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let stopped=false;
    (async()=>{
      try{
        const response=await api.get('/matches/demo/push/config');
        const registration=supported?await navigator.serviceWorker.getRegistration():null;
        const subscription=await registration?.pushManager.getSubscription();
        if(!stopped)setView({...response.data,loading:false,active:Boolean(subscription)});
      }catch{if(!stopped){setView(current=>({...current,loading:false}));setError('Notification settings unavailable. Reload to retry.');}}
    })();return()=>{stopped=true;};
  },[supported,user]);
  async function enable(){
    setBusy(true);setError('');let subscription,created=false;
    try{
      // This invocation is reached only by the explicit button press.
      const permission=await Notification.requestPermission();
      if(permission!=='granted')throw new Error('Permission was not granted. You can change it in browser settings.');
      const registration=await navigator.serviceWorker.getRegistration();
      if(!registration)throw new Error('Notifications require the installed production app. Reload after deployment.');
      subscription=await registration.pushManager.getSubscription();
      if(!subscription){subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(view.publicKey)});created=true;}
      const response=await api.post('/matches/demo/push/subscriptions',subscription.toJSON());
      localStorage.setItem(savedKey,JSON.stringify({id:response.data.id,userId:user.id}));
      setView(current=>({...current,active:true}));
    }catch(e){if(created)await subscription?.unsubscribe().catch(()=>{});setError(e.response?.data?.detail||e.message||'Notifications could not be enabled. Please retry.');}
    finally{setBusy(false);}
  }
  async function disable(){
    setBusy(true);setError('');
    try{
      const registration=await navigator.serviceWorker.getRegistration(),subscription=await registration?.pushManager.getSubscription();
      if(subscription&&!await subscription.unsubscribe())throw new Error('Browser subscription could not be disabled. Please retry.');
      const device=saved();
      if(device&&user?.id===device.userId)await api.delete(`/matches/demo/push/subscriptions/${device.id}`);
      localStorage.removeItem(savedKey);setView(current=>({...current,active:false}));
    }catch{setError('Could not finish disabling notifications. Please retry; browser settings can also block notifications.');}
    finally{setBusy(false);}
  }
  return <section className="prediction-panel" aria-labelledby="wicket-notifications-title"><div>
    <h2 id="wicket-notifications-title">Wicket notifications</h2>
    <p>Opt in to receive wickets from this match while the app is in the background.</p>
    {view.loading?<p role="status">Loading notification settings...</p>:!supported?<p>Push notifications are unavailable in this browser. The live feed still works.</p>:<>
      {!view.enabled&&<p>Notifications are not configured on this server yet.</p>}
      {!user&&<p>Sign in as a fan to enable notifications.</p>}
      <p role="status" aria-label="Notification preference">{view.active?'This browser is subscribed.':'Notifications are off.'}</p>
      <button type="button" onClick={enable} disabled={busy||view.loading||!view.enabled||user?.role!=='fan'}>{view.active?'Sync this subscription':'Enable wicket notifications'}</button>{' '}
      <button type="button" onClick={disable} disabled={busy||!view.active}>Disable wicket notifications</button>
    </>}
    <p role="alert">{error}</p>
  </div></section>;
}
