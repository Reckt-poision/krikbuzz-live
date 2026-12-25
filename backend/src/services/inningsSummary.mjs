import {randomUUID} from 'node:crypto';
import {inTransaction} from './migrations.mjs';
import {emitMatchEvent} from './predictions.mjs';
import {inningsSummaryFacts} from './summaryFacts.mjs';
import {summaryContext,renderSummary} from '../domain/summaryText.mjs';

export async function enqueueCompletedSummaries(db){
    const result=await db.query(`INSERT INTO ai_jobs(job_type,ball_id)
        SELECT 'innings_summary',b.id FROM balls b JOIN innings i ON i.id=b.innings_id
        WHERE i.status='completed' AND b.payload->>'inningsComplete'='true'
        AND NOT EXISTS(SELECT 1 FROM ai_jobs j WHERE j.job_type='innings_summary' AND j.ball_id=b.id) ON CONFLICT DO NOTHING`);
    return result.rowCount;
}
export async function runInningsSummaryJob(db,provider){
    if(provider.cooldownRemainingMs?.()>0)return false;
    const token=randomUUID();
    const job=(await db.query(`UPDATE ai_jobs SET status='processing',attempts=attempts+1,lease_token=$1,
        lease_until=clock_timestamp()+INTERVAL '90 seconds' WHERE id=(SELECT id FROM ai_jobs WHERE job_type='innings_summary'
            AND ((status='pending' AND available_at<=clock_timestamp()) OR (status='processing' AND lease_until<clock_timestamp()))
            ORDER BY id DESC LIMIT 1 FOR UPDATE SKIP LOCKED) RETURNING id,ball_id,attempts`,[token])).rows[0];
    if(!job)return false;
    try{
        const ball=(await db.query('SELECT innings_id FROM balls WHERE id=$1',[job.ball_id])).rows[0];
        const snapshot=await inningsSummaryFacts(db,ball.innings_id);
        const context=summaryContext(snapshot);
        const output=await provider.json('Write exactly three meaningful, distinct highlights of this completed simulated innings. Select supplied fact IDs, with at least two performance facts (batting, bowling, over) when available. Compose a fresh single-line template for each, using its own source markers and allowedWords. Correct source literals can be normalized. Never invent statistics, names, shot descriptions, records, predictions or unsupported causal turning points. Include joint/partial qualifiers when specified. No whole-sentence alternatives are supplied.',context,
            {type:'OBJECT',properties:{highlights:{type:'ARRAY',items:{type:'OBJECT',properties:{factId:{type:'STRING',enum:snapshot.facts.map(f=>f.id)},template:{type:'STRING'}},required:['factId','template']}}},required:['highlights']});
        const summary=renderSummary(output,snapshot);
        return await inTransaction(db,async client=>{
            const owned=(await client.query("SELECT id FROM ai_jobs WHERE id=$1 AND lease_token=$2 AND status='processing' AND lease_until>clock_timestamp() FOR UPDATE",[job.id,token])).rows[0];
            if(!owned)return false;
            await client.query('SELECT id FROM matches WHERE id=$1 FOR UPDATE',[snapshot.matchId]);
            const inserted=await client.query('INSERT INTO innings_summaries(innings_id,after_seq,highlights,templates,facts) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING innings_id',
                [snapshot.inningsId,snapshot.afterSeq,JSON.stringify(summary.highlights),JSON.stringify(summary.templates),JSON.stringify(snapshot)]);
            if(inserted.rowCount)await emitMatchEvent(client,snapshot.matchId,snapshot.afterSeq,{type:'innings_summary',matchId:snapshot.publicId,inningsId:snapshot.inningsId,
                innings:snapshot.innings,displayInnings:snapshot.displayInnings,cycle:snapshot.cycle,highlights:summary.highlights,source:'ai'});
            await client.query("UPDATE ai_jobs SET status='done',lease_until=NULL,lease_token=NULL WHERE id=$1 AND lease_token=$2",[job.id,token]);
            return true;
        });
    }catch(error){
        const wait=Math.max(Math.ceil((error.retryAfterMs||0)/1000),error.message==='AI_HTTP_429'?60:Math.min(60,2**Math.min(job.attempts,6)));
        await db.query("UPDATE ai_jobs SET status='pending',available_at=clock_timestamp()+$3*INTERVAL '1 second',lease_until=NULL,lease_token=NULL WHERE id=$1 AND lease_token=$2",[job.id,token,wait]);
        const retry=new Error('SUMMARY_RETRY');retry.category=/^(?:AI|SUMMARY)_[A-Z0-9_]+$/.test(error.message)?error.message:'REDACTED';throw retry;
    }
}
