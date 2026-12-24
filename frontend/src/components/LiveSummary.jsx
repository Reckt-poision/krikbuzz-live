export default function LiveSummary({match,connectionState,producer,lastUpdate,error,cached}) {
  const score=match?.score;
  return <aside className="live-summary" aria-label="Current demo score">
    <div><strong>Demo · Simulated cricket</strong><p>{match ? `${match.team1_name} vs ${match.team2_name}` : 'Loading demo match…'}</p></div>
    <p role="status" aria-live="polite" aria-atomic="true">{score ? `Innings ${match.innings || 1} (global): ${score.runs}/${score.wickets} · ${score.overs} overs · RR ${score.runRate}` : 'Score unavailable'}{match?.target != null ? ` · Target ${match.target}` : ''}</p>
    <div><span>{cached?'Saved score · Not live':connectionState==='live' && producer?.healthy ? 'Live connection' : `${connectionState} · Score may be stale`}</span>{!cached&&!producer?.healthy&&<p>Simulator unavailable; stored score may be stale</p>}{error&&<p role="alert">{error}</p>}{lastUpdate&&<small>Last score sync: {new Date(lastUpdate).toLocaleString()}</small>}<button type="button" onClick={()=>window.dispatchEvent(new Event('match-retry'))}>Retry connection</button><nav aria-label="Match sections"><a href="#prediction-panel">Predict</a><a href="#chat-panel">Chat</a><a href="#ask-panel">Ask</a></nav></div>
  </aside>;
}
