import test from 'node:test';
import assert from 'node:assert/strict';
import {createGemini} from '../src/services/gemini.mjs';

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

test('optional background pacing spaces provider attempts without delaying the caller event loop',async()=>{
    const times=[];
    const provider=createGemini({config:{apiKey:'unit-test-only',model:'unit-test-only'},minRequestIntervalMs:40,fetchImpl:async()=>{
        times.push(Date.now());return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"allowed":true,"category":"clean"}'}]}}]})};
    }});
    await Promise.all([provider.moderate('one'),provider.moderate('two'),provider.moderate('three')]);
    assert.equal(times.length,3);assert.ok(times[1]-times[0]>=30);assert.ok(times[2]-times[1]>=30);assert.equal(provider.stats().active,0);
});
