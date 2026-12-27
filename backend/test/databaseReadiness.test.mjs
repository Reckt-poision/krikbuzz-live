import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {createHttpApp,installErrorHandlers} from '../src/http.mjs';
import {createDatabaseReadiness} from '../src/services/databaseReadiness.mjs';

test('database quota failure preserves liveness, blocks data routes and retries with bounded backoff',async()=>{
    let clock=1000,calls=0,down=true;const failures=[];
    const gate=createDatabaseReadiness({enabled:true,now:()=>clock,retryMs:100,quotaRetryMs:500,probeMs:200,
        initialize:async()=>{calls++;if(down)throw Object.assign(new Error('private connection value'),{code:'53000'});},probe:async()=>{calls++;},onFailure:code=>failures.push(code)});
    const app=createHttpApp();app.get('/api/readiness',gate.readiness);app.use('/api',gate.middleware);app.get('/api/matches',(req,res)=>res.json([]));app.get('/',(req,res)=>res.send('<main>Public shell</main>'));installErrorHandlers(app);
    await gate.check();assert.equal(gate.available(),false);assert.equal(calls,1);
    const failed=await request(app).get('/api/matches').expect(503);assert.equal(failed.body.code,'DATABASE_UNAVAILABLE');assert.ok(Number(failed.headers['retry-after'])>0);assert.ok(!JSON.stringify(failed.body).includes('private'));
    assert.deepEqual((await request(app).get('/api/health').expect(200)).body,{status:'ok'});await request(app).get('/').expect(200);
    await request(app).get('/api/readiness').expect(503);assert.equal(calls,1);assert.deepEqual(failures,['DATABASE_QUOTA_EXCEEDED']);
    clock+=500;down=false;await gate.check();assert.equal(calls,2);await request(app).get('/api/matches').expect(200);await request(app).get('/api/readiness').expect(200);
    clock+=200;await gate.check();assert.equal(calls,3);gate.close();clock+=1000;await gate.check();assert.equal(calls,3);
});

test('slow initialization coalesces checks and disabled readiness never changes native API behavior',async()=>{
    let finish,calls=0;const gate=createDatabaseReadiness({enabled:true,initialize:()=>{calls++;return new Promise(resolve=>{finish=resolve;});},probe:async()=>{}});
    const first=gate.check(),second=gate.check();await Promise.resolve();assert.equal(first,second);assert.equal(calls,1);assert.equal(gate.available(),false);finish();await first;assert.equal(gate.available(),true);gate.close();
    const native=createDatabaseReadiness();native.fail(Object.assign(new Error('unavailable'),{code:'53000'}));await native.check();assert.equal(native.available(),true);
});
