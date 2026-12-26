import {useEffect,useRef,useState} from 'react';
import api from '../services/api';
import {Bell,BellOff,ShieldCheck,LogIn,RefreshCw,X,ExternalLink} from 'lucide-react';
import {applicationServerKey,browserSubscription,notificationFailure,notificationRegistration,subscriptionKeyMatches} from '../services/notificationSetup.mjs';
import './FanPanels.css';
const savedKey='krikbuzz-push-device',inAppKey='krikbuzz-wicket-inapp';
function saved(key=savedKey){try{return JSON.parse(localStorage.getItem(key)||'null');}catch{return null;}}
function persist(key,value){try{if(value)localStorage.setItem(key,JSON.stringify(value));else localStorage.removeItem(key);}catch{/* Alerts can still work for this open page when storage is restricted. */}}
function setupError(code){const error=new Error(code);error.code=code;return error;}
export default function WicketNotifications({user,matchId='demo',matchName='the demo match'}){
  const supported=typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const [view,setView]=useState({loading:true,enabled:false,publicKey:null,active:false,browserSubscribed:false}),[busy,setBusy]=useState(false),[error,setError]=useState(null);
  const [testStatus,setTestStatus]=useState(''),[setupStatus,setSetupStatus]=useState(''),[revision,setRevision]=useState(0),[isBrave,setIsBrave]=useState(false);
  const [localPreference,setLocalPreference]=useState(()=>saved(inAppKey)),[toast,setToast]=useState(null);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const inAppActive=user?.role==='fan'&&localPreference?.userId===user.id&&String(localPreference?.matchId)===String(matchId)&&Number.isSafeInteger(localPreference.afterSeq)&&localPreference.afterSeq>=0;
  useEffect(()=>{let stopped=false;void navigator.brave?.isBrave().then(value=>{if(!stopped)setIsBrave(value);}).catch(()=>{});return()=>{stopped=true;};},[]);
  useEffect(()=>{
    let stopped=false;const controller=new AbortController();
    (async()=>{
      try{
        const response=await api.get(`/matches/${matchId}/push/config`,{signal:controller.signal,timeout:10000});
        const registration=supported?await navigator.serviceWorker.getRegistration():null;
        const subscription=await registration?.pushManager.getSubscription();
        const device=saved();let active=false;
        const changedKey=Boolean(subscription&&response.data.publicKey&&!subscriptionKeyMatches(subscription,applicationServerKey(response.data.publicKey)));
        if(subscription&&!changedKey&&device?.userId===user?.id&&String(device.matchId||'demo')===String(matchId)&&user?.role==='fan')active=(await api.get(`/matches/${device.matchId||'demo'}/push/subscriptions/${device.id}`,{signal:controller.signal,timeout:8000})).data.active===true;
        if(!stopped){setView({...response.data,loading:false,active,browserSubscribed:Boolean(subscription)});if(changedKey)setError(notificationFailure(setupError('PUSH_KEY_CHANGED')));}
      }catch{if(!stopped){setView(current=>({...current,loading:false}));setError({code:'configuration',title:'Notification settings could not be loaded',description:'Check your connection and refresh settings to try again.'});}}
    })();return()=>{stopped=true;controller.abort();};
  },[supported,user,matchId,revision]);
  useEffect(()=>{
    if(!inAppActive)return;
    let cursor=localPreference.afterSeq;
    const ballEvent=event=>{
      const ball=event.detail;
      if(String(ball.matchId)!==String(matchId)||!Number.isSafeInteger(ball.seq)||ball.seq<=cursor)return;
      cursor=ball.seq;persist(inAppKey,{...localPreference,afterSeq:cursor});
      if(!ball.wicket)return;
      setToast({seq:ball.seq,striker:ball.striker,score:ball.score,expiresAt:Date.now()+12000});
    };
    window.addEventListener('match-ball',ballEvent);
    return()=>{window.removeEventListener('match-ball',ballEvent);};
  },[inAppActive,localPreference,matchId]);
  useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(null),Math.max(0,toast.expiresAt-Date.now()));return()=>clearTimeout(timer);},[toast]);
  async function enable(){
    if(busy)return;setBusy(true);setError(null);setSetupStatus('Preparing background alerts...');let subscription,created=false,stage='permission';
    try{
      const key=applicationServerKey(view.publicKey);
      const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
      if(permission!=='granted')throw setupError('PUSH_PERMISSION');
      stage='registration';const registration=await notificationRegistration(navigator.serviceWorker);
      stage='subscribe';({subscription,created}=await browserSubscription(registration,key,{onRetry:()=>{if(alive.current)setSetupStatus('Retrying the browser push connection...');}}));
      stage='server';const response=await api.post(`/matches/${matchId}/push/subscriptions`,subscription.toJSON(),{timeout:10000});
      persist(savedKey,{id:response.data.id,userId:user.id,matchId});
      if(alive.current){setView(current=>({...current,active:true,browserSubscribed:true}));setSetupStatus('Background alerts are connected for this match.');}
    }catch(failure){
      if(created)await subscription?.unsubscribe().catch(()=>{});
      if(alive.current){setError(notificationFailure(failure,stage));setSetupStatus('');if(created)setView(current=>({...current,active:false,browserSubscribed:false}));}
    }finally{if(alive.current)setBusy(false);}
  }
  async function disable(reset=false){
    if(busy)return;setBusy(true);setError(null);setSetupStatus('');let disconnected=false;
    try{
      const registration=await navigator.serviceWorker.getRegistration(),subscription=await registration?.pushManager.getSubscription();
      if(subscription&&!await subscription.unsubscribe())throw setupError('PUSH_RESET_FAILED');
      disconnected=true;
      if(alive.current)setView(current=>({...current,active:false,browserSubscribed:false}));
      const device=saved();if(device&&user?.id===device.userId)await api.delete(`/matches/${device.matchId||'demo'}/push/subscriptions/${device.id}`,{timeout:10000});
      persist(savedKey,null);if(alive.current)setSetupStatus(reset?'Browser alerts reset. Enable alerts again after checking your browser setup.':'Background wicket alerts are off.');
    }catch{if(alive.current)setError(disconnected?{code:'cleanup',title:'Browser alerts are off',description:'Server cleanup could not be confirmed. Check your connection, sign in and retry disconnecting alerts.'}:{code:'service',title:'Could not disconnect browser alerts',description:'Check your browser push settings and connection, then retry. Saved scorecards and match data are unchanged.'});}
    finally{if(alive.current)setBusy(false);}
  }
  async function testDevice(){
    if(busy)return;setBusy(true);setError(null);setTestStatus('');
    try{
      const permission=Notification.permission==='granted'?'granted':await Notification.requestPermission();
      if(permission!=='granted')throw setupError('PUSH_PERMISSION');
      const registration=await notificationRegistration(navigator.serviceWorker);
      await registration.showNotification('Krikbuzz Live ? device test',{body:'This is a device display test. Wicket alerts arrive separately after you enable them.',icon:'/icon.svg',tag:'krikbuzz-device-test',data:{url:'/'}});
      if(alive.current)setTestStatus('Device test requested. Check your notification centre. If no alert appears, check browser notifications, OS permissions and Focus / Do Not Disturb. This test does not confirm background wicket delivery.');
    }catch(failure){if(alive.current)setError(notificationFailure(failure,'registration'));}
    finally{if(alive.current)setBusy(false);}
  }
  async function toggleInApp(){
    if(inAppActive){persist(inAppKey,null);setLocalPreference(null);setToast(null);setSetupStatus('In-app wicket alerts are off.');return;}
    setBusy(true);setError(null);setToast(null);
    try{
      const {data}=await api.get(`/matches/${matchId}`,{timeout:10000});
      if(['completed','cancelled'].includes(data.match.status))throw setupError('PUSH_MATCH_FINISHED');
      const preference={userId:user.id,matchId,afterSeq:Number(data.match.last_seq)};
      persist(inAppKey,preference);if(alive.current){setLocalPreference(preference);setSetupStatus('In-app wicket alerts are on. Keep this page open to see them.');}
    }catch(failure){if(alive.current)setError(notificationFailure(failure,'server'));}
    finally{if(alive.current)setBusy(false);}
  }
  return <><section className="fan-panel wicket-alerts" aria-labelledby="wicket-notifications-title"><div className="fan-panel-heading"><div className="fan-panel-title"><span className="fan-feature-icon"><Bell size={21} aria-hidden="true"/></span><div><p className="fan-eyebrow">STAY IN THE GAME</p><h2 id="wicket-notifications-title">Wicket notifications</h2></div></div><span className={`fan-pill${view.active||inAppActive?' is-active':''}`}>{view.active?'Background alerts enabled':inAppActive?'In-app alerts enabled':'Alerts off'}</span></div><div className="wicket-content"><div>
    <p className="fan-description">Get wicket alerts from {matchName}. Background alerts need your browser's push service; in-app alerts work while this page is open.</p>
    {view.loading?<p role="status">Loading notification settings...</p>:!supported?<p>Background notifications are unavailable in this browser mode. On iPhone or iPad, install the app to your Home Screen and open it there. In-app alerts remain available while this page is open.</p>:<>
      {!view.enabled&&<p>Background notifications are not configured on this server yet.</p>}
      {!user&&<p>Sign in with a fan account to connect alerts to this device.</p>}
      {user?.role==='admin'&&<p>Alerts are available for fan accounts. Sign in as a fan to subscribe.</p>}
      <p role="status" aria-label="Notification preference">{view.active?'This browser is subscribed.':inAppActive?'In-app alerts are on while this page is open.':'Notifications are off.'}</p>
      {view.browserSubscribed&&!view.active&&<p className="fan-footnote">This browser has an existing subscription. Reset it to connect alerts to a different match or account.</p>}
      <div className="fan-buttons">{!user&&<button type="button" className="fan-button is-primary" onClick={()=>window.dispatchEvent(new Event('open-sign-in'))}><LogIn size={16} aria-hidden="true"/> Sign in to enable alerts</button>}
      <button className="fan-button is-primary" type="button" onClick={enable} disabled={busy||view.loading||!view.enabled||user?.role!=='fan'}><Bell size={16} aria-hidden="true"/>{busy?'Updating alerts...':view.active?'Sync this subscription':error?'Retry alert setup':'Enable wicket notifications'}</button>
      {(view.active||view.browserSubscribed)&&<button className="fan-button is-secondary" type="button" onClick={()=>void disable()} disabled={busy}><BellOff size={16} aria-hidden="true"/> Disable wicket notifications</button>}
      <button className="fan-button is-secondary" type="button" disabled={busy} onClick={testDevice}>Send test notification</button></div>
      {Notification.permission==='denied'&&<p className="fan-footnote">Notifications are blocked for this site. Allow them in browser settings before retrying.</p>}
    </>}
    {user?.role==='fan'&&<div className="wicket-inapp-option"><div><strong>In-app wicket alerts</strong><p>Show wicket banners while this page is open. No push service or browser permission is needed.</p></div><button className="fan-button is-secondary" type="button" disabled={busy} onClick={toggleInApp}>{inAppActive?<BellOff size={16} aria-hidden="true"/>:<Bell size={16} aria-hidden="true"/>}{inAppActive?'Disable in-app wicket alerts':'Enable in-app wicket alerts'}</button></div>}
    {setupStatus&&<p role="status" aria-label="Alert setup status" className="fan-footnote">{setupStatus}</p>}
    {testStatus&&<p role="status" aria-label="Device notification test" className="fan-footnote">{testStatus}</p>}
    {error&&<div className="wicket-setup-error" role="alert"><h3>{error.title}</h3><p>{error.description}</p>
      {error.code==='service'&&<><ol><li>{isBrave?'In Brave, open Settings ? Privacy and security and enable ?Use Google services for push messaging?.':'In Brave, enable ?Use Google services for push messaging? under Privacy and security. In Chrome or Edge, check site notification permission and that the network allows push messaging.'}</li><li>Reopen this page after changing browser settings, then retry setup.</li><li>If your browser still cannot connect, enable in-app wicket alerts above.</li></ol><a href="https://support.brave.app/hc/en-us/articles/360017989132-How-do-I-change-my-Privacy-Settings" target="_blank" rel="noopener noreferrer">Brave's official push setup <ExternalLink size={13} aria-hidden="true"/></a></>}
      <div className="fan-buttons"><button type="button" className="fan-button is-secondary" disabled={busy} onClick={()=>{setError(null);setRevision(value=>value+1);}}><RefreshCw size={14} aria-hidden="true"/>Refresh notification settings</button>{supported&&['service','reset'].includes(error.code)&&<button type="button" className="fan-button is-secondary" disabled={busy} onClick={()=>void disable(true)}>Reset browser alerts</button>}</div>
    </div>}
    <details className="fan-full-board"><summary>Notification setup: Chrome, Brave &amp; phones</summary><ul>
      <li>Chrome / Edge: allow site notifications and browser notification banners in Windows or macOS.</li>
      <li>Brave: enable ?Use Google services for push messaging? in Privacy and security, then retry.</li>
      <li>Android: allow browser notifications in Android settings. Battery restrictions can delay background delivery.</li>
      <li>iPhone / iPad: add the app to your Home Screen in Safari, open the installed app, then allow notifications.</li>
      <li>Check Focus / Do Not Disturb and your notification centre. Enable each browser and device separately.</li>
    </ul></details>
  </div><div className="wicket-guide"><ShieldCheck size={22} aria-hidden="true"/><h3>Your match, your choice</h3><ol><li>Sign in as a fan</li><li>Choose background or in-app alerts</li><li>Receive the next committed wicket</li></ol><p>Only new wickets from this match after opt-in. Background delivery needs browser push access. In-app banners need the page to stay open.</p></div></div></section>
  {inAppActive&&toast&&<div className="wicket-toast" role="alert" aria-label="Wicket alert"><span className="fan-feature-icon"><Bell size={20} aria-hidden="true"/></span><div><strong>Wicket! {toast.striker} is out.</strong><p>{toast.score.runs}/{toast.score.wickets} &middot; {toast.score.overs} overs</p><small>In-app alert &middot; {matchName}</small></div><button type="button" onClick={()=>setToast(null)} aria-label="Dismiss wicket alert"><X size={17} aria-hidden="true"/></button></div>}</>;
}
