import {Router} from 'express';
import {inningsSummaryFacts} from '../services/summaryFacts.mjs';
import {scorecardSummary} from '../domain/summaryText.mjs';

export function createSummaryRouter(db){
    const router=Router(),cache=new Map();
    async function factual(row){
        const now=Date.now(),key=JSON.stringify([row.inningsId,row.total_runs,row.wickets,row.legal_balls]);
        let entry=cache.get(key);
        if(!entry||entry.expires<=now){
            if(cache.size>=100)cache.delete(cache.keys().next().value);
            entry={expires:now+10000,promise:inningsSummaryFacts(db,row.inningsId).then(scorecardSummary)};cache.set(key,entry);
            entry.promise.catch(()=>{if(cache.get(key)===entry)cache.delete(key);});
        }
        return entry.promise;
    }
    router.get('/:id/summaries',async(req,res,next)=>{
        const before=req.query.before,previous=req.query.includePrevious;
        if(before!==undefined&&(typeof before!=='string'||!/^\d+$/.test(before)||Number(before)<1||Number(before)>2147483647)||previous!==undefined&&previous!=='1')return res.status(422).json({detail:'Invalid summary cursor',code:'INVALID_CURSOR'});
        try{
            const match=(await db.query(`SELECT m.id,m.public_id,m.status,m.game_state->>'displayInnings' AS "displayInnings",t1.name AS team1,t2.name AS team2
                FROM matches m JOIN teams t1 ON t1.id=m.team1_id JOIN teams t2 ON t2.id=m.team2_id
                WHERE m.public_id=$1 OR m.id::text=$1`,[req.params.id])).rows[0];
            if(!match)return res.status(404).json({detail:'Match not found',code:'MATCH_NOT_FOUND'});
            const read=async id=>(await db.query(`SELECT i.id AS "inningsId",i.innings_number AS innings,i.display_innings AS "displayInnings",i.cycle_no AS cycle,
                t.name AS "battingTeam",i.total_runs,i.wickets,i.legal_balls,s.highlights,s.created_at AS "createdAt",i.ended_at AS "endedAt"
                FROM innings i JOIN teams t ON t.id=i.batting_team_id LEFT JOIN innings_summaries s ON s.innings_id=i.id
                WHERE i.match_id=$1 AND i.status='completed' AND ($2::int IS NULL OR i.innings_number<$2)
                  AND EXISTS(SELECT 1 FROM balls WHERE innings_id=i.id)
                ORDER BY i.innings_number DESC LIMIT 11`,[id,before??null])).rows;
            let target=match,rows=await read(match.id);
            if(!rows.length&&previous==='1'&&before===undefined&&match.status==='live'&&match.public_id!=='demo'){
                const last=(await db.query(`SELECT m.id,m.public_id,m.status,t1.name AS team1,t2.name AS team2
                    FROM matches m JOIN teams t1 ON t1.id=m.team1_id JOIN teams t2 ON t2.id=m.team2_id
                    WHERE m.id!=$1 AND m.status='completed' AND NOT m.is_test AND m.public_id IS DISTINCT FROM 'demo'
                      AND EXISTS(SELECT 1 FROM innings i JOIN balls b ON b.innings_id=i.id WHERE i.match_id=m.id AND i.status='completed')
                    ORDER BY (SELECT MAX(ended_at) FROM innings WHERE match_id=m.id) DESC NULLS LAST,m.id DESC LIMIT 1`,[match.id])).rows[0];
                if(last){target=last;rows=await read(last.id);}
            }
            const summaries=await Promise.all(rows.slice(0,10).map(async row=>({inningsId:row.inningsId,innings:row.innings,
                displayInnings:row.displayInnings,cycle:row.cycle,battingTeam:row.battingTeam,matchId:target.public_id||String(target.id),
                highlights:row.highlights||await factual(row),source:row.highlights?'ai':'scorecard',createdAt:row.createdAt||row.endedAt})));
            const pending=(await db.query("SELECT COUNT(*)::int AS n FROM ai_jobs j JOIN balls b ON b.id=j.ball_id WHERE b.match_id=$1 AND j.job_type='innings_summary' AND j.status!='done'",[target.id])).rows[0].n;
            const describe=row=>({matchId:row.public_id||String(row.id),team1:row.team1,team2:row.team2,status:row.status,displayInnings:Number(row.displayInnings)||1});
            res.set('Cache-Control','no-store').json({summaries,pending,nextBefore:rows.length>10?rows[9].innings:null,
                context:{...describe(target),previousMatch:target.id!==match.id},requestedMatch:describe(match)});
        }catch(error){next(error);}
    });return router;
}
