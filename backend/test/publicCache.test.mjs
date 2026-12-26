import test from 'node:test';
import assert from 'node:assert/strict';
import {readPublicDemo,savePublicDemo,readRecentBalls,saveRecentBalls} from '../../frontend/src/services/publicCache.mjs';
import {cachedFixtures,saveFixture} from '../../frontend/src/services/fixtureCache.mjs';

test('custom offline scorecards are bounded public snapshots with no auth/account fields',()=>{
    const data=new Map(),storage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
    const match={id:'4',simulation_managed:true,current_innings:7,last_seq:5,team1_name:'One',team2_name:'Two',token:'private-token',email:'private-email'};
    const card={innings_id:7,summary:{total_runs:12,wickets:1,legal_balls:6,overs:'1.0',run_rate:12},scorecard:[{player_name:'Public batter',runs_scored:12,token:'private-token'}],extras:{total_extras:0},fall_of_wickets:[]};
    for(let i=1;i<=8;i++)saveFixture({...match,id:String(i)},card,[{seq:1,outcome:'4',token:'private-token'}],storage);
    const entries=cachedFixtures(storage);assert.equal(entries.length,5);assert.equal(entries[0].match.id,'8');assert.equal(entries[0].match.status,'cached');assert.equal(entries[0].card.summary.total_runs,12);
    assert.equal([...data.values()].join('').includes('private-'),false);
    saveFixture({...match,current_innings:8},card,[],storage);assert.equal(cachedFixtures(storage).length,5);
    data.set('krikbuzz.public.fixtures.v1','oops');assert.deepEqual(cachedFixtures(storage),[]);
});

test('offline cache persists only public fields and ignores corrupt data or unavailable storage',()=>{
    const data=new Map(),storage={getItem:key=>data.get(key),setItem:(key,value)=>data.set(key,value)};
    const score={runs:10,wickets:1,legalBalls:6,overs:'1.0',runRate:10};
    const state={cached:false,match:{id:'demo',last_seq:7,score,token:'private-fixture',email:'private@example.test',game_state:{rng:123}},user:{email:'private@example.test'},scorecard:{innings_id:4,summary:{total_runs:10,wickets:1},scorecard:[{player_id:2,player_name:'Public player',runs_scored:10,email:'private@example.test'}]},lastUpdate:12345};
    savePublicDemo(state,storage);
    assert.equal([...data.values()].join('').includes('private'),false);
    const saved=readPublicDemo(storage);assert.equal(saved.match.status,'cached');assert.equal(saved.cached,true);assert.equal(saved.producer,null);assert.equal(saved.connectionState,'offline');assert.equal(saved.match.last_seq,7);assert.deepEqual(saved.match.score,score);
    savePublicDemo({...state,cached:true,match:{...state.match,last_seq:99}},storage);assert.equal(readPublicDemo(storage).match.last_seq,7);
    saveRecentBalls(Array.from({length:60},(_,i)=>({seq:i+1,score,commentary:'Public commentary',user:state.user})),storage);
    const balls=readRecentBalls(storage);assert.equal(balls.length,40);assert.equal(balls[0].seq,21);assert.equal(balls.at(-1).seq,60);assert.equal([...data.values()].join('').includes('private'),false);
    data.set('krikbuzz.public.demo.v1','invalid JSON');assert.equal(readPublicDemo(storage),null);
    data.set('krikbuzz.public.balls.v1','{}');assert.deepEqual(readRecentBalls(storage),[]);
    const denied={getItem(){throw new Error('denied');},setItem(){throw new Error('denied');}};
    assert.equal(readPublicDemo(denied),null);assert.deepEqual(readRecentBalls(denied),[]);assert.doesNotThrow(()=>savePublicDemo(state,denied));assert.doesNotThrow(()=>saveRecentBalls(balls,denied));
});
