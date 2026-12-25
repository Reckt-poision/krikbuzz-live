import {useEffect,useRef,useState} from 'react';
import {readFixture} from '../services/fixtureReads.mjs';
import {RefreshCw,Clock3} from 'lucide-react';
import {createMatchStream} from '../services/matchStream.mjs';
import './FixtureLiveScore.css';
import {cachedFixtures,saveFixture} from '../services/fixtureCache.mjs';

export default function FixtureLiveScore({match}){
  const [saved]=useState(()=>cachedFixtures().find(entry=>entry.match.id===match.id));
  const [online,setOnline]=useState(()=>navigator.onLine);
  useEffect(()=>{const changed=()=>setOnline(navigator.onLine);window.addEventListener('online',changed);window.addEventListener('offline',changed);return()=>{window.removeEventListener('online',changed);window.removeEventListener('offline',changed);};},[]);
  const [latest,setLatest]=useState(null),[balls,setBalls]=useState(saved?.balls||[]),[card,setCard]=useState(saved?.card||null),[cardError,setCardError]=useState(''),[historyError,setHistoryError]=useState(''),[connection,setConnection]=useState('connecting');
  const [innings,setInnings]=useState([]),[selected,setSelected]=useState(''),[refresh,setRefresh]=useState(0),[cardLoading,setCardLoading]=useState(true);
  const cursor=useRef(match.last_seq);
  const [figuresAt,setFiguresAt]=useState(saved?new Date(saved.savedAt):null);
  useEffect(()=>{if(online&&!match.cached&&card&&figuresAt)saveFixture(match,card,balls,globalThis.localStorage,figuresAt.getTime());},[match,card,balls,online,figuresAt]);
  useEffect(()=>{
    if(!online)return;
    const url=new URL('/ws',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';
    const stream=createMatchStream({url:url.href,matchId:String(match.id),initialSeq:cursor.current,onStatus:setConnection,
      onBall:ball=>{cursor.current=ball.seq;setLatest(ball);setBalls(previous=>[...previous.filter(item=>item.seq!==ball.seq),ball].sort((a,b)=>a.seq-b.seq).slice(-12));},idleTimeoutMs:match.simulation_enabled?10000:0});
    return()=>stream.close();
  },[match.id,match.simulation_enabled,online]);
  useEffect(()=>{
    if(!online)return;
    const controller=new AbortController();let loading=false;
    async function load(){
      if(loading)return;loading=true;
      try{
        const response=await readFixture(`/matches/${match.id}/balls?since=0&limit=12`);
        if(!controller.signal.aborted){setBalls(previous=>[...new Map([...response.data.balls,...previous].map(ball=>[ball.seq,ball])).values()].sort((a,b)=>a.seq-b.seq).slice(-12));setHistoryError('');}
      }catch{if(!controller.signal.aborted)setHistoryError('Recent deliveries could not be loaded. Live deliveries will still appear when connected.');}
      finally{loading=false;}
    }
    void load();const timer=setInterval(load,5000);return()=>{controller.abort();clearInterval(timer);};
  },[match.id,refresh,online]);
  useEffect(()=>{
    if(!online)return;
    const controller=new AbortController();let loading=false;
    async function load(){
      if(loading)return;loading=true;
      try{
        const {data}=await readFixture(`/matches/${match.id}`);
        if(controller.signal.aborted)return;setInnings(data.innings);
        const inningsId=selected?Number(selected):data.match.current_innings;
        if(!inningsId){setCardLoading(false);return;}
        const response=await readFixture(`/scorecards/${inningsId}`);
        if(!controller.signal.aborted){setCard(response.data);setFiguresAt(new Date());setCardError('');setCardLoading(false);}
      }catch{if(!controller.signal.aborted){setCardError('Player figures could not be loaded. Live scores continue independently.');setCardLoading(false);}}
      finally{loading=false;}
    }
    void load();const timer=setInterval(load,5000);return()=>{controller.abort();clearInterval(timer);};
  },[match.id,selected,refresh,online]);
  const current=latest&&latest.seq>match.last_seq?latest.score:match.score;
  const activeInnings=selected?Number(selected):latest&&latest.seq>match.last_seq?latest.inningsId:match.current_innings;
  const shown=card&&(!activeInnings||card.innings_id===activeInnings)?card:null;
  const batters=shown?.scorecard.filter(player=>player.team_id===shown.batting_team_id)||[];
  const bowlers=shown?.scorecard.filter(player=>player.team_id===shown.bowling_team_id&&(Number(player.balls_bowled)>0||Number(player.runs_conceded)>0||Number(player.wickets_taken)>0))||[];
  return <section className="fixture-scorecard" aria-label="Fixture live scorecard">
    <h3>{!online?'Saved scorecard':'Live scorecard'}</h3><p role="status" aria-label="Fixture connection">{!online?'Offline · Saved public scorecard, not live.':match.simulation_enabled?`Fixture stream ${connection.toUpperCase()}`:'Simulation paused or completed. Scores are preserved.'}</p>
    <p className="fixture-score"><strong>{current?`${current.runs}/${current.wickets}`:'0/0'}</strong> &middot; {current?.overs||'0.0'} overs &middot; Run rate {current?.runRate||0}</p>
    <p>Innings {match.display_innings} &middot; {match.max_overs} overs per innings</p>
    <h3>Recent deliveries</h3>
    {historyError&&(balls.length?<p className="fixture-sync-note" role="status">History sync delayed. Showing the latest received deliveries; retrying automatically.</p>:<p role="alert">{historyError}</p>)}
    {balls.length?<ul className="recent-deliveries fixture-deliveries" aria-label="Fixture recent deliveries">{balls.map(ball=><li className={ball.wicket?'is-wicket':Number(ball.runs)>=4?'is-boundary':''} key={ball.seq}><span>#{ball.seq}</span><strong>{ball.outcome}</strong></li>)}</ul>:<p role="status">{match.last_seq>0?'Loading recent deliveries...':'Waiting for the first delivery.'}</p>}
    <div className="fixture-figures-heading"><div><h3>Player scorecard</h3>{figuresAt&&<small className="fixture-updated"><Clock3 size={12} aria-hidden="true"/> Updated {figuresAt.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit'})}</small>}</div><button type="button" className="view-button" disabled={!online} onClick={()=>setRefresh(value=>value+1)}><RefreshCw size={14} aria-hidden="true"/> Refresh figures</button></div>
    {innings.length>1&&<label className="fixture-innings-picker">Scorecard innings <select value={selected} onChange={event=>{setSelected(event.target.value);setCardLoading(true);}}><option value="">Current innings</option>{innings.map(i=><option key={i.id} value={i.id}>Innings {i.display_innings||i.innings_number}</option>)}</select></label>}
    {cardError&&(shown?<p className="fixture-sync-note" role="status">Figures refresh delayed. Showing saved figures from {figuresAt?.toLocaleTimeString()||'the previous update'}; retrying automatically.</p>:<p role="alert">{cardError} <button type="button" className="view-button" onClick={()=>setRefresh(value=>value+1)}>Retry scorecard</button></p>)}
    {!shown&&<p role="status">{cardLoading?'Loading batting and bowling figures...':cardError?'Scorecard unavailable. Please retry.':match.last_seq>0?'Preparing the stored scorecard...':'Player figures will appear after the first delivery.'}</p>}
    {shown&&<>
      <p className="fixture-figures-summary">Stored figures: {shown.summary.total_runs}/{shown.summary.wickets} in {shown.summary.overs} overs</p>
      <div className="scorecard-table-wrapper"><table className="scorecard-table"><caption>Batting</caption><thead><tr><th scope="col">Batter</th><th scope="col">R</th><th scope="col">B</th><th scope="col">4s</th><th scope="col">6s</th><th scope="col">SR</th></tr></thead><tbody>{batters.map(player=><tr key={player.player_id}><th scope="row">{player.player_name}<small>{player.dismissal_type?`${player.dismissal_type}${player.bowler_name?` b ${player.bowler_name}`:''}`:Number(player.balls_faced)>0||Number(player.runs_scored)>0?'Not out':'Yet to bat'}</small></th><td>{player.runs_scored}</td><td>{player.balls_faced}</td><td>{player.fours}</td><td>{player.sixes}</td><td>{player.strike_rate}</td></tr>)}</tbody></table></div>
      <div className="scorecard-table-wrapper"><table className="scorecard-table"><caption>Bowling</caption><thead><tr><th scope="col">Bowler</th><th scope="col">O</th><th scope="col">R</th><th scope="col">W</th><th scope="col">Econ</th></tr></thead><tbody>{bowlers.map(player=><tr key={player.player_id}><th scope="row">{player.player_name}</th><td>{player.overs_bowled}</td><td>{player.runs_conceded}</td><td>{player.wickets_taken}</td><td>{player.economy_rate}</td></tr>)}</tbody></table>{!bowlers.length&&<p>No bowling figures recorded yet.</p>}</div>
      <p className="fixture-extras">Extras: {shown.extras.total_extras} (Wd {shown.extras.wides}, Nb {shown.extras.no_balls}, B {shown.extras.byes}, Lb {shown.extras.leg_byes})</p>
      <h3>Fall of wickets</h3>{shown.fall_of_wickets.length?<ol>{shown.fall_of_wickets.map(wicket=><li key={wicket.wicket_number}>{wicket.team_score}/{wicket.wicket_number} &mdash; {wicket.player_name}, {wicket.over_number}.{wicket.ball_number}</li>)}</ol>:<p>No wickets recorded.</p>}
    </>}
  </section>;
}
