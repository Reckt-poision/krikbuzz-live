import {
  Trophy,
  Radio,
  Home,
  CalendarDays,
  BarChart3,
  ChevronRight,
  CircleDot,
  Clock,
  Menu
} from "lucide-react";

import { useEffect, useRef, useState } from "react";
import api from "./services/api";
import AdminDashboard from "./components/AdminDashboard";
import {cachedFixtures,saveFixture} from './services/fixtureCache.mjs';
import FixtureLiveScore from './components/FixtureLiveScore';
import AuthPanel from "./components/AuthPanel";
import PredictionPanel from "./components/PredictionPanel";
import ChatPanel from "./components/ChatPanel";
import MatchDialog from "./components/MatchDialog";
import LiveSummary from "./components/LiveSummary";
import MatchAI from './components/MatchAI';
import InstallApp from './components/InstallApp';
import InningsSummaries from './components/InningsSummaries';
import WicketNotifications from './components/WicketNotifications';
import { useDemoMatch } from "./hooks/useDemoMatch";

import "./App.css";
import "./quality.css";

function resultLabel(match, response) {
  if (!response) return "Loading result...";
  if (!response.result_available) return response.message || "Result unavailable";
  const winner = response.match?.winner_team_id;
  if (winner == null) return "Match tied";
  const team = Number(winner) === Number(match.team1_id)
    ? match.team1_name
    : Number(winner) === Number(match.team2_id) ? match.team2_name : null;
  return team ? `${team} ${response.message || "Won"}` : "Result unavailable";
}

function App() {
  const [user, setUser] = useState(null);
  const [online,setOnline]=useState(()=>navigator.onLine);
  const [databaseUnavailable,setDatabaseUnavailable]=useState(false);
  useEffect(()=>{const changed=()=>setOnline(navigator.onLine);window.addEventListener('online',changed);window.addEventListener('offline',changed);return()=>{window.removeEventListener('online',changed);window.removeEventListener('offline',changed);};},[]);
  const [adminOpen,setAdminOpen]=useState(()=>window.location.pathname === "/admin");
  useEffect(()=>{const syncRoute=()=>setAdminOpen(window.location.pathname==='/admin');window.addEventListener('popstate',syncRoute);return()=>window.removeEventListener('popstate',syncRoute);},[]);
  function leaveAdmin(){history.pushState(null,'','/');setAdminOpen(false);window.scrollTo(0,0);}
  const [menuOpen, setMenuOpen] = useState(false);
  const [reload, setReload] = useState(0);
  const scorecardRequest = useRef(0);
  const [storedMatches, setMatches] = useState(()=>cachedFixtures().map(entry=>entry.match));
  const [chosenFeatureMatchId,setFeatureMatchId]=useState(null);
  const activeMatchId=storedMatches.find(match=>match.id!=='demo'&&match.status==='live')?.id||(!online?storedMatches.find(match=>match.cached)?.id:null)||storedMatches.find(match=>match.auto_generated&&match.status==='completed')?.id||'demo';
  const featureMatchId=chosenFeatureMatchId&&storedMatches.some(match=>match.id===chosenFeatureMatchId)?chosenFeatureMatchId:activeMatchId;
  const { match: demo, scorecard, currentBall, currentBowler, connectionState, producer, lastUpdate, cached,innings:liveInnings,error: demoError } = useDemoMatch(activeMatchId);
  const actionsUnavailable=!online||cached||databaseUnavailable;
  const visibleMatches=storedMatches.filter(match=>activeMatchId==='demo'||match.id!=='demo');
  const activeSnapshot=visibleMatches.find(match=>match.id===demo?.id);
  const matches = demo ? [{...demo,simulation_enabled:activeSnapshot?.simulation_enabled??demo.simulation_enabled,status:cached?'cached':activeSnapshot?.status||demo.status}, ...visibleMatches.filter(match => match.id !== demo.id)] : visibleMatches;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [matchResults, setMatchResults] = useState({});
  const resultCache=useRef(new Map());
  const [selectedMatchSnapshot, setSelectedMatch] = useState(null);
  const selectedMatch = matches.find(match => match.id === selectedMatchSnapshot?.id) || selectedMatchSnapshot;
  const [selectedInnings, setSelectedInnings] = useState(null);
  const [inningsScorecard, setInningsScorecard] = useState(null);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  useEffect(() => {
    let stopped = false,fetching=false,firstRequest=true;
    const controller=new AbortController();
    const fetchMatches = async () => {
      if(!navigator.onLine){setLoading(false);return;}
      if(fetching)return;fetching=true;
      if(firstRequest)setLoading(true);
      try {
        const response = await api.get("/matches",{signal:controller.signal,timeout:10000});

        if (stopped) return;
        const matchList = response.data;
        setMatches(matchList);setError('');setDatabaseUnavailable(false);

        const completed = matchList.filter(
          (match) => match.status === "completed"
        );

        const results = {};

        for (const match of completed) {
          try {
            if(!resultCache.current.has(match.id)){
              const resultResponse = await api.get(`/matches/${match.database_id ?? match.id}/result`,{signal:controller.signal,timeout:10000});
              if(resultResponse.data.result_available)resultCache.current.set(match.id,resultResponse.data);
              results[match.id]=resultResponse.data;
            }else results[match.id]=resultCache.current.get(match.id);
          } catch { results[match.id] = {result_available:false,message:"Result temporarily unavailable"}; }
        }

        if (!stopped) setMatchResults(results);

      } catch(failure) {
        if (!stopped){const unavailable=failure.response?.data?.code==='DATABASE_UNAVAILABLE';setDatabaseUnavailable(unavailable);setError(unavailable?'Live match data is temporarily unavailable. Please try again shortly.':'Unable to load matches.');}
      } finally {
        fetching=false;firstRequest=false;
        if (!stopped) setLoading(false);
      }
    };

    fetchMatches();
    const timer=setInterval(fetchMatches,2000);
    window.addEventListener('fixtures-changed',fetchMatches);
    return () => { stopped = true;controller.abort();clearInterval(timer);window.removeEventListener('fixtures-changed',fetchMatches); };
  }, [reload]);

  const openInningsScorecard = async (innings) => {
    const request = ++scorecardRequest.current;
    setSelectedInnings(innings);
    setScorecardLoading(true);
    setInningsScorecard(null);

    try {
      const response = await api.get(
        `/scorecards/${innings.id}`
      );

      if (request === scorecardRequest.current){setInningsScorecard(response.data);if(selectedMatch?.simulation_managed)saveFixture(selectedMatch,response.data,[]);}
    } catch { /* The dialog displays a retryable error. */ } finally {
      if (request === scorecardRequest.current) setScorecardLoading(false);
    }
  };

  const currentRunRate = scorecard?.summary?.run_rate ?? "0.00";

  const currentScore = scorecard?.summary
    ? `${scorecard.summary.total_runs}/${scorecard.summary.wickets}`
    : "0/0";

  const currentOvers = scorecard?.summary?.overs ?? "0.0";

  const liveMatch = matches.find(match=>match.id===activeMatchId) || matches.find(
    (match) => match.status === "live"
  );

  function teamScore(teamId){
    if(scorecard?.batting_team_id===teamId)return `${currentScore} (${currentOvers} ov)`;
    const innings=liveInnings?.filter(i=>i.batting_team_id===teamId).at(-1);
    return innings?`${innings.total_runs}/${innings.wickets} (${innings.overs} ov)`:'Yet to bat';
  }

  return (
    <div className="app" id="home">
      <a className="skip-link" href="#main-content">Skip to match content</a>

      {/* NAVBAR */}
      <nav className="navbar" aria-label="Main navigation">
        <div className="brand">
          <div className="brand-icon">
            <Trophy size={23} />
          </div>
          <span>KRiK<span className="brand-highlight">BUZZ</span></span>
        </div>

        <div id="main-links" className={`nav-links${menuOpen ? " is-open" : ""}`} onClick={() => setMenuOpen(false)}>
          <a href={adminOpen?'/#home':'#home'}><Home size={17} aria-hidden="true" /> Home</a>
          <a href={adminOpen?'/#live-match':'#live-match'}><Radio size={17} aria-hidden="true" /> Live score</a>
          <a href={adminOpen?'/#prediction-panel':'#prediction-panel'}><BarChart3 size={17} aria-hidden="true" /> Predictions</a>
          <a href={adminOpen?'/#chat-panel':'#chat-panel'}>Fan chat</a>
        </div>

        <div className="nav-actions">
          <InstallApp />
          <AuthPanel onUserChange={setUser} offline={actionsUnavailable} />{user?.role === "admin" && <button className="account-button" disabled={actionsUnavailable} onClick={()=>{history.pushState(null,"","/admin");setAdminOpen(true);}}>Admin dashboard</button>}
        </div>

        <button className="mobile-menu" type="button" aria-label="Toggle navigation" aria-controls="main-links" aria-expanded={menuOpen} onClick={() => setMenuOpen(value => !value)}><Menu aria-hidden="true" /></button>
      </nav>

      {!adminOpen&&<LiveSummary match={liveMatch} connectionState={connectionState} producer={producer} lastUpdate={lastUpdate} error={demoError} cached={cached} />}
      {actionsUnavailable&&<p className="offline-notice" role="status">Showing the last saved public score while reconnecting. Predictions, chat and questions require a synchronized connection.</p>}

      {/* MAIN CONTENT */}
      <main className="container" id="main-content" tabIndex={-1}>
        {databaseUnavailable&&<section className="service-notice" aria-label="Match service status" role="status"><div><h2>Live match data is temporarily unavailable</h2><p>Your saved scorecards remain readable. Live scores, sign-in and match actions will return when the service reconnects.</p></div><button type="button" className="account-button" onClick={()=>setReload(value=>value+1)}>Check connection</button></section>}
        {adminOpen ? <fieldset className="online-actions" disabled={!online}><AdminDashboard user={user} onExit={leaveAdmin} /></fieldset> : <>

        <section className="welcome">
          <div>
            <p className="eyebrow">THE HOME OF CRICKET</p>
            <h1>Every ball. <span>Every moment.</span></h1>
            <p className="subtitle">
              Follow the game, experience the action and stay updated.
            </p>
          </div>

          <div className="live-indicator">
            <span></span> SIMULATED CRICKET
          </div>
        </section>

        {/* QUICK STATS */}
        <section className="stats-grid" aria-label="Match totals">

          <div className="stat-card">
            <div className="stat-icon"><Radio /></div>
            <div>
              <h2>Live Matches</h2>
              <p>{matches.filter(m => m.status === "live").length.toString().padStart(2, "0")}</p>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon"><CalendarDays /></div>
            <div>
              <h2>Upcoming</h2>
              <p>{matches.filter(m => m.status === "scheduled").length.toString().padStart(2, "0")}</p>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon"><Trophy /></div>
            <div>
              <h2>Completed</h2>
              <p>{matches.filter(m => m.status === "completed").length.toString().padStart(2, "0")}</p>
            </div>
          </div>

        </section>

        {error && demo && !databaseUnavailable && <p role="alert">{error} <button className="account-button" onClick={() => setReload(value => value + 1)}>Retry matches</button></p>}
        {/* MATCH CENTER */}
        <section className="section" id="match-centre" aria-label="Match centre">

          <div className="section-heading">
            <div>
              <p className="eyebrow">MATCH CENTRE</p>
              <h2>Explore Cricket</h2>
            </div>
          </div>

          {!loading && !error && !matches.length && <p>No matches scheduled yet.</p>}
          <div className="match-grid">

            {matches.map((match) => (

              <div className="match-card" key={match.id} data-match-id={match.id}>

                <div className="card-top">
                  {match.status === "live"||match.status==='cached'||match.id==='demo'&&cached ? (
                    <>
                      <span>{match.status==='cached'||match.id==='demo'&&cached?'SAVED SCORE':match.simulation_managed&&!match.simulation_enabled?'SIMULATION PAUSED':match.id === "demo" && !producer?.healthy ? "SIMULATOR PAUSED" : "LIVE MATCH"}</span>
                      <span className="live-dot"></span>
                    </>
                  ) : match.status === "completed" ? (
                    <>
                      <span>COMPLETED</span>
                      <Trophy size={17} />
                    </>
                  ) : (
                    <>
                      <span>UPCOMING</span>
                      <CalendarDays size={17} />
                    </>
                  )}
                </div>

                <h3>{match.team1_name} vs {match.team2_name}</h3>
                <p>{match.team1_name} vs {match.team2_name}</p>

                {match.status === "live"||match.status==='cached' ? (
                  <>
                    <div className="card-score">
                      <strong>{match.id === demo?.id && scorecard ? currentScore : match.score?`${match.score.runs}/${match.score.wickets}`:'0/0'}</strong>
                    </div>

                    <p className="muted">
                      {match.id === demo?.id && scorecard
                        ? `${currentOvers} Overs • RR ${currentRunRate}`
                        : match.score?`${match.score.overs} Overs · RR ${match.score.runRate}`:'Waiting for the first delivery'}
                    </p>

                    <button
                      className="view-button"
                      onClick={() => setSelectedMatch(match)}
                    >
                      View {
                        match.status === "completed"
                          ? "Result"
                          : (match.status === "live"||match.status==='cached')
                            ? "Scorecard"
                            : "Match"
                      }
                      <ChevronRight size={16} />
                    </button>
                  </>
                ) : match.status === "completed" ? (
                  <>
                    <div className="card-score">
                      <strong>
                        {resultLabel(match, matchResults[match.id])}
                      </strong>
                    </div>
                    <p className="muted">Match completed</p>
                    <button
                      className="view-button"
                      onClick={() => setSelectedMatch(match)}
                    >
                      View {
                        match.status === "completed"
                          ? "Result"
                          : (match.status === "live"||match.status==='cached')
                            ? "Scorecard"
                            : "Match"
                      }
                      <ChevronRight size={16} />
                    </button>
                  </>
                ) : (
                  <>
                    <div className="card-score">
                      <strong>{match.match_type}</strong>
                    </div>
                    <p className="muted">{match.venue}</p>
                    <button
                      className="view-button"
                      onClick={() => setSelectedMatch(match)}
                    >
                      View {
                        match.status === "completed"
                          ? "Result"
                          : (match.status === "live"||match.status==='cached')
                            ? "Scorecard"
                            : "Match"
                      }
                      <ChevronRight size={16} />
                    </button>
                  </>
                )}

              </div>

            ))}

          </div>
        </section>


        {/* FEATURED MATCH */}
        <section className="section" id="live-match" aria-label="Featured match">

          <div className="section-heading">
            <div>
              <p className="eyebrow">DON'T MISS THE ACTION</p>
              <h2>Featured Match</h2>
            </div>

            {liveMatch && (
              <span className="live-tag">
                <CircleDot size={13} /> {cached ? "SAVED SCORE" : liveMatch.status==='completed'?"MATCH COMPLETE":producer?.healthy ? "LIVE" : "SIMULATOR PAUSED"}
              </span>
            )}
          </div>

          {loading && !demo ? (
            <div className="featured-card">
              Loading matches...
            </div>
          ) : error && !demo ? (
            <div className="featured-card">
              <p role="alert">{error}</p><button className="account-button" onClick={() => setReload(value => value + 1)}>Retry matches</button>
            </div>
          ) : liveMatch ? (

            <div className="featured-card">

              <div className="match-info">
                <span role="status" aria-live="polite">WebSocket {connectionState.toUpperCase()}</span>
                <span>{liveMatch.match_type}</span>
              </div>

              <div className="teams">

                <div className="team">
                  <div className="team-logo csk">
                    {liveMatch.team1_name?.slice(0, 3).toUpperCase()}
                  </div>

                  <h3>{liveMatch.team1_name}</h3><p className="team-innings-score">{teamScore(liveMatch.team1_id)}</p><p className="muted">{scorecard?.batting_team_id===liveMatch.team1_id?'Batting':'Bowling'}</p>
                </div>

                <div className="score">
                  <h2>{scorecard ? currentScore : "Loading..."}</h2>

                  <p>
                    {scorecard ? `${currentOvers} Overs` : "Fetching score..."}
                  </p>

                  <p>Innings {liveMatch.display_innings||1}{liveMatch.target!=null?` \u00b7 Target ${liveMatch.target}`:''}</p>
                  <p className="muted">
                    Run Rate: {currentRunRate}
                  </p>

                  <p className="muted">
                    Bowling: {currentBowler || "Waiting for bowler..."}
                  </p>

                  <p className="muted">
                    Current Ball:{" "}
                    {currentBall
                      ? `${currentBall.overNumber}.${currentBall.ballNumber} (${currentBall.outcome})`
                      : "Waiting..."}
                  </p>

                  <span>VS</span>
                </div>

                <div className="team">
                  <div className="team-logo mi">
                    {liveMatch.team2_name?.slice(0, 3).toUpperCase()}
                  </div>

                  <h3>{liveMatch.team2_name}</h3><p className="team-innings-score">{teamScore(liveMatch.team2_id)}</p><p className="muted">{scorecard?.batting_team_id===liveMatch.team2_id?'Batting':'Bowling'}</p>
                </div>

              </div>

              {liveMatch.simulation_managed&&<details className="featured-figures"><summary>Batting &amp; bowling scorecard</summary><FixtureLiveScore key={liveMatch.id} match={liveMatch}/></details>}
              <div className="match-footer">
                <span>
                  <Clock size={15} />
                  {liveMatch.venue}
                </span>

                <span>Match ID: {liveMatch.id}</span>
              </div>

            </div>

          ) : (
            <div className="featured-card">
              No live matches currently.
            </div>
          )}

        </section>

        <section className="fan-panel match-feature-picker" aria-label="Choose match for voice and wicket alerts"><div><p className="fan-eyebrow">FOLLOW YOUR MATCH</p><h2>Match features</h2><p>Choose a match for commentary, voice questions and wicket alerts.</p></div><label>Interactive match <select value={featureMatchId} onChange={event=>setFeatureMatchId(event.target.value)}>{activeMatchId==='demo'&&<option value="demo">Delhi Capitals vs Rajasthan Royals (Demo)</option>}{matches.filter(match=>match.simulation_managed).map(match=><option key={match.id} value={match.id}>{match.team1_name} vs {match.team2_name} (#{match.id})</option>)}</select></label></section>
        <fieldset className="online-actions" disabled={!online||(featureMatchId==='demo'&&cached)}><MatchAI key={featureMatchId} matchId={featureMatchId}/></fieldset>

        {cached&&scorecard&&<section className="prediction-panel" aria-label="Saved public scorecard"><div><h2>Saved scorecard</h2><p>Stored public data, not a live score. Last synchronized {lastUpdate?new Date(lastUpdate).toLocaleString():'unknown'}.</p><p>{scorecard.summary.total_runs}/{scorecard.summary.wickets} in {scorecard.summary.overs} overs</p></div><ul>{scorecard.scorecard?.length?scorecard.scorecard.map(player=><li key={player.player_id}>{player.player_name}: {player.runs_scored||0} runs from {player.balls_faced||0} balls; {player.wickets_taken||0} wickets</li>):<li>No saved player figures available.</li>}</ul></section>}
        <fieldset className="online-actions" disabled={!online}><WicketNotifications key={featureMatchId} user={user} matchId={featureMatchId} matchName={featureMatchId==='demo'?'the demo match':matches.find(match=>match.id===featureMatchId)?.team1_name+' vs '+matches.find(match=>match.id===featureMatchId)?.team2_name}/></fieldset>
        <fieldset className="online-actions" disabled={actionsUnavailable}>
        <InningsSummaries key={`summaries:${activeMatchId}`} matchId={activeMatchId} />

        <PredictionPanel key={`predictions:${activeMatchId}`} user={user} matchId={activeMatchId} />
        <ChatPanel key={`chat:${activeMatchId}`} user={user} matchId={activeMatchId} />
        </fieldset>
        {/* MATCH DETAILS POPUP */}
        {selectedMatch && (
          <MatchDialog onClose={() => { scorecardRequest.current++; setSelectedMatch(null); setSelectedInnings(null); setInningsScorecard(null); }}>

              <button
                className="modal-close"
                aria-label="Close match details"
                onClick={() => { scorecardRequest.current++; setSelectedMatch(null); setSelectedInnings(null); setInningsScorecard(null); }}
              >
                ✕
              </button>

              <p className="eyebrow">
                {selectedMatch.status.toUpperCase()} MATCH
              </p>

              <h2 id="match-detail-title">
                {selectedMatch.team1_name}
                {" vs "}
                {selectedMatch.team2_name}
              </h2>

              <p className="muted">
                {selectedMatch.match_type} • {selectedMatch.venue}
              </p>

              {selectedMatch.status === "completed" && (
                <>
                  <h3>Match Result</h3>

                  <p>
                    Result:{" "}
                    <strong>
                      {resultLabel(selectedMatch, matchResults[selectedMatch.id])}
                    </strong>
                  </p>

                  {matchResults[selectedMatch.id]?.innings?.map((innings) => (
                    <button
                      type="button"
                      className="innings-detail"
                      key={innings.id}
                      onClick={() => openInningsScorecard(innings)}
                    >
                      <div>
                        <h4>{innings.batting_team}</h4>
                        <span>View full scorecard →</span>
                      </div>

                      <p>
                        {innings.total_runs}/{innings.wickets}
                        {" • "}
                        {innings.overs} Overs
                      </p>
                    </button>
                  ))}

                  {/* DETAILED INNINGS SCORECARD */}

                  {selectedInnings && (
                    <div className="detailed-scorecard">

                      <button
                        className="back-button"
                        onClick={() => {
                          scorecardRequest.current++; setSelectedInnings(null);
                          setInningsScorecard(null);
                        }}
                      >
                        ← Back to Match Result
                      </button>

                      {scorecardLoading ? (
                        <p>Loading scorecard...</p>
                      ) : inningsScorecard ? (
                        <>
                          <div className="scorecard-header">
                            <p className="eyebrow">FULL SCORECARD</p>

                            <h2>
                              {selectedInnings.batting_team}
                            </h2>

                            <h1>
                              {inningsScorecard.summary.total_runs}/
                              {inningsScorecard.summary.wickets}
                            </h1>

                            <p>
                              {inningsScorecard.summary.overs} Overs
                              {" • "}
                              Run Rate: {inningsScorecard.summary.run_rate}
                            </p>
                          </div>

                          {/* BATTING TABLE */}

                          <h3>Batting</h3>

                          <div className="scorecard-table-wrapper">
                            <table className="scorecard-table">
                              <thead>
                                <tr>
                                  <th>Batter</th>
                                  <th>Dismissal</th>
                                  <th>R</th>
                                  <th>B</th>
                                  <th>4s</th>
                                  <th>6s</th>
                                  <th>SR</th>
                                </tr>
                              </thead>

                              <tbody>
                                {inningsScorecard.scorecard
                                  .filter(player =>
                                    Number(player.balls_faced) > 0 ||
                                    Number(player.runs_scored) > 0
                                  )
                                  .map(player => (
                                    <tr key={player.player_id}>
                                      <td>{player.player_name}</td>
                                      <td>
                                        {player.dismissal_type ? (
                                          <span className="dismissal-text">
                                            {player.dismissal_type}
                                            {player.bowler_name
                                              ? ` b ${player.bowler_name}`
                                              : ""}
                                          </span>
                                        ) : (
                                          <span className="not-out-badge">
                                            NOT OUT
                                          </span>
                                        )}
                                      </td>
                                      <td>{player.runs_scored}</td>
                                      <td>{player.balls_faced}</td>
                                      <td>{player.fours}</td>
                                      <td>{player.sixes}</td>
                                      <td>{player.strike_rate}</td>
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>

                          {/* BOWLING TABLE */}

                          <h3>Bowling</h3>

                          <div className="scorecard-table-wrapper">
                            <table className="scorecard-table">
                              <thead>
                                <tr>
                                  <th>Bowler</th>
                                  <th>O</th>
                                  <th>Runs</th>
                                  <th>W</th>
                                  <th>Econ</th>
                                </tr>
                              </thead>

                              <tbody>
                                {inningsScorecard.scorecard
                                  .filter(player =>
                                    Number(player.balls_bowled) > 0 ||
                                    Number(player.wickets_taken) > 0
                                  )
                                  .map(player => (
                                    <tr key={player.player_id}>
                                      <td>{player.player_name}</td>
                                      <td>{player.overs_bowled}</td>
                                      <td>{player.runs_conceded}</td>
                                      <td>{player.wickets_taken}</td>
                                      <td>{player.economy_rate}</td>
                                    </tr>
                                  ))}
                              </tbody>
                            </table>
                          </div>

                          {/* EXTRAS */}

                          <h3>Extras</h3>

                          <div className="extras-box">
                            <span>Wides: {inningsScorecard.extras.wides}</span>
                            <span>No Balls: {inningsScorecard.extras.no_balls}</span>
                            <span>Byes: {inningsScorecard.extras.byes}</span>
                            <span>Leg Byes: {inningsScorecard.extras.leg_byes}</span>
                            <strong>
                              Total: {inningsScorecard.extras.total_extras}
                            </strong>
                          </div>

                          {/* FALL OF WICKETS */}

                          <h3>Fall of Wickets</h3>

                          {inningsScorecard.fall_of_wickets.length > 0 ? (
                            inningsScorecard.fall_of_wickets.map(wicket => (
                              <p key={wicket.wicket_number} className="wicket-row">
                                {wicket.wicket_number}. {wicket.player_name}
                                {" — "}
                                {wicket.team_score} runs
                                {" ("}
                                {wicket.over_number}.{wicket.ball_number}
                                {")"}
                              </p>
                            ))
                          ) : (
                            <p className="muted">No wickets fallen.</p>
                          )}

                        </>
                      ) : (
                        <p role="alert">Unable to load scorecard. <button className="account-button" onClick={() => openInningsScorecard(selectedInnings)}>Retry scorecard</button></p>
                      )}

                    </div>
                  )}
                </>
              )}

              {selectedMatch.status === "live" && selectedMatch.id === demo?.id && scorecard && (
                <>
                  <h3>Live Scorecard</h3>

                  <div className="live-score-summary">
                    <h2>
                      {scorecard.summary.total_runs}/
                      {scorecard.summary.wickets}
                    </h2>

                    <p>Overs: {scorecard.summary.overs}</p>
                    <p>Run Rate: {scorecard.summary.run_rate}</p>
                  </div>

                  <h3>Batting – {
                    selectedMatch.team1_id === scorecard.batting_team_id
                      ? selectedMatch.team1_name
                      : selectedMatch.team2_name
                  }</h3>

                  <div className="scorecard-table-wrapper">
                    <table className="scorecard-table">
                      <thead>
                        <tr>
                          <th>Batter</th>
                          <th>R</th>
                          <th>B</th>
                          <th>4s</th>
                          <th>6s</th>
                          <th>SR</th>
                        </tr>
                      </thead>

                      <tbody>
                        {(scorecard.scorecard || [])
                          .filter(player =>
                            player.team_id === scorecard.batting_team_id
                          )
                          .map(player => (
                            <tr key={player.player_id}>
                              <td>
                                <strong>{player.player_name}</strong>
                                <br />
                                <small>
                                  {player.dismissal_type
                                    ? `Out (${player.dismissal_type})`
                                    : player.balls_faced > 0
                                      ? "Not out"
                                      : "Yet to bat"}
                                </small>
                              </td>
                              <td>{player.runs_scored}</td>
                              <td>{player.balls_faced}</td>
                              <td>{player.fours}</td>
                              <td>{player.sixes}</td>
                              <td>{player.strike_rate}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  <h3>Bowling – {
                    selectedMatch.team1_id === scorecard.bowling_team_id
                      ? selectedMatch.team1_name
                      : selectedMatch.team2_name
                  }</h3>

                  <div className="scorecard-table-wrapper">
                    <table className="scorecard-table">
                      <thead>
                        <tr>
                          <th>Bowler</th>
                          <th>O</th>
                          <th>R</th>
                          <th>W</th>
                          <th>ECON</th>
                        </tr>
                      </thead>

                      <tbody>
                        {(scorecard.scorecard || [])
                          .filter(player =>
                            player.team_id === scorecard.bowling_team_id &&
                            Number(player.balls_bowled) > 0
                          )
                          .map(player => (
                            <tr key={player.player_id}>
                              <td>{player.player_name}</td>
                              <td>{player.overs_bowled}</td>
                              <td>{player.runs_conceded}</td>
                              <td>{player.wickets_taken}</td>
                              <td>{player.economy_rate}</td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  </div>

                  <h3>Extras</h3>
                  <p>
                    Total: {(scorecard.extras || {}).total_extras}
                    {" ( "}
                    W: {(scorecard.extras || {}).wides},
                    NB: {(scorecard.extras || {}).no_balls},
                    B: {(scorecard.extras || {}).byes},
                    LB: {(scorecard.extras || {}).leg_byes}
                    {" )"}
                  </p>

                  <h3>Fall of Wickets</h3>

                  {(scorecard.fall_of_wickets || []).length > 0 ? (
                    (scorecard.fall_of_wickets || []).map(wicket => (
                      <p key={wicket.wicket_number}>
                        {wicket.wicket_number}. {wicket.player_name}
                        {" – "}
                        {wicket.team_score}
                        {" ("}
                        {wicket.over_number}.{wicket.ball_number}
                        {")"}
                      </p>
                    ))
                  ) : (
                    <p>No wickets yet.</p>
                  )}
                </>
              )}

              {['live','cached'].includes(selectedMatch.status)&&selectedMatch.simulation_managed&&<FixtureLiveScore key={selectedMatch.id} match={selectedMatch}/>}
              {selectedMatch.status === "live" && !selectedMatch.simulation_managed && (selectedMatch.id !== demo?.id || !scorecard) && <p role="status">Live scorecard is unavailable for this match.</p>}

              {selectedMatch.status === "scheduled" && (
                <>
                  <h3>Match Information</h3>
                  <p>Match has not started yet.</p>
                  <p>Venue: {selectedMatch.venue}</p>
                </>
              )}

          </MatchDialog>
        )}

        </>}
      </main>

      <footer>
        <div className="brand">
          KRiK<span className="brand-highlight">BUZZ</span>
        </div>
        <p>Every ball tells a story.</p>
        <p className="copyright">© 2026 Krikbuzz Live</p>
      </footer>

    </div>
  );
}

export default App;
