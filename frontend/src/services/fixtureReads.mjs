import api from './api';

// Homepage and modal can display the same fixture. Share only in-flight public
// reads; no persisted API cache and no shared cancellation between consumers.
const pending=new Map();
export function readFixture(path){
  if(!pending.has(path)){
    const request=api.get(path,{timeout:15000}).finally(()=>{if(pending.get(path)===request)pending.delete(path);});
    pending.set(path,request);
  }
  return pending.get(path);
}
