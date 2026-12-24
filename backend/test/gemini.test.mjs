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
