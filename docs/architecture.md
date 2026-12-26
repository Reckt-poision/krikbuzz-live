# Krikbuzz Live architecture

```mermaid
flowchart LR
  Fan[React / PWA client] --> API[Express API: auth, predictions, chat, Ask]
  Fan <-->|ordered WebSocket replay and live balls| Hub[WebSocket hubs]
  API --> PG[(PostgreSQL: balls, scores, jobs, events)]
  Hub --> PG
  Sim[Independent simulator / single advisory-lock owner] -->|atomic delivery + outbox + AI jobs| PG
  Publisher[Publisher daemon] --> PG
  Publisher -->|wakeups| Redis[(Redis)]
  Redis --> Hub
  AI[AI worker: commentary + innings summaries] --> PG
  AI --> Gemini[Gemini]
  API --> Gemini
  Publisher -->|leased committed wicket jobs / VAPID| Push[Browser push service]
  Push --> SW[Service worker / notification]
  SW --> Fan
```

Every delivery is committed before fan-out. Redis carries wakeups, while PostgreSQL is authoritative; periodic SQL reconciliation repairs missed wakeups. Each client's delivery sequence is independent of the match-event cursor. Reconnect replay is serialized before live deliveries. The simulator persists state and a globally increasing sequence across cycles and continues with zero viewers.

Commentary and exactly-three-highlight innings summaries run outside scoring transactions. Model sentences use source-bound facts and pass validation before publication; invalid drafts are retried. Ask uses fixed SQL snapshots and model intent classification, then returns server-owned numerical answers. Chat is persisted only after a validated moderation decision; rate limits are shared through Redis.

The publisher runs notification delivery concurrently with the outbox loop. Push subscriptions require authenticated fan opt-in; a match-row snapshot prevents historical notifications. Durable receipt IDs in the service worker deduplicate provider retries. Push is best effort: expired subscriptions are removed, old wickets expire, and notification failure never blocks scoring.

The production service worker caches only the public shell. A bounded public scorecard/feed snapshot supports offline display; API/auth/chat/private data never enter its cache. Authentication tokens remain in memory. Native single-host and CI container evidence do not establish public deployment or public latency.


## Admin-created fixture simulations

Migration 013 adds persistent managed/enabled flags without changing existing match records. Admin controls serialize on the match row and a short shared control lock. The simulator daemon discovers up to four enabled fixtures; each has its own advisory ownership lock, persisted RNG/scoring state, sequence, outbox and AI jobs. Pausing fences any in-flight producer transaction through the same row lock. Resuming continues the stored state; a completed two-innings fixture cannot restart. The demo remains independently owned and continues cycling.

Squad preparation is explicit: it fills missing places with clearly named simulation players while preserving existing players and started squads. The first eleven players form the XI; preferred bowling roles are used first, with other XI members eligible where necessary. HTTP legacy writes are denied for managed matches. The match centre polls its public list every two seconds to discover fixture/status changes; each open custom live scorecard uses ordered WebSocket replay for deliveries and refreshes stored figures independently.
