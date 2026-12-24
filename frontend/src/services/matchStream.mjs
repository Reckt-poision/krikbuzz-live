// Keep the score snapshot and cursor in the same session. Reconnect from the last
// accepted delivery; a gap always triggers replay rather than skipping history.
export function createMatchStream({ url, matchId, initialSeq = 0, onBall, onStatus,
    onEvent = () => {},
    WebSocketImpl = globalThis.WebSocket, schedule = setTimeout, cancel = clearTimeout,
    random = Math.random, idleTimeoutMs=10000,watchSchedule=setTimeout,watchCancel=clearTimeout }) {
    let lastSeq = initialSeq, socket, timer, watchdog,heartbeat, stopped = false, attempts = 0;
    function connect() {
        if (stopped) return;
        onStatus(attempts ? "reconnecting" : "connecting");
        const address = new URL(url);
        address.searchParams.set("matchId", matchId);
        address.searchParams.set("since", String(lastSeq));
        const retry = () => {
            if (stopped) return;
            const wait = Math.min(30000, 500 * 2 ** Math.min(attempts++, 6));
            onStatus(attempts >= 5 ? "offline" : "reconnecting");
            timer = schedule(connect, wait * (0.75 + random() * 0.5));
        };
        try { socket = new WebSocketImpl(address); } catch { retry(); return; }
        const current = socket;
        const abandon=reason=>{
            if(stopped||current!==socket)return;
            watchCancel(watchdog);clearTimeout(heartbeat);current.onclose=null;current.onmessage=null;current.onerror=null;current.onopen=null;
            socket=null;try{current.close(4000,reason);}catch{/* A failed handshake can already be closed. */}
            retry();
        };
        const progressed=()=>{watchCancel(watchdog);if(idleTimeoutMs>0)watchdog=watchSchedule(()=>abandon('Delivery stream stalled; replay required'),idleTimeoutMs);};
        const pulse=()=>{
            if(stopped||current!==socket)return;
            if(current.readyState===1)try{current.send(JSON.stringify({type:'ping'}));}catch{return abandon('Heartbeat failed');}
            heartbeat=setTimeout(pulse,500);
        };
        progressed();
        current.onopen = () => { if (!stopped){onStatus("synchronizing");pulse();} };
        current.onmessage = event => {
            if (stopped || current !== socket) return;
            try {
                const message = JSON.parse(event.data);
                if (message.type === "ready") {
                    if (message.matchId !== matchId || message.lastSeq !== lastSeq) return abandon('Replay cursor mismatch');
                    progressed();
                    attempts = 0;
                    onStatus("live");
                    onEvent(message);
                } else if (message.type === "ball" && message.matchId === matchId) {
                    if (!Number.isSafeInteger(message.seq) || message.seq < 1) return abandon('Invalid sequence');
                    if (message.seq <= lastSeq) return;
                    if (message.seq !== lastSeq + 1) return abandon('Replay required');
                    onBall(message);
                    lastSeq = message.seq;
                    progressed();
                } else if (message.matchId === matchId && ["leaderboard", "prediction_window", "chat", "commentary", "innings_summary"].includes(message.type)) {
                    onEvent(message);
                }
            } catch { abandon('Invalid stream message'); }
        };
        current.onerror = () => abandon('Connection failed');
        current.onclose = () => {if(current!==socket||stopped)return;watchCancel(watchdog);clearTimeout(heartbeat);socket=null;retry();};
    }
    connect();
    return {
        lastSeq: () => lastSeq,
        close() {
            stopped = true;
            cancel(timer);
            watchCancel(watchdog);
            clearTimeout(heartbeat);
            if (socket) { socket.onclose = null; socket.close(); }
        }
    };
}
