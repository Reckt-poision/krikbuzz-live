import {Router} from 'express';
import {randomUUID} from 'node:crypto';
import {pushConfig} from '../services/pushConfig.mjs';
import {validateSubscription,endpointHash} from '../domain/pushSubscription.mjs';
export function createPushRouter(db,auth,{configuration=pushConfig}={}){
    const router=Router();router.use((req,res,next)=>{res.set('Cache-Control','no-store');next();});
    router.get('/:id/push/config',(req,res)=>{const c=configuration();res.json({enabled:Boolean(c),publicKey:c?.publicKey||null});});
    router.get('/:id/push/subscriptions/:subscriptionId',auth.authenticate,async(req,res,next)=>{
        if(!/^[a-f0-9-]{36}$/i.test(req.params.subscriptionId))return res.status(422).json({detail:'Invalid subscription identifier',code:'INVALID_SUBSCRIPTION'});
        try{const result=await db.query(`SELECT s.id FROM push_subscriptions s JOIN matches m ON m.id=s.match_id
            WHERE s.id=$1 AND s.user_id=$2 AND (m.public_id=$3 OR m.id::text=$3)`,[req.params.subscriptionId,req.user.id,req.params.id]);res.json({active:result.rowCount===1});}catch(error){next(error);}
    });
    router.post('/:id/push/subscriptions',auth.authenticate,async(req,res,next)=>{
        if(req.user.role!=='fan')return res.status(403).json({detail:'Fan role required',code:'FAN_REQUIRED'});
        const subscription=validateSubscription(req.body);
        if(!subscription)return res.status(422).json({detail:'Invalid browser push subscription',code:'INVALID_SUBSCRIPTION'});
        if(!configuration())return res.status(503).json({detail:'Wicket notifications are not configured yet',code:'PUSH_UNAVAILABLE'});
        const client=await db.connect();
        try{
            await client.query('BEGIN');
            await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[req.user.id]);
            const match=(await client.query('SELECT id,last_seq,status FROM matches WHERE public_id=$1 OR id::text=$1 FOR UPDATE',[req.params.id])).rows[0];
            if(!match){await client.query('ROLLBACK');return res.status(404).json({detail:'Match not found',code:'MATCH_NOT_FOUND'});}
            if(['completed','cancelled'].includes(match.status)){await client.query('ROLLBACK');return res.status(409).json({detail:'This match has finished. Choose the current live match for new alerts.',code:'PUSH_MATCH_FINISHED'});}
            const hash=endpointHash(subscription.endpoint);
            const existing=(await client.query('SELECT id,user_id,match_id FROM push_subscriptions WHERE endpoint_hash=$1',[hash])).rows[0];
            if(existing){
                await client.query('ROLLBACK');
                if(existing.user_id!==req.user.id||existing.match_id!==match.id)return res.status(409).json({detail:'Disable this browser subscription before changing accounts or matches',code:'PUSH_ALREADY_REGISTERED'});
                return res.json({id:existing.id});
            }
            if(Number((await client.query('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id=$1',[req.user.id])).rows[0].n)>=10){await client.query('ROLLBACK');return res.status(429).json({detail:'Ten devices maximum. Disable an existing device first.',code:'PUSH_DEVICE_LIMIT'});}
            const id=randomUUID();
            await client.query('INSERT INTO push_subscriptions(id,user_id,match_id,endpoint_hash,subscription,after_seq) VALUES ($1,$2,$3,$4,$5,$6)',[id,req.user.id,match.id,hash,subscription,match.last_seq]);
            await client.query('COMMIT');res.status(201).json({id});
        }catch(error){await client.query('ROLLBACK').catch(()=>{});if(error.code==='23505')return res.status(409).json({detail:'Subscription already registered. Please retry.',code:'PUSH_ALREADY_REGISTERED'});next(error);}finally{client.release();}
    });
    router.delete('/:id/push/subscriptions/:subscriptionId',auth.authenticate,async(req,res,next)=>{
        if(!/^[a-f0-9-]{36}$/i.test(req.params.subscriptionId))return res.status(422).json({detail:'Invalid subscription identifier',code:'INVALID_SUBSCRIPTION'});
        try{await db.query(`DELETE FROM push_subscriptions s USING matches m WHERE s.match_id=m.id AND (m.public_id=$1 OR m.id::text=$1) AND s.id=$2 AND s.user_id=$3`,[req.params.id,req.params.subscriptionId,req.user.id]);res.status(204).end();}catch(error){next(error);}
    });return router;
}
