import {spawnSync} from 'node:child_process';
import {dirname,join} from 'node:path';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
const linked=JSON.parse(readFileSync(new URL('../../.vercel/project.json',import.meta.url)));
if(linked.projectName!=='krikbuzz-live')throw new Error('Unexpected linked project');
const npmCli=join(dirname(process.execPath),'node_modules/npm/bin/npm-cli.js');
const cli=args=>spawnSync(process.execPath,[npmCli,'exec','--offline','--package=vercel','--','vercel',...args],{windowsHide:true,encoding:'utf8'});
const api=(path,params=[])=>{const r=cli(['api',path,...params]);if(r.status!==0)throw new Error('VERCEL_READ_FAILED');return JSON.parse(r.stdout);};
const list=()=>api('/v6/deployments',['-q','projectId='+linked.projectId,'-q','limit=100']);
const before=list(),project=api('/v9/projects/'+linked.projectId),aliases=api('/v4/aliases',['-q','projectId='+linked.projectId,'-q','limit=100']);
if(before.pagination?.next)throw new Error('Inventory requires pagination before cleanup');
const current=project.targets?.production?.id;if(!current)throw new Error('Current production deployment not identified');
const keep=new Set([current,...before.deployments.filter(d=>d.target==='production').sort((a,b)=>b.created-a.created).slice(0,3).map(d=>d.uid||d.id),...(aliases.aliases||[]).map(a=>a.deploymentId||a.deployment?.id).filter(Boolean)]);
const candidates=before.deployments.filter(d=>!keep.has(d.uid||d.id));
if(candidates.some(d=>d.name!=='krikbuzz-live'))throw new Error('Candidate project mismatch');
const report={at:new Date().toISOString(),project:linked.projectName,status:'PLANNED',before:before.deployments.length,productionPreserved:current,preserved:[...keep],candidates:candidates.map(d=>({id:d.uid||d.id,url:d.url,target:d.target||'preview'})),databaseOrProjectDeletion:false};
mkdirSync(new URL('../../docs/maintenance/',import.meta.url),{recursive:true});
const path=new URL('../../docs/maintenance/vercel-cleanup.json',import.meta.url);
writeFileSync(path,JSON.stringify(report,null,2)+'\n');
console.log(JSON.stringify({status:report.status,before:report.before,preserved:keep.size,candidates:candidates.length}));
if(process.argv.includes('--apply')&&candidates.length){
 const ids=candidates.map(d=>d.uid||d.id);
 const result=cli(['remove',...ids,'--safe',...ids.flatMap(id=>['--confirm-name',id])]);
 if(result.status!==0){report.status='BLOCKED';report.reason=(result.stderr||'').replace(/https?:\/\/\S+/g,'[URL]').slice(-1500);writeFileSync(path,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,reason:report.reason}));process.exitCode=1;}
 else{
  const after=list(),remaining=new Set(after.deployments.map(d=>d.uid||d.id));
  report.removed=ids.filter(id=>!remaining.has(id));report.after=after.deployments.length;
  report.allProtectedPreserved=[...keep].every(id=>remaining.has(id));report.status=report.allProtectedPreserved?'PASS':'FAIL';
  const health=await fetch('https://krikbuzz-live-plum.vercel.app/api/health',{signal:AbortSignal.timeout(15000)});report.publicHealthStatus=health.status;
  report.note='Old deployment artifacts removed only. Consumed Provisioned Memory GB-hours are not refunded by this cleanup.';
  writeFileSync(path,JSON.stringify(report,null,2)+'\n');console.log(JSON.stringify({status:report.status,removed:report.removed.length,after:report.after,allProtectedPreserved:report.allProtectedPreserved,publicHealthStatus:report.publicHealthStatus}));
 }
}
