import {useEffect,useState} from 'react';
import api from '../services/api';
import {Sparkles,Clock3,ChevronLeft,ChevronRight,RefreshCw,CheckCircle2} from 'lucide-react';
import './InningsSummaries.css';

const summaryKey=summary=>String(summary.inningsId??summary.innings);
const merge=(rows,updates)=>[...new Map([...rows,...updates].map(row=>[summaryKey(row),row])).values()].sort((a,b)=>b.innings-a.innings).slice(0,10);
export default function InningsSummaries({matchId='demo'}){
  const [updatedAt,setUpdatedAt]=useState(null),[before,setBefore]=useState(null),[revision,setRevision]=useState(0);
  const [view,setView]=useState({summaries:[],pending:0,nextBefore:null,loading:true,error:''});
  useEffect(()=>{
    let stopped=false,pending=false,reloadRequested=false;const controller=new AbortController(),liveUpdates=new Map();
    async function load(){
      if(stopped)return;if(pending){reloadRequested=true;return;}pending=true;
      try{
        const target=before?.matchId||matchId,query=before?`?before=${before.cursor}`:'?includePrevious=1';
        const r=await api.get(`/matches/${target}/summaries${query}`,{signal:controller.signal,timeout:10000});
        if(stopped)return;
        let data=r.data;
        if(!before&&liveUpdates.size){
          const previous=data.context&&String(data.context.matchId)!==String(matchId);
          data={...data,context:previous?{...data.requestedMatch,previousMatch:false}:data.context,
            summaries:merge(previous?[]:data.summaries,[...liveUpdates.values()])};
        }
        setView({...data,loading:false,error:''});setUpdatedAt(new Date());
      }catch{if(!stopped)setView(current=>({...current,loading:false,error:'Innings highlights unavailable. Please retry.'}));}
      finally{pending=false;if(reloadRequested&&!stopped){reloadRequested=false;void load();}}
    }
    const changed=event=>{
      const detail=event.detail;if(String(detail.matchId)!==String(matchId))return;
      if(detail.type==='ready'){void load();return;}
      if(detail.type!=='innings_summary'||before)return;
      liveUpdates.set(summaryKey(detail),detail);if(liveUpdates.size>10)liveUpdates.delete(liveUpdates.keys().next().value);
      setView(current=>{
        const previous=current.context&&String(current.context.matchId)!==String(matchId);
        return {...current,summaries:merge(previous?[]:current.summaries,[detail]),
          context:previous?{...current.requestedMatch,previousMatch:false}:current.context,loading:false,error:''};
      });
      void load();
    };
    const completed=event=>{if(!before&&String(event.detail.matchId)===String(matchId)&&event.detail.inningsComplete)void load();};
    void load();const timer=setInterval(load,5000);window.addEventListener('match-event',changed);window.addEventListener('match-ball',completed);
    return()=>{stopped=true;controller.abort();clearInterval(timer);window.removeEventListener('match-event',changed);window.removeEventListener('match-ball',completed);};
  },[before,revision,matchId]);
  const previous=Boolean(view.context&&String(view.context.matchId)!==String(matchId));
  function latest(){setBefore(null);setRevision(value=>value+1);setView(current=>({...current,loading:true}));}
  return <section className="innings-recap" aria-labelledby="innings-highlights-title">
    <header className="recap-heading"><div><p className="recap-eyebrow"><Sparkles size={14} aria-hidden="true"/> MATCH RECAP</p><h2 id="innings-highlights-title">Innings highlights</h2><p className="recap-description">The score. The standouts. The moments that mattered.</p></div><span className={`recap-status${view.error||view.pending?' is-delayed':''}`}><i aria-hidden="true"/>{view.error?'Updates delayed':before?'Viewing archive':view.pending?'AI wording pending':view.summaries.length?'Auto-updating':'Awaiting innings end'}</span></header>
    <div className="recap-toolbar"><div className="recap-pagination" aria-label="Summary pages"><button type="button" disabled={view.loading} aria-current={!before?'page':undefined} onClick={latest}><ChevronLeft size={15} aria-hidden="true"/> Latest summaries</button><button type="button" disabled={!view.nextBefore||view.loading} title={!view.nextBefore?'All completed innings for this match are shown':undefined} onClick={()=>{setBefore({cursor:view.nextBefore,matchId:view.context?.matchId||matchId});setView(current=>({...current,loading:true}));}}>Older summaries <ChevronRight size={15} aria-hidden="true"/></button></div><button className="recap-refresh" type="button" disabled={view.loading} onClick={()=>{setRevision(value=>value+1);setView(current=>({...current,loading:true}));}}><RefreshCw size={15} aria-hidden="true"/> Refresh highlights</button></div>
    <div className="recap-meta"><span><CheckCircle2 size={13} aria-hidden="true"/> Three highlights per completed innings, grounded in stored scorecard data</span>{updatedAt&&<time dateTime={updatedAt.toISOString()} title={updatedAt.toLocaleString()}>Updated {updatedAt.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>}</div>
    {view.context&&view.summaries.length>0&&<div className={`recap-match-context${previous?' is-previous':''}`} role="status" aria-label="Recap match"><span>{previous?'Previous completed match':'Current match'}</span><strong>{view.context.team1} vs {view.context.team2}</strong>{previous&&!before&&<p>These recaps stay available while the new innings is in progress. The current match's recap appears when its innings finishes.</p>}</div>}
    {view.pending>0&&<details className="recap-pending"><summary>AI wording is being prepared</summary><p>Scorecard highlights are available immediately. AI recaps replace them after generation and fact checks.</p></details>}
    {view.loading&&!view.summaries.length&&<p className="recap-empty" role="status">Loading innings highlights...</p>}
    {view.error&&<p className="recap-error" role="alert">{view.error} <button type="button" onClick={()=>setRevision(value=>value+1)}>Retry innings highlights</button></p>}
    {!view.loading&&!view.summaries.length&&!view.error&&<div className="recap-empty"><Sparkles size={24} aria-hidden="true"/><h3>{before?'No earlier recaps':view.requestedMatch?.status==='completed'?'No completed innings with scorecard data':'The live innings is still in progress'}</h3><p>{before?'Use Latest summaries to return to the newest completed innings.':view.requestedMatch?.status==='completed'?'No stored completed-innings facts are available for this fixture.':'A scorecard recap appears as soon as the innings finishes. You can keep following the live score above.'}</p></div>}
    <div className="recap-cards">{view.summaries.map((summary,cardIndex)=><article className={`recap-card${cardIndex===0?' is-featured':''}`} key={summaryKey(summary)}>
      <header><div><span className="recap-card-label">{before?'ARCHIVED RECAP':previous?'LAST COMPLETED MATCH':cardIndex===0?'LATEST INNINGS':'PREVIOUS INNINGS'}</span><h3>Innings: {summary.displayInnings||summary.innings}{summary.battingTeam&&<span>{summary.battingTeam}</span>}</h3></div><span className="recap-ai-tag">{summary.source==='ai'?<Sparkles size={12} aria-hidden="true"/>:<CheckCircle2 size={12} aria-hidden="true"/>}{summary.source==='ai'?'AI recap':summary.source==='scorecard'?'Scorecard recap':'Match recap'}</span></header>
      <ol>{summary.highlights.map((highlight,index)=><li key={index}><span className="recap-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</span><p>{highlight}</p></li>)}</ol>
      {summary.createdAt&&<footer><Clock3 size={12} aria-hidden="true"/><time dateTime={summary.createdAt}>{new Date(summary.createdAt).toLocaleDateString([],{day:'numeric',month:'short'})} at {new Date(summary.createdAt).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time><span>{summary.source==='ai'?'AI recap saved':'Completed innings'}</span></footer>}
    </article>)}</div>
  </section>;
}
