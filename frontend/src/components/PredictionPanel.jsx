import { useEffect, useState } from "react";
import api from "../services/api";
import {Trophy,ChartNoAxesCombined,LogIn} from 'lucide-react';
import './FanPanels.css';
import "./PredictionPanel.css";

export default function PredictionPanel({ user, matchId='demo' }) {
  const [view, setView] = useState({ window: null, entries: [], predictions: [], loading: true, error: "" });
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let stopped = false, pending = false;
    const controller = new AbortController();
    async function refresh() {
      if (pending || stopped) return;
      pending = true;
      try {
        const [state, board, mine] = await Promise.all([
          api.get(`/matches/${matchId}`, { signal: controller.signal }),
          api.get(`/matches/${matchId}/leaderboard`, { signal: controller.signal }),
          user ? api.get(`/matches/${matchId}/predictions/me`, { signal: controller.signal }) : Promise.resolve({ data: { predictions: [] } })
        ]);
        if (!stopped) setView({ window: state.data.match.prediction_window,
          displayInnings:state.data.match.display_innings, entries: board.data.entries, predictions: mine.data.predictions, loading: false, error: "" });
      } catch {
        if (!stopped) setView(current => ({ ...current, loading: false, error: "Unable to refresh predictions. Retrying…" }));
      } finally { pending = false; }
    }
    void refresh();
    const changed = () => void refresh();
    window.addEventListener("match-event", changed);
    const timer = setInterval(changed, 2000);
    return () => { stopped = true; controller.abort(); clearInterval(timer); window.removeEventListener("match-event", changed); };
  }, [user, revision, matchId]);
  const eligible = view.window;
  const selected = view.predictions.find(p => p.innings === eligible?.innings && p.over === eligible?.over);
  const personal = view.entries.find(entry=>entry.user_id===user?.id);
  async function submit(bucket) {
    setBusy(true);
    try {
      await api.post(`/matches/${matchId}/predictions`, { innings: eligible.innings, over: eligible.over, bucket });
      setRevision(value => value + 1);
    } catch (error) {
      setView(current => ({ ...current, error: error.response?.data?.detail || "Prediction could not be submitted. Please retry." }));
    } finally { setBusy(false); }
  }
  return <section id="prediction-panel" className="fan-panel fan-predictions" aria-labelledby="prediction-title">
    <div>
      <p className="fan-eyebrow"><ChartNoAxesCombined size={14} aria-hidden="true"/> MAKE YOUR CALL</p><h2 id="prediction-title">Predict the next over</h2>
      <p className="fan-description">Correct bucket: 10 points · Adjacent bucket: 3 points. Partial overs are void.</p>
      {view.loading ? <p role="status">Loading predictions…</p> : eligible ? <p>Innings: {view.displayInnings||1} · Over {eligible.over} open until its first delivery</p> : <p>No prediction window is open.</p>}
      {!user && <div className="fan-signin"><p>Sign in as a fan to make a prediction.</p><button className="fan-button is-secondary" type="button" onClick={()=>window.dispatchEvent(new Event('open-sign-in'))}><LogIn size={15} aria-hidden="true"/> Sign in to predict</button></div>}
      {user?.role === "admin" && <p>Predictions are for fan accounts.</p>}
      <div className="prediction-buckets" role="group" aria-label="Predict runs bucket">
        {(eligible?.buckets || ["0-5", "6-10", "11+"]).map(bucket => <button key={bucket} type="button"
          disabled={busy || !eligible || view.loading || Boolean(view.error) || user?.role !== "fan" || Boolean(selected)}
          aria-pressed={selected?.bucket === bucket} onClick={() => submit(bucket)}>{bucket} runs</button>)}
      </div>
      {selected && <p role="status">Submitted {selected.bucket} runs for innings {selected.innings}, over {selected.over}.</p>}
      {view.error&&<p className="fan-error" role="alert">{view.error}</p>}
      {view.predictions.length > 0 && <details><summary>Your recent predictions</summary><ul>
        {view.predictions.slice(0, 10).map(prediction => <li key={prediction.id}>Innings {prediction.innings}, over {prediction.over}: {prediction.bucket} runs — {prediction.status}{prediction.points !== null ? `, ${prediction.points} points` : ""}</li>)}
      </ul></details>}
    </div>
    <div className="fan-leaderboard"><p className="fan-eyebrow"><Trophy size={14} aria-hidden="true"/> THE FAN STANDINGS</p><h2>Live leaderboard</h2>
      {user?.role==='fan'&&<p role="status" aria-label="Your prediction rank">{personal?`Your rank: #${personal.rank} \u00b7 ${personal.points} points`:'Your rank appears after your first prediction.'}</p>}
      {view.entries.length>0&&<><h3>Top three fans</h3><ol className="leaderboard" aria-label="Top three fans">{view.entries.slice(0,3).map(entry=><li key={entry.user_id}><span>#{entry.rank} {entry.name}</span><strong>{entry.points} points</strong></li>)}</ol></>}

      {view.entries.length ? <details className="fan-full-board"><summary>View full leaderboard ({view.entries.length} fans)</summary><ol className="leaderboard" aria-label="Live leaderboard">
        {view.entries.map(entry => <li key={entry.user_id}><span>#{entry.rank} {entry.name}</span><strong>{entry.points} points</strong></li>)}
      </ol></details> : <p className="fan-description">No predictions yet. Be the first to join.</p>}
    </div>
  </section>;
}
