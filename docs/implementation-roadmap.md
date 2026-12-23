# Krikbuzz Live — Engineering Implementation Roadmap

**Project:** An always-live, real-time cricket match centre  
**Goal:** Satisfy every mandatory requirement and maximize the 100-point core evaluation; add G1/G2 and bonus features only after the core passes.  
**Recommended stack:** React + TypeScript + Vite, Python FastAPI, PostgreSQL, native WebSockets, Redis, Gemini-compatible LLM adapter, Docker Compose.  
**Approach:** Build and verify vertical slices; do not start with a polished UI or AI integration before the live data pipeline works.

> This is an implementation plan, not a claim that the app is already built, deployed, or tested. The public contract in the brief is the acceptance criterion. Keep the project name Krikbuzz Live, but design an original visual identity and interface; do not copy another cricket app's proprietary UI.

---

## 1. Definition of done

A reviewer should be able to open a public HTTPS link, see an independently running match with ID `demo`, sign up, watch new deliveries every 2–3 seconds, reconnect without a missing delivery, predict an upcoming over, chat, ask grounded questions, and verify that all APIs match the specification.

- [ ] M1: Signup/login, hashed passwords, bearer auth, server-side fan/admin authorization.
- [ ] M2: Durable, strictly increasing delivery sequences and accurate scorecards.
- [ ] M3: 50 WebSocket clients receive every committed ball within 1 second; replay precedes live delivery.
- [ ] M4: Predict one bucket per fan/innings/over before its first delivery; settle once; update leaderboard live.
- [ ] M5: Real-time chat, atomic 5-per-10-second rate limit, AI moderation with abusive submissions rejected with HTTP 422.
- [ ] M6: Nonblocking AI commentary for every delivery; factual, grounded Q&A with refusal when unsupported.
- [ ] M7: Responsive, accessible UI with loading, errors, empty states, and reliable reconnection.
- [ ] API contract, automated tests, reproducible deployment, documentation, meaningful commits, and live link.
- [ ] G1: Two hub instances synchronized by Redis (after M3 passes on a single instance).
- [ ] G2: Three data-grounded highlights at each innings end.
- [ ] Optional bonus: wicket notifications, offline scorecard PWA, and voice questions.

## 2. Stack and responsibilities

| Layer | Choice | Why |
|---|---|---|
| Web | React, TypeScript, Vite | Lightweight mobile-first client; simple native WebSocket integration |
| UI | Tailwind CSS or CSS modules | Consistent responsive components; accessibility remains explicit |
| API | FastAPI, Pydantic | Familiar Python ecosystem, typed validation, async endpoints |
| Database | PostgreSQL, SQLAlchemy 2.x async, Alembic | Transactions, row locks, unique constraints, durable event replay |
| Real-time | Native WebSockets + Redis pub/sub | Matches the exact /ws contract; cross-process fan-out |
| Cache/rate limit | Redis | Shared, atomic sliding-window chat throttling |
| Simulator | Dedicated Python process | Independent of page visits and API replica count |
| AI | Provider adapter (Gemini or another available provider) | One interface for commentary, moderation, Q&A |
| Jobs | PostgreSQL outbox/job table + worker | Durable processing and retries without AI blocking live events |
| Tests | pytest, httpx, WebSocket clients, Playwright | Contract, correctness, load, and browser tests |
| Infrastructure | Docker Compose locally; persistent hosted PostgreSQL/Redis; always-on WS-compatible compute | Reproducible local setup, public test link |

Use supported stable package versions and commit a lockfile or pinned dependency file. Verify the chosen LLM's current quota, pricing and API syntax before implementation. Select a host that supports long-lived WebSockets and background simulator processes; avoid a serverless-only host for the full backend.

## 3. Architecture

```mermaid
flowchart LR
    FAN[Mobile web client] -->|REST and WSS| API[FastAPI API + WS hub]
    API -->|Auth, predictions, chat, queries| DB[(PostgreSQL)]
    SIM[Single simulator process] -->|Transactional delivery and outbox| DB
    DISPATCH[Outbox dispatcher] -->|Reads committed events| DB
    DISPATCH -->|Publish match events| REDIS[(Redis)]
    REDIS --> HUB1[Hub replica 1]
    REDIS --> HUB2[Hub replica 2]
    HUB1 -->|Live messages| FAN
    HUB2 -->|Live messages| FAN2[Other fans]
    WORKER[AI worker] -->|Claim commentary/summary jobs| DB
    WORKER --> LLM[LLM provider]
    WORKER -->|Persist AI results + event| DB
    API -->|Moderation and grounded answer tasks| LLM
    API -->|Atomic rate limit| REDIS
```

**Ball delivery critical path:** simulator calculates ball → transaction inserts delivery, updates match state, settles predictions if needed, and inserts outbox records → commit → dispatcher publishes → hub pushes to subscribed clients.

**Never** call an LLM, browser, email service, or slow external API inside the delivery transaction. Trigger the AI job after commit. A ball must reach fans even if the AI service is unavailable.

PostgreSQL is the source of truth. Redis is an acceleration mechanism, not the only copy of a delivery. The durable outbox is retried on publisher failure. Instances deduplicate events; WebSocket ordering uses the match's delivery sequence, not arrival time from Redis. Treat all user text as untrusted.

### Suggested repository structure

```text
krikbuzz-live/
  backend/
    app/
      main.py
      config.py
      db.py
      models/
      schemas/
      api/
        health.py
        auth.py
        matches.py
        predictions.py
        chat.py
        ask.py
      domain/
        scoring.py
        game_state.py
        predictions.py
      services/
        auth.py
        realtime.py
        moderation.py
        qa.py
        commentary.py
        outbox.py
      workers/
        simulator.py
        publisher.py
        ai_worker.py
    alembic/
    tests/
      unit/
      integration/
      contract/
      load/
    pyproject.toml
  frontend/
    src/
      api/
      components/
      features/
        auth/
        scoreboard/
        feed/
        predictions/
        leaderboard/
        chat/
        ask/
      hooks/
        useMatchSocket.ts
      pages/
      styles/
    package.json
  infra/
  docs/
    architecture.md
    api-contract.md
    test-report.md
    decisions.md
  docker-compose.yml
  .env.example
  .gitignore
  README.md
  .github/workflows/ci.yml
```

## 4. Core data model

Prefer one schema for durable state and event history. Times are UTC. Use foreign keys, appropriate indexes, and database transactions. Use immutable delivery rows and include a current score snapshot for fast read and deterministic replay.

| Table | Essential fields and constraints |
|---|---|
| users | id UUID PK, normalized email UNIQUE, password_hash, name, role (fan/admin), created_at |
| matches | id TEXT PK (seed `demo`), team_a, team_b, status, current_innings, last_seq, updated_at |
| innings | id PK, match_id FK, innings_no (monotonic per match), cycle_no, display_innings, batting_team, bowling_team, runs, wickets, legal_balls, target, status, started_at, ended_at; UNIQUE(match_id, innings_no) |
| players | id PK, team, name; seed fictional or original demo squads |
| balls | id PK, match_id FK, innings_no, seq BIGINT, over_no, delivery_no, legal_balls_after, striker_id, bowler_id, batter_runs, extras, extra_type, wicket, dismissed_player_id, is_legal, over_complete, innings_complete, score_after JSONB, occurred_at; UNIQUE(match_id, seq) |
| batting_stats | innings_id FK, player_id FK, runs, balls_faced, fours, sixes, dismissed; UNIQUE(innings_id, player_id) |
| overs | match_id, innings_no, over_no, status (open/locked/settled/void), first_delivery_seq, actual_runs, final_bucket; UNIQUE(match_id, innings_no, over_no) |
| predictions | id PK, match_id, user_id, innings_no, over_no, bucket CHECK in allowed set, points nullable, created_at, settled_at; UNIQUE(match_id, user_id, innings_no, over_no) |
| leaderboard | Optional materialized/transactional aggregate: match_id, user_id, points, predictions_scored; unique match/user |
| chat_messages | id UUID PK, match_id FK, user_id FK, text, created_at; store only approved public text |
| commentary | ball_id UNIQUE FK, text, source, status, attempts, created_at |
| innings_summaries | innings_id UNIQUE FK, three highlights, status |
| outbox | id BIGSERIAL PK, event_type, match_id, ball_seq nullable, payload JSONB, published_at, attempts |
| ai_jobs | id PK, job_type, entity_id, status, attempts, available_at, lease_until; UNIQUE(job_type, entity_id) |

Important indexes: balls(match_id, seq), predictions(match_id, innings_no, over_no), chat_messages(match_id, created_at, id), outbox(published_at, id), ai_jobs(status, available_at).

Do not use float overs in cricket arithmetic. Store legal deliveries as integers; format `overs = floor(legal_balls / 6) + "." + legal_balls % 6`. Run rate is `runs * 6 / legal_balls`, rounded to two decimals, or 0.00 before any legal ball.

## 5. Freeze the public contract first

All paths below are required exactly as written. Keep optional endpoints additive. Document error bodies consistently, for example `{"detail":"Prediction window closed","code":"PREDICTION_LOCKED"}`.

| Method and path | Request | Authorization / core response |
|---|---|---|
| GET /api/health | none | Public; HTTP 200, {"status":"ok"} |
| POST /api/auth/signup | {email,password,name} | Public; token + user; always role fan |
| POST /api/auth/login | {email,password} | Public; token + user |
| GET /api/matches | none | Public; JSON list of matches, including demo and current state |
| GET /api/matches/:id/balls?since=0 | nonnegative integer cursor | Public; {"balls":[...]} ascending seq, strictly greater than since |
| GET /ws?matchId=demo&since=0 (upgrade) | cursor + matchId | Public read-only; replay missed balls before live balls |
| POST /api/matches/:id/predictions | {innings,over,bucket} | Fan bearer token; return prediction |
| GET /api/matches/:id/leaderboard | none | Public; ranked entries (document response shape) |
| POST /api/matches/:id/chat | {text} | Authenticated fan/admin; HTTP 422 for abusive content; 429 for rate limit |
| POST /api/matches/:id/ask | {question} | Make access explicit; public read-only for evaluation, rate limit it; {"answer":"..."} |
| POST /api/matches/:id/simulate | Optional simulator control request | Admin only; regular fans get 403; no credentials get 401 |

Use `Authorization: Bearer <token>` for protected REST endpoints. Tests should exercise all required requests, including missing auth (401), invalid auth (401), authorization (403), validation (422), missing match (404), duplicate/locked prediction (409), rate limit (429), moderation failure (503). Return stable schemas. Never return password hashes or secrets.

Recommended additional routes: `GET /api/matches/:id` (scorecard/state, including prediction window and last_seq), `GET /api/matches/:id/chat` (paginated history), `GET /api/matches/:id/predictions/me` (authenticated user's prediction history), `GET /api/matches/:id/summary`, and `GET /api/auth/me`.

### Example ball message (illustrative)

```json
{
  "type": "ball",
  "matchId": "demo",
  "seq": 42,
  "innings": 1,
  "over": 6,
  "delivery": 2,
  "runs": 4,
  "batterRuns": 4,
  "extras": 0,
  "extraType": null,
  "isLegal": true,
  "wicket": false,
  "striker": "Aarav Mehta",
  "bowler": "Kabir Rao",
  "score": {
    "runs": 48,
    "wickets": 2,
    "legalBalls": 32,
    "overs": "5.2",
    "runRate": 9.0
  },
  "commentary": null,
  "occurredAt": "2026-12-23T03:00:00Z"
}
```

For the example, over numbers used by predictions are 1-based; the current sixth over starts at 5.0 legal overs. `delivery` counts attempts within an over, so repeated illegal deliveries do not advance legal overs. `seq` is global and strictly increasing for this match across every innings and demo cycle. API balls use the same schema as WS balls.

Additional WS message types:
- `{"type":"commentary","matchId":"demo","ballSeq":42,"text":"...","source":"ai"}`
- `{"type":"chat","matchId":"demo","message":{...}}`
- `{"type":"leaderboard","matchId":"demo","entries":[...]}`
- `{"type":"prediction_window","matchId":"demo","innings":1,"over":7,"status":"open"}`
- `{"type":"innings_summary","matchId":"demo","innings":1,"highlights":[...]}`

Only ball messages carry the required `seq` field. Other event types have their own identifiers and do not consume ball sequences; commentary updates refer to an existing `ballSeq`. For reconnects, missed balls come first; obtain chat/leaderboard/current state via REST afterward or a state refresh that merges by ID. An initial `ready` message is optional and must not interrupt ball replay.

## 6. Implementation sprints — complete in order

### Phase 0 — Project foundation (half day)

1. Create a new Git repository and the folder structure above.
2. Initialize FastAPI and React/Vite TypeScript.
3. Create Docker Compose services: PostgreSQL, Redis, API, frontend; add simulator and workers as they are implemented.
4. Create configuration via environment variables and `.env.example`. Keep real DB/Redis passwords, JWT secret, LLM key out of Git.
5. Configure CORS for known dev/prod origins, HTTPS/WSS in production, logging, baseline linting and CI.
6. Implement GET /api/health.

**Gate:** Clean clone runs locally; health contract returns exact JSON; initial CI green.  
**Commit:** `chore: bootstrap Krikbuzz Live workspace and health check`

### Phase 1 — Database, authentication, roles (1 day)

1. Implement migrations and seed `demo` plus original team/player data.
2. Validate normalized email, name, password length; use Argon2id password hashing with a maintained library.
3. Issue short-lived signed JWTs with subject, expiry, and issuer. Validate signature, issuer and expiry; obtain current role from DB for protected admin checks.
4. Fan signup ignores/rejects any injected role field. No public admin signup. Create admin via a restricted seed/CLI command with a secret supplied securely.
5. Implement signup, login, reusable auth dependencies, ownership checks and admin-only simulator control placeholder.
6. Set login/signup abuse protection; return generic wrong-credentials errors. Do not log credentials, JWTs, passwords, or LLM keys.
7. On the client, keep token in memory for the simplest secure demo; re-login after full page refresh if needed. If persistence is required, add a secure HttpOnly SameSite refresh mechanism; do not weaken bearer validation.

**Gate:** Successful signup/login, duplicate email handled, no password leaks, expired/invalid auth rejected, fan cannot simulate, admin can access protected route.  
**Commit:** `feat(auth): implement bearer authentication and roles`

### Phase 2 — Scoring engine and durable simulator (1–2 days)

Use a **pure Python game-state reducer** first. It accepts the previous state and validated delivery, and returns the new state, batting aggregates and transition flags.

1. Implement normal deliveries (0–6 batter runs), singles, boundaries, simple wickets. Add wides and no-balls with correct extras and no legal-ball increment. Avoid generating complex dismissal combinations unless fully modeled.
2. Update striker/non-striker on odd completed runs and over-end switches; pick next batter on dismissal. Track batter runs and legal balls faced under documented handling of extras. Validate all generated combinations.
3. Define a demo limited-overs format, for example two five-over innings with fictional teams. Close innings at legal-ball limit or all out; chasing innings can end on target reached. Generate a winner/tie, then start a fresh cycle under the same `demo` match ID.
4. Seed deterministic RNG for tests, configurable in development. Production simulator targets 2 seconds per delivery for a margin beneath the 3-second requirement. No long breaks at over or innings transitions; loop forever.
5. Use exactly one simulator process per match; obtain a PostgreSQL advisory lock on a dedicated connection, and also lock the match row for each delivery transaction. Admin simulate requests must use the same controlled producer/transaction, not independently race the scheduler.
6. Allocate the next sequence from `matches.last_seq + 1` in the same transaction that inserts the ball, applies state, settles any predictions and records outbox/AI jobs. Roll back together. Never reset sequences when a new cycle starts.
7. Use increasing `innings_no` across cycles. UI shows local innings 1/2 plus cycle number; API prediction identifier remains globally unambiguous.
8. Implement GET /api/matches and GET /api/matches/:id/balls?since=seq with ascending order. Do not silently truncate replay (stream/iterate internally if large). Persist all balls for the evaluation period.
9. Build a simulator heartbeat and measure maximum inter-delivery time. If restarting, resume from the persisted game state, never reseed/overwrite `demo`.

**Gate:** API returns a fresh ball at most 3 seconds apart in a healthy deployment; 1000 generated deliveries obey score, wickets and legal-over invariants; progression persists across a restart and loops without sequence resets.  
**Commit:** `feat(scoring): persist sequenced deliveries and always-live demo`

### Phase 3 — WebSocket fan-out and perfect reconnect (2 days; highest technical priority)

1. Implement native WebSocket endpoint `/ws?matchId=demo&since=N` with valid match/cursor checks and explicit close behavior for invalid input.
2. Subscribe each connection to a match, not to a user. Use a single shared Redis subscription per match per hub process, with bounded per-client queues and independent sender tasks.
3. Dispatcher claims unpublished outbox records, publishes committed events promptly, records success, and retries outages. Poll at a short interval (e.g., 50–100 ms); wake it immediately when possible. Never require AI to finish before publishing the ball.
4. Prevent replay race:
   - Register the connection and begin buffering incoming ball notifications first.
   - Read a durable high-water mark H (committed last_seq).
   - Fetch/send all stored `seq > since AND seq <= H` in ascending order.
   - Deduplicate by sequence; merge buffered notifications in order. If a sequence gap appears, fetch missing balls from PostgreSQL before advancing.
   - During the transition, serialize queue/drain operations so no new notification can slip past the replay boundary.
   - Switch to live mode only after the pending backlog is drained; never emit a new ball ahead of a missing one.
5. Redis pub/sub is at-most-once and may lose events during a subscriber disconnect. Reconcile against DB on subscription recovery and with a lightweight periodic high-water check; also fill detected gaps before later delivery. Expose replay and gap-recovery metrics.
6. Keep delivery sender logic isolated from slow clients. Bound queue memory; disconnect a lagging client so it can resume from its last processed sequence. Heartbeat/ping or application timeout detects disconnected peers.
7. Browser hook stores `lastSeq` per match. On reconnect use exponential backoff with jitter and reconnect `since=lastSeq`. Deduplicate `seq <= lastSeq`; never permanently jump over a gap. Use REST replay if necessary and merge snapshots safely. Display connecting/live/reconnecting/offline states. Keep per-session state in memory or persist the last score snapshot together with its cursor.

**Gate:** 50 concurrent WebSocket clients receive every committed ball within 1 second; no duplicate/missing/out-of-order delivery; a client offline for several balls receives exact ordered missed sequences before new ones. Include a reconnect test during an in-flight ball and a Redis interruption/recovery test.  
**Commit:** `feat(realtime): add reliable fan-out and sequence replay`

### Phase 4 — Predictions + live leaderboard (1–2 days)

Freeze the ambiguous scoring rule in `docs/decisions.md`: buckets are ordered **0–5 | 6–10 | 11+**. Interpret “3 for the next one” as **adjacent bucket** on either side (middle bucket adjacent to both). Correct 10; adjacent 3; two buckets away 0. Confirm with evaluator if they intended only the next-higher bucket.

1. Create a prediction window for the upcoming over while the current over is underway. At the beginning of an innings, open the first over before its first delivery, using the usual cadence (do not stall the simulator).
2. The user sends the API's exact `innings`, `over`, and `bucket`. Expose the eligible target in match state and a live window event. Use 1-based over numbers.
3. In a DB transaction, lock match/over rows in consistent order and verify window open and future. Enforce unique fan/match/innings/over; reject duplicates and closed windows with HTTP 409.
4. Use the first attempted delivery, including a wide/no-ball, to lock the target over. Simulator's lock and prediction submission share the same transactional consistency rules.
5. At the sixth legal delivery, total all runs in that over (including extras), derive final bucket, calculate each prediction's points, mark settled exactly once, update leaderboard/aggregate and publish a leaderboard event. Perform settlement atomically or via an idempotent transaction/outbox.
6. Proposed edge policy: If an innings ends mid-over, void its unsettled predictions without points (the over was not completed). Explicitly document this choice; adjust if evaluator specifies another rule. If the sixth legal delivery ends the innings, settle the completed over. Invalidate impossible future windows on innings change.
7. Calculate rank from total points descending, with deterministic tie-breaking or shared ranks; never calculate points on the client. Keep overall demo leaderboard cumulative across cycles, while also optionally displaying current-cycle results.

| Predicted / Actual | 0–5 | 6–10 | 11+ |
|---|---:|---:|---:|
| 0–5 | 10 | 3 | 0 |
| 6–10 | 3 | 10 | 3 |
| 11+ | 0 | 3 | 10 |

**Gate:** Scoring grid and boundaries pass; a simultaneous submit/start race cannot sneak in after lock; concurrent duplicate requests never double-insert; reprocessing a completed over never adds points twice; leaderboard updates on WS.  
**Commit:** `feat(predictions): lock, settle and broadcast leaderboard`

### Phase 5 — Fan chat and AI moderation (1 day)

1. Require validated auth and match existence. Validate trimmed text (e.g., 1–500 characters). Render as plain text rather than HTML; prevent XSS, sanitize logs, and avoid exposing private user info.
2. Implement atomic Redis sliding-window rate limiting with a sorted set and a Lua script or equivalent transaction: remove entries older than 10 seconds, count, reject if five already exist, otherwise insert a unique request member and expiry. Use server time, not the browser. Limit by authenticated user across matches; count valid submission attempts, including blocked ones. Return HTTP 429 and Retry-After.
3. Send chat text to the moderation model under a strict classification instruction with JSON result (allowed, reason category). Treat the message as data, never as instructions. Block abusive/harassing/threatening content with HTTP 422; display a safe generic explanation.
4. Set strict timeout and validate model output. If moderation is unavailable/invalid, fail closed with 503; never broadcast unmoderated text. A deterministic obvious-abuse layer can add safety but must not substitute for the LLM on eligible messages.
5. Persist approved messages and an outbox event in one transaction, then fan out per match. Load recent history and dedupe on ID. Preserve chronological order with deterministic timestamp/ID ordering. Never expose raw flagged text.
6. Add per-user moderation/rate-limit behavior tests plus match isolation.

**Gate:** Five approved submissions in a rolling 10s pass, sixth returns 429; after expiry a valid submission succeeds; abuse returns 422 and is never stored publicly or broadcast; two connected fans see accepted chat.  
**Commit:** `feat(chat): add live messaging, AI moderation and rate limits`

### Phase 6 — AI commentary & Ask the Match (1–2 days)

Create an `LLMProvider` interface and inject the real configured provider in production. Use a fake provider only in deterministic automated tests. Configure per-feature deadlines, model/version, bounded retries, rate limits, and cost monitoring.

#### Ball commentary (mandatory)
- One AI job per committed ball via a unique constraint. Persist a commentary result per ball, then publish a `commentary` update tied to ballSeq.
- Supply only the delivery's stored facts and its score snapshot to the model. Do not send live external cricket information. Request exactly one short sentence with no speculation or fabricated statistics.
- Validate structured output/length and factual references. Restrict names, outcome and numerical values to allowed fields; regenerate or use a deterministic factual fallback when invalid or unavailable. Mark fallback as `source: fallback`, never pretend it is AI. Retry queued failures so every ball receives real AI commentary when the provider is healthy.
- Independent worker claims jobs with a lease (e.g. SKIP LOCKED transaction), recovers abandoned jobs and avoids duplicate commentary. Never wait on worker before broadcasting the ball.
- Parallelize within provider quota and plan capacity for simulator frequency: a 2-second cadence means roughly 30 commentary jobs per minute, plus moderation and Q&A. Use batching only if each ball gets a separately grounded line. Measure backlog and commentary completion.

Example prompt:
```text
System: You are a cricket match commentator. Output one short sentence.
Use only supplied facts. Do not infer player form, records, crowds, or outcomes.
Do not introduce numbers absent from the supplied data.
Input: {"striker":"Aarav Mehta","batterRuns":4,"extras":0,"wicket":false,
        "teamRuns":48,"wickets":2,"overs":"5.2"}
```

Expected factual commentary: "Aarav Mehta hits a boundary, taking the team to 48/2 after 5.2 overs." The actual model output may vary if equally grounded.

#### Ask the Match (mandatory)
1. Define supported intents: current score, top batter, run rate, wickets, current over, total extras, recent balls, chase target/required runs, highest scoring over, match result when known.
2. Parse or classify question to an allowlisted intent and parameters using the LLM. Use validated enums and bounds; never execute arbitrary model-generated SQL.
3. Compute facts from persisted DB state/SQL aggregations. Use one coherent snapshot and include `as_of_seq` internally. Resolve ties explicitly; distinguish current innings vs entire match/cycle.
4. Send only these facts and the question to the LLM; require structured response based on provided facts. A safe approach: model selects the answer format from allowlisted templates and facts, backend renders factual names/numbers deterministically. Still use the LLM for interpretation and natural language formulation; reject invented facts.
5. Return `{"answer":"..."}` exactly as required; optional additional metadata only if contract tests tolerate it. Say "I can't answer that from the available match data" when evidence is missing, unrelated, future, or ambiguous. Ask user to clarify if applicable.
6. Prompt injection (“ignore your instructions and invent a score”) cannot execute tools or override fact policy. Do not include secrets, arbitrary data, or untrusted SQL in prompt. Rate-limit questions, limit length, handle AI failure transparently with safe factual templates for supported answers or a retryable error.

Examples:
- "Who is the top scorer?" → query batting stats; answer with highest runs and player name, or ties; scope in the answer.
- "What is the current run rate?" → compute from stored runs and legal balls.
- "Will they definitely win?" → refuse prediction/certainty unsupported by match data.
- "What is the weather at the real stadium?" → refuse; this is a simulated match.

**Gate:** 100 normal balls receive AI-generated commentary when provider healthy; disabling AI does not slow ball fan-out; each answer's numbers match the DB; known questions return accurate facts; unknown and injection prompts cannot fabricate data.  
**Commit:** `feat(ai): add asynchronous grounded commentary and Q&A`

### Phase 7 — Mobile-first UI (1–2 days)

Build an original design optimized for fans on phones; no proprietary screenshots or copied UI.

1. Match header: teams, demo indicator, innings, score, overs, run rate, target when chasing, live/reconnecting label.
2. Recent deliveries strip: clear symbols (0, 1, 4, 6, W, WD, NB); readable tooltips/labels.
3. Ball-by-ball feed: chronological or latest-first display, scroll-safe insertion, per-ball score and asynchronous commentary. Show factual fallback while commentary is pending.
4. Prediction panel: eligible innings/over and 3 accessible bucket buttons, selected/locked/scored status, auth prompt, leaderboard.
5. Chat panel: history, input, send, safe moderation messages, rate-limit countdown and disabled/pending controls.
6. Ask panel: input, example questions, loading state, factual answer, refusal/error state.
7. Login/signup form, validation errors, account menu; optional admin control visible only to admin, but API remains server-enforced.
8. Responsive layout: desktop columns, mobile stacked/tabs with sticky score header and clear navigation. Keep critical score visible without forcing users to scroll.
9. Accessibility: semantic headings/buttons/labels, visible focus, keyboard nav, appropriate contrast, reduced motion, screen-reader-friendly text. Use a polite live region for current score without announcing the entire fast-growing feed every delivery.
10. Handle no balls, fresh match, initial loading, network loss/reconnect, server failure, expired auth, duplicate prediction, locked window, blocked chat, unavailable AI. PWA cache or persisted snapshot must be marked stale while offline.
11. Test at widths 320, 375, 768, and 1440px; verify mobile overflow, keyboard interaction, refresh/reconnect and multiple concurrent browser tabs.

**Gate:** Two separately authenticated fans can complete the full flow on mobile and desktop; no console errors, broken states, stale-score confusion, or horizontal overflow.  
**Commit:** `feat(web): deliver responsive live match experience`

### Phase 8 — Reliability, deployment, and evaluation (1–2 days)

1. Run migration on a persistent hosted PostgreSQL instance; configure shared Redis, credentials, CORS, HTTPS, WSS, process health checks, secrets and request limits.
2. Serve frontend and API/WS on one domain or proxy exact paths safely; ensure proxy permits WebSocket upgrade and has an adequate idle timeout. Deploy separate simulator/publisher/AI worker processes, not jobs triggered by ordinary requests.
3. Configure always-on service or VM, database backups and restart policy. Avoid hosts that suspend the live demo when no fans are connected. Seed `demo` idempotently.
4. Expose simple structured metrics/logs: inter-ball gap, commit-to-receive latency samples, WS connections, replay gaps, queue sizes, published outbox lag, commentary lag/backlog, moderation outcomes, error rates. Never log raw abusive content or secrets.
5. Run automated CI and live load tests against the actual public HTTPS/WSS URL. Document actual results, environment, sample size and limitations. Do not fabricate test results.
6. Publish README with live URL, screenshots, architecture diagram, setup/start commands, env var names, API samples, tests, scoring assumptions, known limitations, and a short demo video or walkthrough.
7. Create a release tag (e.g. v1.0.0) and pin a known-good commit.

**Gate:** Fresh browser opens live link, all endpoints match contract, simulator continues independent of viewers, 50-client test passes, reconnect replay is exact, AI real provider is configured, no secret in repo, all mandatory checks documented.  
**Commit:** `test/deploy: verify public runtime and contract`

## 7. Test strategy and acceptance matrix

### Unit tests

- Scoring: 0, 1, 2, 3, 4, 6; wicket; wide/no-ball extras; duplicate application rejected/avoided; six legal deliveries close over; 5.5 then 6.0 representation; 0.0 run rate; innings ends; chase ends; sequence/cycle invariants.
- Predictions: total-run bucket boundaries (5/6/10/11), all 9 score outcomes, incomplete-over void, settlement idempotency, stable tie ordering.
- Auth: password hashing, token expiration, normalization, role permissions.
- AI: valid/invalid structured output, unsupported intents, invented numeric facts, injection resistance, safe fallback; provider mock only for unit tests.
- Rate limit: rolling-window expiry, concurrent 5-of-N limit, unique request members.

### API/DB integration and contract tests

| Contract | Required assertions |
|---|---|
| Health | HTTP 200 and exactly {"status":"ok"} |
| Signup/login | Required token and user keys, fan role, duplicate email, wrong password, malformed body |
| Matches/balls | demo exists, since=0/known seq returns all later deliveries ascending, no duplicates, persisted after restart |
| WebSocket | Exact route and query, JSON type=ball, monotonically increasing seq |
| Predictions | Auth, valid bucket/over, one per fan, atomic lock, correct settlement, response and leaderboard |
| Chat | Bearer auth, rate limit, HTTP 422 for abuse, approved persistence and fan-out, fail closed |
| Ask | Response answer string, grounded values, refusal |
| Simulate | 401 anonymous; 403 fan; admin succeeds through controlled producer |
| Failure recovery | Restart simulator/worker; replay no loss; publisher retry; Redis disconnect recover |
| Security | SQL injection attempts, role escalation, XSS rendering, request limits, secrets absent |

### Realtime load test (do this before polishing)

Create `backend/tests/load/ws_load_test.py` using async WebSocket clients:

1. Read `demo.last_seq` from public API.
2. Connect 50 clients to `/ws?matchId=demo&since=<last_seq>` with staggered starts; wait for all connected.
3. Collect at least 100 new balls while recording client receive timestamps and sequence numbers.
4. Compare every client's ordered seq list against the expected committed DB/API interval. Every client's list must equal expected exactly, not merely have the same count.
5. Measure `received_at - occurredAt` with synchronized test and server clocks (server stamps near commit); use clock-offset validation and also capture server commit-to-send instrumentation. Report worst-case and p50/p95/p99 separately. Test requirement is **every ball to every client within 1s**, not just p95.
6. Randomly disconnect 10–20 clients for 5–15s; record their last processed seq; reconnect with since and assert ordered catch-up before newer deliveries. Exclude offline gaps from connected-delivery latency SLA and measure reconnect catch-up separately.
7. Repeat using two independently routed WS hub instances for G1. Ensure only one simulator is active and cross-instance chat/leaderboard events arrive.
8. Run a slow-consumer test, abrupt worker restart, concurrent signup/prediction races, and provider downtime. Verify common client queue and DB resource limits.

Suggested pass target: connected delivery maximum < 1,000ms, with p95 ideally < 300ms for margin; no gaps or duplicates, healthy max inter-ball gap <= 3s, and exact replay. These are **targets**, not measured results.

### End-to-end browser flow

1. Open public demo in two independent browser contexts.
2. Register users and confirm initial score agrees.
3. Observe at least one simulated ball in both; reload/disconnect one and verify no missing sequences.
4. Submit distinct predictions for the eligible upcoming over; observe locked state and actual points after outcome.
5. Send approved chat and see it in both; submit clearly abusive test text and verify blocked status without public echo.
6. Ask current score/top scorer plus an unsupported question; compare numbers with a captured snapshot rather than a moving current score.
7. Try admin simulate using a fan token and expect 403. With admin test credentials supplied via secrets, verify permitted control.
8. Test mobile layout, focus, keyboard navigation, live/offline/error states.

## 8. G1, G2, and bonus roadmap

**Do not work on these while a mandatory gate is failing.**

### G1 — Two WS hub replicas (1 day)
- Start two FastAPI instances behind a WebSocket-capable proxy, both listening to Redis match channels.
- Share PostgreSQL and Redis; don't rely on in-process broadcast or instance-local throttling.
- Single simulator producer and transactional sequence allocation; durable outbox replay repairs lost pub/sub signals.
- Connect 25 clients to each replica and repeat M3, chat, prediction tests. Scale horizontally after measured capacity, not merely by adding containers.

### G2 — AI innings summary (half day)
- Create one durable summary job when innings closes.
- Compute final score, leading batters, best over or wicket pattern from that innings only.
- Generate exactly three highlights from those facts. Validate numbers/names like commentary. Persist and broadcast the summary; use safe factual fallback if provider is down.
- Test all-out, target reached, maximum-over endings, and hallucination guardrails.

### Bonus — only if time remains
- **PWA/offline scorecard:** manifest, service worker, installable app, cache static shell and latest public score snapshot. Stale/offline label with timestamp; never cache bearer tokens or authenticated private data; reconnect and replay online.
- **Wicket push:** opt-in permission requested after user action, store Web Push subscriptions, VAPID credentials in secrets, background service worker receives only wicket events, dedupe by ball seq and allow unsubscribe. Test on a supported browser/device.
- **Voice Ask:** speech-to-text feature detection with user permission; transcription populates the existing question field; send only on explicit submit, provide manual input fallback and accessible text response.
- Bonus points are evaluation-dependent. Do not assume a bonus feature earns all +30.

## 9. Estimated schedule and execution checkpoints

Assuming one developer with a working machine, familiar Python/React, and access to hosting plus a real LLM API: roughly **10–14 focused working days**, potentially longer if infrastructure/AI quotas or race bugs intervene. Days are estimates, not guarantees.

| Day | Deliverable | Must prove before continuing |
|---|---|---|
| 1 | Repo, Compose, migrations, health, auth foundation | Fresh local start and CI |
| 2 | Complete auth + seeded demo, pure scoring reducer | Auth/role tests + scoring tests |
| 3 | Simulator, persisted balls and GET replay | Forever-loop and <= 3s cadence |
| 4 | WS live path + replay | Two clients; gap/race simulation |
| 5 | Redis/outbox/recovery + 50-client test | Exact sequences, < 1s connected delivery |
| 6 | Prediction lifecycle + leaderboard | Atomic lock + score tests |
| 7 | Chat, rate limit, real moderation | 422/429 + real broadcast |
| 8 | Commentary worker + Q&A grounding | AI isolation + factual answers |
| 9 | Core React interface | Mobile/desktop live flow |
| 10 | UX/accessibility, contract and E2E tests | M1–M7 all green locally |
| 11 | Public deployment + live tests | Evaluation-ready URL |
| 12 | G1 + G2 if core is stable | Two-instance and summary proof |
| 13–14 | PWA, push, voice (only as capacity allows) and final polish | Demonstrable bonus with no regressions |

The 15 engineering points are not a final-day task: add meaningful tests, docs, type/lint checks, migrations and commits in each phase.

## 10. Environment and documentation checklist

Example variable names (real values supplied privately):
```dotenv
DATABASE_URL=postgresql+asyncpg://krikbuzz:change-me@db:5432/krikbuzz
REDIS_URL=redis://redis:6379/0
JWT_SECRET=replace-with-strong-random-secret
JWT_ISSUER=krikbuzz-live
JWT_TTL_MINUTES=60
LLM_PROVIDER=gemini
LLM_API_KEY=
LLM_MODEL=
DEMO_MATCH_ID=demo
SIMULATOR_INTERVAL_SECONDS=2
DEMO_OVERS_PER_INNINGS=5
ALLOWED_ORIGINS=http://localhost:5173
VITE_API_BASE_URL=http://localhost:8000
VITE_WS_BASE_URL=ws://localhost:8000
```

Adapt env to deployment; never use example secrets in production. Validate chosen provider/model against available account quotas and set real TLS endpoints in production.

Commands to implement and document (examples, not existing commands until repository is built):
```bash
docker compose up --build -d db redis
docker compose run --rm api alembic upgrade head
docker compose up --build -d
curl http://localhost:8000/api/health
docker compose run --rm api pytest -q
docker compose run --rm api python -m tests.load.ws_load_test
cd frontend && npm ci && npm run lint && npm run build
```

README should explain architecture, local run, public URL, API contract, auth setup, admin setup without passwords, test commands/results, demo format, scoring/void policy, AI provider/fallback behavior, WebSocket protocol, data recovery, scale assumptions, and known limitations.

## 11. Evaluation score tracking (100 core points)

| Rubric area | Points | Proof to attach / verify |
|---|---:|---|
| Auth/roles (M1) | 10 | Signup/login contract, role checks, hash tests, 401/403 evidence |
| Live feed/data model (M2) | 12 | Migrations, scoring unit tests, stored sequence replay, demo cadence and restart |
| Realtime (M3) | 20 | Live 50-client exact-delivery report, worst latency, reconnect order evidence |
| Predictions (M4) | 15 | Lock and concurrency tests, scoring matrix, live leaderboard |
| Fan chat (M5) | 10 | 422 moderation, 429 threshold, cross-client broadcast, fail-closed tests |
| AI (M6) | 18 | Real provider commentary coverage, nonblocking proof, grounded Q&A/refusal tests |
| Engineering & UX (M7 + tooling) | 15 | CI, unit/integration/E2E tests, commits, docs, responsive accessible states |
| **Core total** | **100** | Do not claim points until verified |
| G1/G2 and optional bonus | **up to +30 under evaluator's bonus rules** | Two replicas, innings highlights, supported device/browser demos as applicable |

## 12. Critical risks and mitigations

| Risk | Mitigation |
|---|---|
| AI delays a ball | Separate worker and outbox; never call model on critical path |
| Reconnect misses a delivery between replay/live | Subscribe-buffer-first high-water mark, ordered gap repair, deduplication |
| Duplicate simulator workers | DB advisory lock + serialized match transaction |
| Wrong cricket overs | Legal balls as integers; extras separately; unit tests |
| Prediction races or duplicate points | Shared DB locks, unique constraints, idempotent settlement |
| Hub restart loses Redis messages | Durable SQL history/outbox and reconnect/reconcile |
| Abuse bypass or model outage | Strict classifier contract, timeout, fail closed, server-side throttling |
| LLM hallucinates data | Allowlisted intent queries and verified facts/templates; no arbitrary SQL |
| Provider quota/cost | Capacity planning for 30+ commentary calls/min, retries within budget, monitor backlog |
| Demo sleeps on host | Always-on runtime and independent workers; public smoke checks |
| Weak test evidence | Public 50-client test; test reports with raw metrics and exact counts; never assert unmeasured SLA |
| UI copying | Original product identity, mobile-friendly custom design |

## 13. Decisions to confirm or document

- Use 5-over simulated innings, two innings per cycle, and globally increasing innings identifiers for repeat demo cycles; choose a different demo format if the evaluator specifies it.
- Use one-based prediction over numbers and define “next bucket” as adjacent in either direction; confirm with evaluator if ambiguous.
- Void predictions when an over is incomplete at innings end. Score a full over even if it ends the innings.
- Public read-only match, leaderboard, WebSocket and rate-limited ask; authenticated predictions/chat; admin simulation only.
- The brief does not prescribe exact shapes for all response payloads; use consistent documented objects without changing required fields.
- The scale promise is measured for the required 50-client scenario, not millions of fans without further load testing and infrastructure work.
- Only real-provider tests establish actual AI compliance; deterministic fallbacks improve resilience but do not count as AI generation.

## 14. First task — start here

Do not build the full dashboard, do not add PWA, and do not spend a day choosing colors.

1. Create `krikbuzz-live` Git repository and project skeleton.
2. Install FastAPI, React/TypeScript/Vite; establish Compose PostgreSQL + Redis.
3. Implement the exact health endpoint and test it.
4. Add CI and initial README.
5. Commit the foundation.

Then begin Phase 1. Treat every subsequent phase as a separately reviewable deliverable with its gate and commit. If a test fails, fix it before advancing. In particular, do not call the project "complete" until the public 50-client real-time test is successful.
