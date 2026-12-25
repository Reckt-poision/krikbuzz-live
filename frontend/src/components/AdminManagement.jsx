import {useCallback,useEffect,useState} from 'react';
import api from '../services/api';

export default function AdminManagement({section='teams'}){
  const [records,setRecords]=useState(null),[chat,setChat]=useState([]),[error,setError]=useState(''),[status,setStatus]=useState(''),[busy,setBusy]=useState(false),[innings,setInnings]=useState(null),[scorecard,setScorecard]=useState(null);
  const load=useCallback(async(signal)=>{
    const [r,c]=await Promise.all([api.get('/admin/records',{signal}),api.get('/admin/chat',{signal})]);
    setRecords(r.data);setChat(c.data.messages);
  },[]);
  useEffect(()=>{const controller=new AbortController();
    const refresh=()=>load(controller.signal).catch(()=>{if(!controller.signal.aborted)setError('Management data unavailable. Try refreshing.');});
    void refresh();const timer=setInterval(refresh,5000);return()=>{controller.abort();clearInterval(timer);};
  },[load]);
  async function change(method,path,data,form){
    setBusy(true);setError('');setStatus('');
    try{await api[method](path,data);form?.reset();await load();window.dispatchEvent(new Event('fixtures-changed'));setStatus(path.endsWith('/simulation')?(data.action==='prepare'?'Simulation squads are ready. You can start the fixture.':data.action==='pause'?'Simulation paused. Scores are preserved.':'Simulation started. Open Live match to follow its score.'):'Administrative change saved.');}
    catch(failure){setError(failure.response?.data?.detail||'Unable to save. Try again.');}
    finally{setBusy(false);}
  }
  function submit(event,path,convert=value=>value){event.preventDefault();const form=event.currentTarget;void change('post',path,convert(Object.fromEntries(new FormData(form))),form);}
  if(!records)return <section className="admin-card"><p role="status">Loading management data...</p>{error&&<p role="alert">{error}</p>}</section>;
  const teamOptions=records.teams.map(team=><option key={team.id} value={team.id}>{team.name}</option>);
  const teamName=id=>records.teams.find(team=>team.id===id)?.name||id;
  return <div className="admin-management">{error&&<p className="admin-feedback is-error" role="alert">{error}</p>}{status&&<p className="admin-feedback is-success" role="status">{status}</p>}
    {section==='teams'&&<section className="admin-card"><div><h2>Teams and players</h2><p className="admin-section-description">Build squads for upcoming fixtures. Existing match squads stay protected.</p>
      <form onSubmit={event=>submit(event,'/admin/teams')}><fieldset disabled={busy}><legend>Create team</legend>
        <label>Team name <input name="name" required maxLength={100}/></label><label>Short code <input name="short_name" required minLength={2} maxLength={10} pattern="[A-Za-z0-9]+"/></label><button type="submit">Create team</button>
      </fieldset></form>
      <form onSubmit={event=>submit(event,'/admin/players',b=>({...b,team_id:Number(b.team_id)}))}><fieldset disabled={busy}><legend>Add player before a match starts</legend>
        <label>Player name <input name="name" required maxLength={100}/></label><label>Player team <select name="team_id" required>{teamOptions}</select></label>
        <label>Player role <select name="role"><option value="batter">Batter</option><option value="bowler">Bowler</option><option value="all-rounder">All-rounder</option><option value="wicketkeeper">Wicketkeeper</option></select></label><button type="submit">Add player</button>
      </fieldset></form>
      <details><summary>View teams and squads</summary>{records.teams.map(team=><div key={team.id}><h3>{team.name} ({team.short_name})</h3><p>{records.players.filter(player=>player.team_id===team.id).map(player=>`${player.name} (${player.role})`).join(', ')||'No players yet.'}</p><form onSubmit={event=>{event.preventDefault();void change('patch',`/admin/teams/${team.id}`,{name:new FormData(event.currentTarget).get('name')});}}><label>New name for {team.short_name} <input name="name" required maxLength={100}/></label><button disabled={busy}>Rename unused team</button></form></div>)}</details>
    </div></section>}
    {section==='fixtures'&&<section className="admin-card"><div><h2>Fixtures</h2><p>Create a fixture, prepare its squads, then start its simulation. Matches appear in the match centre automatically. Each simulation plays two innings and stops at the result.</p>
      <div className="admin-rotation"><h3>Automatic match rotation</h3><p>{records.rotation?.enabled?'Enabled: when the active custom match finishes, another ready fixture starts at random.':'Off: start fixtures manually.'} Ready scheduled fixtures take priority; an empty queue creates a fresh random pairing. Completed results are kept. Paused matches are never skipped.</p>
        <form onSubmit={event=>{event.preventDefault();void change('put','/admin/rotation',{enabled:!records.rotation?.enabled,max_overs:Number(new FormData(event.currentTarget).get('max_overs'))});}}><label>Default overs per rotating innings <input type="number" name="max_overs" min="1" max="20" defaultValue={records.rotation?.max_overs||5} required/></label><button disabled={busy}>{records.rotation?.enabled?'Stop after current match':'Enable automatic rotation'}</button></form>
        <p className="admin-footnote">{records.rotation?.started_matches||0} matches started automatically. Turning rotation off allows the running match to finish.</p>
      </div>
      <form onSubmit={event=>submit(event,'/admin/fixtures',b=>({...b,team1_id:Number(b.team1_id),team2_id:Number(b.team2_id),max_overs:Number(b.max_overs)}))}><fieldset disabled={busy}><legend>Create non-demo fixture</legend>
        <label>First team <select name="team1_id" required>{teamOptions}</select></label><label>Second team <select name="team2_id" required>{teamOptions}</select></label><label>Venue <input name="venue" required maxLength={255}/></label><label>Overs per innings <input name="max_overs" type="number" min="1" max="20" defaultValue="5" required/></label><button type="submit">Create fixture</button>
      </fieldset></form>
      <ul>{records.matches.map(match=><li key={match.id}>{teamName(match.team1_id)} v {teamName(match.team2_id)} - {match.status} {match.public_id==='demo'?'(protected demo)':''}<p>{match.venue}</p>
        {match.public_id!=='demo'&&!match.is_test&&['scheduled','live'].includes(match.status)&&<div className="admin-fixture-controls">
          <p>{match.max_overs||20} overs per innings · Squads: {match.team1_players}/11 and {match.team2_players}/11{match.simulation_managed?` · ${match.simulation_enabled?'Simulation running':'Simulation paused'} · Delivery #${match.last_seq}`:''}</p>
          {!match.simulation_managed&&<><button type="button" disabled={busy} onClick={()=>void change('post',`/admin/fixtures/${match.id}/simulation`,{action:'prepare'})}>Prepare simulation squads</button><p className="admin-footnote">Fills missing squad places with clearly named simulation players. Your existing players are kept; the first 11 form the playing squad.</p></>}
          <button type="button" disabled={busy||!match.simulation_managed&&(match.team1_players<11||match.team2_players<11)} onClick={()=>void change('post',`/admin/fixtures/${match.id}/simulation`,{action:match.simulation_enabled?'pause':'start'})}>{match.simulation_enabled?'Pause simulation':match.simulation_managed?'Resume simulation':'Start simulation'}</button>
        </div>}
        <button type="button" onClick={async()=>{try{setError('');setScorecard(null);const r=await api.get(`/innings/match/${match.id}`);setInnings(r.data.innings);}catch{setError('Innings unavailable.');}}}>View innings for fixture {match.id}</button>
        {match.public_id!=='demo'&&match.status==='scheduled'&&<form onSubmit={event=>{event.preventDefault();void change('patch',`/admin/fixtures/${match.id}`,{venue:new FormData(event.currentTarget).get('venue')});}}><label>Venue for fixture {match.id} <input name="venue" required maxLength={255}/></label><button disabled={busy}>Update venue</button></form>}
      </li>)}</ul>
      {innings&&<div><h3>Selected fixture innings</h3>{innings.length?innings.map(i=><p key={i.id}>Innings {i.innings_number}: {i.total_runs}/{i.wickets} <button type="button" onClick={async()=>{try{const r=await api.get(`/scorecards/${i.id}`);setScorecard(r.data);}catch{setError('Scorecard unavailable.');}}}>View scorecard {i.id}</button></p>):<p>No innings started.</p>}</div>}
      {scorecard&&<details open><summary>Stored scorecard</summary><p>{scorecard.summary.total_runs}/{scorecard.summary.wickets} in {scorecard.summary.overs} overs. Run rate {scorecard.summary.run_rate}.</p><ul>{scorecard.scorecard.map(player=><li key={player.player_id}>{player.player_name}: {player.runs_scored||0} runs, {player.balls_faced||0} balls; {player.wickets_taken||0} wickets</li>)}</ul><p>Extras: {scorecard.summary.total_extras}</p></details>}
    </div></section>}
    {section==='moderation'&&<section className="admin-card"><div><h2>Approved chat and restrictions</h2>{!chat.length?<p>No approved messages yet.</p>:<ul>{chat.map(message=><li key={message.id}><strong>{message.name}</strong>: {message.text}<p>{message.restricted?'Chat restricted':'Chat permitted'}</p><button type="button" disabled={busy} onClick={()=>{
      if(!window.confirm(`${message.restricted?'Restore':'Restrict'} chat access for ${message.name}?`))return;
      void change('put',`/admin/fans/${message.user_id}/chat-restriction`,{restricted:!message.restricted,reason:'Reviewed by administrator in chat dashboard'});
    }}>{message.restricted?'Restore':'Restrict'} chat for fan {message.user_id}</button></li>)}</ul>}</div></section>}
    {section==='activity'&&<section className="admin-card"><div><h2>Administrative actions</h2>{records.actions.length?<ol>{records.actions.map(action=><li key={action.id}>{action.actor}: {action.action} ({action.target_id}) at {action.created_at}</li>)}</ol>:<p>No administrative changes recorded.</p>}</div></section>}
  </div>;
}
