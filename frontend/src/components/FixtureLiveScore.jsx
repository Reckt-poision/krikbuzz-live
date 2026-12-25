import {useEffect,useRef,useState} from 'react';
import api from '../services/api';
import {createMatchStream} from '../services/matchStream.mjs';
import './FixtureLiveScore.css';

export default function FixtureLiveScore({match}){
  const [latest,setLatest]=useState(null),[balls,setBalls]=useState([]),[card,setCard]=useState(null),[cardError,setCardError]=useState(''),[historyError,setHistoryError]=useState(''),[connection,setConnection]=useState('connecting');
  const [innings,setInnings]=useState([]),[selected,setSelected]=useState(''),[refresh,setRefresh]=useState(0),[cardLoading,setCardLoading]=useState(true);
  const cursor=useRef(match.last_seq);
  useEffect(()=>{
    const url=new URL('/ws',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';
    const stream=createMatchStream({url:url.href,matchId:String(match.id),initialSeq:cursor.current,onStatus:setConnection,
      onBall:ball=>{cursor.current=ball.seq;setLatest(ball);setBalls(previous=>[...previous.filter(item=>item.seq!==ball.seq),ball].sort((a,b)=>a.seq-b.seq).slice(-12));},idleTimeoutMs:match.simulation_enabled?10000:0});
    return()=>stream.close();
  },[match.id,match.simulation_enabled]);
  useEffect(()=>{
    const controller=new AbortController();let loading=false;
    async function load(){
      if(loading)return;loading=true;
      try{
        const response=await api.get(`/matches/${match.id}/balls?since=0&limit=12`,{signal:controller.signal,timeout:5000});
        if(!controller.signal.aborted){setBalls(previous=>[...new Map([...response.data.balls,...previous].map(ball=>[ball.seq,ball])).values()].sort((a,b)=>a.seq-b.seq).slice(-12));setHistoryError('');}
      }catch{if(!controller.signal.aborted)setHistoryError('Recent deliveries could not be loaded. Live deliveries will still appear when connected.');}
      finally{loading=false;}
    }
    void load();const timer=setInterval(load,5000);return()=>{controller.abort();clearInterval(timer);};
  },[match.id,refresh]);
  useEffect(()=>{
    const controller=new AbortController();let loading=false;
    async function load(){
      if(loading)return;loading=true;
      try{
        const {data}=await api.get(`/matches/${match.id}`,{signal:controller.signal,timeout:5000});
        if(controller.signal.aborted)return;setInnings(data.innings);
        const inningsId=selected?Number(selected):data.match.current_innings;
        if(!inningsId){setCardLoading(false);return;}
        const response=await api.get(`/scorecards/${inningsId}`,{signal:controller.signal,timeout:5000});
        if(!controller.signal.aborted){setCard(response.data);setCardError('');setCardLoading(false);}
      }catch{if(!controller.signal.aborted){setCardError('Player figures could not be loaded. Live scores continue independently.');setCardLoading(false);}}
      finally{loading=false;}
    }
    void load();const timer=setInterval(load,2000);return()=>{controller.abort();clearInterval(timer);};
  },[match.id,selected,refresh]);
  const current=latest&&latest.seq>match.last_seq?latest.score:match.score;
  const shown=card&&(!selected||card.innings_id===Number(selected))?card:null;
  const batters=shown?.scorecard.filter(player=>player.team_id===shown.batting_team_id)||[];
  const bowlers=shown?.scorecard.filter(player=>player.team_id===shown.bowling_team_id&&(Number(player.balls_bowled)>0||Number(player.runs_conceded)>0||Number(player.wickets_taken)>0))||[];
  return <section className="fixture-scorecard" aria-label="Fixture live scorecard">
    <h3>Live scorecard</h3><p role="status" aria-label="Fixture connection">{match.simulation_enabled?`Fixture stream ${connection.toUpperCase()}`:'Simulation paused. Scores are preserved.'}</p>
    <p className="fixture-score"><strong>{current?`${current.runs}/${current.wickets}`:'0/0'}</strong> &middot; {current?.overs||'0.0'} overs &middot; Run rate {current?.runRate||0}</p>
    <p>Innings {match.display_innings} &middot; {match.max_overs} overs per innings</p>
    <h3>Recent deliveries</h3>
    {historyError&&<p role="alert">{historyError}</p>}
    {balls.length?<ul className="recent-deliveries" aria-label="Fixture recent deliveries">{balls.map(ball=><li key={ball.seq}>#{ball.seq} &middot; {ball.outcome}</li>)}</ul>:<p role="status">{match.last_seq>0?'Loading recent deliveries...':'Waiting for the first delivery.'}</p>}
    <div className="fixture-figures-heading"><h3>Player scorecard</h3><button type="button" className="view-button" onClick={()=>setRefresh(value=>value+1)}>Refresh figures</button></div>
    {innings.length>1&&<label className="fixture-innings-picker">Scorecard innings <select value={selected} onChange={event=>{setSelected(event.target.value);setCardLoading(true);}}><option value="">Current innings</option>{innings.map(i=><option key={i.id} value={i.id}>Innings {i.display_innings||i.innings_number}</option>)}</select></label>}
    {cardError&&<p role="alert">{cardError} <button type="button" className="view-button" onClick={()=>setRefresh(value=>value+1)}>Retry scorecard</button></p>}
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
