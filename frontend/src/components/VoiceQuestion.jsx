import {useEffect,useRef,useState} from 'react';

export default function VoiceQuestion({onTranscript,disabled}){
  const recognition=useRef(null);
  const [listening,setListening]=useState(false),[transcript,setTranscript]=useState(''),[error,setError]=useState('');
  const [requesting,setRequesting]=useState(false);
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  useEffect(()=>()=>{const current=recognition.current;recognition.current=null;current?.abort();},[]);
  function cancel(){
    const current=recognition.current;recognition.current=null;current?.abort();
    setListening(false);setRequesting(false);setTranscript('');setError('');
  }
  function start(){
    if(disabled||recognition.current||!Recognition)return;
    setTranscript('');setError('');setRequesting(true);
    const current=new Recognition();recognition.current=current;
    current.lang='en-IN';current.continuous=false;current.interimResults=true;
    current.onstart=()=>{if(recognition.current===current){setRequesting(false);setListening(true);}};
    current.onresult=event=>{
      if(recognition.current!==current)return;
      setTranscript(Array.from(event.results,result=>result[0].transcript).join(' ').slice(0,500));
    };
    current.onerror=event=>{
      if(recognition.current!==current)return;
      const message=event.error==='not-allowed'||event.error==='service-not-allowed'
        ?'Microphone permission denied. You can type your question instead.'
        :event.error==='no-speech'?'No speech detected. Try again or type your question.'
        :'Speech recognition unavailable. You can type your question instead.';
      setError(message);setListening(false);setRequesting(false);
    };
    current.onend=()=>{if(recognition.current===current){recognition.current=null;setListening(false);setRequesting(false);}};
    try{current.start();}catch{recognition.current=null;setListening(false);setRequesting(false);setError('Unable to start microphone. Type your question instead.');}
  }
  if(!Recognition)return <p>Voice input is unavailable in this browser. Type your question below.</p>;
  return <fieldset disabled={disabled} style={{margin:'12px 0',padding:12}}>
    <legend>Voice question</legend>
    <p>Start to request microphone access. Your browser may send audio to its speech recognition provider; this app does not store audio.</p>
    <button type="button" className="account-button" onClick={start} disabled={listening||requesting}>Start microphone</button>{' '}
    <button type="button" onClick={()=>recognition.current?.stop()} disabled={!listening}>Stop listening</button>{' '}
    <button type="button" onClick={cancel} disabled={!listening&&!requesting&&!transcript&&!error}>Cancel voice input</button>
    <p role="status" aria-live="polite">{requesting?'Requesting microphone access…':listening?'Listening…':transcript?'Transcript ready. Review it before asking.':'Microphone off.'}</p>
    <label htmlFor="voice-transcript">Transcribed question preview</label>
    <textarea id="voice-transcript" value={transcript} maxLength={500} onChange={event=>setTranscript(event.target.value)} disabled={listening||requesting} style={{display:'block',width:'100%',font:'inherit'}} />
    <button type="button" disabled={listening||requesting||!transcript.trim()} onClick={()=>{onTranscript(transcript.trim());setTranscript('');}}>Use transcript</button>
    <p role="alert">{error}</p>
  </fieldset>;
}
