import { WebSocketServer, WebSocket } from "ws";
import {randomUUID} from 'node:crypto';

// Notifications are wake-ups, never the source of truth. Each connection has one
// serialized sender; its bounded queue is a high-water cursor into durable SQL.
export function createRealtimeHub({ server, db, bus, allowedOrigins = [],
    reconcileMs = 100, pageSize = 200, maxBufferedBytes = 1024 * 1024,
    sendTimeoutMs = 5000, heartbeatMs = 30000, logger = () => {},available=()=>true,onDatabaseFailure=()=>{} }) {
    const groups = new Map();
    const instanceId=randomUUID();
    const metrics = { connections: 0, sentBalls: 0, replayedBalls: 0,
        recoveredBalls: 0, reconciliations: 0, slowDisconnects: 0, errors: 0, maxLiveCommitToSendMs: 0 };
    let closed = false, reconciling = false,lastReconcileAt=0;
    const wss = new WebSocketServer({ server, path: "/ws", maxPayload: 4096,
        verifyClient: ({ origin }, done) => {
            if(origin&&!allowedOrigins.includes(origin))return done(false,403,'Origin is not allowed');
            if(!available())return done(false,503,'Match data temporarily unavailable');
            done(true);
        } });

    function close(peer, code, reason) {
        peer.stopped = true;
        peer.ws.close(code, reason);
        // A peer that does not finish the close handshake must not keep resources.
        const timer = setTimeout(() => peer.ws.terminate(), 1000);
        timer.unref();
        peer.ws.once("close", () => clearTimeout(timer));
    }
    function send(peer, payload) {
        return new Promise((resolve, reject) => {
            if (peer.stopped || peer.ws.readyState !== WebSocket.OPEN) return reject(new Error("Socket closed"));
            if (peer.ws.bufferedAmount > maxBufferedBytes) return reject(new Error("Slow connection"));
            const timer = setTimeout(() => finish(new Error("Slow connection")), sendTimeoutMs);
            const onClose = () => finish(new Error("Socket closed"));
            const finish = error => {
                clearTimeout(timer);
                peer.ws.removeListener("close", onClose);
                if (error) reject(error); else resolve();
            };
            peer.ws.once("close", onClose);
            peer.ws.send(JSON.stringify(payload), finish);
        });
    }
    async function drain(peer) {
        if (peer.sending || peer.stopped || !peer.initialized || !available()) return;
        peer.sending = true;
        try {
            while (!peer.stopped && (peer.cursor < peer.target || peer.eventCursor < peer.eventTarget)) {
                if (peer.cursor >= peer.target) {
                    const events = (await db.query(`SELECT id,after_seq,payload FROM match_events
                        WHERE match_id=$1 AND id>$2 AND id<=$3 ORDER BY id LIMIT $4`,
                    [peer.group.id, peer.eventCursor, peer.eventTarget, pageSize])).rows;
                    if (!events.length) throw new Error("Durable event gap");
                    for (const event of events) {
                        if (Number(event.after_seq) > peer.cursor) { peer.target = Math.max(peer.target, Number(event.after_seq)); break; }
                        await send(peer, { ...event.payload, eventId: Number(event.id) });
                        peer.eventCursor = Number(event.id);
                    }
                    continue;
                }
                const result = await db.query(`SELECT seq,payload FROM balls
                    WHERE match_id=$1 AND seq>$2 AND seq<=$3 ORDER BY seq LIMIT $4`,
                [peer.group.id, peer.cursor, peer.target, pageSize]);
                if (!result.rows.length) throw new Error("Durable sequence gap");
                for (const row of result.rows) {
                    const seq = Number(row.seq);
                    if (seq !== peer.cursor + 1 || Number(row.payload.seq) !== seq) throw new Error("Durable sequence gap");
                    await send(peer, row.payload);
                    peer.cursor = seq;
                    metrics.sentBalls++;
                    if (peer.ready) metrics.maxLiveCommitToSendMs = Math.max(metrics.maxLiveCommitToSendMs,
                        Date.now() - new Date(row.payload.occurredAt).getTime());
                    if (seq <= peer.replayThrough) metrics.replayedBalls++;
                    else if (seq <= peer.recoveredThrough) metrics.recoveredBalls++;
                }
            }
            if (!peer.ready && !peer.stopped) {
                await send(peer, { type: "ready", matchId: peer.group.publicId, lastSeq: peer.cursor,hubInstanceId:instanceId });
                peer.ready = true;
            }
        } catch (error) {
            if (!peer.stopped) {
                metrics.errors++;
                if (error.message === "Slow connection") metrics.slowDisconnects++;
                close(peer, error.message === "Slow connection" ? 1013 : 1011,
                    error.message === "Slow connection" ? "Reconnect with your last sequence" : "Replay interrupted; reconnect");
            }
        } finally {
            peer.sending = false;
            if (!peer.stopped && (peer.cursor < peer.target || peer.eventCursor < peer.eventTarget)) void drain(peer);
        }
    }
    function advance(group, highWater, recovery = false) {
        if (!Number.isSafeInteger(highWater) || highWater < 0) return;
        for (const peer of group.peers) {
            if (recovery && highWater > peer.target) peer.recoveredThrough = highWater;
            peer.target = Math.max(peer.target, highWater);
            void drain(peer);
        }
    }
    function advanceEvents(group, eventId) {
        if (!Number.isSafeInteger(eventId) || eventId < 0) return;
        for (const peer of group.peers) {
            peer.eventTarget = Math.max(peer.eventTarget, eventId);
            void drain(peer);
        }
    }
    async function reconcile() {
        if (closed || reconciling || !groups.size || !available()) return;
        reconciling = true;
        lastReconcileAt=Date.now();
        try {
            const active = [...groups.values()].filter(group => group.peers.size);
            if (!active.length) return;
            const result = await db.query("SELECT id,last_seq,last_event_id FROM matches WHERE id=ANY($1::int[])", [active.map(group => group.id)]);
            metrics.reconciliations++;
            for (const row of result.rows) {
                const group = groups.get(Number(row.id));
                advance(group, Number(row.last_seq), true);
                advanceEvents(group, Number(row.last_event_id));
            }
        } catch(error) {
            onDatabaseFailure(error);
            metrics.errors++;
            logger({ event: "realtime_reconcile_retry" });
        } finally { reconciling = false; }
    }
    wss.on("connection", (ws, req) => {
        const peer = { ws, cursor: 0, target: 0, recoveredThrough: 0, stopped: false,
            eventCursor: 0, eventTarget: 0,
            sending: false, initialized: false, ready: false, alive: true };
        metrics.connections++;
        ws.on("error", () => {});
        ws.on("pong", () => { peer.alive = true; });
        ws.on('message',raw=>{
            if(peer.stopped)return;
            let message;try{if(raw.length>64)throw new Error();message=JSON.parse(raw);}catch{return close(peer,1008,'Read-only connection');}
            if(!message||message.type!=='ping'||Object.keys(message).length!==1)return close(peer,1008,'Read-only connection');
            const now=Date.now();
            if(!peer.pingWindow||now-peer.pingWindow>=2000){peer.pingWindow=now;peer.pingCount=0;}
            if(++peer.pingCount>20)return close(peer,1008,'Heartbeat rate exceeded');
            peer.alive=true;
            if(now-lastReconcileAt>=100)void reconcile();
            if(peer.initialized&&peer.ready&&!peer.pongSending){
                peer.pongSending=true;
                void send(peer,{type:'pong',matchId:peer.group.publicId,serverTime:new Date().toISOString(),maxServerFanoutMs:metrics.maxLiveCommitToSendMs})
                    .catch(()=>close(peer,1011,'Heartbeat failed')).finally(()=>{peer.pongSending=false;});
            }
        });
        ws.on("close", () => { peer.stopped = true; peer.group?.peers.delete(peer); });
        void (async () => {
            try {
                const url = new URL(req.url, "http://localhost");
                const ids = url.searchParams.getAll("matchId");
                const cursors = url.searchParams.getAll("since");
                const id = ids[0], cursor = cursors[0] ?? "0";
                if (ids.length !== 1 || !id || id.length > 100 || cursors.length > 1 ||
                    !/^\d+$/.test(cursor) || !Number.isSafeInteger(Number(cursor))) {
                    return close(peer, 1008, "Invalid matchId or since cursor");
                }
                const found = (await db.query("SELECT id,public_id FROM matches WHERE public_id=$1 OR id::text=$1", [id])).rows[0];
                if (peer.stopped) return;
                if (!found) return close(peer, 1008, "Match not found");
                let group = groups.get(Number(found.id));
                if (!group) {
                    group = { id: Number(found.id), publicId: found.public_id || String(found.id), peers: new Set() };
                    groups.set(group.id, group);
                    // One shared subscription per match per hub, regardless of fan count.
                    bus?.subscribe(group.id, (seq, eventId) => {
                        advance(group, seq);
                        advanceEvents(group, eventId);
                    });
                }
                peer.group = group;
                peer.cursor = Number(cursor);
                peer.target = peer.cursor;
                group.peers.add(peer); // Register before reading the replay high-water mark.
                const current = (await db.query("SELECT last_seq,last_event_id FROM matches WHERE id=$1", [group.id])).rows[0];
                if (peer.stopped) return;
                const highWater = Number(current.last_seq);
                if (peer.cursor > highWater) return close(peer, 1008, "Cursor is ahead of match history");
                peer.replayThrough = highWater;
                peer.eventCursor = Number(current.last_event_id);
                peer.eventTarget = Math.max(peer.eventTarget, peer.eventCursor);
                peer.target = Math.max(peer.target, highWater);
                peer.initialized = true;
                void drain(peer);
            } catch {
                metrics.errors++;
                close(peer, 1011, "Match stream unavailable; reconnect");
            }
        })();
        ws.peer = peer;
    });
    const timer = setInterval(() => void reconcile(), reconcileMs);
    const heartbeat = setInterval(() => {
        for (const ws of wss.clients) {
            if (!ws.peer.alive) { ws.terminate(); continue; }
            ws.peer.alive = false;
            ws.ping();
        }
    }, heartbeatMs);
    timer.unref(); heartbeat.unref();
    return {
        wss, reconcile,
        metrics: () => ({ ...metrics, instanceId,activeConnections: wss.clients.size, subscribedMatches: groups.size }),
        async close() {
            closed = true;
            clearInterval(timer); clearInterval(heartbeat);
            for (const ws of wss.clients) { ws.peer.stopped = true; ws.terminate(); }
            await new Promise(resolve => wss.close(resolve));
        }
    };
}
