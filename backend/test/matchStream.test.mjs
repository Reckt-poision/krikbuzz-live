import test from "node:test";
import assert from "node:assert/strict";
import { createMatchStream } from "../../frontend/src/services/matchStream.mjs";

test("browser stream reconnects with its accepted cursor, deduplicates and refuses gaps", () => {
    const sockets = [], accepted = [], states = [], timers = [];
    class Socket {
        constructor(url) { this.url = new URL(url); sockets.push(this); }
        close() { this.closed = true; this.onclose?.(); }
        message(payload) { this.onmessage({ data: JSON.stringify(payload) }); }
    }
    const stream = createMatchStream({ url: "ws://localhost/ws", matchId: "demo", initialSeq: 10,
        WebSocketImpl: Socket, onBall: b => accepted.push(b.seq), onStatus: s => states.push(s),
        schedule: (callback, wait) => { timers.push({ callback, wait }); return timers.length; }, cancel: () => {}, random: () => 0.5 });
    assert.equal(sockets[0].url.searchParams.get("since"), "10");
    sockets[0].onopen();
    sockets[0].message({ type: "ball", matchId: "demo", seq: 10 });
    sockets[0].message({ type: "ball", matchId: "demo", seq: 11 });
    sockets[0].message({ type: "ready", matchId: "demo", lastSeq: 11 });
    assert.equal(states.at(-1), "live");
    sockets[0].message({ type: "ball", matchId: "demo", seq: 13 });
    assert.equal(sockets[0].closed, true);
    assert.deepEqual(accepted, [11]);
    assert.equal(timers[0].wait, 500);
    timers.shift().callback();
    assert.equal(sockets[1].url.searchParams.get("since"), "11");
    sockets[1].message({ type: "ball", matchId: "demo", seq: 12 });
    sockets[1].message({ type: "ball", matchId: "demo", seq: 13 });
    assert.deepEqual(accepted, [11, 12, 13]);
    assert.equal(stream.lastSeq(), 13);
    stream.close();
    assert.equal(sockets[1].closed, true);
    assert.equal(timers.length, 0, "Unmount must not schedule reconnect");
});


test('a silent half-open stream reconnects without waiting for its close handshake and ignores obsolete frames',()=>{
    const sockets=[],accepted=[],retries=[],watchdogs=new Map();let clockId=0;
    class Socket{constructor(url){this.url=new URL(url);sockets.push(this);}close(){this.closed=true;}message(payload){this.onmessage?.({data:JSON.stringify(payload)});}}
    const stream=createMatchStream({url:'wss://example.test/ws',matchId:'demo',initialSeq:20,WebSocketImpl:Socket,onBall:b=>accepted.push(b.seq),onStatus:()=>{},random:()=>.5,
        schedule:fn=>{retries.push(fn);return retries.length;},cancel:()=>{},watchSchedule:fn=>{watchdogs.set(++clockId,fn);return clockId;},watchCancel:id=>watchdogs.delete(id)});
    sockets[0].message({type:'ready',matchId:'demo',lastSeq:20});
    const obsoleteHandler=sockets[0].onmessage;[...watchdogs.values()][0]();assert.equal(sockets[0].closed,true);assert.equal(retries.length,1);
    retries.shift()();assert.equal(sockets[1].url.searchParams.get('since'),'20');
    obsoleteHandler({data:JSON.stringify({type:'ball',matchId:'demo',seq:21})});assert.deepEqual(accepted,[]);
    sockets[1].message({type:'ball',matchId:'demo',seq:21});sockets[1].message({type:'ready',matchId:'demo',lastSeq:21});assert.deepEqual(accepted,[21]);
    stream.close();assert.equal(watchdogs.size,0);
});
