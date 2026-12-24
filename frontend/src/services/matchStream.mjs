// Keep the score snapshot and cursor in the same session. Reconnect from the last
// accepted delivery; a gap always triggers replay rather than skipping history.
export function createMatchStream({ url, matchId, initialSeq = 0, onBall, onStatus,
    onEvent = () => {},
    WebSocketImpl = globalThis.WebSocket, schedule = setTimeout, cancel = clearTimeout,
    random = Math.random }) {
    let lastSeq = initialSeq, socket, timer, stopped = false, attempts = 0;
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
        current.onopen = () => { if (!stopped) onStatus("synchronizing"); };
        current.onmessage = event => {
            if (stopped || current !== socket) return;
            try {
                const message = JSON.parse(event.data);
                if (message.type === "ready") {
                    if (message.matchId !== matchId || message.lastSeq !== lastSeq) return current.close(4000, "Replay cursor mismatch");
                    attempts = 0;
                    onStatus("live");
                    onEvent(message);
                } else if (message.type === "ball" && message.matchId === matchId) {
                    if (!Number.isSafeInteger(message.seq) || message.seq < 1) return current.close(4000, "Invalid sequence");
                    if (message.seq <= lastSeq) return;
                    if (message.seq !== lastSeq + 1) return current.close(4000, "Replay required");
                    onBall(message);
                    lastSeq = message.seq;
                } else if (message.matchId === matchId && ["leaderboard", "prediction_window", "chat", "commentary", "innings_summary"].includes(message.type)) {
                    onEvent(message);
                }
            } catch { current.close(4000, "Invalid stream message"); }
        };
        current.onerror = () => current.close();
        current.onclose = retry;
    }
    connect();
    return {
        lastSeq: () => lastSeq,
        close() {
            stopped = true;
            cancel(timer);
            if (socket) { socket.onclose = null; socket.close(); }
        }
    };
}
