# API contract progress

## Phase 0 implemented

`GET /api/health` is public and returns HTTP 200 with exactly `{"status":"ok"}`. It requires neither authentication nor a database query and reports application liveness only.

HTTP foundation errors use `{"detail":"...","code":"..."}`: unknown browser origin 403, malformed JSON 400, JSON over 32 KiB 413 and unknown route 404. Legacy controllers retain `{success,message}` errors until their contract work.

## Existing legacy API

Team, player, match, match status/result, innings, delivery, scorecard and simulator start/stop/status routes remain. `GET /api/matches` returns a JSON list. `/ws` now requires a match subscription and streams durable history; unsequenced legacy broadcasts are excluded.

## Required subsequent contracts

| Phase | Contract | Status |
|---|---|---|
| 1 | `/api/auth/signup`, `/api/auth/login`, `/api/auth/me`, bearer auth and fan/admin roles | Implemented; HTTP and PostgreSQL integration checks pass |
| 1–2 | `/api/matches` JSON list including `demo`, additive match state endpoint | Implemented |
| 2 | `/api/matches/:id/balls?since=0`, durable ascending sequences | Implemented; full untruncated history |
| 3 | `/ws?matchId=demo&since=0`, ordered replay before live | Verified locally with real Upstash, 50 clients/100 new balls and browser reconnect |
| 4 | `/api/matches/:id/predictions`, `/api/matches/:id/leaderboard` | Verified locally: atomic locks, exactly-once settlement, Redis events and two-fan browser flow |
| 5 | `/api/matches/:id/chat`, moderation and shared rolling rate limit | Verified locally with real Gemini/Redis and two browser fans |
| 6 | `/api/matches/:id/ask`, asynchronous grounded commentary | Verified locally with real Gemini, 100-ball coverage and browser Q&A/refusal |
| 1–2 | `/api/matches/:id/simulate`, admin only | Implemented; 202 queues a controlled producer tick |

Public `GET /api/matches/:id` returns `{match,innings,last_result,producer}`. Public IDs and numeric database IDs are accepted. `match.id` is the public ID (or a numeric string for legacy fixtures); `database_id` preserves numeric access to legacy innings/result routes. `last_seq`, score, cycle, global innings number, display innings 1/2 and target describe current state. `producer` includes `healthy`, `heartbeatAt`, `lastBallAt` and `maxBallGapMs`; heartbeat health expires after six seconds. Completed historical winners are recalculated from two valid innings rather than trusted from stored data.

`GET /api/matches/:id/balls?since=0` returns `{balls:[...]}` with every stored `seq > since` ascending, including across innings/cycles. The cursor must be a nonnegative safe integer (422 `INVALID_CURSOR` otherwise). Missing matches return 404 `MATCH_NOT_FOUND`. Ball payloads include the score snapshot, global sequence/innings, cycle, display innings, batter/bowler, team IDs, legal flag, extras, transition flags, timestamp and fallback commentary. Only ball events consume ball sequences. REST and WebSockets use the same stored ball payloads.

`GET /ws?matchId=demo&since=0` upgrades to a public read-only WebSocket. Exactly one nonempty `matchId` is required; numeric database IDs are also accepted. `since` defaults to zero and must be a nonnegative safe integer no greater than current history. Duplicate query fields, invalid cursors and unknown matches close with 1008. Untrusted browser origins receive HTTP 403 before upgrade. Only the bounded JSON ping heartbeat described below is accepted; other client data messages close with 1008. Slow clients close with 1013; interrupted replay closes with 1011. Reconnect with the last accepted sequence after either retryable close.

The hub registers the connection before reading the committed high-water mark, sends every subsequent ball in ascending contiguous sequence, and emits `{"type":"ready","matchId":"demo","lastSeq":N}` after catching up. Balls committed during replay are drained by the same sender before live delivery; duplicate/out-of-order Redis notifications cannot reorder balls. Notifications only advance a high-water cursor; SQL supplies payloads and missing sequences. Each sender pages history (200 balls by default) and enforces a 1 MiB transport-buffer limit and five-second send timeout. Ping/pong checks run every 30 seconds.

One shared Redis subscription per match per hub wakes its senders. The independent publisher claims committed outbox rows with `FOR UPDATE SKIP LOCKED`, marks them published only after Redis accepts them, and retries failures. A crash between publish and commit may repeat a notification; delivery cursors deduplicate it. Every 100 ms the hub also reconciles active match high-water marks from PostgreSQL, including a lost final notification with no later event. No AI request is on this path.

`GET /api/realtime` returns process-local counters: `connections`, `activeConnections`, `subscribedMatches`, `sentBalls`, `replayedBalls`, `recoveredBalls`, `reconciliations`, `slowDisconnects`, `errors` and `redisReady`. Recovery counts refer to deliveries whose cursor was advanced by periodic SQL reconciliation. These counters are diagnostic and reset on process restart.

`maxLiveCommitToSendMs` records the maximum stored-ball-timestamp to server send-completion interval after each connection has completed initial replay. Historical catch-up is excluded. The local load command records receive-side p50/p95/p99/max separately, validates every client's sequence against REST history, and excludes intentional offline catch-up from the connected-client latency sample.

All legacy mutations require an admin. Signup/login use 422 validation, 409 duplicate email, generic 401 credentials and 429 attempt limits. See `auth.md` for request/session fields and account provisioning.

A public deployment and measured realtime compliance remain later gates.

Phase 4 request/response fields and rules: [predictions and leaderboard](phase4-predictions.md). `match.prediction_window` supplies the exact global innings/over target. Fan prediction routes enforce bearer auth/role before the legacy admin-only write guard; other mutations retain admin enforcement. Leaderboard/window events carry `eventId`, never ball `seq`; the sender delivers prerequisite balls first.

Chat request/response and 401/404/422/429/503 behavior: [Phase 5 chat](phase5-chat.md). Only approved text is public. Both fans/admins may chat; strict moderation is external to delivery transactions. No provider failure is converted into an unmoderated success.


Phase 6: public `POST /api/matches/:id/ask` accepts `{question}` and returns `{answer}`. Questions are limited to 1-500 characters and Redis rate-limited by observed client IP; safe errors use 422/404/429/503. Supported answers include an `X-Match-Seq` snapshot cursor (CORS-exposed); unsupported requests return a factual-data refusal. `GET /api/matches/:id/commentary?since=0` returns ascending `{commentary:[{ballSeq,text,source}]}` with a nonnegative safe-integer cursor. This is a ball cursor, so refresh from the oldest displayed ball to recover late commentary. `GET /api/matches/:id/ai` returns aggregate `{jobs:[{status,count}]}`. Commentary WebSocket events carry `ballSeq` and `eventId`; prerequisite balls are sent first and commentary does not consume ball sequences. Grounding and worker details: [Phase 6](phase6-ai.md).


## Additive final-roadmap endpoints

Existing mandatory endpoints/payloads are preserved.

- `GET /api/matches/:id/commentary?since=0&limit=40`: ascending saved commentary, including `generationMode` (`natural` or legacy `selection`). Limit is optional, 1-200; omitted limit retains full cursor replay.
- `GET /api/matches/:id/summaries?before=<innings>`: latest ten summaries, each exactly three `highlights`; `pending` and `nextBefore` support preparation feedback and older history. Missing match 404, malformed cursor 422.
- `GET /api/matches/:id/push/config`: enabled flag and public VAPID key only; no-store.
- `POST /api/matches/:id/push/subscriptions`: authenticated fan, standard browser subscription JSON (`endpoint`, `keys`, optional `expirationTime`); 201 `{id}` or idempotent 200. Invalid subscription 422, role 403, conflicting browser ownership 409, unconfigured service 503.
- `DELETE /api/matches/:id/push/subscriptions/:subscriptionId`: authenticated owner-only removal, idempotent 204; no endpoint/key disclosure.

Push is generated only from committed future wickets after the opt-in snapshot. Pending deliveries use leases/retries, stale wickets expire, 404/410 removes expired devices, and the service worker deduplicates event IDs. An `innings_summary` WebSocket event updates the saved history; it has its own match-event cursor and does not replace the delivery sequence.

`GET /api/realtime` additionally returns no-store `serverTime` in ISO format so public tests can bound clock offset using the request round trip; it is not authentication or a replacement for delivery sequences.


The WebSocket remains read-only for match data. Production clients send `{"type":"ping"}` every 250 ms, and initialized hubs reply with `{"type":"pong","matchId":"demo"}`. Other inbound messages and excessive heartbeat rates close with 1008. Pings can wake bounded SQL reconciliation and never insert deliveries or alter a replay cursor. `ready` also contains a non-secret `hubInstanceId`; `/api/realtime` exposes the same process identifier for attribution. The client reconnects from its accepted sequence if delivery progress stalls for ten seconds, without waiting for a half-open socket's close handshake.


## Hosted database readiness

`GET /api/health` remains exact liveness and does not imply database readiness. Additive `GET /api/readiness` returns HTTP 200 `{status:"ready"}` after serialized migration/seed bootstrap, or HTTP 503 `{detail,code:"DATABASE_UNAVAILABLE"}` with Retry-After. While hosted database bootstrap/recovery is unavailable, database-backed API routes return that same safe 503 rather than querying the unavailable provider. The public shell still loads. New WebSocket upgrades receive 503 while unavailable. Required route names and normal healthy payloads remain unchanged.
