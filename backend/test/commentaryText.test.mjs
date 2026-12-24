import test from 'node:test';
import assert from 'node:assert/strict';
import {renderCommentary,commentaryContext} from '../src/domain/commentaryText.mjs';
import {fakeCommentary} from './fixtures/commentary.mjs';

test('model-authored prose renders only source-bound names/numbers and rejects unsupported claims',()=>{
    const base={striker:'Arin Vale',batterRuns:4,runs:4,extras:0,extraType:null,wicket:false,score:{runs:18,wickets:1,overs:'2.3'}};
    for(const ball of [base,{...base,batterRuns:0,runs:0},{...base,wicket:true,wicketType:'caught'},{...base,extraType:'no-ball',extras:1,runs:5}]){
        const ctx=commentaryContext(ball),output=fakeCommentary(ctx.kind);
        const rendered=renderCommentary(output,ball);assert.ok(rendered.text.includes('Arin Vale'));assert.ok(rendered.text.includes('18/1'));assert.ok(!rendered.text.includes('{'));assert.equal(rendered.template,output.template);
    }
    const valid=fakeCommentary('runs').template;
    assert.equal(renderCommentary({template:'Arin Vale scores 4 runs; the score is 18/1 after 2.3 overs.'},base).text,'Arin Vale scores 4 runs; the score is 18/1 after 2.3 overs.');
    const extra={...base,extraType:'no-ball',extras:1,runs:5};
    assert.ok(renderCommentary({template:'it is a no-ball to {batter} after 2.3 overs which gives 5 runs while the score stands at {score}'},extra).text.includes('5 runs'));
    assert.throws(()=>renderCommentary({template:'{batter} scores 5 runs; the score is {score}.'},extra),/AI_UNGROUNDED/);
    assert.throws(()=>renderCommentary({template:'{batter} scores -4 runs; the score is {score}.'},base),/AI_UNGROUNDED/);
    for(const template of [valid.replace('{batterRuns}','999'),valid.replace('{batter}','Invented Player'),valid+' This is a record.',valid.replace('{score}','{target}'),valid+' {score}',valid.replace('scores','does not score'),valid.replace('scores','bowls'),valid.replace('after {overs} overs','after {score} overs')])assert.throws(()=>renderCommentary({template},base),/AI_UNGROUNDED/);
    assert.throws(()=>renderCommentary(fakeCommentary('runs'),{...base,batterRuns:0,runs:0}),/AI_UNGROUNDED/);
    assert.throws(()=>renderCommentary(fakeCommentary('wicket'),base),/AI_UNGROUNDED/);
    assert.throws(()=>renderCommentary({template:valid+'\n'},base),/AI_UNGROUNDED/);
});
