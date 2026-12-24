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
