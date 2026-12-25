import {ArrowUpRight,RefreshCw} from 'lucide-react';
import './LiveSummary.css';

export default function LiveSummary({match,connectionState,producer,lastUpdate,error,cached}) {
  const score=match?.score,live=!cached&&connectionState==='live'&&producer?.healthy;
  const status=cached?'Saved score \u00b7 Not live':live?'Live connection':connectionState==='connecting'||connectionState==='synchronizing'?'Connecting':'Reconnecting';
  const timestamp=lastUpdate?new Date(lastUpdate):null;
  return <aside className="live-summary" aria-label="Current demo score">
    <div className="live-summary-match"><span className="live-summary-label">SIMULATED CRICKET <span>DEMO</span></span><p>{match ? `${match.team1_name} vs ${match.team2_name}` : 'Loading demo match...'}</p></div>
    <div className="live-summary-score" role="status" aria-live="polite" aria-atomic="true">
      {score?<><strong>{score.runs}<span>/{score.wickets}</span></strong><div><p>Innings {match.display_innings||1} &middot; {score.overs} overs</p><small>RR {Number(score.runRate).toFixed(2)}{match.target!=null?` \u00b7 Target ${match.target}`:''}</small></div></>:<p>Score unavailable</p>}
    </div>
    <div className="live-summary-actions"><div className="live-summary-connection"><span className={`live-summary-state${live?' is-live':''}`}><i aria-hidden="true"/>{status}</span>{timestamp&&<time dateTime={timestamp.toISOString()} title={`Last score sync: ${timestamp.toLocaleString()}`}>Synced {timestamp.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>}
      <button className="live-summary-retry" type="button" onClick={()=>window.dispatchEvent(new Event('match-retry'))}><RefreshCw size={13} aria-hidden="true"/>{live?'Refresh':'Retry connection'}</button></div>
      <nav aria-label="Match sections"><a href="#prediction-panel">Predict <ArrowUpRight size={12} aria-hidden="true"/></a><a href="#chat-panel">Chat <ArrowUpRight size={12} aria-hidden="true"/></a><a href="#ask-panel">Ask the match <ArrowUpRight size={12} aria-hidden="true"/></a></nav>
    </div>
    {(!cached&&!producer?.healthy||error)&&<div className="live-summary-notice">{!cached&&!producer?.healthy&&<p>Simulator unavailable. Showing the latest stored score.</p>}{error&&<p role="alert">{error}</p>}</div>}
  </aside>;
}
