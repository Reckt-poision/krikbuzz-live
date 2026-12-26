import {createHash} from 'node:crypto';
export function validateSubscription(input){
    if(!input||typeof input!=='object'||Object.keys(input).some(k=>!['endpoint','expirationTime','keys'].includes(k)))return null;
    if(typeof input.endpoint!=='string'||input.endpoint.length>2048||!input.keys||Object.keys(input.keys).sort().join(',')!=='auth,p256dh')return null;
    let url;try{url=new URL(input.endpoint);}catch{return null;}
    const host=url.hostname.toLowerCase();
    const allowed=host==='fcm.googleapis.com'||host==='updates.push.services.mozilla.com'||host==='push.services.mozilla.com'||host==='web.push.apple.com'||/^[a-z0-9-]+\.notify\.windows\.com$/.test(host);
    if(!allowed||url.protocol!=='https:'||url.username||url.password||url.hash||url.port)return null;
    for(const [key,length] of [['auth',16],['p256dh',65]]){
        const text=input.keys[key];if(typeof text!=='string'||!/^[A-Za-z0-9_-]+$/.test(text))return null;
        const value=Buffer.from(text,'base64url');if(value.length!==length||value.toString('base64url')!==text||(key==='p256dh'&&value[0]!==4))return null;
    }
    return {endpoint:input.endpoint,keys:{auth:input.keys.auth,p256dh:input.keys.p256dh}};
}
export const endpointHash=endpoint=>createHash('sha256').update(endpoint).digest('hex');
