import {useEffect,useState} from 'react';
import api from '../services/api';
export default function AdminDashboard({user}){
  const [view,setView]=useState(null),[error,setError]=useState('');
  useEffect(()=>{if(user?.role!=='admin')return;let stopped=false;
    async function load(){try{const response=await api.get('/admin/overview');if(!stopped){setView(response.data);setError('');}}catch{if(!stopped)setError('Administrator overview unavailable.');}}
    void load();const timer=setInterval(load,5000);return()=>{stopped=true;clearInterval(timer);};
  },[user]);
  if(!user)return <section className="prediction-panel"><h1>Administrator dashboard</h1><p>Sign in with a provisioned administrator account.</p></section>;
  if(user.role!=='admin')return <section className="prediction-panel"><h1>Administrator dashboard</h1><p role="alert">Administrator access required.</p></section>;
  return <section className="prediction-panel"><div><h1>Administrator dashboard</h1><p role="alert">{error}</p>{!view?<p role="status">Loading operational overview…</p>:<><h2>Activity</h2><dl>{Object.entries(view.counts).map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl><p>Database: {view.database}</p><p>Redis: {view.redisReady?'connected':'reconnecting'}</p><p>Active fans on this hub: {view.connections}</p></>}</div><div><h2>Demo operations</h2>{view?.demo?<><p>Delivery {view.demo.last_seq}</p><p>Producer heartbeat: {view.demo.producer_heartbeat_at||'not running'}</p><button className="account-button" onClick={async()=>{try{await api.post('/matches/demo/simulate');setError('Delivery requested from the independent producer.');}catch{setError('Delivery request failed.');}}}>Request controlled delivery</button><p>This queues a delivery; the simulator must be running.</p></>:<p>No demo snapshot available.</p>}<a href="/">Return to live match</a></div></section>;
}
