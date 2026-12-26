# Krikbuzz Live architecture

The application uses React/Vite, Express ESM, PostgreSQL on Neon, native WebSockets and Upstash Redis. Vercel hosts one container web service and independent simulator, publisher and AI daemons. The current public site is https://krikbuzz-live-arena.vercel.app. The [submission checklist](SUBMISSION_CHECKLIST.md) distinguishes deployed checks from historical and untested cases.

## Components and data flow

```mermaid
flowchart LR
  Browser[React fan and admin UI / PWA] -->|REST| API[Express API]
  Browser <-->|ordered replay and live balls| Hub[WebSocket hub]
  API --> DB[(Neon PostgreSQL)]
  Hub -->|authoritative history and reconciliation| DB
  Simulator[Simulator daemon / per-match ownership] -->|atomic ball, score, jobs, outbox| DB
  Publisher[Publisher daemon] -->|claim committed outbox| DB
  Publisher -->|wakeups| Redis[(Upstash Redis)]
  Redis --> Hub
  API -->|shared limits| Redis
  AI[AI daemon / commentary and recaps] <--> DB
  AI --> Gemini[Gemini structured JSON]
  API -->|moderation, freeform intent, voice| Gemini
  Publisher -->|future wicket push| Push[Web Push service]
  Push --> SW[Service worker]
  SW --> Browser
```

Neon is configured through the sensitive `DATABASE_URL_UNPOOLED` variable. Verified TLS and a direct connection are required: session advisory locks must survive across transactions. Native development retains its own PostgreSQL settings. Private provider configuration is transported through a sensitive Vercel variable and materialized as a restricted runtime file; actual environment files are excluded from Git and images.

## Data model

The sixteen [versioned migrations](backend/migrations) are authoritative. The main relationships are:

```mermaid
erDiagram
  TEAMS ||--o{ PLAYERS : contains
  TEAMS ||--o{ MATCHES : participates
  MATCHES ||--o{ INNINGS : contains
  INNINGS ||--o{ DELIVERIES : records
  DELIVERIES ||--o| BALLS : durable_event
  INNINGS ||--o{ SCORECARDS : player_figures
  PLAYERS ||--o{ SCORECARDS : contributes
  MATCHES ||--o{ PREDICTION_OVERS : locks_and_settles
  PREDICTION_OVERS ||--o{ PREDICTIONS : receives
  USERS ||--o{ PREDICTIONS : submits
  MATCHES ||--o{ CHAT_MESSAGES : contains
  USERS ||--o{ CHAT_MESSAGES : sends
  MATCHES ||--o{ OUTBOX : commits
  MATCHES ||--o{ MATCH_EVENTS : emits
  BALLS ||--o{ AI_JOBS : schedules
  BALLS ||--o| COMMENTARY : annotates
  INNINGS ||--o| INNINGS_SUMMARIES : summarizes
  USERS ||--o{ PUSH_SUBSCRIPTIONS : owns
  PUSH_SUBSCRIPTIONS ||--o{ PUSH_DELIVERIES : receives
  BALLS ||--o{ PUSH_DELIVERIES : triggers
```

| Storage | Important fields and invariants |
| --- | --- |
| `users` | Unique identity, Argon2 password hash, current server-enforced role. Bearer tokens are short lived and kept in browser memory. |
| `matches`, `innings` | Persistent scoring/RNG state, legal-ball totals, global per-match sequence, producer heartbeat and managed simulation flags. |
| `matches.simulation_queued_at`, `match_rotation` | Durable first-in-first-out manual requests, prioritized before random pairings. One custom fixture can be live; a paused match retains its place. |
| `deliveries`, `balls`, `scorecards` | Stored player figures and a unique `(match_id, seq)` ball event. Overs are derived from integer legal balls. |
| `prediction_overs`, `predictions` | Unique over identity and one prediction per fan per over. The first attempted delivery locks submission; settlement awards 10/3/0 points exactly once. Partial overs are void. |
| `chat_messages`, `chat_restrictions` | Only AI-approved text is stored. Restrictions are rechecked after moderation and before commit. |
| `outbox`, `match_events` | Transactional notification publication, separate event cursors and prerequisite ball sequences. |
| `ai_jobs`, `commentary`, `innings_summaries` | Durable jobs with leases, retries and fencing tokens; unique saved results prevent duplicate publication. Summaries contain exactly three grounded highlights. |
| `push_subscriptions`, `push_deliveries`, `push_cursors` | Fan opt-in, committed future wicket selection, deduplication and retries. |
| `admin_actions`, `worker_heartbeats`, `schema_migrations` | Audit trail, operational readiness and checksummed migration history. |

## Ordering and correctness

The simulator owns a per-match advisory lock. A transaction serializes the match row and commits a delivery, updated player/innings totals, its sequence-bearing event, AI jobs and outbox work. No AI call runs inside that scoring transaction.

Redis transports wakeups rather than authoritative payloads. Each socket has one serialized SQL sender and its own accepted ball cursor. Reconnection drains every missed ball in ascending order before live traffic; match events use a separate cursor and wait for prerequisite balls. Bounded pages, send timeouts and backpressure protect the API. SQL reconciliation repairs missing wakeups.

Admin queue, pause, resume and random rotation use the same control lock order. Queue requests do not interrupt the current match or reset a completed result. A restarted simulator discovers persisted requests even when random rotation is disabled.

## AI and trust boundaries

Gemini classifies moderation/intent and proposes structured commentary or recap text. Fixed SQL snapshots supply match numbers. Standard built-in match questions use those snapshots directly; freeform supported questions use Gemini intent classification. Unanswerable or injected requests are refused. Invalid generated claims are rejected, and provider failure never accepts unmoderated chat. Exact repeated chat text can reuse a validated decision for 60 seconds; failures are not cached and changing the model or credential clears that cache.

See [AI_USAGE_LOG.md](AI_USAGE_LOG.md) for purposes, actual function identifiers, models, validation and the current provider quota blocker. The application uses the Gemini JSON API, not an arbitrary model-executed SQL tool.

## Trade-offs and limits

| Choice | Benefit | Cost or limitation |
| --- | --- | --- |
| SQL as the source of truth; Redis as wakeups | Restart recovery and durable replay remain possible after notification loss. | Reconciliation adds SQL work; connection pools and per-client backpressure must remain bounded. |
| Session advisory locks with direct Neon connections | Prevent duplicate producers and preserve ownership across transactions. | Transaction-mode poolers cannot provide the required lock lifetime. |
| Separate daemons for continuous work | Simulation, retries and push delivery continue without viewers. | Continuous runtime and memory usage count against hosting allowances. |
| Structured, validated AI and SQL-owned numbers | Prevent fabricated score statistics and keep scoring independent of provider latency. | Quota exhaustion blocks new moderation, freeform classification and voice transcription; commentary/recap jobs remain pending. |
| Explicit queue before random rotation | A chosen custom fixture cannot lose its next-up slot to a random pairing. | A paused current match requires operator intervention before queued matches advance. |
| In-memory login tokens | Tokens are excluded from persistent browser storage and offline caches. | Refresh requires signing in again. |
| Public-only offline snapshots | Scorecards remain readable without caching private chat or account data. | Offline actions cannot submit predictions, chat or questions. |
| Browser push and recorded voice | Adds background wicket alerts and accessible question entry. | Browser permissions/provider support vary; physical device and microphone coverage remains incomplete. |

The earlier full audit and the restored deployment are separate snapshots. A previous 50-client/120-second public gate passed on the prior replacement project; the recreated project has a successful fresh-browser check and a smaller ordered replay/live recheck. These are not interchangeable load results. Secret history cleanup and incomplete AI/device acceptance remain submission blockers. A replacement Gemini project key passes limited checks; further provider testing is deferred to conserve hackathon quota.
