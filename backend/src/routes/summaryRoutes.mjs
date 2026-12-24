import {Router} from 'express';

export function createSummaryRouter(db){
    const router=Router();
    router.get('/:id/summaries',async(req,res,next)=>{
        const before=req.query.before;
        if(before!==undefined&&(typeof before!=='string'||!/^\d+$/.test(before)||Number(before)<1||Number(before)>2147483647))return res.status(422).json({detail:'Invalid summary cursor',code:'INVALID_CURSOR'});
        try{
            const match=(await db.query('SELECT id FROM matches WHERE public_id=$1 OR id::text=$1',[req.params.id])).rows[0];
            if(!match)return res.status(404).json({detail:'Match not found',code:'MATCH_NOT_FOUND'});
            const rows=(await db.query(`SELECT i.id AS "inningsId",i.innings_number AS innings,i.display_innings AS "displayInnings",i.cycle_no AS cycle,s.highlights,s.created_at AS "createdAt"
                FROM innings_summaries s JOIN innings i ON i.id=s.innings_id WHERE i.match_id=$1 AND ($2::int IS NULL OR i.innings_number<$2)
                ORDER BY i.innings_number DESC LIMIT 11`,[match.id,before??null])).rows;
            const pending=(await db.query("SELECT COUNT(*)::int AS n FROM ai_jobs j JOIN balls b ON b.id=j.ball_id WHERE b.match_id=$1 AND j.job_type='innings_summary' AND j.status!='done'",[match.id])).rows[0].n;
            res.set('Cache-Control','no-store').json({summaries:rows.slice(0,10),pending,nextBefore:rows.length>10?rows[9].innings:null});
        }catch(error){next(error);}
    });return router;
}
