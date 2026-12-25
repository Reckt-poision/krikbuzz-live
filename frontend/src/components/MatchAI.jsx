import {useEffect,useRef,useState} from 'react';
import api from '../services/api';
import VoiceQuestion from './VoiceQuestion';
import {Radio,Sparkles,Send} from 'lucide-react';
import './CommunityPanels.css';
import {createMatchStream} from '../services/matchStream.mjs';
import {readRecentBalls,saveRecentBalls} from '../services/publicCache.mjs';

export default function MatchAI({matchId='demo'}){
  const [balls,setBalls]=useState(()=>matchId==='demo'?readRecentBalls():[]),[question,setQuestion]=useState(''),[answer,setAnswer]=useState('');
  useEffect(()=>{if(matchId==='demo')saveRecentBalls(balls);},[balls,matchId]);
  const [error,setError]=useState(''),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[feedError,setFeedError]=useState('');
  const [answerSeq,setAnswerSeq]=useState(null);
  const [conversation,setConversation]=useState([]);
  const lines=useRef(new Map()),cursor=useRef(0),oldest=useRef(0);
  useEffect(()=>{
    let stopped=false,pending=false,stream;
    const controller=new AbortController();
    function merge(incoming){
      setBalls(current=>{
        const all=new Map(current.map(ball=>[ball.seq,ball]));
        for(const ball of incoming)all.set(ball.seq,{...ball,...(all.get(ball.seq)||{})});
        const recent=[...all.values()].sort((a,b)=>a.seq-b.seq).slice(-40);
        oldest.current=recent[0]?.seq||0;
        for(const seq of lines.current.keys())if(seq<oldest.current)lines.current.delete(seq);
        return recent.map(ball=>{
          cursor.current=Math.max(cursor.current,ball.seq);
          const line=lines.current.get(ball.seq);
          return line?{...ball,commentary:line.text,commentarySource:'ai',commentaryGeneration:line.generationMode}:ball;
        });
      });
    }
    async function refresh(){
      if(stopped||pending)return;pending=true;
      try{
        const [history,commentary]=await Promise.all([api.get(`/matches/${matchId}/balls?since=${cursor.current}&limit=40`,{signal:controller.signal}),api.get(`/matches/${matchId}/commentary?since=${Math.max(0,oldest.current-1)}&limit=40`,{signal:controller.signal})]);
        if(stopped)return;
        for(const line of commentary.data.commentary)lines.current.set(line.ballSeq,line);
        merge(history.data.balls);setLoading(false);setFeedError('');
      }catch{if(!stopped){setLoading(false);setFeedError('Commentary history unavailable. Retrying…');}}
      finally{pending=false;}
    }
    const ballEvent=event=>{if(event.detail.matchId===matchId)merge([event.detail]);};
    const event=event=>{
      if(event.detail.matchId!==matchId)return;
      if(event.detail.type==='commentary'){lines.current.set(event.detail.ballSeq,event.detail);merge([]);}
      if(event.detail.type==='ready')void refresh();
    };
    window.addEventListener('match-ball',ballEvent);window.addEventListener('match-event',event);
    if(matchId!=='demo')void api.get(`/matches/${matchId}`,{signal:controller.signal}).then(({data})=>{
      if(stopped)return;
      const address=new URL('/ws',location.href);address.protocol=location.protocol==='https:'?'wss:':'ws:';
      stream=createMatchStream({url:address.href,matchId,initialSeq:data.match.last_seq,onStatus:()=>{},onBall:ball=>merge([ball]),onEvent:detail=>event({detail}),idleTimeoutMs:data.match.simulation_enabled?10000:0});
    }).catch(()=>{/* HTTP history remains retryable. */});
    void refresh();const timer=setInterval(()=>void refresh(),5000);
    return()=>{stopped=true;controller.abort();stream?.close();clearInterval(timer);window.removeEventListener('match-ball',ballEvent);window.removeEventListener('match-event',event);};
  },[matchId]);
  async function ask(event){
    event.preventDefault();setBusy(true);setError('');setAnswer('');setAnswerSeq(null);
    try{const response=await api.post(`/matches/${matchId}/ask`,{question});setAnswer(response.data.answer);setAnswerSeq(response.headers['x-match-seq']??null);setConversation(current=>[...current,{question,answer:response.data.answer,seq:response.headers['x-match-seq']??null}].slice(-5));}
    catch(failure){setError(failure.response?.data?.detail||'Unable to answer. Please retry.');}
    finally{setBusy(false);}
  }
  return <section id="commentary-panel" className="fan-panel community-ai" aria-labelledby="match-ai-title"><div>
    <p className="fan-eyebrow"><Radio size={14} aria-hidden="true"/> THE LIVE FEED</p><h2 id="match-ai-title">Ball-by-ball commentary</h2><p className="fan-description">Latest 40 deliveries. Factual fallback stays visible while AI is pending.</p>
    {loading?<p>Loading deliveries…</p>:!balls.length?<p>No deliveries yet.</p>:null}
    {feedError&&<p role="alert" className="fan-error">{feedError}</p>}
    <ol className="recent-deliveries" aria-label="Recent deliveries">{balls.slice(-8).map(ball=><li key={ball.seq} title={`Delivery ${ball.seq}: ${ball.outcome}`}><span aria-label={`Delivery ${ball.seq}: ${ball.outcome}`}>{ball.outcome}</span></li>)}</ol>
    <ol aria-label="Ball commentary" className="community-commentary">
      {[...balls].reverse().map(ball=><li key={ball.seq}><strong>Innings {ball.displayInnings||1}, {ball.over}.{ball.delivery} · {ball.score.runs}/{ball.score.wickets}</strong><p>{ball.commentary}</p><small>{ball.commentarySource==='ai'?(ball.commentaryGeneration==='natural'?'AI commentary · source-grounded':'Earlier AI-selected commentary'):'Factual fallback · AI pending'}</small></li>)}
    </ol>
  </div><form id="ask-panel" onSubmit={ask} aria-labelledby="ask-title"><p className="fan-eyebrow"><Sparkles size={14} aria-hidden="true"/> KNOW THE GAME</p><h2 id="ask-title">Ask the match</h2>
    <p>Say hello, ask how to use the app, or explore your selected match. Scores and player figures come from stored data.</p>
    <div role="group" className="community-suggestions" aria-label="Suggested match questions">{['Who is the top scorer?','How many legal balls remain?','Who has hit the most boundaries?','Who took the most wickets?','What is the current partnership?','What happened in the last over?'].map(suggestion=><button type="button" key={suggestion} disabled={busy} onClick={()=>setQuestion(suggestion)}>{suggestion}</button>)}</div>
    <VoiceQuestion onTranscript={setQuestion} disabled={busy} />
    <label htmlFor="match-question">Your question</label>
    <input id="match-question" value={question} onChange={event=>setQuestion(event.target.value)} maxLength={500} required disabled={busy} placeholder="Say hello or ask about your match..." />
    <button className="fan-button is-primary" type="submit" disabled={busy||!question.trim()}><Send size={14} aria-hidden="true"/>{busy?'Checking match facts…':'Ask question'}</button>
    <p role="status" aria-label="Match answer" aria-live="polite">{answer}</p>{answerSeq!==null&&<small>Snapshot at delivery {answerSeq}</small>}<p role="alert" className={error?'fan-error':undefined} aria-label="Match question error">{error}</p>
    {conversation.length>1&&<details><summary>Previous questions in this session</summary><ol>{conversation.slice(0,-1).map((entry,index)=><li key={index}><strong>{entry.question}</strong><p>{entry.answer}</p>{entry.seq!==null&&<small>Snapshot at delivery {entry.seq}</small>}</li>)}</ol></details>}
  </form></section>;
}
