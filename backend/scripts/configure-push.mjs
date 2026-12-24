import {readFileSync,writeFileSync,chmodSync,lstatSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {parse} from 'dotenv';
import * as webpush from 'web-push';
const root=fileURLToPath(new URL('../../',import.meta.url)),path=fileURLToPath(new URL('../.env',import.meta.url));
try{
    if(process.argv.length>2)throw new Error();
    const ignored=spawnSync('git',['check-ignore','-q','backend/.env'],{cwd:root});
    const tracked=spawnSync('git',['ls-files','--error-unmatch','backend/.env'],{cwd:root,stdio:'ignore'});
    if(ignored.status!==0||tracked.status===0)throw new Error();
    if(lstatSync(path).isSymbolicLink())throw new Error();
    let text=readFileSync(path,'utf8');const values=parse(text);
    if(values.VAPID_PUBLIC_KEY&&values.VAPID_PRIVATE_KEY&&values.VAPID_SUBJECT){console.log('Existing private VAPID configuration preserved.');}
    else{
        // Never rotate an existing half-configured key pair automatically.
        if(values.VAPID_PUBLIC_KEY||values.VAPID_PRIVATE_KEY)throw new Error();
        const keys=webpush.generateVAPIDKeys();
        const replacement={VAPID_PUBLIC_KEY:keys.publicKey,VAPID_PRIVATE_KEY:keys.privateKey,VAPID_SUBJECT:values.VAPID_SUBJECT||'https://github.com/Reckt-poision/krikbuzz-live'};
        for(const [key,value] of Object.entries(replacement)){
            const line=`${key}=${JSON.stringify(value)}`,pattern=new RegExp(`^\\s*${key}\\s*=.*$`,'m');
            text=pattern.test(text)?text.replace(pattern,()=>line):text.replace(/\s*$/,'')+'\n'+line+'\n';
        }
        const check=parse(text);if(Object.entries(replacement).some(([k,v])=>check[k]!==v))throw new Error();
        writeFileSync(path,text,{mode:0o600});chmodSync(path,0o600);
        console.log('VAPID keys generated into ignored backend/.env. Existing settings preserved; no keys printed.');
    }
}catch{console.error('Private push setup blocked. Verify ignored/untracked backend/.env and complete existing VAPID settings. No values printed.');process.exitCode=1;}
