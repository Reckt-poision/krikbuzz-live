import test from 'node:test';
import assert from 'node:assert/strict';
import {createGemini} from '../src/services/gemini.mjs';

test('background quota cannot consume the configured interactive model allowance',async()=>{
    const urls=[],config={apiKey:'unit-test-only',model:'background-model',interactiveModel:'interactive-model'};
    const fetchImpl=async url=>{
        urls.push(url);
        if(url.includes('background-model'))return {ok:false,status:429,headers:new Headers({'retry-after':'60'})};
        return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":true,"category":"clean"}'}]}}]})};
    };
    const background=createGemini({config,fetchImpl,maxAttempts:1}),interactive=createGemini({config,fetchImpl,purpose:'interactive'});
    await assert.rejects(background.moderate('A comment'),/AI_HTTP_429/);
    assert.ok(background.cooldownRemainingMs()>0);
    assert.equal((await interactive.moderate('A comment')).allowed,true);
    assert.ok(urls[0].includes('background-model'));assert.ok(urls[1].includes('interactive-model'));
    assert.equal(interactive.cooldownRemainingMs(),0);
});

test('file-backed configuration changes stop queued retries and new calls read the replacement',async()=>{
    let values={apiKey:'unit-test-old',model:'unit-test-model'},calls=0;
    const provider=createGemini({readConfig:()=>values,random:()=>0,delay:async()=>{values={apiKey:'',model:'unit-test-model'};},fetchImpl:async()=>{
        calls++;
        if(calls===1)return {ok:false,status:503,headers:new Headers(),body:{async cancel(){}}};
        return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":true,"category":"clean"}'}]}}]})};
    }});
    await assert.rejects(provider.moderate('Fixture chat'),/AI_UNAVAILABLE/);assert.equal(calls,1);assert.equal(provider.stats().active,0);
    await assert.rejects(provider.moderate('Fixture chat'),/AI_UNAVAILABLE/);assert.equal(calls,1);
    values={apiKey:'unit-test-replacement',model:'unit-test-model'};
    assert.deepEqual(await provider.moderate('Fixture chat'),{allowed:true,category:'clean'});assert.equal(calls,2);
});

test('optional background pacing spaces provider attempts without delaying the caller event loop',async t=>{
    t.mock.timers.enable({apis:['Date','setTimeout'],now:1000});
    const times=[];
    const provider=createGemini({config:{apiKey:'unit-test-only',model:'unit-test-only'},minRequestIntervalMs:40,delay:ms=>new Promise(resolve=>setTimeout(resolve,ms)),fetchImpl:async()=>{
        times.push(Date.now());return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":true,"category":"clean"}'}]}}]})};
    }});
    const jobs=[provider.moderate('one'),provider.moderate('two'),provider.moderate('three')];
    await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(times,[1000]);
    t.mock.timers.tick(40);await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(times,[1000,1040]);
    t.mock.timers.tick(40);await Promise.all(jobs);
    assert.deepEqual(times,[1000,1040,1080]);assert.equal(provider.stats().active,0);
});
