import {useEffect,useState} from 'react';
import api from '../services/api';
import {Bell,BellOff,ShieldCheck,LogIn} from 'lucide-react';
import './FanPanels.css';
const savedKey='krikbuzz-push-device';
function saved(){try{return JSON.parse(localStorage.getItem(savedKey)||'null');}catch{return null;}}
function keyBytes(text){return Uint8Array.from(atob(text.replace(/-/g,'+').replace(/_/g,'/').padEnd(Math.ceil(text.length/4)*4,'=')),c=>c.charCodeAt(0));}
export default function WicketNotifications({user,matchId='demo',matchName='the demo match'}){
  const supported=typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const [view,setView]=useState({loading:true,enabled:false,publicKey:null,active:false,browserSubscribed:false}),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const [testStatus,setTestStatus]=useState('');
  useEffect(()=>{
    let stopped=false;
    (async()=>{
      try{
        const response=await api.get(`/matches/${matchId}/push/config`);
        const registration=supported?await navigator.serviceWorker.getRegistration():null;
        const subscription=await registration?.pushManager.getSubscription();
        const device=saved();let active=false;
        if(subscription&&device?.userId===user?.id&&(device.matchId||'demo')===matchId&&user?.role==='fan')active=(await api.get(`/matches/${device.matchId||'demo'}/push/subscriptions/${device.id}`,{timeout:8000})).data.active===true;
        if(!stopped)setView({...response.data,loading:false,active,browserSubscribed:Boolean(subscription)});
      }catch{if(!stopped){setView(current=>({...current,loading:false}));setError('Notification settings unavailable. Reload to retry.');}}
    })();return()=>{stopped=true;};
  },[supported,user,matchId]);
  async function enable(){
    setBusy(true);setError('');let subscription,created=false;
    try{
      // This invocation is reached only by the explicit button press.
      const permission=await Notification.requestPermission();
      if(permission!=='granted')throw new Error('Permission was not granted. You can change it in browser settings.');
      const registration=await navigator.serviceWorker.getRegistration()||await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Notification service is still starting. Refresh this page and try again.')),8000))]);
      subscription=await registration.pushManager.getSubscription();
      if(!subscription){subscription=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:keyBytes(view.publicKey)});created=true;}
      const response=await api.post(`/matches/${matchId}/push/subscriptions`,subscription.toJSON());
      try{localStorage.setItem(savedKey,JSON.stringify({id:response.data.id,userId:user.id,matchId}));}catch{/* Browser storage restrictions do not undo the confirmed server subscription. */}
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
      if(device&&user?.id===device.userId)await api.delete(`/matches/${device.matchId||'demo'}/push/subscriptions/${device.id}`);
      localStorage.removeItem(savedKey);setView(current=>({...current,active:false,browserSubscribed:false}));
    }catch{setError('Could not finish disabling notifications. Please retry; browser settings can also block notifications.');}
    finally{setBusy(false);}
  }
  async function testDevice(){
    setBusy(true);setError('');setTestStatus('');
    try{
      const permission=await Notification.requestPermission();
      if(permission!=='granted')throw new Error('Allow notifications in this browser first, then try the device test.');
      const registration=await navigator.serviceWorker.getRegistration();
      if(!registration)throw new Error('Notification service is starting. Reload the page, then try again.');
      await registration.showNotification('Krikbuzz Live — device test',{body:'This is a device display test. Wicket alerts arrive separately after you enable them.',icon:'/icon.svg',tag:'krikbuzz-device-test',data:{url:'/'}});
      setTestStatus('Device test requested. Check your notification centre. If no alert appears, check browser notifications, OS permissions and Focus / Do Not Disturb. This test does not confirm background wicket delivery.');
    }catch(failure){setError(failure.message||'Device test unavailable. Check notification permissions.');}
    finally{setBusy(false);}
  }
  return <section className="fan-panel wicket-alerts" aria-labelledby="wicket-notifications-title"><div className="fan-panel-heading"><div className="fan-panel-title"><span className="fan-feature-icon"><Bell size={21} aria-hidden="true"/></span><div><p className="fan-eyebrow">STAY IN THE GAME</p><h2 id="wicket-notifications-title">Wicket notifications</h2></div></div><span className={`fan-pill${view.active?' is-active':''}`}>{view.active?'Alerts enabled':'Alerts off'}</span></div><div className="wicket-content"><div>
    <p className="fan-description">Never miss a wicket. Get an alert from {matchName}, even when this app is in the background.</p>
    {view.loading?<p role="status">Loading notification settings...</p>:!supported?<p>Push notifications are unavailable in this browser mode. On iPhone or iPad (iOS 16.4+), add this app to the Home Screen in Safari and open it there. Private browsing may also prevent notifications.</p>:<>
      {!view.enabled&&<p>Notifications are not configured on this server yet.</p>}
      {!user&&<p>Sign in with a fan account to connect alerts to this device.</p>}
      {user?.role==='admin'&&<p>Alerts are available for fan accounts. Sign in as a fan to subscribe.</p>}
      <p role="status" aria-label="Notification preference">{view.active?'This browser is subscribed.':'Notifications are off.'}</p>
      {view.browserSubscribed&&!view.active&&<p>This browser has an existing subscription. Disable it below, then enable alerts for the selected match.</p>}
      <div className="fan-buttons">{!user&&<button type="button" className="fan-button is-primary" onClick={()=>window.dispatchEvent(new Event('open-sign-in'))}><LogIn size={16} aria-hidden="true"/> Sign in to enable alerts</button>}
      <button className="fan-button is-primary" type="button" onClick={enable} disabled={busy||view.loading||!view.enabled||user?.role!=='fan'}><Bell size={16} aria-hidden="true"/>{busy?'Updating alerts...':view.active?'Sync this subscription':'Enable wicket notifications'}</button>
      {(view.active||view.browserSubscribed)&&<button className="fan-button is-secondary" type="button" onClick={disable} disabled={busy}><BellOff size={16} aria-hidden="true"/> Disable wicket notifications</button>}
      <button className="fan-button is-secondary" type="button" disabled={busy} onClick={testDevice}>Send test notification</button></div>
      {testStatus&&<p role="status" aria-label="Device notification test" className="fan-footnote">{testStatus}</p>}
      <p className="fan-footnote">{Notification.permission==='denied'?'Notifications are blocked in browser settings. Allow notifications for this site, then enable alerts.':'Your browser will ask for permission. On iPhone or iPad, install the app to your Home Screen first.'}</p>
    </>}
    <details className="fan-full-board"><summary>Notification setup: Chrome, Brave &amp; phones</summary><ul>
      <li>Chrome / Edge desktop: allow notifications in this site's browser settings, then allow browser banners in Windows or macOS notification settings.</li>
      <li>Brave: enable “Use Google services for push messaging” in browser Privacy settings, allow this site's notifications, then retry enabling alerts.</li>
      <li>Android: allow Chrome or Brave notifications in Android settings as well as the site permission. Battery restrictions can delay background delivery.</li>
      <li>iPhone / iPad: on iOS 16.4 or later, add the app to your Home Screen in Safari, open the installed app, then allow notifications.</li>
      <li>Check Focus / Do Not Disturb and your notification centre. Each browser and device must be enabled separately.</li>
    </ul></details>
    {error&&<p className="fan-error" role="alert">{error}</p>}
  </div><div className="wicket-guide"><ShieldCheck size={22} aria-hidden="true"/><h3>Your match, your choice</h3><ol><li>Sign in as a fan</li><li>Enable alerts and allow permission</li><li>Receive the next committed wicket</li></ol><p>Only new wickets from this match after opt-in. You can turn alerts off anytime.</p></div></div></section>;
}
