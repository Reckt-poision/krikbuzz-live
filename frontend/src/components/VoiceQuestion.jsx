import {useEffect,useRef,useState} from 'react';
import api from '../services/api';
import {voiceWav} from '../services/voiceAudio.mjs';

export default function VoiceQuestion({onTranscript,disabled}){
  const recognition=useRef(null);
  const [listening,setListening]=useState(false),[transcript,setTranscript]=useState(''),[error,setError]=useState('');
  const [requesting,setRequesting]=useState(false);
  const [recording,setRecording]=useState(false),[clip,setClip]=useState(null),[transcribing,setTranscribing]=useState(false);
  const capture=useRef({generation:0,recorder:null,stream:null,timer:null,request:null});
  const canRecord=Boolean(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder&&(window.AudioContext||window.webkitAudioContext));
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  useEffect(()=>()=>{const current=recognition.current;recognition.current=null;current?.abort();const c=capture.current;c.generation++;clearTimeout(c.timer);c.request?.abort();if(c.recorder){c.recorder.ondataavailable=null;c.recorder.onstop=null;if(c.recorder.state!=='inactive')c.recorder.stop();}c.stream?.getTracks().forEach(track=>track.stop());},[]);
  function cancel(){
    const current=recognition.current;recognition.current=null;current?.abort();
    const c=capture.current;c.generation++;clearTimeout(c.timer);c.request?.abort();if(c.recorder){c.recorder.ondataavailable=null;c.recorder.onstop=null;if(c.recorder.state!=='inactive')c.recorder.stop();}c.stream?.getTracks().forEach(track=>track.stop());
    setRecording(false);setClip(null);setTranscribing(false);
    setListening(false);setRequesting(false);setTranscript('');setError('');
  }
  async function record(){
    if(disabled||!canRecord||recording||requesting||listening||transcribing)return;
    cancel();const c=capture.current,token=c.generation;setRequesting(true);
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      if(c.generation!==token){stream.getTracks().forEach(track=>track.stop());return;}
      c.stream=stream;const chunks=[];
      const recorder=new MediaRecorder(stream,{audioBitsPerSecond:32000});c.recorder=recorder;
      recorder.ondataavailable=event=>{if(c.generation===token&&event.data.size)chunks.push(event.data);};
      recorder.onstop=()=>{clearTimeout(c.timer);stream.getTracks().forEach(track=>track.stop());if(c.generation===token){setClip(new Blob(chunks,{type:recorder.mimeType}));setRecording(false);}};
      recorder.onerror=()=>{stream.getTracks().forEach(track=>track.stop());clearTimeout(c.timer);if(c.generation===token){setRecording(false);setError('Recording failed. Try again or type your question.');}};
      recorder.start();setRequesting(false);setRecording(true);c.timer=setTimeout(()=>{if(recorder.state!=='inactive')recorder.stop();},29500);
    }catch(failure){c.stream?.getTracks().forEach(track=>track.stop());if(c.generation===token){setRequesting(false);setError(failure.name==='NotAllowedError'?'Microphone permission denied. You can type your question instead.':'Microphone unavailable. Check your device permissions and try again.');}}
  }
  async function transcribe(){
    if(!clip||transcribing)return;
    const c=capture.current,token=c.generation,controller=new AbortController();c.request=controller;setTranscribing(true);setError('');
    try{const audio=await voiceWav(clip);if(c.generation!==token)return;
      const response=await api.post('/voice/transcribe',audio,{headers:{'Content-Type':'audio/wav'},signal:controller.signal,timeout:35000});
      if(c.generation===token){setTranscript(response.data.transcript);setClip(null);}
    }catch(failure){if(c.generation===token)setError(failure.response?.data?.detail||failure.message||'Transcription failed. Try again or type your question.');}
    finally{if(c.generation===token)setTranscribing(false);}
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
        :'Browser speech recognition is unavailable. Try Record question below, or type your question.';
      setError(message);setListening(false);setRequesting(false);
    };
    current.onend=()=>{if(recognition.current===current){recognition.current=null;setListening(false);setRequesting(false);}};
    try{current.start();}catch{recognition.current=null;setListening(false);setRequesting(false);setError('Unable to start microphone. Type your question instead.');}
  }
  return <fieldset disabled={disabled} style={{margin:'12px 0',padding:12}}>
    <legend>Voice question</legend>
    <p>Use browser speech for live text, or record a question (up to 30 seconds). Recordings are sent to Gemini only when you press Transcribe recording; this app does not save audio. Review the text before asking.</p>
    {!Recognition&&<p>Live speech is unavailable in this browser. Use Record question instead.</p>}
    <button type="button" className="account-button" onClick={start} disabled={!Recognition||listening||requesting||recording||transcribing}>Start microphone</button>{' '}
    <button type="button" onClick={()=>recognition.current?.stop()} disabled={!listening}>Stop listening</button>{' '}
    <button type="button" onClick={cancel} disabled={!listening&&!requesting&&!transcript&&!error&&!recording&&!clip&&!transcribing}>Cancel voice input</button>
    <div className="voice-record-actions"><button type="button" onClick={record} disabled={!canRecord||recording||requesting||listening||transcribing}>Record question</button><button type="button" onClick={()=>capture.current.recorder?.stop()} disabled={!recording}>Stop recording</button><button type="button" onClick={transcribe} disabled={!clip||recording||transcribing}>{transcribing?'Transcribing...':'Transcribe recording'}</button></div>
    <p role="status" aria-live="polite">{requesting?'Requesting microphone access…':recording?'Recording your question. Stops automatically at 30 seconds.':transcribing?'Transcribing your recording...':clip?'Recording ready. Press Transcribe recording to send it.':listening?'Listening…':transcript?'Transcript ready. Review it before asking.':'Microphone off.'}</p>
    <label htmlFor="voice-transcript">Transcribed question preview</label>
    <textarea id="voice-transcript" value={transcript} maxLength={500} onChange={event=>setTranscript(event.target.value)} disabled={listening||requesting||recording||transcribing} style={{display:'block',width:'100%',font:'inherit'}} />
    <button type="button" disabled={listening||requesting||recording||transcribing||!transcript.trim()} onClick={()=>{onTranscript(transcript.trim());setTranscript('');}}>Use transcript</button>
    <p role="alert">{error}</p>
  </fieldset>;
}
