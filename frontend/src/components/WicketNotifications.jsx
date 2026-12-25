import {useEffect,useState} from 'react';
import api from '../services/api';
import {Bell,BellOff,ShieldCheck,LogIn} from 'lucide-react';
import './FanPanels.css';
const savedKey='krikbuzz-push-device';
function saved(){try{return JSON.parse(localStorage.getItem(savedKey)||'null');}catch{return null;}}
function keyBytes(text){return Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(text.length/4)*4,'=')),c=>c.charCodeAt(0));}
export default function WicketNotifications({user}){
  const supported=typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const [view,setView]=useState({loading:true,enabled:false,publicKey:null,active:false,browserSubscribed:false}),[busy,setBusy]=useState(false),[error,setError]=useState('');
  useEffect(()=>{
    let stopped=false;
    (async()=>{
      try{
        const response=await api.get('/matches/demo/push/config');
        const registration=supported?await navigator.serviceWorker.getRegistration():null;
        const subscription=await registration?.pushManager.getSubscription();
        const device=saved();let active=false;
        if(subscription&&device?.userId===user?.id&&user?.role==='fan')active=(await api.get(`/matches/demo/push/subscriptions/${device.id}`,{timeout:8000})).data.active===true;
        if(!stopped)setView({...response.data,loading:false,active,browserSubscribed:Boolean(subscription)});
      }catch{if(!stopped){setView(current=>({...current,loading:false}));setError('Notification settings unavailable. Reload to retry.');}}
    })();return()=>{stopped=true;};
  },[supported,user]);
  async function enable(){
    setBusy(true);setError('');let subscription,created=false;
    try{
      // This invocation is reached only by the explicit button press.
      const permission=await Notification.requestPermission();
      if(permission!=='granted')throw new Error('Permission was not granted. You can change it in browser settings.');
      const registration=await navigator.serviceWorker.getRegistration()||await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Notification service is still starting. Refresh this page and try again.')),8000))]);
      subscription=await registration.pushManager.getSubscription();
      if(!subscription){subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(view.publicKey)});created=true;}
      const response=await api.post('/matches/demo/push/subscriptions',subscription.toJSON());
      try{localStorage.setItem(savedKey,JSON.stringify({id:response.data.id,userId:user.id}));}catch{/* Browser storage restrictions do not undo the confirmed server subscription. */}
      setView(current=>({...current,active:true,browserSubscribed:true}));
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
      localStorage.removeItem(savedKey);setView(current=>({...current,active:false,browserSubscribed:false}));
    }catch{setError('Could not finish disabling notifications. Please retry; browser settings can also block notifications.');}
    finally{setBusy(false);}
  }
  return <section className="fan-panel wicket-alerts" aria-labelledby="wicket-notifications-title"><div className="fan-panel-heading"><div className="fan-panel-title"><span className="fan-feature-icon"><Bell size={21} aria-hidden="true"/></span><div><p className="fan-eyebrow">STAY IN THE GAME</p><h2 id="wicket-notifications-title">Wicket notifications</h2></div></div><span className={`fan-pill${view.active?' is-active':''}`}>{view.active?'Alerts enabled':'Alerts off'}</span></div><div className="wicket-content"><div>
    <p className="fan-description">Never miss a wicket. Get an alert from the demo match, even when this app is in the background.</p>
    {view.loading?<p role="status">Loading notification settings...</p>:!supported?<p>Push notifications are unavailable in this browser. The live feed still works.</p>:<>
      {!view.enabled&&<p>Notifications are not configured on this server yet.</p>}
      {!user&&<p>Sign in with a fan account to connect alerts to this device.</p>}
      {user?.role==='admin'&&<p>Alerts are available for fan accounts. Sign in as a fan to subscribe.</p>}
      <p role="status" aria-label="Notification preference">{view.active?'This browser is subscribed.':'Notifications are off.'}</p>
      <div className="fan-buttons">{!user&&<button type="button" className="fan-button is-primary" onClick={()=>window.dispatchEvent(new Event('open-sign-in'))}><LogIn size={16} aria-hidden="true"/> Sign in to enable alerts</button>}
      <button className="fan-button is-primary" type="button" onClick={enable} disabled={busy||view.loading||!view.enabled||user?.role!=='fan'}><Bell size={16} aria-hidden="true"/>{busy?'Updating alerts...':view.active?'Sync this subscription':'Enable wicket notifications'}</button>
      {(view.active||view.browserSubscribed)&&<button className="fan-button is-secondary" type="button" onClick={disable} disabled={busy}><BellOff size={16} aria-hidden="true"/> Disable wicket notifications</button>}</div>
      <p className="fan-footnote">{Notification.permission==='denied'?'Notifications are blocked in browser settings. Allow notifications for this site, then enable alerts.':'Your browser will ask for permission. On iPhone or iPad, install the app to your Home Screen first.'}</p>
    </>}
    {error&&<p className="fan-error" role="alert">{error}</p>}
  </div><div className="wicket-guide"><ShieldCheck size={22} aria-hidden="true"/><h3>Your match, your choice</h3><ol><li>Sign in as a fan</li><li>Enable alerts and allow permission</li><li>Receive the next committed wicket</li></ol><p>Only new demo wickets after opt-in. You can turn alerts off anytime.</p></div></div></section>;
}
