import test from 'node:test';
import assert from 'node:assert/strict';
import {commentaryChoices,validateChoice} from '../src/domain/grounding.mjs';
test('AI commentary accepts only supplied factual lines and rejects invented names/numbers',()=>{
    const ball={striker:'Arin Vale',batterRuns:4,runs:4,extras:0,extraType:null,wicket:false,score:{runs:18,wickets:1,overs:'2.3'}};
    const choices=commentaryChoices(ball);
    assert.ok(choices.every(line=>line.includes('18/1')&&line.includes('Arin Vale')));
    assert.equal(validateChoice({text:choices[0]},choices),choices[0]);
    assert.throws(()=>validateChoice({text:'Unknown Player scores 999 runs.'},choices));
    assert.throws(()=>validateChoice({text:choices[0]+' This is a world record.'},choices));
    assert.ok(commentaryChoices({...ball,wicket:true,wicketType:'caught'})[0].includes('dismissed (caught)'));
    assert.ok(commentaryChoices({...ball,extraType:'wide',extras:1,runs:1})[0].includes('1 wide extras'));
});
