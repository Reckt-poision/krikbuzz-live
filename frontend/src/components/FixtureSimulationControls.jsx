import {CheckCircle2,Clock3,LoaderCircle,Pause,Play,Users,X} from 'lucide-react';

export default function FixtureSimulationControls({match,activeMatch,queuePosition,busy,pending,onAction,teamName}){
  const ready=match.team1_players>=11&&match.team2_players>=11;
  const overs=match.max_overs||20;
  const queued=Boolean(match.simulation_queued_at);
  const running=match.simulation_managed&&match.simulation_enabled;
  const paused=match.simulation_managed&&!match.simulation_enabled;
  const waiting=Boolean(activeMatch)||queuePosition>1;
  const saving=pending?.path===`/admin/fixtures/${match.id}/simulation`;
  const action=running?'pause':paused?'start':'queue';
  const label=running?'Pause simulation':paused?'Resume simulation':waiting?'Queue next':'Start simulation';
  const notice=queued?`Queue position ${queuePosition}. This fixture starts automatically when its turn arrives, even with automatic rotation off.`:
    running?'Live scoring is running. Fans can follow every delivery in Match Centre.':
    paused?'Scores are saved. Resume this match to continue; queued fixtures wait until it finishes.':
    !ready?'Complete both playing squads before starting. Your existing players will be kept.':
    activeMatch?`${teamName(activeMatch.team1_id)} v ${teamName(activeMatch.team2_id)} is ${activeMatch.simulation_managed&&!activeMatch.simulation_enabled?'paused':'live'}. Queue this fixture to play after it finishes.`:
    waiting?'Another fixture is already queued. Join the next-up queue to keep the scheduled order.':'Both squads are ready. Start this fixture and its live score will appear in Match Centre.';
  return <div className="admin-fixture-controls" aria-label={`Simulation controls for fixture ${match.id}`} aria-busy={saving}>
    <div className="admin-simulation-heading"><span className="admin-simulation-title">{queued?<Clock3 size={17} aria-hidden="true"/>:ready?<CheckCircle2 size={17} aria-hidden="true"/>:<Users size={17} aria-hidden="true"/>}{queued?'Next-up queue':running?'Simulation live':paused?'Simulation paused':ready?'Ready to play':'Squad setup'}</span><span className={`admin-status ${queued?'is-warning':ready?'is-good':''}`}>{queued?`Queued #${queuePosition}`:ready?'Squads ready':'Players needed'}</span></div>
    <div className="admin-simulation-meta"><span>{overs} {overs===1?'over':'overs'} per innings</span><span>Squads: {Math.min(match.team1_players,11)}/11 and {Math.min(match.team2_players,11)}/11</span>{match.simulation_managed&&<span>Delivery #{match.last_seq}</span>}</div>
    <p className="admin-simulation-notice">{notice}</p>
    <div className="admin-action-row">
      {!ready&&!match.simulation_managed&&<button className="admin-button is-secondary" type="button" disabled={busy} onClick={()=>onAction('prepare')}>{saving&&pending.action==='prepare'?<LoaderCircle size={16} className="admin-spinner" aria-hidden="true"/>:<Users size={16} aria-hidden="true"/>}{saving&&pending.action==='prepare'?'Preparing squads…':'Prepare simulation squads'}</button>}
      {queued?<button className="admin-button is-secondary" type="button" disabled={busy} onClick={()=>onAction('unqueue')}>{saving?<LoaderCircle size={16} className="admin-spinner" aria-hidden="true"/>:<X size={16} aria-hidden="true"/>}{saving?'Updating queue…':'Cancel queue'}</button>:
        <button className="admin-button" type="button" disabled={busy||!ready&&!match.simulation_managed} onClick={()=>onAction(action)}>{saving&&pending.action===action?<LoaderCircle size={16} className="admin-spinner" aria-hidden="true"/>:running?<Pause size={16} aria-hidden="true"/>:waiting&&!paused?<Clock3 size={16} aria-hidden="true"/>:<Play size={16} aria-hidden="true"/>}{saving&&pending.action===action?'Updating fixture…':label}</button>}
      {match.simulation_managed&&<a className="admin-button is-secondary" href="/#live-match">View live match</a>}
    </div>
    {queued&&<p className="admin-footnote">Cancel removes it from the next-up queue. Automatic rotation may still choose this fixture later.</p>}
  </div>;
}
