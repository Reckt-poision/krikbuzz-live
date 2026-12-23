# Phase 3 verification

The API subscribes clients by match. Durable PostgreSQL balls supply every payload; Redis notifications advance a high-water cursor and wake each connection's serialized sender. SQL reconciliation every 500 ms also recovers lost notifications, including a missing final notification with no subsequent ball. History is paged rather than truncated or copied into an unbounded in-memory queue.

The connection registers before reading replay's high-water mark. Balls committed during replay advance the same sender's target and are drained in contiguous sequence. Duplicate and late notifications cannot advance the delivery cursor twice. Initial catch-up ends with `ready`; invalid/future cursors close with 1008. Backpressure closes a slow connection with 1013 so it can reconnect from its last accepted sequence.

## Reproducible checks

Configure the Upstash TCP TLS URL as `REDIS_TEST_URL` in ignored `backend/.env`. External test credentials are read exclusively from that file. The test does not require Gemini credentials. Do not substitute Upstash's HTTP REST endpoint for its TCP URL.

```sh
npm --prefix backend run test:integration
npm --prefix backend run test:browser
npm --prefix backend run test:load
```

The integration suite covers replay while deliveries commit, publisher failure/retry, concurrent publishers, duplicate/late notifications, a missing tail, match isolation, slow peers and hub restart. The real Redis case interrupts a local TCP/TLS proxy to Upstash, checks actual subscription notifications before and after recovery, and verifies SQL recovery during the interruption. It does not stop or flush the external service.

The browser suite verifies the visible demo score after disconnecting and replaying across an innings change, along with independent fan authentication. Fixtures use disposable PostgreSQL schemas and preserve application matches/accounts.

The full load command takes about 200 seconds: 50 staggered client connections, 100 new balls at two-second intervals, 10 clients offline for three deliveries, then exact replay and live delivery. The producer and retrying publisher run independently inside the harness using the production modules. The test checks each complete sequence against persisted REST history, 5000 total deliveries, connected-client maximum latency below one second, and inter-ball gaps at most three seconds. All 100 outbox records must be published before a Redis run passes.

Reports include p50/p95/p99/max receive latency, server send-completion latency, replay catch-up, cadence, publication retries and hub errors. Offline replay is excluded from connected latency. Client and server clocks share one machine; timestamps are the stored near-commit ball timestamps. This is local runtime evidence, not a public deployment SLA or proof of independently scheduled production processes.

Fresh reports are written under ignored `backend/load-results/` so Playwright cleanup cannot remove them. A reviewed, redacted report can be copied into documentation. No URLs, usernames, credentials or raw provider errors belong in reports.

When Redis is unavailable, `npm --prefix backend run test:load -- --sql-only` explicitly tests PostgreSQL reconciliation. Its report is separate and cannot close the real Redis gate. CI supplies a real Redis service and invokes the default Redis load command; an observed local run is not a hosted-CI result.
