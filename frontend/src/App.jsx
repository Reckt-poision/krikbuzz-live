import {
  Trophy,
  Radio,
  Home,
  CalendarDays,
  BarChart3,
  Search,
  Bell,
  ChevronRight,
  CircleDot,
  Clock,
  Menu
} from "lucide-react";

import { useEffect, useState, useRef } from "react";
import api from "./services/api";
import AuthPanel from "./components/AuthPanel";

import "./App.css";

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
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [scorecard, setScorecard] = useState(null);
  const [matchResults, setMatchResults] = useState({});
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [selectedInnings, setSelectedInnings] = useState(null);
  const [inningsScorecard, setInningsScorecard] = useState(null);
  const [scorecardLoading, setScorecardLoading] = useState(false);
  const [currentBowler, setCurrentBowler] = useState("");
  const [currentBall, setCurrentBall] = useState(null);

  const activeInningsRef = useRef(null);

  useEffect(() => {
    const socketUrl = new URL(import.meta.env.VITE_WS_BASE_URL || "/ws", window.location.href);
    socketUrl.protocol = socketUrl.protocol === "https:" || socketUrl.protocol === "wss:" ? "wss:" : "ws:";
    const socket = new WebSocket(socketUrl);

    socket.onopen = () => {
      console.log("WebSocket connected");
    };

    socket.onmessage = (event) => {
      try {
        const ball = JSON.parse(event.data);

        if (ball.type !== "ball") return;

        console.log("New delivery:", ball);

        setCurrentBowler(ball.bowlerName || "");

        setCurrentBall({
          overNumber: ball.overNumber,
          ballNumber: ball.ballNumber,
          outcome: ball.outcome,
          runs: ball.runs,
          isWicket: ball.isWicket
        });

        const inningsId = activeInningsRef.current;

        if (inningsId) {
          api.get(`/scorecards/${inningsId}`)
            .then((response) => {
              setScorecard(response.data);
            })
            .catch((error) => {
              console.error("Unable to refresh live scorecard:", error);
            });
        }

        setScorecard((current) => {
          if (!current) return current;

          return {
            ...current,
            summary: {
              ...current.summary,
              total_runs: ball.score.runs,
              wickets: ball.score.wickets,
              overs: ball.score.overs,
            },
          };
        });
      } catch (error) {
        console.error("Invalid WebSocket message:", error);
      }
    };

    socket.onerror = (error) => {
      console.error("WebSocket error:", error);
    };

    socket.onclose = () => {
      console.log("WebSocket disconnected");
    };

    return () => {
      socket.close();
    };
  }, []);

  useEffect(() => {
    const fetchMatches = async () => {
      try {
        const response = await api.get("/matches");

        setMatches(response.data.matches);

        const completed = response.data.matches.filter(
          (match) => match.status === "completed"
        );

        const results = {};

        for (const match of completed) {
          const resultResponse = await api.get(
            `/matches/${match.id}/result`
          );

          results[match.id] = resultResponse.data;
        }

        setMatchResults(results);

        const liveMatch = response.data.matches.find(
          (match) => match.status === "live"
        );

        if (liveMatch) {
          const inningsResponse = await api.get(
            `/innings/match/${liveMatch.id}`
          );

          const inningsList = inningsResponse.data.innings;

          if (inningsList.length > 0) {
            const activeInnings = inningsList[inningsList.length - 1];

            activeInningsRef.current = activeInnings.id;

            const scoreResponse = await api.get(
              `/scorecards/${activeInnings.id}`
            );

            setScorecard(scoreResponse.data);
          }
        }
      } catch (err) {
        console.error("Error fetching matches:", err);
        setError("Unable to load matches.");
      } finally {
        setLoading(false);
      }
    };

    fetchMatches();
  }, []);

  const openInningsScorecard = async (innings) => {
    setSelectedInnings(innings);
    setScorecardLoading(true);
    setInningsScorecard(null);

    try {
      const response = await api.get(
        `/scorecards/${innings.id}`
      );

      setInningsScorecard(response.data);
    } catch (err) {
      console.error("Unable to load innings scorecard:", err);
    } finally {
      setScorecardLoading(false);
    }
  };

  const currentRunRate = scorecard?.summary?.run_rate ?? "0.00";

  const currentScore = scorecard?.summary
    ? `${scorecard.summary.total_runs}/${scorecard.summary.wickets}`
    : "0/0";

  const currentOvers = scorecard?.summary?.overs ?? "0.0";

  const liveMatch = matches.find(
    (match) => match.status === "live"
  );

  return (
    <div className="app">

      {/* NAVBAR */}
      <nav className="navbar">
        <div className="brand">
          <div className="brand-icon">
            <Trophy size={23} />
          </div>
          <span>KRiK<span className="brand-highlight">BUZZ</span></span>
        </div>

        <div className="nav-links">
          <a className="active"><Home size={17} /> Home</a>
          <a><Radio size={17} /> Live Scores</a>
          <a><CalendarDays size={17} /> Schedule</a>
          <a><BarChart3 size={17} /> Rankings</a>
        </div>

        <div className="nav-actions">
          <Search size={20} />
          <Bell size={20} />
          <AuthPanel />
        </div>

        <Menu className="mobile-menu" />
      </nav>

      {/* MAIN CONTENT */}
      <main className="container">

        <section className="welcome">
          <div>
            <p className="eyebrow">THE HOME OF CRICKET</p>
            <h1>Every ball. <span>Every moment.</span></h1>
            <p className="subtitle">
              Follow the game, experience the action and stay updated.
            </p>
          </div>

          <div className="live-indicator">
            <span></span> LIVE COVERAGE
          </div>
        </section>

        {/* FEATURED MATCH */}
        <section className="section">

          <div className="section-heading">
            <div>
              <p className="eyebrow">DON'T MISS THE ACTION</p>
              <h2>Featured Match</h2>
            </div>

            {liveMatch && (
              <span className="live-tag">
                <CircleDot size={13} /> LIVE
              </span>
            )}
          </div>

          {loading ? (
            <div className="featured-card">
              Loading matches...
            </div>
          ) : error ? (
            <div className="featured-card">
              {error}
            </div>
          ) : liveMatch ? (

            <div className="featured-card">

              <div className="match-info">
                <span>CRICKET MATCH</span>
                <span>{liveMatch.match_type}</span>
              </div>

              <div className="teams">

                <div className="team">
                  <div className="team-logo csk">
                    {liveMatch.team1_name?.slice(0, 3).toUpperCase()}
                  </div>

                  <h3>{liveMatch.team1_name}</h3>
                </div>

                <div className="score">
                  <h2>{scorecard ? currentScore : "Loading..."}</h2>

                  <p>
                    {scorecard ? `${currentOvers} Overs` : "Fetching score..."}
                  </p>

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

                  <h3>{liveMatch.team2_name}</h3>
                </div>

              </div>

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

        {/* QUICK STATS */}
        <section className="stats-grid">

          <div className="stat-card">
            <div className="stat-icon"><Radio /></div>
            <div>
              <h3>Live Matches</h3>
              <p>{matches.filter(m => m.status === "live").length.toString().padStart(2, "0")}</p>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon"><CalendarDays /></div>
            <div>
              <h3>Upcoming</h3>
              <p>{matches.filter(m => m.status === "scheduled").length.toString().padStart(2, "0")}</p>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon"><Trophy /></div>
            <div>
              <h3>Completed</h3>
              <p>{matches.filter(m => m.status === "completed").length.toString().padStart(2, "0")}</p>
            </div>
          </div>

        </section>

        {/* MATCH CENTER */}
        <section className="section">

          <div className="section-heading">
            <div>
              <p className="eyebrow">MATCH CENTRE</p>
              <h2>Explore Cricket</h2>
            </div>
          </div>

          <div className="match-grid">

            {matches.map((match) => (

              <div className="match-card" key={match.id}>

                <div className="card-top">
                  {match.status === "live" ? (
                    <>
                      <span>LIVE MATCH</span>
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

                {match.status === "live" ? (
                  <>
                    <div className="card-score">
                      <strong>{scorecard ? currentScore : "--"}</strong>
                    </div>

                    <p className="muted">
                      {scorecard
                        ? `${currentOvers} Overs • RR ${currentRunRate}`
                        : "Loading score..."}
                    </p>

                    <button
                      className="view-button"
                      onClick={() => setSelectedMatch(match)}
                    >
                      View {
                        match.status === "completed"
                          ? "Result"
                          : match.status === "live"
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
                          : match.status === "live"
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
                          : match.status === "live"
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

        {/* MATCH DETAILS POPUP */}
        {selectedMatch && (
          <div className="match-modal-overlay">

            <div className="match-modal">

              <button
                className="modal-close"
                onClick={() => setSelectedMatch(null)}
              >
                ✕
              </button>

              <p className="eyebrow">
                {selectedMatch.status.toUpperCase()} MATCH
              </p>

              <h2>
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
                          setSelectedInnings(null);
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
                        <p>Unable to load scorecard.</p>
                      )}

                    </div>
                  )}
                </>
              )}

              {selectedMatch.status === "live" && scorecard && (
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
                        {scorecard.scorecard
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
                        {scorecard.scorecard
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
                    Total: {scorecard.extras.total_extras}
                    {" ( "}
                    W: {scorecard.extras.wides},
                    NB: {scorecard.extras.no_balls},
                    B: {scorecard.extras.byes},
                    LB: {scorecard.extras.leg_byes}
                    {" )"}
                  </p>

                  <h3>Fall of Wickets</h3>

                  {scorecard.fall_of_wickets.length > 0 ? (
                    scorecard.fall_of_wickets.map(wicket => (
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

              {selectedMatch.status === "scheduled" && (
                <>
                  <h3>Match Information</h3>
                  <p>Match has not started yet.</p>
                  <p>Venue: {selectedMatch.venue}</p>
                </>
              )}

            </div>
          </div>
        )}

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
