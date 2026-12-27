import {ChartNoAxesCombined,MessageCircle,Sparkles} from 'lucide-react';
import './LiveSummary.css';

export default function LiveSummary({match,connectionState,producer,lastUpdate,error,cached}) {
  const expectsProducer=match?.status==='live'&&(match.id==='demo'||match.simulation_managed&&match.simulation_enabled!==false);
  const score=match?.score,live=!cached&&match?.status==='live'&&(!match?.simulation_managed||match?.simulation_enabled!==false)&&connectionState==='live'&&producer?.healthy;
  const status=cached?'Saved score \u00b7 Not live':match?.status==='completed'?'Match complete':match?.simulation_managed&&match?.simulation_enabled===false?'Paused':live?'LIVE':connectionState==='connecting'||connectionState==='synchronizing'?'Connecting':'Reconnecting';
  const timestamp=lastUpdate?new Date(lastUpdate):null;
  return <aside className="live-summary" aria-label="Current demo score">
    <div className="live-summary-match"><span className="live-summary-label"><span className="live-summary-emblem" aria-hidden="true">●</span> MATCH CENTRE <span>SIMULATED</span></span><p>{match ? `${match.team1_name} vs ${match.team2_name}` : 'Loading demo match...'}</p></div>
    <div className="live-summary-score" role="status" aria-live="polite" aria-atomic="true">
      {score?<><strong>{score.runs}<span>/{score.wickets}</span></strong><div><p>Innings {match.display_innings||1} &middot; {score.overs} overs</p><small>RR {Number(score.runRate).toFixed(2)}{match.target!=null?` \u00b7 Target ${match.target}`:''}</small></div></>:<p>Score unavailable</p>}
    </div>
    <div className="live-summary-actions"><div className="live-summary-connection"><span className={`live-summary-state${live?' is-live':''}`}><i aria-hidden="true"/>{status}</span>{timestamp&&<time dateTime={timestamp.toISOString()} title={`Last score sync: ${timestamp.toLocaleString()}`}>Synced {timestamp.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time>}
      </div>
      <nav aria-label="Match sections"><a href="#prediction-panel"><ChartNoAxesCombined size={14} aria-hidden="true"/> Predict</a><a href="#chat-panel"><MessageCircle size={14} aria-hidden="true"/> Chat</a><a href="#ask-panel"><Sparkles size={14} aria-hidden="true"/> Ask the match</a></nav>
    </div>
    {(!cached&&expectsProducer&&producer?.healthy===false||error)&&<div className="live-summary-notice">{!cached&&expectsProducer&&producer?.healthy===false&&<p>Simulator unavailable. Showing the latest stored score.</p>}{error&&<p role="alert">{error}</p>}</div>}
  </aside>;
}
