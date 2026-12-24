import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import pg from 'pg';
import pool from '../../src/config/db.mjs';
import {applyMigrations,inTransaction} from '../../src/services/migrations.mjs';
import {seedDemo} from '../../src/services/seedDemo.mjs';
import {createAuth} from '../../src/auth/auth.mjs';
import {createTokenService} from '../../src/auth/security.mjs';
import {createHttpApp,installErrorHandlers} from '../../src/http.mjs';
import {createAdminRouter} from '../../src/routes/adminRoutes.mjs';
import {createChatRouter} from '../../src/routes/chatRoutes.mjs';

test.after(()=>pool.end());
test('administrator operations are authorized, audited, protect demo and fence pending chat',async t=>{
    const schema=`admin_test_${randomBytes(12).toString('hex')}`;
    await pool.query(`CREATE SCHEMA ${schema}`);
    const db=new pg.Pool({host:process.env.DB_HOST,port:Number(process.env.DB_PORT)||5432,database:process.env.DB_NAME,user:process.env.DB_USER,password:process.env.DB_PASSWORD,options:`-c search_path=${schema}`});
    let server;
    t.after(async()=>{if(server)await new Promise(resolve=>server.close(resolve));await db.end();await pool.query(`DROP SCHEMA ${schema} CASCADE`);});
    await inTransaction(db,applyMigrations);const demo=await inTransaction(db,seedDemo);
    const tokens=createTokenService({secret:randomBytes(48).toString('hex')});
    const users={};
    for(const role of ['admin','fan']){
        const row=(await db.query('INSERT INTO users(username,name,email,password_hash,role) VALUES ($1,$1,$2,$3,$1) RETURNING id',[role,`${role}@example.test`,'unused-fixture-only'])).rows[0];
        users[role]={...row,token:await tokens.issue(row)};
    }
    const auth=createAuth({db,tokens}),app=createHttpApp();let moderationCalls=0,wait=false,entered,release;
    const started=new Promise(resolve=>{entered=resolve;}),gate=new Promise(resolve=>{release=resolve;});
    app.use('/api/admin',createAdminRouter(db,auth,{health:()=>({redisReady:true,connections:0})}));
    app.use('/api/matches',createChatRouter(db,auth,{limiter:async()=>({allowed:true}),moderator:{async moderate(){moderationCalls++;if(wait){entered();await gate;}return {allowed:true};}}}));
    installErrorHandlers(app);server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
    async function request(path,method='GET',data,role='admin'){
        const response=await fetch(`http://127.0.0.1:${server.address().port}/api/${path}`,{method,headers:{'Content-Type':'application/json',...(role?{Authorization:`Bearer ${users[role].token}`}:{})},...(data?{body:JSON.stringify(data)}:{})});
        return {status:response.status,body:await response.json()};
    }
    for(const [path,method,data] of [['admin/overview','GET'],['admin/records','GET'],['admin/chat','GET'],['admin/teams','POST',{name:'Denied',short_name:'NO'}],['admin/demo/delivery','POST',{}],[`admin/fans/${users.fan.id}/chat-restriction`,'PUT',{restricted:true,reason:'review'}]]){
        assert.equal((await request(path,method,data,null)).status,401);
        assert.equal((await request(path,method,data,'fan')).status,403);
    }
    assert.equal((await request('admin/overview')).status,200);
    const before=(await db.query('SELECT game_state,last_seq FROM matches WHERE id=$1',[demo.id])).rows[0];assert.ok(before);
    const demoRow=(await db.query("SELECT id,team1_id FROM matches WHERE public_id='demo'")).rows[0];
    assert.equal((await request(`admin/teams/${demoRow.team1_id}`,'PATCH',{name:'Forbidden change'})).status,409);
    assert.equal((await request('admin/players','POST',{name:'Forbidden player',team_id:demoRow.team1_id,role:'batter'})).status,409);
    assert.equal((await request(`admin/fixtures/${demoRow.id}`,'PATCH',{venue:'Forbidden venue'})).status,409);
    const team1=await request('admin/teams','POST',{name:'New squad one',short_name:'NX1'});assert.equal(team1.status,201);
    const team2=await request('admin/teams','POST',{name:'New squad two',short_name:'NX2'});assert.equal(team2.status,201);
    assert.equal((await request(`admin/teams/${team1.body.team.id}`,'PATCH',{name:'Renamed squad'})).status,200);
    assert.equal((await request('admin/players','POST',{name:'New batter',team_id:team1.body.team.id,role:'batter'})).status,201);
    const fixture=await request('admin/fixtures','POST',{team1_id:team1.body.team.id,team2_id:team2.body.team.id,venue:'Practice ground'});assert.equal(fixture.status,201);
    assert.equal((await request(`admin/fixtures/${fixture.body.match.id}`,'PATCH',{venue:'Updated ground'})).status,200);
    assert.equal((await request('admin/teams','POST',{name:'Duplicate',short_name:'NX1'})).status,409);
    assert.equal((await request('admin/fixtures','POST',{team1_id:team1.body.team.id,team2_id:team1.body.team.id,venue:'Invalid'})).status,422);
    assert.equal((await request('admin/players','POST',{name:'Invalid',team_id:'1e1',role:'batter'})).status,422);
    assert.equal((await request('admin/demo/delivery','POST',{})).status,202);
    const restrict=`admin/fans/${users.fan.id}/chat-restriction`;
    assert.equal((await request(restrict,'PUT',{restricted:true,reason:'Reviewed abuse'})).status,200);
    assert.equal((await request('matches/demo/chat','POST',{text:'not posted'},'fan')).status,403);assert.equal(moderationCalls,0);
    assert.equal((await request(restrict,'PUT',{restricted:false,reason:'Reviewed appeal'})).status,200);
    assert.equal((await request('matches/demo/chat','POST',{text:'Approved fixture message'},'fan')).status,201);
    wait=true;
    const pending=request('matches/demo/chat','POST',{text:'Race with restriction'},'fan');await started;
    await request(restrict,'PUT',{restricted:true,reason:'Restriction during moderation'});release();assert.equal((await pending).status,403);
    assert.equal((await db.query('SELECT COUNT(*)::int AS n FROM chat_messages')).rows[0].n,1);
    const records=await request('admin/records');assert.equal(records.status,200);
    assert.ok(records.body.actions.some(action=>action.action==='create_fixture'));
    assert.ok(records.body.actions.some(action=>action.action==='restrict_chat'));
    assert.ok(records.body.actions.some(action=>action.action==='request_demo_delivery'));
    assert.ok(!JSON.stringify(records.body).includes('password_hash'));assert.ok(!JSON.stringify(records.body).includes('admin@example.test'));
    const after=(await db.query('SELECT game_state,last_seq FROM matches WHERE id=$1',[demo.id])).rows[0];assert.deepEqual(after,before);
});
