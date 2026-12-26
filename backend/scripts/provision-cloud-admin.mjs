import {readFileSync,writeFileSync,existsSync,chmodSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {randomBytes,randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {parse} from 'dotenv';
import pg from 'pg';
import {databaseOptions} from '../src/config/databaseOptions.mjs';
import {hashPassword,verifyPassword} from '../src/auth/security.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));let db,stage='verify-project';
try{
 const linked=JSON.parse(readFileSync(new URL('../../.vercel/project.json',import.meta.url),'utf8'));
 if(linked.projectName!=='krikbuzz-live'||!linked.projectId)throw new Error();
 const command='npm exec --offline --package=vercel -- vercel api /v2/user';
 const result=process.platform==='win32'?spawnSync('cmd.exe',['/d','/s','/c',command],{cwd:root,encoding:'utf8',windowsHide:true}):spawnSync('sh',['-c',command],{cwd:root,encoding:'utf8'});
 if(result.status!==0)throw new Error();const owner=JSON.parse(result.stdout).user;
 if(owner?.username!=='reckt-poision'||!owner.email)throw new Error();
 stage='private-access-file';const path=new URL('../../.vercel/admin-access.json',import.meta.url);
 const saved=existsSync(path)?JSON.parse(readFileSync(path,'utf8')):{projectId:linked.projectId,email:owner.email.toLowerCase(),password:randomBytes(32).toString('base64url'),url:'https://krikbuzz-live-plum.vercel.app/admin'};
 if(saved.projectId!==linked.projectId||saved.email!==owner.email.toLowerCase()||typeof saved.password!=='string'||saved.password.length<32)throw new Error();
 writeFileSync(path,JSON.stringify(saved,null,2)+'\n',{mode:0o600});chmodSync(path,0o600);
 stage='cloud-account';const values=parse(readFileSync(new URL('../../.vercel/production.env',import.meta.url)));
 db=new pg.Pool({...databaseOptions(values),max:2,connectionTimeoutMillis:15000});
 const existing=(await db.query('SELECT role,password_hash FROM users WHERE LOWER(email)=$1',[saved.email])).rows[0];
 if(existing){if(existing.role!=='admin'||!await verifyPassword(existing.password_hash,saved.password))throw new Error();}
 else await db.query("INSERT INTO users(username,name,email,password_hash,role) VALUES ($1,$2,$3,$4,'admin')",[`admin_${randomUUID()}`,owner.name||owner.username,saved.email,await hashPassword(saved.password)]);
 console.log(JSON.stringify({status:'CLOUD_ADMIN_READY',created:!existing,credentialsFile:'.vercel/admin-access.json',valuesRedacted:true}));
}catch{console.error(JSON.stringify({status:'CLOUD_ADMIN_SETUP_BLOCKED',stage,existingAccountsPreserved:true,valuesRedacted:true}));process.exitCode=1;}finally{await db?.end();}
