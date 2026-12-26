import { useEffect, useState } from "react";
import api from "../services/api";
import {MessageCircle,Send,LogIn} from 'lucide-react';
import './CommunityPanels.css';

export default function ChatPanel({ user, matchId='demo' }) {
  const [messages,setMessages]=useState([]), [text,setText]=useState('');
  const [error,setError]=useState(''), [busy,setBusy]=useState(false), [loading,setLoading]=useState(true);
  const [historyError,setHistoryError]=useState('');
  const [retryUntil,setRetryUntil]=useState(0), [now,setNow]=useState(()=>Date.now());
  useEffect(()=>{
    let stopped=false,pending=false;
    const controller=new AbortController();
    async function refresh(){
      if(pending||stopped)return; pending=true;
      try { const response=await api.get(`/matches/${matchId}/chat`,{signal:controller.signal}); if(!stopped){setMessages(response.data.messages);setLoading(false);setHistoryError('');} }
      catch{if(!stopped){setHistoryError('Chat history unavailable. Retrying…');setLoading(false);}}
      finally{pending=false;}
    }
    void refresh();
    const changed=()=>void refresh();
    window.addEventListener('match-event',changed);
    const timer=setInterval(()=>{setNow(Date.now());void refresh();},2000);
    return()=>{stopped=true;controller.abort();clearInterval(timer);window.removeEventListener('match-event',changed);};
  },[matchId]);
  async function submit(event){
    event.preventDefault();setBusy(true);setError('');
    try {
      const response=await api.post(`/matches/${matchId}/chat`,{text});
      setMessages(current=>[...current.filter(message=>message.id!==response.data.message.id),response.data.message].slice(-50));setText('');
    }catch(failure){
      setError(failure.response?.data?.detail||'Unable to send. Please retry.');
      if(failure.response?.status===429||failure.response?.status===503&&failure.response.headers['retry-after']){const now=Date.now();setNow(now);setRetryUntil(now+Number(failure.response.headers['retry-after']||10)*1000);}
    }finally{setBusy(false);}
  }
  const wait=Math.max(0,Math.ceil((retryUntil-now)/1000));
  return <section id="chat-panel" className="fan-panel community-chat" aria-labelledby="chat-title"><div>
    <p className="fan-eyebrow"><MessageCircle size={14} aria-hidden="true"/> THE FAN ZONE</p><h2 id="chat-title">Fan chat</h2><p className="fan-description">Five messages per ten seconds. AI moderation protects every message.</p>
    {loading?<p role="status">Loading chat…</p>:!messages.length?<p>No messages yet.</p>:null}
    <ol aria-label="Match chat" role="log" aria-live="polite" aria-relevant="additions" className="community-messages">
      {messages.map(message=><li key={message.id}><span className="community-avatar" aria-hidden="true">{message.name.slice(0,1).toUpperCase()}</span><div><strong>{message.name}</strong><p>{message.text}</p></div></li>)}
    </ol>
  </div><form onSubmit={submit}>
    <label htmlFor="chat-text">Your message</label>
    <textarea id="chat-text" value={text} onChange={event=>setText(event.target.value)} maxLength={500} required disabled={!user||busy||wait>0} placeholder="Share your take on the match..." />
    {!user&&<div className="community-signin"><p>Sign in to join the chat.</p><button type="button" className="fan-button is-secondary" onClick={()=>window.dispatchEvent(new Event('open-sign-in'))}><LogIn size={14} aria-hidden="true"/> Sign in to chat</button></div>}
    <button className="fan-button is-primary" type="submit" disabled={!user||busy||!text.trim()||wait>0}><Send size={14} aria-hidden="true"/>{busy?'Checking message…':wait?`Wait ${wait}s`:'Send message'}</button>
    {(error||historyError)&&<p role="alert" className="fan-error">{error || historyError}</p>}
  </form></section>;
}
