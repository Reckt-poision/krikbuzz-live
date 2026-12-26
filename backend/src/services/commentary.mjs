import { randomUUID } from 'node:crypto';
import { inTransaction } from './migrations.mjs';
import { emitMatchEvent } from './predictions.mjs';
import {generateBallCommentary} from './generateCommentary.mjs';
import {commentaryContext,commentaryInstruction,renderCommentary} from '../domain/commentaryText.mjs';

async function storeLine(db,job,ball,line,token){
    return inTransaction(db,async client=>{
        const owned=(await client.query("SELECT id FROM ai_jobs WHERE id=$1 AND lease_token=$2 AND status='processing' AND lease_until>clock_timestamp() FOR UPDATE",[job.id,token])).rows[0];
        if(!owned)return false;
        await client.query('SELECT id FROM matches WHERE id=$1 FOR UPDATE',[ball.match_id]);
        const inserted=await client.query("INSERT INTO commentary(ball_id,text,source,generation_mode,template) VALUES ($1,$2,'ai','natural',$3) ON CONFLICT DO NOTHING RETURNING ball_id",[job.ball_id,line.text,line.template]);
        if(inserted.rows.length)await emitMatchEvent(client,ball.match_id,Number(ball.seq),{type:'commentary',matchId:ball.public_id||String(ball.match_id),ballSeq:Number(ball.seq),text:line.text,source:'ai',generationMode:'natural'});
        await client.query("UPDATE ai_jobs SET status='done',lease_until=NULL,lease_token=NULL WHERE id=$1 AND lease_token=$2",[job.id,token]);
        return true;
    });
}
async function retryJob(db,job,token,error){
    const quota=error.message==='AI_HTTP_429';
    const wait=Math.max(Math.ceil((error.retryAfterMs||0)/1000),quota?60:Math.min(60,2**Math.min(job.attempts,6)));
    await db.query("UPDATE ai_jobs SET status='pending',available_at=clock_timestamp()+$3*INTERVAL '1 second',lease_until=NULL,lease_token=NULL WHERE id=$1 AND lease_token=$2",[job.id,token,wait]);
}

export async function runCommentaryJob(db, provider,{newestFirst=false}={}) {
    if(typeof newestFirst!=='boolean')throw new TypeError('Invalid job priority');
    if(provider.cooldownRemainingMs?.()>0)return false;
    // Trusted worker choice, never a model/user-provided SQL fragment.
    const ordering=newestFirst?'DESC':'ASC';
    const token=randomUUID();
    const job=(await db.query(`UPDATE ai_jobs SET status='processing',attempts=attempts+1,
        lease_until=clock_timestamp()+INTERVAL '90 seconds',lease_token=$1
        WHERE id=(SELECT id FROM ai_jobs WHERE job_type='commentary'
            AND ((status='pending' AND available_at<=clock_timestamp()) OR (status='processing' AND lease_until<clock_timestamp()))
            ORDER BY id ${ordering} FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id,ball_id,attempts`,[token])).rows[0];
    if(!job)return false;
    try{
        const ball=(await db.query('SELECT b.*,m.public_id FROM balls b JOIN matches m ON m.id=b.match_id WHERE b.id=$1',[job.ball_id])).rows[0];
        const line=await generateBallCommentary(provider,ball.payload);
        return await storeLine(db,job,ball,line,token);
    }catch(error){
        await retryJob(db,job,token,error);
        const retry=new Error('COMMENTARY_RETRY');
        retry.category=/^AI_[A-Z0-9_]+$/.test(error.message)?error.message:'REDACTED';
        throw retry;
    }
}

export async function runCommentaryBatch(db,provider,{newestFirst=false,recentOnly=false,size=10}={}){
    if(typeof newestFirst!=='boolean'||typeof recentOnly!=='boolean'||!Number.isInteger(size)||size<1||size>30)throw new TypeError('Invalid batch options');
    if(provider.cooldownRemainingMs?.()>0)return {claimed:0,completed:0,rejected:0,categories:{}};
    const ordering=newestFirst?'DESC':'ASC',token=randomUUID();
    const jobs=(await db.query(`UPDATE ai_jobs SET status='processing',attempts=attempts+1,
        lease_until=clock_timestamp()+INTERVAL '90 seconds',lease_token=$1 WHERE id IN (
            SELECT id FROM ai_jobs WHERE job_type='commentary' AND ((status='pending' AND available_at<=clock_timestamp())
                OR (status='processing' AND lease_until<clock_timestamp()))
                AND (NOT $3::boolean OR ball_id IN (SELECT id FROM balls WHERE occurred_at>=clock_timestamp()-INTERVAL '2 minutes'))
                ORDER BY id ${ordering} LIMIT $2 FOR UPDATE SKIP LOCKED)
        RETURNING id,ball_id,attempts`,[token,size,recentOnly])).rows;
    const result={claimed:jobs.length,completed:0,rejected:0,categories:{}};
    if(!jobs.length)return result;
    let rows,output;
    try{
        rows=(await db.query('SELECT b.*,m.public_id FROM balls b JOIN matches m ON m.id=b.match_id WHERE b.id=ANY($1::bigint[])',[jobs.map(job=>job.ball_id)])).rows;
        output=await provider.json(commentaryInstruction+' Return lines, one object per supplied id. Each sentence uses ONLY its own item facts; do not transfer numbers or names between items.',
            {items:jobs.map(job=>({id:String(job.id),...commentaryContext(rows.find(row=>String(row.id)===String(job.ball_id)).payload)}))},
            {type:'OBJECT',properties:{lines:{type:'ARRAY',items:{type:'OBJECT',properties:{id:{type:'STRING',enum:jobs.map(job=>String(job.id))},template:{type:'STRING'}},required:['id','template']}}},required:['lines']});
        if(!Array.isArray(output?.lines))throw new Error('AI_INVALID_BATCH');
    }catch(error){
        for(const job of jobs)await retryJob(db,job,token,error);
        const retry=new Error('COMMENTARY_RETRY');retry.category=/^AI_[A-Z0-9_]+$/.test(error.message)?error.message:'REDACTED';throw retry;
    }
    for(const job of jobs){
        try{
            const candidates=output.lines.filter(line=>line?.id===String(job.id));
            if(candidates.length!==1)throw new Error('AI_INVALID_BATCH');
            const ball=rows.find(row=>String(row.id)===String(job.ball_id));
            const line=renderCommentary({template:candidates[0].template},ball.payload);
            if(await storeLine(db,job,ball,line,token))result.completed++;
        }catch(error){
            await retryJob(db,job,token,error);result.rejected++;
            const category=/^AI_[A-Z0-9_]+$/.test(error.message)?error.message:'REDACTED';result.categories[category]=(result.categories[category]||0)+1;
        }
    }
    return result;
}
