import { randomUUID } from 'node:crypto';
import { inTransaction } from './migrations.mjs';
import { emitMatchEvent } from './predictions.mjs';
import { commentaryChoices,validateChoice } from '../domain/grounding.mjs';

export async function runCommentaryJob(db, provider) {
    const token=randomUUID();
    const job=(await db.query(`UPDATE ai_jobs SET status='processing',attempts=attempts+1,
        lease_until=clock_timestamp()+INTERVAL '60 seconds',lease_token=$1
        WHERE id=(SELECT id FROM ai_jobs WHERE job_type='commentary'
            AND ((status='pending' AND available_at<=clock_timestamp()) OR (status='processing' AND lease_until<clock_timestamp()))
            ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING id,ball_id,attempts`,[token])).rows[0];
    if(!job)return false;
    try{
        const ball=(await db.query('SELECT b.*,m.public_id FROM balls b JOIN matches m ON m.id=b.match_id WHERE b.id=$1',[job.ball_id])).rows[0];
        const choices=commentaryChoices(ball.payload);
        const output=await provider.json('Choose the clearest single-line cricket commentary from the supplied factual alternatives. Return the selected line verbatim as JSON text. Use only these alternatives; do not add records, predictions or facts.',
            {ball:ball.payload,choices},{type:'OBJECT',properties:{text:{type:'STRING',enum:choices}},required:['text']});
        const text=validateChoice(output,choices);
        await inTransaction(db,async client=>{
            const owned=(await client.query("SELECT id FROM ai_jobs WHERE id=$1 AND lease_token=$2 AND status='processing' AND lease_until>clock_timestamp() FOR UPDATE",[job.id,token])).rows[0];
            if(!owned)return;
            await client.query('SELECT id FROM matches WHERE id=$1 FOR UPDATE',[ball.match_id]);
            const inserted=await client.query("INSERT INTO commentary(ball_id,text,source) VALUES ($1,$2,'ai') ON CONFLICT DO NOTHING RETURNING ball_id",[job.ball_id,text]);
            if(inserted.rows.length)await emitMatchEvent(client,ball.match_id,Number(ball.seq),{type:'commentary',matchId:ball.public_id||String(ball.match_id),ballSeq:Number(ball.seq),text,source:'ai'});
            await client.query("UPDATE ai_jobs SET status='done',lease_until=NULL,lease_token=NULL WHERE id=$1 AND lease_token=$2",[job.id,token]);
        });
    }catch(error){
        const quota=error.message==='AI_HTTP_429';
        const wait=Math.max(Math.ceil((error.retryAfterMs||0)/1000),quota?60:Math.min(60,2**Math.min(job.attempts,6)));
        await db.query("UPDATE ai_jobs SET status='pending',available_at=clock_timestamp()+$3*INTERVAL '1 second',lease_until=NULL,lease_token=NULL WHERE id=$1 AND lease_token=$2",[job.id,token,wait]);
        if(quota)await db.query("UPDATE ai_jobs SET available_at=GREATEST(available_at,clock_timestamp()+$1*INTERVAL '1 second') WHERE job_type='commentary' AND status='pending'",[wait]);
        throw new Error('COMMENTARY_RETRY');
    }
    return true;
}
