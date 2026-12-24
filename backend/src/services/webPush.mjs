import * as webpush from 'web-push';
import {randomUUID} from 'node:crypto';
import {pushConfig} from './pushConfig.mjs';

// Only committed deliveries are scanned. Cursors and inserts share one short
// transaction; a concurrent worker can neither advance past nor duplicate work.
export async function enqueueWicketPush(db){
    const client=await db.connect();let count=0;
    try{await client.query('BEGIN');
        await client.query(`INSERT INTO push_cursors(match_id,seq) SELECT match_id,MIN(after_seq) FROM push_subscriptions GROUP BY match_id ON CONFLICT DO NOTHING`);
        const cursors=(await client.query('SELECT match_id,seq FROM push_cursors FOR UPDATE SKIP LOCKED')).rows;
        for(const cursor of cursors){
            const balls=(await client.query('SELECT id,seq,payload FROM balls WHERE match_id=$1 AND seq>$2 ORDER BY seq LIMIT 200',[cursor.match_id,cursor.seq])).rows;
            for(const ball of balls){if(!ball.payload.wicket)continue;
                count+=(await client.query(`INSERT INTO push_deliveries(subscription_id,ball_id)
                    SELECT id,$1 FROM push_subscriptions WHERE match_id=$2 AND after_seq<$3
                    ON CONFLICT DO NOTHING`,[ball.id,cursor.match_id,ball.seq])).rowCount;
            }
            if(balls.length)await client.query('UPDATE push_cursors SET seq=$2 WHERE match_id=$1',[cursor.match_id,balls.at(-1).seq]);
        }await client.query('COMMIT');return count;
    }catch(error){await client.query('ROLLBACK').catch(()=>{});throw error;}finally{client.release();}
}
export async function deliverWicketPush(db,{configuration=pushConfig,send=webpush.sendNotification,logger=()=>{}}={}){
    const vapidDetails=configuration();if(!vapidDetails)return false;
    const token=randomUUID();
    const claim=(await db.query(`UPDATE push_deliveries SET status='sending',attempts=attempts+1,lease_until=clock_timestamp()+INTERVAL '30 seconds',claim_token=$1
        WHERE (subscription_id,ball_id)=(SELECT subscription_id,ball_id FROM push_deliveries
          WHERE (status='pending' AND available_at<=clock_timestamp()) OR (status='sending' AND lease_until<clock_timestamp())
          ORDER BY ball_id LIMIT 1 FOR UPDATE SKIP LOCKED)
        RETURNING subscription_id,ball_id,attempts`,[token])).rows[0];
    if(!claim)return false;
    const row=(await db.query(`SELECT s.subscription,b.payload,b.seq,b.match_id,b.occurred_at FROM push_subscriptions s JOIN balls b ON b.id=$2 WHERE s.id=$1`,[claim.subscription_id,claim.ball_id])).rows[0];
    if(!row)return true;
    if(Date.now()-new Date(row.occurred_at).getTime()>300000){await db.query("UPDATE push_deliveries SET status='expired',lease_until=NULL WHERE subscription_id=$1 AND ball_id=$2 AND claim_token=$3",[claim.subscription_id,claim.ball_id,token]);return true;}
    const ball=row.payload,eventId=`wicket-${row.match_id}-${row.seq}`;
    const payload=JSON.stringify({eventId,title:'Wicket! Krikbuzz Live',body:`${ball.striker} is out. Score ${ball.score.runs}/${ball.score.wickets} after ${ball.score.overs} overs.`,url:'/',seq:Number(row.seq)});
    try{
        const result=await send(row.subscription,payload,{vapidDetails,timeout:8000,TTL:300,urgency:'normal',topic:eventId.slice(-32)});
        try{logger({event:'push_delivery_accepted',status:Number.isInteger(result?.statusCode)?result.statusCode:null});}catch{/* Diagnostics never change delivery handling. */}
        await db.query("UPDATE push_deliveries SET status='sent',lease_until=NULL WHERE subscription_id=$1 AND ball_id=$2 AND claim_token=$3",[claim.subscription_id,claim.ball_id,token]);
    }catch(error){
        try{logger({event:'push_delivery_rejected',status:Number.isInteger(error.statusCode)?error.statusCode:null,category:/^E[A-Z0-9_]{1,40}$/.test(error.code||'')?error.code:'PUSH_PROVIDER_ERROR'});}catch{/* Never log provider bodies, endpoints or keys. */}
        if(error.statusCode===404||error.statusCode===410)await db.query('DELETE FROM push_subscriptions WHERE id=$1',[claim.subscription_id]);
        else await db.query(`UPDATE push_deliveries SET status=$4,lease_until=NULL,available_at=clock_timestamp()+INTERVAL '30 seconds' WHERE subscription_id=$1 AND ball_id=$2 AND claim_token=$3`,[claim.subscription_id,claim.ball_id,token,claim.attempts>=6?'expired':'pending']);
        // Provider response bodies/endpoints can contain credentials; never log them.
    }
    return true;
}
