import {useEffect,useRef,useState} from 'react';

export default function InstallApp(){
  const prompt=useRef(null);
  const [available,setAvailable]=useState(false),[status,setStatus]=useState('');
  useEffect(()=>{
    const offered=event=>{event.preventDefault();prompt.current=event;setAvailable(true);};
    const installed=()=>{prompt.current=null;setAvailable(false);setStatus('Krikbuzz installed.');};
    window.addEventListener('beforeinstallprompt',offered);window.addEventListener('appinstalled',installed);
    return()=>{window.removeEventListener('beforeinstallprompt',offered);window.removeEventListener('appinstalled',installed);};
  },[]);
  async function install(){
    const current=prompt.current;if(!current)return;prompt.current=null;setAvailable(false);
    try{await current.prompt();const choice=await current.userChoice;if(choice.outcome==='dismissed')setStatus('You can install later from your browser menu.');}
    catch{setStatus('Use your browser menu to install this app.');}
  }
  return <>{available&&<button type="button" className="account-button" onClick={install}>Install app</button>}{status&&<span role="status">{status}</span>}</>;
}
