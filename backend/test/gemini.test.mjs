import test from 'node:test';
import assert from 'node:assert/strict';
import { createGemini } from '../src/services/gemini.mjs';

test('moderation validates structured decisions, blocks safety responses and rejects malformed output',async()=>{
    const fake = payload=>createGemini({config:{apiKey:'unit-test-only',model:'unit-test-only'},fetchImpl:async()=>({ok:true,json:async()=>payload})});
    const decision=value=>({candidates:[{content:{parts:[{text:JSON.stringify(value)}]}}]});
    assert.deepEqual(await fake(decision({allowed:true,category:'clean'})).moderate('Great shot'),{allowed:true,category:'clean'});
    assert.equal((await fake({promptFeedback:{blockReason:'SAFETY'}}).moderate('test')).allowed,false);
    await assert.rejects(fake(decision({allowed:true,category:'abuse'})).moderate('test'));
    await assert.rejects(fake(decision({allowed:'yes',category:'clean'})).moderate('test'));
});

test('transient provider failures retry within a fixed attempt budget; auth/output failures do not',async()=>{
    const config={apiKey:'unit-test-only',model:'unit-test-only'};
    const success={ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":true,"category":"clean"}'}]}}]})};
    let calls=0;
    const provider=createGemini({config,delay:async()=>{},random:()=>0,fetchImpl:async()=>++calls===1?{ok:false,status:503}:success});
    assert.equal((await provider.moderate('Great shot')).allowed,true);
    assert.equal(calls,2); assert.equal(provider.stats().retries,1);
    calls=0;
    const down=createGemini({config,delay:async()=>{},fetchImpl:async()=>{calls++;return {ok:false,status:503};}});
    await assert.rejects(down.moderate('test'),/AI_HTTP_503/); assert.equal(calls,3);
    calls=0;
    const invalid=createGemini({config,fetchImpl:async()=>{calls++;return {ok:false,status:401};}});
    await assert.rejects(invalid.moderate('test'),/AI_HTTP_401/); assert.equal(calls,1);
});

test('moderation concurrency is bounded and queued requests resume without leaking slots',async()=>{
    const pending=[];
    const provider=createGemini({config:{apiKey:'unit-test-only',model:'unit-test-only'},fetchImpl:()=>new Promise(resolve=>pending.push(resolve))});
    const jobs=Array.from({length:6},(_,i)=>provider.moderate(`Great shot ${i}`));
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(pending.length,3); assert.equal(provider.stats().active,3); assert.equal(provider.stats().queued,3);
    const success=()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":true,"category":"clean"}'}]}}]})});
    for(const resolve of pending.splice(0))resolve(success());
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(pending.length,3);
    for(const resolve of pending.splice(0))resolve(success());
    assert.ok((await Promise.all(jobs)).every(result=>result.allowed));
    assert.equal(provider.stats().active,0);assert.equal(provider.stats().queued,0);
});

test('Retry-After longer than the request budget is propagated without an early retry',async()=>{
    let calls=0;
    const provider=createGemini({config:{apiKey:'unit-test-only',model:'unit-test-only'},delay:async()=>{assert.fail('Must not retry before Retry-After');},
        fetchImpl:async()=>{calls++;return {ok:false,status:429,headers:{get:()=> '60'}};}});
    await assert.rejects(provider.moderate('test'),error=>error.message==='AI_HTTP_429'&&error.retryAfterMs===60000);
    assert.equal(calls,1);
});

test('quota cooldown prevents further network requests and expires before recovery',async t=>{
    t.mock.timers.enable({apis:['Date'],now:1000});
    let calls=0;
    const provider=createGemini({config:{apiKey:'unit-test-only',model:'unit-test-only'},maxAttempts:1,fetchImpl:async()=>{
        calls++;
        return calls===1?{ok:false,status:429,headers:new Headers({'retry-after':'90'})}:
            {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":true,"category":"clean"}'}]}}]})};
    }});
    assert.equal(provider.cooldownRemainingMs(),0);
    await assert.rejects(provider.moderate('test'),/AI_HTTP_429/);
    assert.equal(provider.cooldownRemainingMs(),90000);
    t.mock.timers.tick(89999);
    await assert.rejects(provider.moderate('test'),/AI_HTTP_429/);
    assert.equal(calls,1);
    t.mock.timers.tick(1);
    assert.equal(provider.cooldownRemainingMs(),0);
    assert.equal((await provider.moderate('test')).allowed,true);
    assert.equal(calls,2);
});

test('exact-text moderation coalesces requests, caches validated copies and expires',async t=>{
    t.mock.timers.enable({apis:['Date'],now:1000});let calls=0,finish;
    const provider=createGemini({config:{apiKey:'fixture',model:'fixture'},fetchImpl:()=>{calls++;return new Promise(resolve=>{finish=resolve;});}});
    const a=provider.moderate('hi'),b=provider.moderate('hi');await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,1);
    const response=()=>({ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":true,"category":"clean"}'}]}}]})});
    finish(response());const decisions=await Promise.all([a,b]);decisions[0].allowed=false;
    assert.equal((await provider.moderate('hi')).allowed,true);assert.equal(calls,1);
    t.mock.timers.tick(60000);const fresh=provider.moderate('hi');await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,2);finish(response());await fresh;
});

test('failed moderation is never cached and credential changes invalidate decisions and cooldown',async()=>{
    let values={apiKey:'fixture-a',model:'fixture'},calls=0,status=503;
    const provider=createGemini({readConfig:()=>values,maxAttempts:1,fetchImpl:async()=>{calls++;return status===200?{ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":false,"category":"abuse"}'}]}}]})}:{ok:false,status};}});
    await assert.rejects(provider.moderate('text'),/AI_HTTP_503/);status=200;
    assert.equal((await provider.moderate('text')).allowed,false);await provider.moderate('text');assert.equal(calls,2);
    values={...values,apiKey:'fixture-b'};status=429;await assert.rejects(provider.moderate('text'),/AI_HTTP_429/);assert.ok(provider.cooldownRemainingMs()>0);
    values={...values,apiKey:'fixture-c'};status=200;assert.equal(provider.cooldownRemainingMs(),0);assert.equal((await provider.moderate('text')).allowed,false);assert.equal(calls,4);
});
