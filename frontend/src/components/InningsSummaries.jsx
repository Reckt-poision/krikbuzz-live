import {useEffect,useState} from 'react';
import api from '../services/api';

export default function InningsSummaries(){
  const [before,setBefore]=useState(null),[revision,setRevision]=useState(0);
  const [view,setView]=useState({summaries:[],pending:0,nextBefore:null,loading:true,error:''});
  useEffect(()=>{
    let stopped=false,pending=false;const controller=new AbortController();
    async function load(){
      if(stopped||pending)return;pending=true;
      try{
        const r=await api.get(`/matches/demo/summaries${before?`?before=${before}`:''}`,{signal:controller.signal});
        if(!stopped)setView({...r.data,loading:false,error:''});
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
  },[before,revision]);
  return <section className="prediction-panel" aria-labelledby="innings-highlights-title"><div>
    <h2 id="innings-highlights-title">Innings highlights</h2><p>Three AI highlights from each completed innings, grounded in its stored data.</p>
    {view.loading?<p role="status">Loading innings highlights...</p>:!view.summaries.length?<p>{view.pending?'Highlights are being prepared.':'No completed innings highlights yet.'}</p>:null}
    {view.pending>0&&<p>Preparing highlights for {view.pending} saved innings.</p>}
    <p role="alert">{view.error}</p>{view.error&&<button type="button" onClick={()=>setRevision(value=>value+1)}>Retry innings highlights</button>}
    <button type="button" disabled={before===null||view.loading} onClick={()=>{setBefore(null);setView(current=>({...current,loading:true}));}}>Latest summaries</button>{' '}
    <button type="button" disabled={!view.nextBefore||view.loading} onClick={()=>{setBefore(view.nextBefore);setView(current=>({...current,loading:true}));}}>Older summaries</button>
  </div><div>{view.summaries.map(summary=><article key={summary.innings}><h3>Innings {summary.displayInnings||summary.innings} · Cycle {summary.cycle||1}</h3>
    <ol>{summary.highlights.map((highlight,index)=><li key={index}>{highlight}</li>)}</ol>
    {summary.createdAt&&<small>Saved {new Date(summary.createdAt).toLocaleString()}</small>}
  </article>)}</div></section>;
}
