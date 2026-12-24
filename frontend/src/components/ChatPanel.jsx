import { useEffect, useState } from "react";
import api from "../services/api";

export default function ChatPanel({ user }) {
  const [messages,setMessages]=useState([]), [text,setText]=useState('');
  const [error,setError]=useState(''), [busy,setBusy]=useState(false), [loading,setLoading]=useState(true);
  const [historyError,setHistoryError]=useState('');
  const [retryUntil,setRetryUntil]=useState(0), [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    let stopped=false,pending=false;
    const controller=new AbortController();
    async function refresh(){
      if(pending||stopped)return; pending=true;
      try { const response=await api.get('/matches/demo/chat',{signal:controller.signal}); if(!stopped){setMessages(response.data.messages);setLoading(false);setHistoryError('');} }
      catch{if(!stopped){setHistoryError('Chat history unavailable. Retrying…');setLoading(false);}}
      finally{pending=false;}
    }
    void refresh();
    const changed=()=>void refresh();
    window.addEventListener('match-event',changed);
    const timer=setInterval(()=>{setNow(Date.now());void refresh();},2000);
    return()=>{stopped=true;controller.abort();clearInterval(timer);window.removeEventListener('match-event',changed);};
  },[]);
  async function submit(event){
    event.preventDefault();setBusy(true);setError('');
    try {
      const response=await api.post('/matches/demo/chat',{text});
      setMessages(current=>[...current.filter(message=>message.id!==response.data.message.id),response.data.message].slice(-50));setText('');
    }catch(failure){
      setError(failure.response?.data?.detail||'Unable to send. Please retry.');
      if(failure.response?.status===429){const now=Date.now();setNow(now);setRetryUntil(now+Number(failure.response.headers['retry-after']||10)*1000);}
    }finally{setBusy(false);}
  }
  const wait=Math.max(0,Math.ceil((retryUntil-now)/1000));
  return <section id="chat-panel" className="prediction-panel" aria-labelledby="chat-title"><div>
    <h2 id="chat-title">Fan chat</h2><p>Five messages per ten seconds. AI moderation checks every submission.</p>
    {loading?<p role="status">Loading chat…</p>:!messages.length?<p>No messages yet.</p>:null}
    <ol aria-label="Match chat" role="log" aria-live="polite" aria-relevant="additions" style={{maxHeight:'20rem',overflowY:'auto',paddingInlineStart:'1.5rem'}}>
      {messages.map(message=><li key={message.id}><strong>{message.name}: </strong>{message.text}</li>)}
    </ol>
  </div><form onSubmit={submit}>
    <label htmlFor="chat-text">Your message</label>
    <textarea id="chat-text" value={text} onChange={event=>setText(event.target.value)} maxLength={500} required disabled={!user||busy||wait>0} style={{display:'block',width:'100%',minHeight:100,margin:'12px 0',padding:10,font:'inherit'}} />
    {!user&&<p>Sign in to join the chat.</p>}
    <button className="account-button" type="submit" disabled={!user||busy||!text.trim()||wait>0}>{busy?'Checking message…':wait?`Wait ${wait}s`:'Send message'}</button>
    <p role="alert">{error || historyError}</p>
  </form></section>;
}
