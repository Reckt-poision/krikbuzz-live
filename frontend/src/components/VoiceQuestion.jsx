import {useEffect,useRef,useState} from 'react';
import api from '../services/api';
import {voiceWav} from '../services/voiceAudio.mjs';

export default function VoiceQuestion({onTranscript,disabled}){
  const [transcript,setTranscript]=useState(''),[error,setError]=useState('');
  const [requesting,setRequesting]=useState(false);
  const [recording,setRecording]=useState(false),[clip,setClip]=useState(null),[transcribing,setTranscribing]=useState(false);
  const capture=useRef({generation:0,recorder:null,stream:null,timer:null,request:null});
  const canRecord=Boolean(navigator.mediaDevices?.getUserMedia&&window.MediaRecorder&&(window.AudioContext||window.webkitAudioContext));
  useEffect(()=>()=>{const c=capture.current;c.generation++;clearTimeout(c.timer);c.request?.abort();if(c.recorder){c.recorder.ondataavailable=null;c.recorder.onstop=null;if(c.recorder.state!=='inactive')c.recorder.stop();}c.stream?.getTracks().forEach(track=>track.stop());},[]);
  function cancel(){
    
    const c=capture.current;c.generation++;clearTimeout(c.timer);c.request?.abort();if(c.recorder){c.recorder.ondataavailable=null;c.recorder.onstop=null;if(c.recorder.state!=='inactive')c.recorder.stop();}c.stream?.getTracks().forEach(track=>track.stop());
    setRecording(false);setClip(null);setTranscribing(false);
    setRequesting(false);setTranscript('');setError('');
  }
  async function record(){
    if(disabled||!canRecord||recording||requesting||transcribing)return;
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
  return <fieldset disabled={disabled} style={{margin:'12px 0',padding:12}}>
    <legend>Voice question</legend>
    <p>Record a question (up to 30 seconds). Audio is sent to Gemini only when you press Transcribe recording; this app does not save audio. Review the text before asking.</p>
    <div className="voice-record-actions"><button type="button" onClick={record} disabled={!canRecord||recording||requesting||transcribing}>Record question</button><button type="button" onClick={()=>capture.current.recorder?.stop()} disabled={!recording}>Stop recording</button><button type="button" onClick={transcribe} disabled={!clip||recording||transcribing}>{transcribing?'Transcribing...':'Transcribe recording'}</button></div>
    <p role="status" aria-live="polite">{requesting?'Requesting microphone access…':recording?'Recording your question. Stops automatically at 30 seconds.':transcribing?'Transcribing your recording...':clip?'Recording ready. Press Transcribe recording to send it.':transcript?'Transcript ready. Review it before asking.':'Microphone off.'}</p>
    <label htmlFor="voice-transcript">Transcribed question preview</label>
    <textarea id="voice-transcript" value={transcript} maxLength={500} onChange={event=>setTranscript(event.target.value)} disabled={requesting||recording||transcribing} style={{display:'block',width:'100%',font:'inherit'}} />
    <button type="button" disabled={requesting||recording||transcribing||!transcript.trim()} onClick={()=>{onTranscript(transcript.trim());setTranscript('');}}>Use transcript</button>
    <p role="alert">{error}</p>
  </fieldset>;
}
