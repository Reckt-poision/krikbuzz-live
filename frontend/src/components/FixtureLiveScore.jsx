import {useEffect,useState} from 'react';
import api from '../services/api';
import {createMatchStream} from '../services/matchStream.mjs';

export default function FixtureLiveScore({match}){
  const [latest,setLatest]=useState(null),[balls,setBalls]=useState([]),[card,setCard]=useState(null),[error,setError]=useState(''),[connection,setConnection]=useState('connecting');
  useEffect(()=>{
    const controller=new AbortController();let stream,loading=false;
    async function refresh(){
      if(loading)return;loading=true;
      try{
        const snapshot=(await api.get(`/matches/${match.id}`,{signal:controller.signal})).data;
        const inningsId=snapshot.match.current_innings;
        if(inningsId){const response=await api.get(`/scorecards/${inningsId}`,{signal:controller.signal});if(!controller.signal.aborted)setCard(response.data);}
        if(!stream){
          const history=(await api.get(`/matches/${match.id}/balls?since=0&limit=12`,{signal:controller.signal})).data.balls;
          if(controller.signal.aborted)return;
          setBalls(history.filter(ball=>ball.seq<=snapshot.match.last_seq));const url=new URL('/ws',location.href);url.protocol=location.protocol==='https:'?'wss:':'ws:';
          stream=createMatchStream({url:url.href,matchId:String(match.id),initialSeq:snapshot.match.last_seq,onStatus:setConnection,
            onBall:ball=>{setLatest(ball);setBalls(previous=>[...previous.filter(item=>item.seq!==ball.seq),ball].sort((a,b)=>a.seq-b.seq).slice(-12));},idleTimeoutMs:match.simulation_enabled?10000:0});
        }
        if(!controller.signal.aborted)setError('');
      }catch{if(!controller.signal.aborted)setError('Stored scorecard could not be refreshed. Live deliveries will continue when connected.');}
      finally{loading=false;}
    }
    void refresh();const timer=setInterval(refresh,2000);
    return()=>{controller.abort();stream?.close();clearInterval(timer);};
  },[match.id,match.simulation_enabled]);
  const current=latest&&latest.seq>match.last_seq?latest.score:match.score;
  return <section aria-label="Fixture live scorecard">
    <h3>Live scorecard</h3><p role="status">{match.simulation_enabled?`Fixture stream ${connection.toUpperCase()}`:'Simulation paused. Scores are preserved.'}</p>
    <p><strong>{current?`${current.runs}/${current.wickets}`:'0/0'}</strong> · {current?.overs||'0.0'} overs · Run rate {current?.runRate||0}</p>
    <p>Innings {match.display_innings} · {match.max_overs} overs per innings</p>
    {error&&<p role="alert">{error}</p>}
    <h3>Recent deliveries</h3><ul className="recent-deliveries" aria-label="Fixture recent deliveries">{balls.map(ball=><li key={ball.seq}>#{ball.seq} · {ball.outcome}</li>)}</ul>
    {card?<><h3>Stored player figures</h3><ul>{card.scorecard.filter(player=>player.balls_faced>0||player.wickets_taken>0||player.balls_bowled>0).map(player=><li key={player.player_id}>{player.player_name}: {player.runs_scored||0} runs ({player.balls_faced||0} balls), {player.wickets_taken||0} wickets</li>)}</ul></>:<p>Waiting for the first delivery.</p>}
  </section>;
}
