import {writeFileSync,chmodSync,lstatSync} from 'node:fs';
import {parse} from 'dotenv';

export const privateConfigKeys=['LLM_API_KEY','LLM_MODEL','LLM_INTERACTIVE_MODEL','REDIS_TEST_URL','AI_KEY_ROTATION_CONFIRMED','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY','VAPID_SUBJECT'];

// Source values are read from ignored backend/.env before upload. The platform
// transports an encrypted sensitive variable; providers still read only a file.
export function materializePrivateConfig(encoded,path){
    let values;
    try{
        if(typeof encoded!=='string'||encoded.length>16384||!encoded.length)throw new Error();
        const buffer=Buffer.from(encoded,'base64');
        if(buffer.toString('base64')!==encoded)throw new Error();
        values=JSON.parse(buffer.toString('utf8'));
        if(!values||Array.isArray(values)||typeof values!=='object'||Object.keys(values).some(key=>!privateConfigKeys.includes(key)))throw new Error();
        for(const value of Object.values(values))if(typeof value!=='string'||value.length>4096||/[\r\n\0]/.test(value))throw new Error();
    }catch{throw new Error('Invalid private runtime configuration');}
    const content=Object.entries(values).map(([key,value])=>`${key}=${JSON.stringify(value)}`).join('\n')+'\n';
    // Validate dotenv round-tripping before writing; delimiter characters must
    // never change a credential or introduce a second setting.
    const decoded=parse(content);
    if(Object.entries(values).some(([key,value])=>decoded[key]!==value))throw new Error('Invalid private runtime configuration');
    try{if(lstatSync(path).isSymbolicLink())throw new Error('Unsafe runtime configuration path');}catch(error){if(error.code!=='ENOENT')throw error;}
    writeFileSync(path,content,{mode:0o600});chmodSync(path,0o600);
    return Object.keys(values).length;
}
