import { useEffect, useState } from "react";
import api from "../services/api";
import { createMatchStream } from "../services/matchStream.mjs";
import {readPublicDemo,savePublicDemo} from '../services/publicCache.mjs';
import {cachedFixtures,saveFixture} from '../services/fixtureCache.mjs';
function savedMatch(matchId){
  if(matchId==='demo')return readPublicDemo();
  const saved=cachedFixtures().find(entry=>String(entry.match.id)===String(matchId));
  return saved?{match:saved.match,scorecard:saved.card,cached:true,lastUpdate:saved.savedAt,currentBall:null,currentBowler:'',producer:null,connectionState:'offline',error:''}:null;
}

export function useDemoMatch(matchId='demo') {
  const [state, setState] = useState(()=>savedMatch(matchId)||({ match: null, scorecard: null,
    currentBall: null, currentBowler: "", connectionState: navigator.onLine?'connecting':'offline', producer: null, lastUpdate: null, error: "",cached:false }));
  useEffect(()=>{if(matchId==='demo'&&state.match?.id==='demo')savePublicDemo(state);else if(!state.cached&&state.scorecard?.scorecard&&state.match?.id===matchId)saveFixture(state.match,state.scorecard,cachedFixtures().find(entry=>entry.match.id===matchId)?.balls||[]);},[state,matchId]);
  useEffect(() => {
    let stopped = false, stream, version = 0, latestBall, refreshPending = false, starting = false;
    const abort = new AbortController();
    const status = connectionState => { if (!stopped) setState(current => ({ ...current, connectionState })); };
    // Coalesce replay into a single scorecard refresh. A late response must never
    // overwrite a newer ball or an innings transition.
    async function refresh() {
      if (stopped || refreshPending || !latestBall) return;
      refreshPending = true;
      const seen = version, ball = latestBall;
      try {
        const response = await api.get(`/scorecards/${ball.inningsId}`, { signal: abort.signal });
        if (!stopped && seen === version) setState(current => ({ ...current, scorecard: {
          ...response.data, summary: { ...response.data.summary, total_runs: ball.score.runs,
            wickets: ball.score.wickets, legal_balls: ball.score.legalBalls,
            overs: ball.score.overs, run_rate: ball.score.runRate }
        } }));
      } catch { /* Keep the last accepted score; retry on the next refresh. */ }
      finally {
        refreshPending = false;
        if (!stopped && seen !== version) void refresh();
      }
    }
    async function start() {
      if (stopped || starting || stream || !navigator.onLine) return;
      starting = true;
      try {
        const response = await api.get(`/matches/${matchId}`, { signal: abort.signal });
        if (stopped||!navigator.onLine) return;
        const saved=matchId==='demo'?readPublicDemo():null;
        const resume=Boolean(saved&&saved.match.last_seq<=response.data.match.last_seq);
        const match = resume?saved.match:response.data.match;
        let previous;
        if (match.last_seq&&!resume) {
          try {
            const history = await api.get(`/matches/${matchId}/balls?since=${match.last_seq - 1}`, { signal: abort.signal });
            previous = history.data.balls.find(ball => ball.seq === match.last_seq);
          } catch { /* The snapshot score remains usable; the stream retries newer balls. */ }
        }
        if (stopped) return;
        const innings = resume?{id:match.current_innings,batting_team_id:saved.scorecard?.batting_team_id,bowling_team_id:saved.scorecard?.bowling_team_id}:response.data.innings.find(i => i.id === match.current_innings) || response.data.innings.at(-1);
        latestBall = { inningsId: innings?.id, score: match.score };
        setState(current => ({ ...current, match,innings:response.data.innings,cached:resume, producer: response.data.producer, lastUpdate: resume?saved.lastUpdate:Date.now(), error: "",
          currentBowler: resume?saved.currentBowler:previous?.bowlerName || previous?.bowler || "",
          currentBall: previous ? { overNumber: previous.over, ballNumber: previous.delivery,
                outcome: previous.outcome, runs: previous.runs, isWicket: previous.wicket } : resume?saved.currentBall:null,
          scorecard: resume?saved.scorecard:match.score ? {
          innings_id: innings?.id, batting_team_id: innings?.batting_team_id,
          bowling_team_id: innings?.bowling_team_id,
          summary: { total_runs: match.score.runs, wickets: match.score.wickets,
            legal_balls: match.score.legalBalls, overs: match.score.overs, run_rate: match.score.runRate }
        } : null }));
        if (innings && match.score&&!resume) void refresh();
        const url = new URL(import.meta.env.VITE_WS_BASE_URL || "/ws", window.location.href);
        url.protocol = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
        stream = createMatchStream({ url, matchId: String(matchId), initialSeq: match.last_seq,
          onStatus: status,
          onEvent: message => {
            if(stopped)return;
            if(message.type==='ready'){setState(current=>({...current,cached:false,match:{...current.match,status:response.data.match.status},lastUpdate:Date.now()}));void refresh();}
            window.dispatchEvent(new CustomEvent("match-event", { detail: message }));
          },
          onBall: ball => {
            if(stopped)return;
            window.dispatchEvent(new CustomEvent('match-ball',{detail:ball}));
            latestBall = ball; version++;
            setState(current => ({ ...current,cached:false,
              match: { ...current.match, status: "live", last_seq: ball.seq, score: ball.score,
                current_innings: ball.inningsId, innings: ball.innings, display_innings: ball.displayInnings,
                cycle: ball.cycle, target: ball.target },
              scorecard: { ...(current.scorecard?.innings_id === ball.inningsId ? current.scorecard : {}),
                innings_id: ball.inningsId,
                batting_team_id: ball.battingTeamId, bowling_team_id: ball.bowlingTeamId,
                summary: { total_runs: ball.score.runs, wickets: ball.score.wickets,
                  legal_balls: ball.score.legalBalls, overs: ball.score.overs, run_rate: ball.score.runRate } },
              lastUpdate: Date.now(), error: "", currentBowler: ball.bowlerName || ball.bowler,
              currentBall: { overNumber: ball.over, ballNumber: ball.delivery,
                outcome: ball.outcome, runs: ball.runs, isWicket: ball.wicket }
            }));
            void refresh();
          }
        });
      } catch { if (!stopped) status("offline"); }
      finally { starting = false; }
    }
    async function heartbeat(){
      try{const response=await api.get(`/matches/${matchId}`,{signal:abort.signal});if(!stopped)setState(current=>({...current,producer:response.data.producer,innings:response.data.innings,match:current.match?.id===response.data.match.id?{...current.match,status:response.data.match.status,simulation_enabled:response.data.match.simulation_enabled}:current.match,error:''}));}
      catch(failure){if(!stopped){
        if(failure.response?.data?.code==='DATABASE_UNAVAILABLE'){
          stream?.close();stream=null;
          setState(current=>({...current,cached:Boolean(current.match),producer:null,connectionState:'offline',error:'Live data temporarily unavailable. Showing your saved score.'}));
        }else setState(current=>({...current,error:'Unable to reach the match server. Retrying.'}));
      }}
    }
    const retry=()=>{void heartbeat();if(!stream)void start();};
    const offline=()=>{stream?.close();stream=null;setState(current=>({...current,cached:Boolean(current.match),connectionState:'offline',producer:null,error:''}));};
    window.addEventListener('match-retry',retry);
    window.addEventListener('online',retry);window.addEventListener('offline',offline);
    void start();
    // REST remains available for current scorecards even after long idle periods.
    const timer = setInterval(() => { void heartbeat(); if (stream) void refresh(); else void start(); }, 5000);
    return () => { stopped = true; window.removeEventListener('match-retry',retry);window.removeEventListener('online',retry);window.removeEventListener('offline',offline); clearInterval(timer); abort.abort(); stream?.close(); };
  }, [matchId]);
  return String(state.match?.id)===String(matchId)?state:savedMatch(matchId)||{match:null,scorecard:null,currentBall:null,currentBowler:'',connectionState:'connecting',producer:null,lastUpdate:null,error:'',cached:false};
}
