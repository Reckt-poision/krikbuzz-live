# Phase 5: match chat and real AI moderation

`POST /api/matches/:id/chat` requires fan/admin bearer auth and `{text}` containing 1–500 trimmed characters. `GET /api/matches/:id/chat` is public and returns the latest 50 approved messages, oldest first, as `{messages:[{id,user_id,name,text,created_at}]}`. Private emails, tokens and moderation inputs are not exposed.

Redis uses an atomic sorted-set Lua operation with server time to allow five valid submission attempts per user in a rolling ten seconds, across matches. Each admitted attempt has a unique member; rejected AI messages still consume their slot. The sixth returns 429 with `Retry-After`. Redis unavailability returns 503, never unlimited access.

Every admitted message is classified by real Gemini. The text is untrusted JSON data under a separate system instruction; strict structured output must contain a coherent boolean/category. Abuse or the provider's safety rejection returns 422. Invalid output, transport failure, deadline exhaustion or moderation saturation returns 503. Unchecked or rejected text is never inserted into public history or events.

The user authorized testing a faster Gemini model after Hydrogen returned 503 and timed out even with a 30-second deadline. The ignored configuration now selects `gemini-3.5-flash-lite`, with minimal thinking for this classification task. See the [official model documentation](https://aistudio.google.com/docs/models/gemini-3.5-flash-lite). The model/key are read exclusively from ignored `backend/.env`; no credentials are committed.

Transient HTTP 429/500/502/503/504 and transport timeouts may retry, at most three attempts, within an overall 28-second generation budget. Each attempt has an eight-second limit, capped by the remaining budget. Authentication errors and invalid output do not retry. There are at most three provider calls in flight, a bounded waiting queue with a five-second admission timeout, and a separate route concurrency cap. Exhaustion stays fail-closed. Metrics contain only request/attempt/retry/failure counts, never content or credentials.

Moderation and limiter calls run before the database transaction. Once approved, the server locks the match, stores the message and a durable chat event in one transaction, then commits. The existing outbox/Redis/SQL recovery path fans it out; chat events do not consume ball sequences. A delayed moderator cannot hold the delivery lock. Late database failures roll back both message and event.

The responsive panel renders plain React text, preserves rejected/unsent drafts, reports safe errors, disables pending sends and shows rate-limit countdowns. History refreshes on match events and periodically; stable message IDs prevent duplicate echoes.

## Verified locally on 24 December 2026

- 38 regular tests, five HTTP contracts, seven PostgreSQL/real Upstash/Gemini integration cases and five Playwright tests passed.
- Real Redis: 12 simultaneous slot attempts admitted exactly five; expired slots became available again.
- Real Gemini: five clean simultaneous messages posted; sixth submission returned 429; targeted abuse returned 422 and did not enter public storage or either viewer's stream. The complete integration pass used six provider requests/six attempts with zero failures. An earlier passing run recovered one transient failure with a retry.
- Fault injection: provider/limiter outage and invalid decisions fail closed; rejected/unchecked text has no public row/event. Real PostgreSQL scoring committed while moderation was held pending. A late outbox constraint failure rolled back the chat insertion.
- Browser: two independent fans on desktop/mobile saw approved chat, neither saw blocked abuse; a simulated 503 preserved the draft and displayed a retryable error. Fixtures have isolated advisory-lock IDs and independently seeded accounts so parallel suites do not collide.
- Lint and production build pass. Tests use disposable schemas and unique Redis prefixes; production match rows are preserved. Previous model/provider failures remain documented in development progress.

This is local Phase 5 acceptance, not a public deployment or a provider availability guarantee. M6's per-ball AI commentary and grounded Q&A are next; no such completion is claimed here.
