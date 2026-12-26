import test from 'node:test';
import assert from 'node:assert/strict';
import {summaryContext,renderSummary,scorecardSummary} from '../src/domain/summaryText.mjs';
import {fakeSummary} from './fixtures/summary.mjs';

test('immediate scorecard recaps preserve totals, joint leads and partial-over qualifiers',()=>{
    const facts=[{id:'score',slots:{score:'30/2',overs:'3.4'}},
        {id:'batting',joint:true,slots:{player:'Fixture Batter',runs:'12',balls:'8'}},
        {id:'bowling',joint:false,slots:{player:'Fixture Bowler',wickets:'2',conceded:'15'}},
        {id:'over',joint:true,partial:true,slots:{over:'4',runs:'10',balls:'4'}},{id:'extras',slots:{extras:'3'}}];
    const recap=scorecardSummary({facts});assert.equal(recap.length,3);
    assert.ok(recap[0].includes('30/2 after 3.4 overs'));assert.ok(recap[1].includes('Joint leading batter Fixture Batter scored 12 runs from 8 balls'));
    assert.ok(recap[2].includes('Fixture Bowler took 2 wickets for 15 runs'));
    const partial=scorecardSummary({facts:facts.filter(f=>f.id!=='bowling')});assert.ok(partial[2].includes('Joint Partial highest scoring over 4 produced 10 runs from 4 legal balls'));
});

test('innings summaries require three distinct grounded topics with truthful tie/partial qualifiers',()=>{
    const snapshot={innings:1,cycle:1,displayInnings:1,facts:[
        {id:'score',slots:{score:'30/2',overs:'3.4'}},
        {id:'batting',joint:true,slots:{player:'Fixture Player',runs:'12',balls:'8'}},
        {id:'over',joint:false,partial:true,slots:{over:'4',runs:'10',balls:'4'}},
        {id:'bowling',joint:false,slots:{player:'Fixture Bowler',wickets:'2',conceded:'15'}},
        {id:'extras',slots:{extras:'3'}}
    ]};
    const context=summaryContext(snapshot),valid=fakeSummary(context),rendered=renderSummary(valid,snapshot);
    assert.equal(rendered.highlights.length,3);assert.ok(rendered.highlights[1].includes('joint top scorer'));assert.ok(rendered.highlights[2].includes('partial'));
    for(const change of [
        data=>data.highlights.pop(),
        data=>data.highlights[2]={...data.highlights[1]},
        data=>data.highlights[1].template=data.highlights[1].template.replace('{runs}','999'),
        data=>data.highlights[1].template=data.highlights[1].template.replace('joint ',''),
        data=>data.highlights[2].template=data.highlights[2].template.replace('partial ',''),
        data=>data.highlights[1].template=data.highlights[1].template.replace('{player}','Invented Name'),
        data=>data.highlights[0].template+=' A world record.'
    ]){const candidate=structuredClone(valid);change(candidate);assert.throws(()=>renderSummary(candidate,snapshot),/AI_UNGROUNDED_SUMMARY/);}
    const bowling=structuredClone(valid);bowling.highlights[2]={factId:'bowling',template:'{player} was the leading bowler with {wickets} wickets for {conceded} runs.'};
    assert.ok(renderSummary(bowling,snapshot).highlights[2].includes('2 wickets for 15 runs'));
});
