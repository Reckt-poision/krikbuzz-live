import {useEffect,useState} from 'react';
import api from '../services/api';
import {Sparkles,Clock3,ChevronLeft,ChevronRight,RefreshCw,CheckCircle2} from 'lucide-react';
import './InningsSummaries.css';

export default function InningsSummaries({matchId='demo'}){
  const [updatedAt,setUpdatedAt]=useState(null);
  const [before,setBefore]=useState(null),[revision,setRevision]=useState(0);
  const [view,setView]=useState({summaries:[],pending:0,nextBefore:null,loading:true,error:''});
  useEffect(()=>{
    let stopped=false,pending=false;const controller=new AbortController();
    async function load(){
      if(stopped||pending)return;pending=true;
      try{
        const r=await api.get(`/matches/${matchId}/summaries${before?`?before=${before}`:''}`,{signal:controller.signal,timeout:8000});
        if(!stopped){setView({...r.data,loading:false,error:''});setUpdatedAt(new Date());}
      }catch{if(!stopped)setView(current=>({...current,loading:false,error:'Innings highlights unavailable. Please retry.'}));}
      finally{pending=false;}
    }
    const changed=event=>{
      if(event.detail.type==='ready')void load();
      if(event.detail.type!=='innings_summary'||before!==null)return;
      setView(current=>{
        const all=new Map(current.summaries.map(summary=>[summary.innings,summary]));all.set(event.detail.innings,event.detail);
        const summaries=[...all.values()].sort((a,b)=>b.innings-a.innings).slice(0,10);
        return {...current,summaries,loading:false,error:''};
      });
    };
    void load();const timer=setInterval(load,10000);window.addEventListener('match-event',changed);
    return()=>{stopped=true;controller.abort();clearInterval(timer);window.removeEventListener('match-event',changed);};
  },[before,revision,matchId]);
  return <section className="innings-recap" aria-labelledby="innings-highlights-title">
    <header className="recap-heading"><div><p className="recap-eyebrow"><Sparkles size={14} aria-hidden="true"/> MATCH RECAP</p><h2 id="innings-highlights-title">Innings highlights</h2><p className="recap-description">The score. The standouts. The moments that mattered.</p></div><span className={`recap-status${view.error?' is-delayed':''}`}><i aria-hidden="true"/>{view.error?'Updates delayed':before?'Viewing archive':'Auto-updating'}</span></header>
    <div className="recap-toolbar"><div className="recap-pagination" aria-label="Summary pages"><button type="button" disabled={before===null||view.loading} aria-current={before===null?'page':undefined} onClick={()=>{setBefore(null);setView(current=>({...current,loading:true}));}}><ChevronLeft size={15} aria-hidden="true"/> Latest summaries</button><button type="button" disabled={!view.nextBefore||view.loading} onClick={()=>{setBefore(view.nextBefore);setView(current=>({...current,loading:true}));}}>Older summaries <ChevronRight size={15} aria-hidden="true"/></button></div><button className="recap-refresh" type="button" disabled={view.loading} onClick={()=>setRevision(value=>value+1)}><RefreshCw size={14} aria-hidden="true"/> Refresh highlights</button></div>
    <div className="recap-meta"><span><CheckCircle2 size={13} aria-hidden="true"/> Three AI highlights per completed innings, verified against stored match data</span>{updatedAt&&<time dateTime={updatedAt.toISOString()} title={updatedAt.toLocaleString()}>Updated {updatedAt.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>}</div>
    {view.pending>0&&<details className="recap-pending"><summary>More innings highlights are in the queue</summary><p>{view.pending.toLocaleString()} completed innings awaiting highlights. New recaps appear automatically when available.</p></details>}
    {view.loading&&<p className="recap-empty" role="status">Loading innings highlights...</p>}
    {view.error&&<p className="recap-error" role="alert">{view.error} <button type="button" onClick={()=>setRevision(value=>value+1)}>Retry innings highlights</button></p>}
    {!view.loading&&!view.summaries.length&&!view.error&&<div className="recap-empty"><Sparkles size={24} aria-hidden="true"/><h3>Your next innings recap starts here</h3><p>{view.pending?'Highlights are being prepared.':'Highlights appear after a completed innings has been analysed.'}</p></div>}
    <div className="recap-cards">{view.summaries.map((summary,cardIndex)=><article className={`recap-card${cardIndex===0?' is-featured':''}`} key={summary.innings}>
      <header><div><span className="recap-card-label">{before?'ARCHIVED RECAP':cardIndex===0?'LATEST AVAILABLE':'PREVIOUS RECAP'}</span><h3>Innings: {summary.displayInnings||summary.innings} <span>Match {summary.cycle||1}</span></h3></div><span className="recap-ai-tag"><Sparkles size={12} aria-hidden="true"/> AI recap</span></header>
      <ol>{summary.highlights.map((highlight,index)=><li key={index}><span className="recap-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</span><p>{highlight}</p></li>)}</ol>
      {summary.createdAt&&<footer><Clock3 size={12} aria-hidden="true"/><time dateTime={summary.createdAt}>{new Date(summary.createdAt).toLocaleDateString([],{day:'numeric',month:'short'})} at {new Date(summary.createdAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time><span>Completed innings</span></footer>}
    </article>)}</div>
  </section>;
}
