import { Router } from "express";
import { emitMatchEvent } from "../services/predictions.mjs";
import {aiAvailability} from '../services/aiAvailability.mjs';

export function createChatRouter(db, auth, { limiter, moderator,onFailure=()=>{} }) {
    const router=Router(); let active=0;
    const find=id=>db.query("SELECT id,public_id FROM matches WHERE public_id=$1 OR id::text=$1",[id]);
    const missing=res=>res.status(404).json({detail:"Match not found",code:"MATCH_NOT_FOUND"});
    router.get('/:id/chat',async(req,res,next)=>{
        try {
            const match=(await find(req.params.id)).rows[0]; if(!match) return missing(res);
            const messages=(await db.query(`SELECT c.id,c.user_id,u.name,c.text,c.created_at FROM chat_messages c
                JOIN users u ON u.id=c.user_id WHERE c.match_id=$1 ORDER BY c.id DESC LIMIT 50`,[match.id])).rows.reverse();
            res.set('Cache-Control','no-store').json({messages});
        } catch(error){next(error);}
    });
    router.post('/:id/chat',auth.authenticate,async(req,res,next)=>{
        const text=req.body?.text;
        if(typeof text!=='string'||text.trim().length<1||text.trim().length>500||Object.keys(req.body).some(k=>k!=='text')) return res.status(422).json({detail:'Provide 1–500 characters',code:'INVALID_CHAT'});
        let match;
        try {match=(await find(req.params.id)).rows[0];}catch(error){return next(error);}
        if(!match)return missing(res);
        try{if((await db.query('SELECT user_id FROM chat_restrictions WHERE user_id=$1',[req.user.id])).rowCount)return res.status(403).json({detail:'Chat access restricted by an administrator',code:'CHAT_RESTRICTED'});}catch(error){return next(error);}
        try {
            const slot=await limiter(req.user.id);
            if(!slot.allowed)return res.status(429).set('Retry-After',String(Math.ceil(slot.retryMs/1000))).json({detail:'Five messages per ten seconds. Please wait.',code:'CHAT_RATE_LIMITED'});
        }catch{return res.status(503).json({detail:'Chat is temporarily unavailable',code:'CHAT_UNAVAILABLE'});}
        if(active>=8)return res.status(503).json({detail:'Chat moderation is busy',code:'MODERATION_UNAVAILABLE'});
        active++;
        let decision;
        try {decision=await moderator.moderate(text.trim());}
        catch(error){onFailure(/^AI_[A-Z0-9_]+$/.test(error.message)?error.message:'MODERATION_UNAVAILABLE');const failure=aiAvailability(error,{cooldownMs:moderator.cooldownRemainingMs?.()||0});if(failure.retrySeconds)res.set('Retry-After',String(failure.retrySeconds));return res.status(503).json({detail:failure.detail,code:'MODERATION_UNAVAILABLE'});}
        finally{active--;}
        if(!decision||typeof decision.allowed!=='boolean')return res.status(503).json({detail:'Moderation unavailable. Please retry.',code:'MODERATION_UNAVAILABLE'});
        if(!decision.allowed)return res.status(422).json({detail:'Message blocked by moderation',code:'CHAT_BLOCKED'});
        const client=await db.connect();
        try {
            await client.query('BEGIN');
            // Serialize approval with administrative restrictions, including a
            // restriction applied while an external moderation call was pending.
            await client.query('SELECT id FROM users WHERE id=$1 FOR SHARE',[req.user.id]);
            if((await client.query('SELECT user_id FROM chat_restrictions WHERE user_id=$1',[req.user.id])).rowCount){await client.query('ROLLBACK');return res.status(403).json({detail:'Chat access restricted by an administrator',code:'CHAT_RESTRICTED'});}
            const current=(await client.query('SELECT id,last_seq FROM matches WHERE id=$1 FOR UPDATE',[match.id])).rows[0];
            if(!current){await client.query('ROLLBACK');return missing(res);}
            const message=(await client.query('INSERT INTO chat_messages(match_id,user_id,text) VALUES ($1,$2,$3) RETURNING id,user_id,text,created_at',[match.id,req.user.id,text.trim()])).rows[0];
            message.name=req.user.name;
            await emitMatchEvent(client,match.id,Number(current.last_seq),{type:'chat',matchId:match.public_id||String(match.id),message});
            await client.query('COMMIT');res.status(201).json({message});
        }catch(error){await client.query('ROLLBACK').catch(()=>{});next(error);}finally{client.release();}
    });
    return router;
}
