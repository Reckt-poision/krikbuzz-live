import {useEffect,useRef,useState} from 'react';
import {Activity,ArrowLeft,ArrowUpRight,CalendarDays,CheckCircle2,Database,History,LayoutDashboard,MessageSquare,Pause,Play,Radio,RefreshCw,Send,ShieldCheck,Users} from 'lucide-react';
import api from '../services/api';
import AdminManagement from './AdminManagement';
import './AdminDashboard.css';

const tabs=[['overview','Overview',LayoutDashboard],['teams','Teams & players',Users],['fixtures','Fixtures',CalendarDays],['moderation','Moderation',ShieldCheck],['activity','Activity log',History]];
const metrics=[['fans','Registered fans',Users],['deliveries','Deliveries stored',Radio],['predictions','Predictions',Activity],['approved_messages','Approved messages',MessageSquare],['pending_ai_jobs','AI updates queued',History]];
const formatTime=value=>value?new Date(value).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'}):'Not available';
function Status({ok,children}){return <span className={`admin-status ${ok?'is-good':'is-warning'}`}><span aria-hidden="true"/>{children}</span>;}

export default function AdminDashboard({user,onExit}){
  const [view,setView]=useState(null),[error,setError]=useState(''),[tab,setTab]=useState('overview');
  const [pending,setPending]=useState(null),[requesting,setRequesting]=useState(false),[deliveryStatus,setDeliveryStatus]=useState(''),[deliveryError,setDeliveryError]=useState(''),[controlling,setControlling]=useState(false);
  const [refresh,setRefresh]=useState(0),[updatedAt,setUpdatedAt]=useState(null);
  const deliveryRequest=useRef(null);
  useEffect(()=>()=>deliveryRequest.current?.abort(),[]);
  useEffect(()=>{
    if(user?.role!=='admin')return;
    const controller=new AbortController();let loading=false;
    async function load(){
      if(loading)return;loading=true;
      try{
        const {data}=await api.get('/admin/overview',{signal:controller.signal,timeout:8000});
        if(controller.signal.aborted)return;
        setView(data);setError('');setUpdatedAt(new Date());
        const match=Object.hasOwn(data,'activeMatch')?data.activeMatch:data.demo;
        if(pending&&Number(match?.id)===pending.matchId&&match.last_seq>=pending.targetSeq){
          setPending(null);setDeliveryStatus(`Delivery #${pending.targetSeq} committed. The live score is updated.`);
        }else if(pending&&(Number(match?.id)!==pending.matchId||Date.now()>=pending.deadline)){
          setPending(null);setDeliveryStatus('');setDeliveryError('Delivery has not been confirmed for this match. Refresh its status before trying again.');
        }
      }catch{
        if(!controller.signal.aborted){setError('Overview could not be refreshed. Showing the last available data.');
          if(pending&&Date.now()>=pending.deadline){setPending(null);setDeliveryStatus('');setDeliveryError('Unable to confirm the delivery. Refresh to check its status before trying again.');}}
      }finally{loading=false;}
    }
    void load();const timer=setInterval(load,pending?500:5000);
    return()=>{controller.abort();clearInterval(timer);};
  },[user,pending,refresh]);
  const match=view?(Object.hasOwn(view,'activeMatch')?view.activeMatch:view.demo):null;
  function refreshAll(){setRefresh(value=>value+1);window.dispatchEvent(new Event('admin-refresh'));}
  async function requestDelivery(){
    if(requesting||pending||!match)return;
    const controller=new AbortController();deliveryRequest.current=controller;
    setRequesting(true);setDeliveryError('');setDeliveryStatus('Requesting the next delivery...');
    try{
      const {data}=await api.post('/admin/demo/delivery',match.id?{match_id:match.id}:{},{signal:controller.signal,timeout:10000});
      if(controller.signal.aborted)return;
      if(!Number.isSafeInteger(data.targetSeq))throw new Error('Invalid delivery acknowledgement');
      setPending({matchId:Number(data.matchId??match.id),targetSeq:data.targetSeq,deadline:Date.now()+10000});
      setDeliveryStatus(`Delivery #${data.targetSeq} queued. Waiting for the producer...`);
    }catch(failure){if(!controller.signal.aborted){setDeliveryStatus('');setDeliveryError(failure.response?.data?.detail||'Request could not be confirmed. Refresh before trying again.');}}
    finally{if(!controller.signal.aborted)setRequesting(false);}
  }
  async function controlMatch(){
    if(!match||controlling)return;setControlling(true);setDeliveryError('');
    try{await api.post(`/admin/fixtures/${match.id}/simulation`,{action:match.simulation_enabled?'pause':'start'});refreshAll();window.dispatchEvent(new Event('fixtures-changed'));}
    catch(failure){setDeliveryError(failure.response?.data?.detail||'Match control unavailable. Please retry.');}
    finally{setControlling(false);}
  }
  if(!user||user.role!=='admin')return <section className="admin-dashboard admin-access"><div className="admin-feature-icon"><ShieldCheck aria-hidden="true" size={26}/></div><p className="admin-eyebrow">KRIKBUZZ CONTROL ROOM</p><h1>Administrator dashboard</h1><p role={!user?'status':'alert'}>{!user?'Sign in with your administrator account to manage Krikbuzz Live.':'Administrator access required.'}</p><button type="button" className="admin-button is-secondary" onClick={onExit}><ArrowLeft size={16} aria-hidden="true"/>Return to live match</button></section>;
  const quotaLimited=view?.ai?.lastErrorCode==='AI_HTTP_429';
  return <div className="admin-dashboard">
    <header className="admin-heading"><div><p className="admin-eyebrow"><ShieldCheck size={15} aria-hidden="true"/> KRIKBUZZ CONTROL ROOM</p><h1>Administrator dashboard</h1><p>Your matches, squads and community. Everything in one place.</p></div><div className="admin-heading-actions"><span className="admin-operator"><span aria-hidden="true">{user.name?.slice(0,1)||'A'}</span><span>{user.name}<small>Administrator</small></span></span><button type="button" className="admin-button is-secondary" onClick={onExit}><ArrowLeft size={16} aria-hidden="true"/> Live match</button></div></header>
    <nav className="admin-tabs" aria-label="Administrator sections">{tabs.map(([id,label,Icon])=><button type="button" key={id} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}><Icon size={17} aria-hidden="true"/>{label}</button>)}</nav>
    <div className="admin-refresh"><span className="admin-sync"><i aria-hidden="true"/>{updatedAt?`Updated ${formatTime(updatedAt)}`:'Connecting to operations...'} <span className="admin-auto-refresh">Auto-refresh on</span></span><button type="button" onClick={refreshAll} aria-label="Refresh administrator overview"><RefreshCw size={14} aria-hidden="true"/> Refresh dashboard</button></div>
    {error&&<p className="admin-feedback is-error" role="alert">{error}</p>}
    {tab==='overview'&&<>
      {!view?<div className="admin-card admin-loading" role="status"><span className="admin-skeleton"/><span className="admin-skeleton"/>Loading operational overview...</div>:<>
        <section className="admin-metrics" aria-label="Activity totals">{metrics.map(([key,label,Icon])=><div className="admin-metric" key={key}><span className="admin-metric-label"><Icon size={16} aria-hidden="true"/>{label}</span><strong>{Number(view.counts[key]||0).toLocaleString()}</strong><small>{key==='pending_ai_jobs'?'Commentary & recap queue':'Across your cricket community'}</small></div>)}</section>
        <div className="admin-overview-grid">
          <section className="admin-card admin-demo" aria-labelledby="admin-demo-heading">
            <div className="admin-card-heading"><div><p className="admin-eyebrow">MATCH OPERATIONS</p><h2 id="admin-demo-heading"><Radio size={18} aria-hidden="true"/> Active match</h2></div><Status ok={match?.producerHealthy}>{match?.producerHealthy?'Live':match?.simulation_managed&&!match.simulation_enabled?'Paused':'Waiting for simulator'}</Status></div>
            {match?<><p className="admin-fixture">{match.team1} <span>vs</span> {match.team2}</p><div className="admin-score"><strong>{match.score?`${match.score.runs}/${match.score.wickets}`:'\u2014'}</strong><span>{match.score?.overs||'0.0'} overs <span aria-hidden="true">&middot;</span> RR {match.score?.runRate??'0.00'}</span></div>
              <div className="admin-demo-meta"><span>Innings {match.innings}{match.target!=null?` \u00b7 Target ${match.target}`:''}</span><span>Delivery <strong data-testid="admin-delivery-seq">#{match.last_seq}</strong></span></div>
              <p className="admin-footnote">{match.venue}{match.max_overs?` \u00b7 ${match.max_overs} overs per innings`:''}</p>
              <div className="admin-delivery-control"><h3>Control the action</h3><p>The simulation runs automatically. Request the next ball or pause the current fixture.</p><div className="admin-action-row"><button type="button" className="admin-button" disabled={requesting||Boolean(pending)||controlling||!match.producerHealthy} onClick={requestDelivery}><Send size={16} aria-hidden="true"/>{requesting?'Sending request...':pending?'Waiting for delivery...':'Request controlled delivery'}</button>
                {match.simulation_managed&&<button type="button" className="admin-button is-secondary" disabled={controlling||requesting||Boolean(pending)} onClick={controlMatch}>{match.simulation_enabled?<Pause size={16} aria-hidden="true"/>:<Play size={16} aria-hidden="true"/>}{controlling?'Updating match...':match.simulation_enabled?'Pause live match':'Resume live match'}</button>}</div>
                {!match.producerHealthy&&<p className="admin-inline-warning">{match.simulation_managed&&!match.simulation_enabled?'This match is paused. Resume it to continue play.':'Waiting for the simulator to reconnect. Refresh to check its status.'}</p>}
                <p role="status" className="admin-delivery-status">{deliveryStatus&&<>{pending||requesting?<RefreshCw size={16} aria-hidden="true"/>:<CheckCircle2 size={16} aria-hidden="true"/>}{deliveryStatus}</>}</p>
                {deliveryError&&<p role="alert" className="admin-feedback is-error">{deliveryError}</p>}
              </div><p className="admin-footnote">Last ball {formatTime(match.last_ball_at)} &middot; Heartbeat {formatTime(match.producer_heartbeat_at)}</p></>:<div className="admin-empty-state"><Radio size={28} aria-hidden="true"/><h3>No active match</h3><p>{view.rotation?.enabled?'Automatic rotation is preparing the next fixture.':'Create a fixture or enable automatic rotation to get started.'}</p><button className="admin-button" onClick={()=>setTab('fixtures')}>Manage fixtures <ArrowUpRight size={16} aria-hidden="true"/></button></div>}
            <div className="admin-rotation-summary"><div><strong>Automatic match rotation</strong><span>{view.rotation?.enabled?'Next match starts after this one finishes':'Manual fixture control'}</span></div><button type="button" className="admin-text-button" onClick={()=>setTab('fixtures')}>{view.rotation?.enabled?'Enabled':'Configure'} <ArrowUpRight size={15} aria-hidden="true"/></button></div>
          </section>
          <section className="admin-card" aria-labelledby="admin-system-heading"><div className="admin-card-heading"><div><p className="admin-eyebrow">SERVICE STATUS</p><h2 id="admin-system-heading"><Activity size={18} aria-hidden="true"/> System health</h2></div></div>
            <dl className="admin-health"><div><dt><Database size={16} aria-hidden="true"/> Database</dt><dd><Status ok={view.database==='connected'}>{view.database}</Status></dd></div><div><dt><Radio size={16} aria-hidden="true"/> Redis</dt><dd><Status ok={view.redisReady}>{view.redisReady?'Connected':'Reconnecting'}</Status></dd></div><div><dt><Users size={16} aria-hidden="true"/> Viewer connections</dt><dd>{view.connections}</dd></div><div><dt>Commentary worker</dt><dd><Status ok={view.ai?.workerAlive}>{view.ai?.workerAlive?'Running':'Offline'}</Status></dd></div><div><dt>Background AI</dt><dd><Status ok={!view.ai?.lastErrorCode}>{quotaLimited?'Capacity reached':view.ai?.lastErrorCode?'Retrying':'No reported error'}</Status></dd></div></dl>
            {quotaLimited&&<p className="admin-provider-note">Background AI has reached its provider allowance. Commentary and recaps will retry; live scores continue.</p>}
            <details className="admin-details"><summary>View worker details</summary><dl><div><dt>Heartbeat</dt><dd>{formatTime(view.ai?.heartbeatAt)}</dd></div><div><dt>Completed jobs</dt><dd>{Number(view.ai?.completedJobs||0).toLocaleString()}</dd></div><div><dt>Failed attempts</dt><dd>{Number(view.ai?.failedAttempts||0).toLocaleString()}</dd></div><div><dt>Latest completion</dt><dd>{formatTime(view.ai?.last_completed_at)}</dd></div>{view.ai?.lastErrorCode&&<div><dt>Last error</dt><dd>{view.ai.lastErrorCode}</dd></div>}</dl></details>
          </section>
        </div>
        <section className="admin-shortcuts" aria-label="Quick actions">{[['teams','Set up teams','Build and manage your playing squads',Users],['fixtures','Manage fixtures','Create, schedule and control matches',CalendarDays],['moderation','Review fan chat','Review messages and chat access',ShieldCheck],['activity','View activity log','See recent administrative changes',History]].map(([id,title,description,Icon])=><button key={id} type="button" onClick={()=>setTab(id)}><span className="admin-feature-icon"><Icon size={20} aria-hidden="true"/></span><span><strong>{title}</strong><small>{description}</small></span><ArrowUpRight size={17} aria-hidden="true"/></button>)}</section>
        <section className="admin-card admin-errors"><div className="admin-card-heading"><h2>Recent operational errors</h2><span className="admin-footnote">Current server</span></div>{view.errors?.length?<ul>{view.errors.map((entry,index)=><li key={index}><span>{entry.category}</span><time dateTime={entry.at}>{formatTime(entry.at)}</time></li>)}</ul>:<p className="admin-empty"><CheckCircle2 size={17} aria-hidden="true"/> No operational errors recorded on this server.</p>}</section>
      </>}
    </>}
    {tab!=='overview'&&<AdminManagement key={tab} section={tab}/>}
  </div>;
}
