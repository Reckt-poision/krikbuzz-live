# Phase 6: commentary and grounded questions

The independent AI worker (`npm run dev:ai`) claims one persisted commentary job per ball. Claims use `SKIP LOCKED`, a 60-second lease and a unique lease token. Gemini runs outside database transactions. A short completion transaction checks lease ownership, inserts one immutable commentary row, appends the commentary event and marks the job done. A unique ball constraint and lease fencing prevent duplicate completion or a stale worker overwriting its successor. Crashed leases are recoverable; failed/invalid outputs remain pending with backoff.

Commentary is deliberately constrained: the worker builds fact-checked alternative lines from that ball's striker, runs/extras/dismissal and score snapshot. Real Gemini selects and returns one complete line verbatim. Exact membership validation rejects invented names, numbers or additional claims. The UI labels this **AI-selected grounded commentary**; it is not free-form speculation. The pre-existing deterministic fallback remains visibly labelled while the job is pending, and never counts as AI coverage. The model receives only the immutable ball payload and alternatives, not chat, external cricket data or a later score.

Only ball messages consume `seq`. Commentary events use `{type:'commentary',matchId,ballSeq,text,source:'ai',eventId}` through the existing durable event/outbox stream. `GET /api/matches/:id/commentary?since=0` returns persisted `{commentary:[{ballSeq,text,source}]}` for reconnect/history merging. `GET /api/matches/:id/ai` exposes aggregate job states without credentials or lease tokens. The browser keeps the latest 40 deliveries and merges late commentary by ball sequence; it periodically recovers missed commentary updates through REST.

## Ask the match

`POST /api/matches/:id/ask` is public, rate-limited by server-observed IP through Redis and takes `{question}` (1–500 characters). It returns `{answer}` or a safe 422/429/503/404 error. Rate-limiter/provider failures do not produce an invented answer. There is a bounded number of active question requests. Redis/provider interactions happen before any fact snapshot transaction.

Gemini classifies the untrusted question into an allowlisted intent. The backend alone executes fixed, parameterized SQL in a read-only repeatable-read transaction. Supported facts concern the current global innings: score, top scorer (including ties), run rate, wickets, legal overs, total extras, recent deliveries, target/runs needed, highest scoring over (explicitly including a partial over), and the last completed cycle result. Missing evidence produces `I can't answer that from the available match data.` Predictions, weather, unrelated or ambiguous scope and injection requests cannot introduce numerical values.

A second real Gemini call selects the verified answer verbatim. Exact output validation prevents invented statistics and names; models never generate SQL or execute tools. `X-Match-Seq` records the snapshot cursor; the UI displays that cursor so an answer is not mistaken for a newer moving score. The UI preserves questions and reports unavailability clearly.

## Credentials, processes and limits

Gemini model/key are read only from ignored `backend/.env`. The configured Flash-Lite model is shared with moderation; it is never exposed through frontend variables. Native startup uses separate API, simulator, publisher and AI worker terminals. Compose adds an independent AI service and mounts the ignored credentials file read-only into API/AI containers; process database settings take precedence over native file settings. Docker startup and Railway deployment still require execution in their target environments. Railway must provision the credentials file privately; the image does not contain it.

Provider calls are bounded by deadlines, attempts and concurrency. `Retry-After` is honored rather than truncated; a delay exceeding a synchronous request budget causes a safe error. HTTP 429 reschedules pending commentary jobs with a quota pause instead of losing the ball or substituting a fake AI success. At two seconds per ball, commentary alone needs 30 provider calls per minute, before moderation, Q&A and retries. Public deployment must measure sufficient provider quota and job backlog under the combined workload.

## Verification commands

```sh
npm test
npm --prefix backend run test:integration
npm --prefix backend run test:browser
npm --prefix backend run test:load -- --with-ai
```

The AI load mode requires real Redis and Gemini credentials and verifies 100 persisted AI lines against the exact ball alternatives alongside 50 clients and 100 deliveries. It does not count fallback lines. Quota failures and partial coverage remain failed gates, with redacted counts saved under ignored `backend/load-results/`. Run real-provider checks separately from the long AI coverage sample to avoid introducing extra quota load into that measurement. Integration files run sequentially for this shared external resource, while their internal race/concurrency assertions still execute concurrently.

Local checks already cover grounding rejection, stale lease fencing, job recovery, idempotence, provider downtime, invalid output and scoring while AI is deliberately paused. Real Q&A was checked against stored score/top-scorer/run-rate/extras snapshots after an earlier concurrent run hit HTTP 429. The final 100-line and browser acceptance passed as recorded below.


## Final local acceptance - 24 December 2026

- 40 regular tests, five HTTP contracts, nine PostgreSQL/real Upstash/Gemini integration cases (no skips) and eight Playwright browser tests passed. Lint, production build and native API/Vite/WebSocket smoke passed. Migration 007 is applied locally.
- Real Q&A: score, top scorer, run rate and extras each matched the SQL snapshot exactly; eight provider requests/attempts, no retries/failures. Unsupported invention was refused. Browser score/refusal and retryable-error flows passed. Controls were keyboard-tested at 320/375/768/1440 px; this does not close the complete Phase 7 accessibility audit.
- Real AI load: 100/100 persisted validated Gemini-selected lines, 50 clients, 5000 exact deliveries and 233 published events. Connected latency: p50 70 ms, p95 144 ms, p99 311 ms, max 315 ms; max ball gap 2020 ms. Ten clients reconnected with exact replay and max catch-up 9 ms. No publisher retries/hub errors. See phase6-load-report.json.
- Coverage was eventually complete within the fixed 180-second drain after scoring; it is not a promise of immediate commentary. The run used 131 job-level requests, 207 attempts and 76 bounded provider retries; 31 failed job attempts were retried durably. The first coverage sample failed its deadline (95 lines observed before failure, final count unavailable); concurrent Q&A also encountered HTTP 429. Both failures remain recorded. Respecting Retry-After and rescheduling pending jobs helped the subsequent pass; quota/capacity under sustained combined public workload remains a deployment check.
- Real chat regression also passed with six requests/attempts and no provider failures. The full integration suite passed all nine cases, including 1000 deliveries, replay and Redis interruption/recovery.

The model is actually invoked and constrained to exact factual alternatives; no fallback is reported as AI. No credentials or provider responses are included in the redacted report. backend/.env is ignored and untracked. Container startup, hosted CI, Git origin/Railway linkage, a public URL and public SLA remain unverified. Phase 7 complete product quality is next.
