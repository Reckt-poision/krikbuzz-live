import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import pool from '../../src/config/db.mjs';
import {applyMigrations,inTransaction} from '../../src/services/migrations.mjs';
import {seedDemo} from '../../src/services/seedDemo.mjs';
import {matchFacts} from '../../src/services/matchFacts.mjs';
import {refusal} from '../../src/domain/grounding.mjs';

test.after(()=>pool.end());
test('stored innings facts distinguish legal overs, extras, tied boundaries and post-wicket partnership',async t=>{
    const schema=`facts_test_${randomBytes(12).toString('hex')}`;await pool.query(`CREATE SCHEMA ${schema}`);
    const db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`});
    t.after(async()=>{await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);});
    await inTransaction(db,applyMigrations);const demo=await inTransaction(db,seedDemo);
    const match=(await db.query('SELECT * FROM matches WHERE id=$1',[demo.id])).rows[0];
    assert.equal((await matchFacts(db,'demo','partnership')).choices[0],refusal);
    const batters=(await db.query('SELECT id FROM players WHERE team_id=$1 ORDER BY id LIMIT 3',[match.team2_id])).rows;
    const bowler=(await db.query('SELECT id FROM players WHERE team_id=$1 ORDER BY id LIMIT 1',[match.team1_id])).rows[0];
    await db.query("UPDATE innings SET total_runs=39,legal_balls=30,status='completed' WHERE match_id=$1",[match.id]);
    const innings=(await db.query("INSERT INTO innings(match_id,innings_number,batting_team_id,bowling_team_id,target,total_runs,wickets,legal_balls,status) VALUES ($1,2,$2,$3,40,15,1,6,'in_progress') RETURNING id",[match.id,match.team2_id,match.team1_id])).rows[0];
    for(let i=0;i<3;i++)await db.query('UPDATE players SET name=$1 WHERE id=$2',[['Facts A','Facts B','Facts C'][i],batters[i].id]);
    await db.query("UPDATE players SET name='Facts Bowler' WHERE id=$1",[bowler.id]);
    const attempts=[{b:0,r:4},{b:0,r:1},{b:1,r:0,extras:2,wide:true},{b:1,r:0,wicket:true},{b:2,r:6},{b:2,r:0},{b:2,r:2}];
    let legal=0;
    for(const [index,attempt] of attempts.entries()){
        const delivery=(await db.query('INSERT INTO deliveries(innings_id,over_number,ball_number,batter_id,bowler_id,runs_scored,extras,extra_type,is_wicket) VALUES ($1,1,$2,$3,$4,$5,$6,$7,$8) RETURNING id',[innings.id,legal+1,batters[attempt.b].id,bowler.id,attempt.r,attempt.extras||0,attempt.wide?'wide':null,!!attempt.wicket])).rows[0];
        if(!attempt.wide)legal++;
        const payload={over:1,runs:attempt.r+(attempt.extras||0),wicket:!!attempt.wicket,isLegal:!attempt.wide,overComplete:index===6,outcome:attempt.wide?'WD':attempt.wicket?'W':String(attempt.r)};
        await db.query('INSERT INTO balls(match_id,innings_id,delivery_id,seq,payload,occurred_at) VALUES ($1,$2,$3,$4,$5,clock_timestamp())',[match.id,innings.id,delivery.id,index+1,payload]);
    }
    await db.query('UPDATE matches SET current_innings=$1,last_seq=7 WHERE id=$2',[innings.id,match.id]);
    await db.query('INSERT INTO innings_batting_state(innings_id,striker_id,non_striker_id) VALUES ($1,$2,$3)',[innings.id,batters[0].id,batters[2].id]);
    await db.query('INSERT INTO scorecards(innings_id,player_id,runs_scored,balls_faced,fours,sixes) VALUES ($1,$2,5,2,1,0),($1,$3,8,3,0,1)',[innings.id,batters[0].id,batters[2].id]);
    await db.query('INSERT INTO scorecards(innings_id,player_id,wickets_taken,runs_conceded) VALUES ($1,$2,1,15)',[innings.id,bowler.id]);
    const expected={
        score:'Current innings 2: 15/1 after 1.0 overs.',
        target:'Current innings 2: target 40; 25 runs required from 24 legal balls.',
        balls_remaining:'Current innings 2: 24 legal balls remain available in the innings.',
        legal_balls:'Current innings 2: 6 legal deliveries bowled.',
        most_sixes:'Current innings 2: Facts C has the most sixes with 1 six.',
        boundaries:'Current innings 2: 1 four and 1 six. Most boundaries: Facts A (1), Facts C (1).',
        bowling_leader:'Current innings 2: most credited bowler wickets, Facts Bowler with 1.',
        partnership:'Current innings 2: current partnership, Facts A and Facts C, 8 runs from 3 legal balls since the last wicket.',
        last_over:'Current innings 2: last completed over 1, 15 runs and 1 wicket from 6 legal balls. Deliveries: 4, 1, WD, W, 6, 0, 2.'
    };
    for(const [intent,text] of Object.entries(expected)){const facts=await matchFacts(db,'demo',intent);assert.equal(facts.seq,7);assert.deepEqual(facts.choices,[text]);}
    await db.query("UPDATE innings SET status='completed' WHERE id=$1",[innings.id]);
    assert.equal((await matchFacts(db,'demo','partnership')).choices[0],refusal);
    assert.equal((await matchFacts(db,'demo','balls_remaining')).choices[0],'Current innings 2: 0 legal balls remain available in the innings.');
    assert.equal((await matchFacts(db,'demo','untrusted_sql')).choices[0],refusal);
    assert.equal(await matchFacts(db,'not-a-match','score'),null);
});
