import {Router} from 'express';
import {inTransaction} from '../services/migrations.mjs';
import {scoreSnapshot} from '../domain/scoring.mjs';
import {controlFixtureSimulation} from '../services/fixtureSimulation.mjs';

export function createAdminRouter(db,auth,{health=()=>({}),errors=()=>[]}={}){
    const router=Router();
    router.use(auth.authenticate,auth.requireAdmin,(req,res,next)=>{res.set('Cache-Control','no-store');next();});
    const invalid=res=>res.status(422).json({detail:'Invalid administrative fields',code:'INVALID_ADMIN_FIELDS'});
    const conflict=res=>res.status(409).json({detail:'Only unused teams and scheduled non-demo fixtures can be changed.',code:'PROTECTED_RECORD'});
    const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.trim().length<=max;
    const fields=(body,keys)=>body&&typeof body==='object'&&Object.keys(body).every(key=>keys.includes(key));
    const id=value=>/^[1-9]\d*$/.test(String(value))&&Number.isInteger(Number(value))&&Number(value)<=2147483647;
    const audit=(client,req,action,target)=>client.query('INSERT INTO admin_actions(actor_id,action,target_id) VALUES ($1,$2,$3)',[req.user.id,action,target]);
    const handle=action=>async(req,res,next)=>{try{await action(req,res);}catch(error){if(error.code==='FIXTURE_SIMULATION_CONFLICT')return res.status(409).json({detail:error.message,code:error.code});if(['23503','23505'].includes(error.code))return res.status(409).json({detail:'A related record is missing or already exists.',code:'ADMIN_CONFLICT'});next(error);}};
    router.get('/overview',handle(async(req,res)=>{
        const counts=(await db.query(`SELECT (SELECT COUNT(*)::int FROM users WHERE role='fan') AS fans,
            (SELECT COUNT(*)::int FROM balls) AS deliveries,(SELECT COUNT(*)::int FROM predictions) AS predictions,
            (SELECT COUNT(*)::int FROM chat_messages) AS approved_messages,
            (SELECT COUNT(*)::int FROM ai_jobs WHERE status!='done') AS pending_ai_jobs`)).rows[0];
        const row=(await db.query("SELECT m.public_id,m.last_seq,m.producer_heartbeat_at,m.last_ball_at,m.game_state,t1.name AS team1_name,t2.name AS team2_name FROM matches m JOIN teams t1 ON t1.id=m.team1_id JOIN teams t2 ON t2.id=m.team2_id WHERE m.public_id='demo'")).rows[0];
        const demo=row?{public_id:row.public_id,last_seq:Number(row.last_seq),producer_heartbeat_at:row.producer_heartbeat_at,last_ball_at:row.last_ball_at,
            producerHealthy:Boolean(row.producer_heartbeat_at&&Date.now()-new Date(row.producer_heartbeat_at).getTime()<6000),
            team1:row.team1_name,team2:row.team2_name,innings:row.game_state?.displayInnings||1,cycle:row.game_state?.cycle||1,score:row.game_state?scoreSnapshot(row.game_state):null}:null;
        const ai=(await db.query('SELECT GREATEST((SELECT MAX(created_at) FROM commentary),(SELECT MAX(created_at) FROM innings_summaries)) AS last_completed_at')).rows[0];
        const heartbeat=(await db.query("SELECT last_seen_at,completed_jobs,failed_attempts,last_error_code FROM worker_heartbeats WHERE kind='ai' ORDER BY last_seen_at DESC LIMIT 1")).rows[0];
        Object.assign(ai,{workerAlive:Boolean(heartbeat&&Date.now()-new Date(heartbeat.last_seen_at).getTime()<15000),heartbeatAt:heartbeat?.last_seen_at||null,
            completedJobs:heartbeat?.completed_jobs||0,failedAttempts:heartbeat?.failed_attempts||0,lastErrorCode:heartbeat?.last_error_code||null});
        res.json({counts,demo,ai,database:'connected',...health(),errors:errors()});
    }));
    router.get('/records',handle(async(req,res)=>{
        const [teams,players,matches,actions]=await Promise.all([
            db.query('SELECT id,name,short_name FROM teams ORDER BY id'),
            db.query('SELECT id,name,team_id,role FROM players ORDER BY id'),
            db.query(`SELECT id,public_id,team1_id,team2_id,status,venue,is_test,max_overs,simulation_managed,simulation_enabled,last_seq,producer_heartbeat_at,
                (SELECT COUNT(*)::int FROM players WHERE team_id=matches.team1_id) AS team1_players,
                (SELECT COUNT(*)::int FROM players WHERE team_id=matches.team2_id) AS team2_players FROM matches ORDER BY id DESC LIMIT 100`),
            db.query('SELECT a.id,a.action,a.target_id,a.created_at,u.name AS actor FROM admin_actions a JOIN users u ON u.id=a.actor_id ORDER BY a.id DESC LIMIT 50')]);
        const rotation=(await db.query('SELECT enabled,max_overs,current_match_id,started_matches FROM match_rotation WHERE id=1')).rows[0];
        res.json({teams:teams.rows,players:players.rows,matches:matches.rows,actions:actions.rows,rotation});
    }));
    router.put('/rotation',handle(async(req,res)=>{
        if(!fields(req.body,['enabled','max_overs'])||typeof req.body?.enabled!=='boolean'||!Number.isInteger(req.body.max_overs)||req.body.max_overs<1||req.body.max_overs>20)return invalid(res);
        const rotation=await inTransaction(db,async client=>{
            await client.query('SELECT pg_advisory_xact_lock(836243,1)');
            const row=(await client.query('UPDATE match_rotation SET enabled=$1,max_overs=$2,updated_at=clock_timestamp() WHERE id=1 RETURNING enabled,max_overs,current_match_id,started_matches',[req.body.enabled,req.body.max_overs])).rows[0];
            await audit(client,req,req.body.enabled?'enable_match_rotation':'disable_match_rotation',null);return row;
        });res.json({rotation});
    }));
    router.post('/teams',handle(async(req,res)=>{
        const b=req.body;
        if(!fields(b,['name','short_name'])||!text(b.name,100)||typeof b.short_name!=='string'||! /^[A-Za-z0-9]{2,10}$/.test(b.short_name))return invalid(res);
        const team=await inTransaction(db,async client=>{
            const row=(await client.query('INSERT INTO teams(name,short_name) VALUES ($1,$2) RETURNING id,name,short_name',[b.name.trim(),b.short_name.toUpperCase()])).rows[0];
            await audit(client,req,'create_team',row.id);return row;
        });res.status(201).json({team});
    }));
    router.patch('/teams/:id',handle(async(req,res)=>{
        const b=req.body;
        if(!id(req.params.id)||!fields(b,['name'])||!text(b.name,100))return invalid(res);
        const team=await inTransaction(db,async client=>{
            await client.query('SELECT id FROM teams WHERE id=$1 FOR UPDATE',[req.params.id]);
            if((await client.query('SELECT id FROM matches WHERE team1_id=$1 OR team2_id=$1 LIMIT 1',[req.params.id])).rowCount)return null;
            const row=(await client.query('UPDATE teams SET name=$1 WHERE id=$2 RETURNING id,name,short_name',[b.name.trim(),req.params.id])).rows[0];
            if(row)await audit(client,req,'rename_unused_team',row.id);return row;
        });if(!team)return conflict(res);res.json({team});
    }));
    router.post('/players',handle(async(req,res)=>{
        const b=req.body;
        if(!fields(b,['name','team_id','role'])||!text(b.name,100)||!id(b.team_id)||!['batter','bowler','all-rounder','wicketkeeper'].includes(b.role))return invalid(res);
        const player=await inTransaction(db,async client=>{
            await client.query('SELECT id FROM teams WHERE id=$1 FOR UPDATE',[b.team_id]);
            if((await client.query("SELECT id FROM matches WHERE (team1_id=$1 OR team2_id=$1) AND (status!='scheduled' OR simulation_managed OR EXISTS(SELECT 1 FROM innings WHERE match_id=matches.id)) LIMIT 1",[b.team_id])).rowCount)return null;
            const row=(await client.query('INSERT INTO players(name,team_id,role) VALUES ($1,$2,$3) RETURNING id,name,team_id,role',[b.name.trim(),b.team_id,b.role])).rows[0];
            await audit(client,req,'create_player',row.id);return row;
        });if(!player)return conflict(res);res.status(201).json({player});
    }));
    router.post('/fixtures',handle(async(req,res)=>{
        const b=req.body;
        if(!fields(b,['team1_id','team2_id','venue','max_overs'])||!id(b.team1_id)||!id(b.team2_id)||Number(b.team1_id)===Number(b.team2_id)||!text(b.venue,255)||(b.max_overs!==undefined&&(!Number.isInteger(b.max_overs)||b.max_overs<1||b.max_overs>20)))return invalid(res);
        const match=await inTransaction(db,async client=>{
            await client.query('SELECT id FROM teams WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE',[[Number(b.team1_id),Number(b.team2_id)]]);
            const row=(await client.query("INSERT INTO matches(team1_id,team2_id,venue,status,max_overs) VALUES ($1,$2,$3,'scheduled',$4) RETURNING id,status,venue,max_overs",[b.team1_id,b.team2_id,b.venue.trim(),b.max_overs??5])).rows[0];
            await audit(client,req,'create_fixture',row.id);return row;
        });res.status(201).json({match});
    }));
    router.patch('/fixtures/:id',handle(async(req,res)=>{
        const b=req.body;if(!id(req.params.id)||!fields(b,['venue'])||!text(b.venue,255))return invalid(res);
        const match=await inTransaction(db,async client=>{
            const row=(await client.query("UPDATE matches SET venue=$1 WHERE id=$2 AND status='scheduled' AND public_id IS DISTINCT FROM 'demo' AND NOT EXISTS(SELECT 1 FROM innings WHERE match_id=matches.id) RETURNING id,status,venue",[b.venue.trim(),req.params.id])).rows[0];
            if(row)await audit(client,req,'update_fixture',row.id);return row;
        });if(!match)return conflict(res);res.json({match});
    }));
    router.post('/fixtures/:id/simulation',handle(async(req,res)=>{
        if(!id(req.params.id)||!fields(req.body,['action'])||!['start','pause','prepare'].includes(req.body?.action))return invalid(res);
        const match=await inTransaction(db,async client=>{
            const result=await controlFixtureSimulation(client,Number(req.params.id),req.body.action);
            await audit(client,req,`${req.body.action}_fixture_simulation`,req.params.id);return result;
        });res.json({match});
    }));
    router.post('/demo/delivery',handle(async(req,res)=>{
        const queued=await inTransaction(db,async client=>{
            const row=(await client.query("SELECT id,last_seq,producer_heartbeat_at,producer_heartbeat_at>clock_timestamp()-INTERVAL '6 seconds' AS healthy FROM matches WHERE public_id='demo' FOR UPDATE")).rows[0];
            if(!row)return null;
            if(!row.healthy)return {unavailable:true};
            await client.query('UPDATE matches SET tick_requested=TRUE WHERE id=$1',[row.id]);
            await audit(client,req,'request_demo_delivery',row.id);
            return {requested:true,targetSeq:Number(row.last_seq)+1};
        });
        if(!queued||queued.unavailable)return res.status(503).json({detail:'The demo producer is offline. Restore the simulator before requesting a delivery.',code:'DEMO_PRODUCER_UNAVAILABLE'});
        res.status(202).json(queued);
    }));
    router.get('/chat',handle(async(req,res)=>{
        const messages=(await db.query(`SELECT c.id,c.user_id,c.match_id,c.text,c.created_at,u.name,
            r.user_id IS NOT NULL AS restricted FROM chat_messages c JOIN users u ON u.id=c.user_id
            LEFT JOIN chat_restrictions r ON r.user_id=c.user_id ORDER BY c.id DESC LIMIT 100`)).rows;
        res.json({messages});
    }));
    router.put('/fans/:id/chat-restriction',handle(async(req,res)=>{
        const b=req.body;if(!id(req.params.id)||!fields(b,['restricted','reason'])||typeof b.restricted!=='boolean'||!text(b.reason,200))return invalid(res);
        const found=await inTransaction(db,async client=>{
            const user=(await client.query("SELECT id FROM users WHERE id=$1 AND role='fan' FOR UPDATE",[req.params.id])).rows[0];
            if(!user)return false;
            if(b.restricted)await client.query('INSERT INTO chat_restrictions(user_id,actor_id,reason) VALUES ($1,$2,$3) ON CONFLICT(user_id) DO UPDATE SET actor_id=EXCLUDED.actor_id,reason=EXCLUDED.reason,created_at=clock_timestamp()',[user.id,req.user.id,b.reason.trim()]);
            else await client.query('DELETE FROM chat_restrictions WHERE user_id=$1',[user.id]);
            await audit(client,req,b.restricted?'restrict_chat':'restore_chat',user.id);return true;
        });if(!found)return res.status(404).json({detail:'Fan not found',code:'FAN_NOT_FOUND'});res.json({restricted:b.restricted});
    }));
    return router;
}
