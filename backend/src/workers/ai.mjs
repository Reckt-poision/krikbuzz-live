import pool from '../config/db.mjs';
import {createGemini} from '../services/gemini.mjs';
import {runCommentaryBatch} from '../services/commentary.mjs';
import {setTimeout as delay} from 'node:timers/promises';
import {randomUUID} from 'node:crypto';
import {enqueueCompletedSummaries,runInningsSummaryJob} from '../services/inningsSummary.mjs';

// Bound background attempts so commentary/backfill leave provider capacity for
// interactive moderation and questions. No paid tier is enabled here.
const provider=createGemini({timeoutMs:15000,totalTimeoutMs:60000,minRequestIntervalMs:15000,onQuota:entry=>console.error(JSON.stringify(entry))});let stopping=false;
// Recaps do not wait behind commentary backfill. Interactive capacity stays reserved.
const summaryProvider=createGemini({timeoutMs:15000,totalTimeoutMs:40000,minRequestIntervalMs:15000,onQuota:entry=>console.error(JSON.stringify(entry))});
const instanceId=randomUUID();let completed=0,failed=0,lastError=null,beating=false;
async function heartbeat(){
    if(beating)return;beating=true;
    try{await pool.query({text:`INSERT INTO worker_heartbeats(instance_id,kind,completed_jobs,failed_attempts,last_error_code) VALUES ($1,'ai',$2,$3,$4)
        ON CONFLICT(instance_id) DO UPDATE SET last_seen_at=clock_timestamp(),completed_jobs=EXCLUDED.completed_jobs,
        failed_attempts=EXCLUDED.failed_attempts,last_error_code=EXCLUDED.last_error_code`,values:[instanceId,completed,failed,lastError],query_timeout:3000});}
    catch{console.error(JSON.stringify({event:'ai_heartbeat_retry'}));}finally{beating=false;}
}
process.on('SIGINT',()=>{stopping=true;});process.on('SIGTERM',()=>{stopping=true;});
async function work(recent){while(!stopping){try{
    // Oldest eligible recent jobs first: newest-first skipped middle balls when
    // the canonical stream and rotating fixture together produced 60/minute.
    const batch=await runCommentaryBatch(pool,provider,{recentOnly:recent,size:recent?30:20});completed+=batch.completed;failed+=batch.rejected;
    if(batch.rejected)lastError=Object.keys(batch.categories)[0]||'COMMENTARY_RETRY';
    else if(batch.completed)lastError=null;
}catch(error){failed++;lastError=/^AI_[A-Z0-9_]+$/.test(error.category||'')?error.category:'COMMENTARY_RETRY';console.error(JSON.stringify({event:'commentary_retry',category:lastError}));}
    // The provider still enforces its shared 15-second request pacing. Reserve
    // most of that budget for live work; retain a bounded historical drain.
    await delay(recent?1000:60000);
}}
async function summaries(){let nextBackfill=Date.now()+60000;while(!stopping){try{
    if(Date.now()>=nextBackfill){await enqueueCompletedSummaries(pool);nextBackfill=Date.now()+60000;}
    if(await runInningsSummaryJob(pool,summaryProvider)){completed++;lastError=null;}}
    catch(error){failed++;lastError=/^(?:AI|SUMMARY)_[A-Z0-9_]+$/.test(error.category||'')?error.category:'SUMMARY_RETRY';console.error(JSON.stringify({event:'summary_retry',category:lastError}));}
    await delay(3000);
}}
// A recent lane preserves oldest-first fairness; a slower lane retains backfill.
const timer=setInterval(()=>void heartbeat(),5000);
try{await enqueueCompletedSummaries(pool);await heartbeat();await Promise.all([work(false),work(true),summaries()]);}finally{clearInterval(timer);await pool.end();}
