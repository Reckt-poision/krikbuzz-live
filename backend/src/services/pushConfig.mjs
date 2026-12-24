import {readFileSync} from 'node:fs';
import {parse} from 'dotenv';
export function pushConfig(){
    let values;try{values=parse(readFileSync(new URL('../../.env',import.meta.url)));}catch{return null;}
    const publicKey=values.VAPID_PUBLIC_KEY,privateKey=values.VAPID_PRIVATE_KEY,subject=values.VAPID_SUBJECT;
    if(!/^[A-Za-z0-9_-]{87}$/.test(publicKey||'')||!/^[A-Za-z0-9_-]{43}$/.test(privateKey||''))return null;
    try{const url=new URL(subject);if(url.protocol!=='https:'||url.username||url.password||!url.hostname||url.hostname==='localhost')return null;}catch{return null;}
    return {publicKey,privateKey,subject};
}
