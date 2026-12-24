import {useEffect,useRef} from 'react';

export default function MatchDialog({children,onClose}) {
  const dialog=useRef(null),close=useRef(onClose);
  useEffect(()=>{close.current=onClose;},[onClose]);
  useEffect(()=>{
    const element=dialog.current,previous=document.activeElement;
    element.showModal();
    const cancelled=event=>{event.preventDefault();close.current();};
    const trap=event=>{
      if(event.key!=='Tab')return;
      const targets=[...element.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),textarea:not(:disabled),summary,[tabindex="0"]')].filter(target=>target.getClientRects().length);
      const first=targets[0],last=targets.at(-1);
      if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
      else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
    };
    element.addEventListener('cancel',cancelled);
    element.addEventListener('keydown',trap);
    return()=>{element.removeEventListener('cancel',cancelled);element.removeEventListener('keydown',trap);element.close();previous?.focus();};
  },[]);
  return <dialog ref={dialog} className="match-modal" aria-labelledby="match-detail-title">{children}</dialog>;
}
