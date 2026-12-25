import {useEffect,useRef,useState} from 'react';
import {Activity,ArrowLeft,ArrowUpRight,CheckCircle2,Database,Radio,RefreshCw,Send,ShieldCheck,Users} from 'lucide-react';
import api from '../services/api';
import AdminManagement from './AdminManagement';
import './AdminDashboard.css';

const tabs=[['overview','Overview'],['teams','Teams & players'],['fixtures','Fixtures'],['moderation','Moderation'],['activity','Activity log']];
const countLabels={fans:'Registered fans',deliveries:'Deliveries stored',predictions:'Predictions',approved_messages:'Approved messages',pending_ai_jobs:'AI updates queued'};
const formatTime=value=>value?new Date(value).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit',second:'2-digit'}):'No heartbeat yet';
function Status({ok,children}){return <span className={`admin-status ${ok?'is-good':'is-warning'}`}><span aria-hidden="true"/>{children}</span>;}

export default function AdminDashboard({user,onExit}){
  const [view,setView]=useState(null),[error,setError]=useState(''),[tab,setTab]=useState('overview');
  const [pending,setPending]=useState(null),[requesting,setRequesting]=useState(false),[deliveryStatus,setDeliveryStatus]=useState(''),[deliveryError,setDeliveryError]=useState('');
  const [refresh,setRefresh]=useState(0),[updatedAt,setUpdatedAt]=useState(null);
  const deliveryRequest=useRef(null);
  useEffect(()=>()=>deliveryRequest.current?.abort(),[]);
  useEffect(()=>{
    if(user?.role!=='admin')return;
    const controller=new AbortController();let loading=false;
    async function load(){
      if(loading)return;loading=true;
      try{
        const {data}=await api.get('/admin/overview',{signal:controller.signal,timeout:5000});
        if(controller.signal.aborted)return;
        setView(data);setError('');setUpdatedAt(new Date());
        if(pending&&data.demo?.last_seq>=pending.targetSeq){
          setPending(null);setDeliveryStatus(`Delivery #${pending.targetSeq} committed. The live score is updated.`);
        }else if(pending&&Date.now()>=pending.deadline){
          setPending(null);setDeliveryStatus('');setDeliveryError('Delivery has not been confirmed yet. Check the producer status and refresh before trying again.');
        }
      }catch{
        if(!controller.signal.aborted){
          setError('Overview could not be refreshed. Showing the last available data.');
          if(pending&&Date.now()>=pending.deadline){setPending(null);setDeliveryStatus('');setDeliveryError('Unable to confirm the delivery. Refresh to check its status before trying again.');}
        }
      }finally{loading=false;}
    }
    void load();const timer=setInterval(load,pending?500:5000);
    return()=>{controller.abort();clearInterval(timer);};
  },[user,pending,refresh]);
  async function requestDelivery(){
    if(requesting||pending)return;
    const controller=new AbortController();deliveryRequest.current=controller;
    setRequesting(true);setDeliveryError('');setDeliveryStatus('Requesting the next delivery...');
    try{
      const {data}=await api.post('/admin/demo/delivery',{}, {signal:controller.signal,timeout:10000});
      if(controller.signal.aborted)return;
      if(!Number.isSafeInteger(data.targetSeq))throw new Error('Invalid delivery acknowledgement');
      setPending({targetSeq:data.targetSeq,deadline:Date.now()+10000});
      setDeliveryStatus(`Delivery #${data.targetSeq} queued. Waiting for the producer...`);
    }catch(failure){
      if(!controller.signal.aborted){setDeliveryStatus('');setDeliveryError(failure.response?.data?.detail||'Request could not be confirmed. Refresh before trying again.');}
    }finally{if(!controller.signal.aborted)setRequesting(false);}
  }
  if(!user||user.role!=='admin')return <section className="admin-dashboard admin-access"><ShieldCheck aria-hidden="true" size={32}/><h1>Administrator dashboard</h1><p role={!user?'status':'alert'}>{!user?'Sign in with your administrator account to manage Krikbuzz Live.':'Administrator access required.'}</p><button type="button" className="admin-button is-secondary" onClick={onExit}>Return to live match</button></section>;
  const demo=view?.demo,quotaLimited=view?.ai?.lastErrorCode==='AI_HTTP_429';
  return <div className="admin-dashboard">
    <header className="admin-heading"><div><p className="admin-eyebrow"><ShieldCheck size={15} aria-hidden="true"/> CONTROL ROOM</p><h1>Administrator dashboard</h1><p>Keep the match moving. Manage your cricket community.</p></div><button type="button" className="admin-button is-secondary" onClick={onExit}><ArrowLeft size={16} aria-hidden="true"/> Live match</button></header>
    <nav className="admin-tabs" aria-label="Administrator sections">{tabs.map(([id,label])=><button type="button" key={id} aria-current={tab===id?'page':undefined} onClick={()=>setTab(id)}>{label}</button>)}</nav>
    <div className="admin-refresh"><span>{updatedAt?`Updated ${formatTime(updatedAt)}`:'Connecting to operations...'} · refreshes automatically</span><button type="button" onClick={()=>setRefresh(value=>value+1)} aria-label="Refresh administrator overview"><RefreshCw size={14} aria-hidden="true"/> Refresh</button></div>
    {error&&<p className="admin-feedback is-error" role="alert">{error}</p>}
    {tab==='overview'&&<>
      {!view?<div className="admin-card admin-loading" role="status">Loading operational overview...</div>:<>
        <section className="admin-metrics" aria-label="Activity totals">{Object.entries(countLabels).map(([key,label])=><div className="admin-metric" key={key}><span>{label}</span><strong>{Number(view.counts[key]||0).toLocaleString()}</strong></div>)}</section>
        <div className="admin-overview-grid">
          <section className="admin-card admin-demo" aria-labelledby="admin-demo-heading">
            <div className="admin-card-heading"><h2 id="admin-demo-heading"><Radio size={18} aria-hidden="true"/> Demo operations</h2><Status ok={demo?.producerHealthy}>{demo?.producerHealthy?'Producer live':'Producer offline'}</Status></div>
            {demo?<><p className="admin-fixture">{demo.team1} <span>vs</span> {demo.team2}</p><div className="admin-score"><strong>{demo.score?`${demo.score.runs}/${demo.score.wickets}`:'—'}</strong><span>{demo.score?.overs||'0.0'} overs <span aria-hidden="true">·</span> RR {demo.score?.runRate??'0.00'}</span></div>
              <div className="admin-demo-meta"><span>Innings {demo.innings} · Demo cycle {demo.cycle}</span><span>Delivery <strong data-testid="admin-delivery-seq">#{demo.last_seq}</strong></span></div>
              <div className="admin-delivery-control"><h3>Next delivery</h3><p>The demo runs automatically. Request a delivery now and watch for its confirmation.</p><button type="button" className="admin-button" disabled={requesting||Boolean(pending)||!demo.producerHealthy} onClick={requestDelivery}><Send size={16} aria-hidden="true"/>{requesting?'Sending request...':pending?'Waiting for delivery...':'Request controlled delivery'}</button>
                {!demo.producerHealthy&&<p className="admin-inline-warning">The simulator is offline. Delivery requests will be available when it reconnects.</p>}
                <p role="status" className="admin-delivery-status">{deliveryStatus&&<>{pending||requesting?<RefreshCw size={16} aria-hidden="true"/>:<CheckCircle2 size={16} aria-hidden="true"/>}{deliveryStatus}</>}</p>
                {deliveryError&&<p role="alert" className="admin-feedback is-error">{deliveryError}</p>}
              </div><p className="admin-footnote">Last delivery {formatTime(demo.last_ball_at)} · Producer heartbeat {formatTime(demo.producer_heartbeat_at)}</p></>:<p>No demo snapshot available. Refresh to try again.</p>}
          </section>
          <section className="admin-card" aria-labelledby="admin-system-heading"><div className="admin-card-heading"><h2 id="admin-system-heading"><Activity size={18} aria-hidden="true"/> System health</h2></div>
            <dl className="admin-health"><div><dt><Database size={16} aria-hidden="true"/> Database</dt><dd><Status ok={view.database==='connected'}>{view.database}</Status></dd></div><div><dt><Radio size={16} aria-hidden="true"/> Redis</dt><dd><Status ok={view.redisReady}>{view.redisReady?'Connected':'Reconnecting'}</Status></dd></div><div><dt><Users size={16} aria-hidden="true"/> Fans on this server</dt><dd>{view.connections}</dd></div><div><dt>AI worker</dt><dd><Status ok={view.ai?.workerAlive}>{view.ai?.workerAlive?'Running':'Offline'}</Status></dd></div><div><dt>AI provider</dt><dd><Status ok={!view.ai?.lastErrorCode}>{quotaLimited?'Quota limited':view.ai?.lastErrorCode?'Retrying':'No reported error'}</Status></dd></div></dl>
            {quotaLimited&&<p className="admin-provider-note">Gemini quota is exhausted. Live scores continue; commentary, summaries and AI interactions may be delayed or unavailable.</p>}
            <details className="admin-details"><summary>Worker details</summary><dl><div><dt>Heartbeat</dt><dd>{formatTime(view.ai?.heartbeatAt)}</dd></div><div><dt>Completed jobs</dt><dd>{Number(view.ai?.completedJobs||0).toLocaleString()}</dd></div><div><dt>Failed attempts</dt><dd>{Number(view.ai?.failedAttempts||0).toLocaleString()}</dd></div><div><dt>Latest AI completion</dt><dd>{formatTime(view.ai?.last_completed_at)}</dd></div>{view.ai?.lastErrorCode&&<div><dt>Last error</dt><dd>{view.ai.lastErrorCode}</dd></div>}</dl></details>
          </section>
        </div>
        <section className="admin-card admin-errors"><div className="admin-card-heading"><h2>Recent operational errors</h2><span className="admin-footnote">Current server</span></div>{view.errors?.length?<ul>{view.errors.map((entry,index)=><li key={index}><span>{entry.category}</span><time dateTime={entry.at}>{formatTime(entry.at)}</time></li>)}</ul>:<p className="admin-empty"><CheckCircle2 size={17} aria-hidden="true"/> No operational errors recorded on this server.</p>}</section>
        <button className="admin-quick-link" type="button" onClick={()=>setTab('activity')}>Review administrative activity <ArrowUpRight size={16} aria-hidden="true"/></button>
      </>}
    </>}
    {tab!=='overview'&&<AdminManagement section={tab}/>}
  </div>;
}
