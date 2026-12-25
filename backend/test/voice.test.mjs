import test from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {createHttpApp,installErrorHandlers} from '../src/http.mjs';
import {createVoiceRouter} from '../src/routes/voiceRoutes.mjs';
import {createGemini} from '../src/services/gemini.mjs';
function wav(){const b=Buffer.alloc(32044);b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(16000,24);b.writeUInt32LE(32000,28);b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(b.length-44,40);return b;}
test('voice recordings validate format/size, enforce limits and return safe provider errors',async()=>{
    let calls=0,mode='ok',allowed=true;
    const app=createHttpApp();app.use('/api/voice',createVoiceRouter({limiter:async()=>({allowed,retryMs:10000}),provider:{async transcribe(bytes){calls++;assert.deepEqual(bytes,wav());if(mode==='quota')throw new Error('AI_HTTP_429');return mode==='empty'?'':'What is the score?';}}}));installErrorHandlers(app);
    const send=b=>request(app).post('/api/voice/transcribe').set('Content-Type','audio/wav').send(b);
    assert.equal((await send(wav()).expect(200)).body.transcript,'What is the score?');
    await send(Buffer.from('not-a-recording')).expect(422);await send(Buffer.alloc(2097153)).expect(413);assert.equal(calls,1);
    allowed=false;await send(wav()).expect(429);assert.equal(calls,1);
    allowed=true;mode='empty';await send(wav()).expect(422);
    mode='quota';assert.equal((await send(wav()).expect(503)).body.code,'VOICE_QUOTA');
});
test('Gemini transcription sends inline WAV and validates its structured transcript',async()=>{
    let body;
    const provider=createGemini({config:{apiKey:'test-only',model:'test-only'},fetchImpl:async(_url,options)=>{body=JSON.parse(options.body);return {ok:true,json:async()=>({candidates:[{content:{parts:[{text:'{"transcript":"Who is the top scorer?"}'}]}}]})};}});
    assert.equal(await provider.transcribe(wav()),'Who is the top scorer?');
    assert.deepEqual(body.contents[0].parts[1],{inlineData:{mimeType:'audio/wav',data:wav().toString('base64')}});
});
