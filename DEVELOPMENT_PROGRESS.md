# Krikbuzz Live development progress

Latest checkpoint: production offline reload and exact five-ball recovery passed locally, with no private cache entries and no Chromium installability errors. Full browser suite: 13 passed, 3 real-Gemini skips. Unit checks: 44 passed. See [offline checkpoint](docs/final-offline-checkpoint.md) and [report](docs/final-offline-report.json). G1 ball transport and protected admin management also have local evidence; public deployment, natural AI commentary, G2, push and device acceptance remain incomplete. Owner confirmed rotation, but the ignored configuration file still failed its rotation-flag check.

ACTIVE: Owner final roadmap supplied 24 December 2026 supersedes the phase numbering below. See docs/final-roadmap.md and docs/final-audit.md. New Phase 1 audit and Phase 2 visible demo repair are in progress; the older tables are historical acceptance under the previous specification. New natural AI commentary, admin management, G1/G2 and bonuses are not marked complete. Gemini use is blocked pending owner-confirmed rotation of keys shared in chat.

Updated: 24 December 2026. Stack: React/JavaScript, Express/Node, PostgreSQL, ws, Redis and Gemini. The attached roadmap is adapted to this stack.

Current phase: **Phases 0-7 verified locally or on CI; Phase 8 target is Vercel, pending account/database linkage and public verification**. M1-M7 have local evidence. Hosted core checks and production-image container startup/restart replay pass. Vercel deployment and the public latency gate remain unresolved. Sections below the current tables preserve earlier audit history; their former blockers and next steps are superseded by the latest phase entries.

| Phase | Status | Actual implementation and remaining acceptance |
|---|---|---|
| 0 Foundation | VERIFIED on CI | Private origin/main uploaded; native foundation checks, hosted core CI and fresh production-image Compose startup/restart replay pass. |
| 1 Authentication/roles | VERIFIED | Real Argon2id/JWT, fan signup, admin enforcement, PostgreSQL concurrency/rate-limit tests and two-context desktop/mobile browser auth pass. |
| 2 Persistent simulator | VERIFIED | Local reducer, 1000 durable deliveries, ownership/rollback/restart, innings/target/results, sequence and native worker cadence pass. Deployment uptime remains Phase 8 verification. |
| 3 Realtime/replay | VERIFIED | Local real Upstash interruption/recovery, 50-client/100-new-ball load, exact reconnect replay and browser innings-transition recovery pass. Public measurements remain Phase 8. |
| 4 Predictions/leaderboard | VERIFIED | Atomic submission/delivery locks, scoring/void rules, durable live leaderboard/window events and responsive fan panel pass local acceptance. |
| 5 Chat/moderation | VERIFIED | Real Gemini moderation, atomic Redis rolling limit, approved-only durable fan-out/history and two-fan browser chat pass locally. |
| 6 Commentary/Q&A | VERIFIED locally | Durable leased worker, 100 real AI-selected grounded lines, stored-data Q&A/refusal and browser acceptance pass. Provider quota retries remain an operational consideration. |
| 7 Responsive frontend | VERIFIED locally | Sticky score, meaningful navigation, recent deliveries, accessible dialogs, recovery/empty/loading/expiry states and full two-fan flow pass at required mobile/desktop widths. |
| 8 Reliability/deployment | IN PROGRESS | User selected Vercel with an existing hosted PostgreSQL database. Container service/three daemon configuration is prepared; Vercel account and actual hosted database connection remain unlinked. Public gates are pending. |
| 9 G1/G2/bonuses | PENDING | Gated on mandatory acceptance; no two-hub proof, AI highlights, PWA/push/voice. |

## Evaluation readiness

| Requirement | Status | Evidence / gap |
|---|---|---|
| M1 | VERIFIED | Unit/HTTP/real PostgreSQL checks and two-context browser auth pass locally. |
| M2 | VERIFIED | Local 1000-delivery and independent worker recovery tests. |
| M3 | VERIFIED | Local real Upstash 50-client/100-new-ball acceptance passes; public deployment SLA remains unverified. |
| M4 | VERIFIED | HTTP races/idempotence/rollback, real Redis events and two-fan browser acceptance pass. |
| M5 | VERIFIED | Real-provider 422 abuse rejection, 429 rolling limit, approved-only fan-out and two-fan browser chat pass locally. |
| M6 | VERIFIED locally | Every ball in the 100-ball sample has real Gemini-selected commentary; grounded snapshot answers/refusals pass. Exact-choice validation prevents invented content; fallback is visibly separate. |
| M7 | VERIFIED locally | Thirteen browser cases pass, including complete two-fan mobile/desktop flow with no page/console errors, four-width overflow checks, keyboard/focus handling, offline/replay and error recovery. |
| G1 / G2 / bonuses | PENDING | Mandatory gates not met. |

## Audit evidence

- Git history: foundation `88acf97`, authentication `822300f`, demo-team/fixture fix `fba4587` (HEAD at audit start). No remote. Phase 2/3 changes were uncommitted at audit start.
- Reviewed repository file inventory, Git history/status, roadmap, docs, four migrations, auth/scoring/simulator/realtime/outbox and frontend flows. Native database is reachable through ignored configuration; integration tests use disposable schemas and never rewrite historical scores.
- `npm test`: 33 passed. `npm run lint`: passed. `npm run build`: passed.
- `npm --prefix backend run test:integration`: 3 passed, 1 skipped (real Redis). Local maximum sampled live latency 204 ms in this audit run; worker gaps 2030, 2021, 2026 ms. This is a short local sample, not the full roadmap load gate.
- Mandatory endpoints present: health, signup/login, matches/balls, WS replay, admin simulate. Missing: predictions, leaderboard, chat, Ask. Current general write guard is admin-only and will need route-specific fan authorization when those APIs are introduced.

## Active changes

Added the requested Vitest/Supertest and Playwright verification without replacing existing Node tests. Browser auth passed after fixing the signup dialog retaining signup mode when reopened for login. The first browser storage assertion was too broad because Vite tooling stores its own preferences; it now checks specifically that the issued bearer token is absent from both storage mechanisms. No app security control was weakened.

Added a production Dockerfile and static frontend middleware, a Railway service-settings blueprint, TLS-capable Upstash test proxy, and a redacted external-service preflight. These are preparation, not proof of deployment/provider acceptance. No later feature phase is marked complete.

Files modified in this continuation: `DEVELOPMENT_PROGRESS.md`, `.gitignore`, `.dockerignore`, root `Dockerfile`, `backend/package.json`, `backend/package-lock.json`, `backend/vitest.config.mjs`, `backend/playwright.config.mjs`, `backend/test/contracts/foundation.spec.mjs`, `backend/test/browser/auth.spec.mjs`, `backend/src/config/externalTests.mjs`, `backend/scripts/test-external.mjs`, `backend/test/integration/realtime.test.mjs`, `backend/src/services/frontend.mjs`, `backend/src/server.mjs`, `frontend/src/components/AuthPanel.jsx`, `.github/workflows/ci.yml`, `infra/railway/service-settings.json`, `docs/railway.md`, README and test/status documentation. Existing Phase 2/3 changes are retained in the checkpoint commit.

New verification: Vitest/Supertest 5/5 passed; Playwright Chromium 1/1 passed, exercising two independent fan contexts at 1440px and 375px. Baseline schema rollback and native proxy smoke passed. Final lint/build passed. Repeated PostgreSQL integration: 3 passed and real Redis test skipped; maximum sampled local latency 148 ms. External preflight correctly failed with only missing variable names; no credentials were printed. Public/provider acceptance remains unverified.

## External blockers at audit start (updated below)

- No Docker engine/CLI, usable local Redis service, or configured `REDIS_TEST_URL`. Upstash is the selected external Redis target; TLS test support is prepared but unexecuted.
- `LLM_API_KEY` and `LLM_MODEL` are absent from ignored `backend/.env`. Gemini is selected. Credentials are read exclusively from that file for external integration tests, without ambient-variable fallback.
- `git ls-files -- backend/.env` returns no tracked file; `git check-ignore backend/.env` confirms it is ignored. Only credential-presence booleans were inspected.
- Railway is the selected deployment destination. There is no Git origin to identify a GitHub repository, nor a linked Railway project. No remote was invented or changed. Root image/configuration have not been container-tested because Docker is absent.

Latest implementation checkpoint: see `git log -1` (the checkpoint includes this file). Previous audit-start commit: `fba4587`. Next task: configure the three missing values in ignored `backend/.env` and the real origin/project, then run Upstash recovery, the full 50-client/100-new-ball load gate and deployment verification before advancing past unresolved earlier gates. M4–M6 are not implemented and all mandatory acceptance is not yet met.

## Phase 3 resumed — current verification

The user supplied Upstash configuration. It is stored only in ignored, untracked `backend/.env` under `REDIS_URL` and `REDIS_TEST_URL`; no values appear in tracked reports. Phase 3 does not require LLM credentials.

Real Upstash interruption/recovery now passes, including observing actual Redis notifications before and after the proxy interruption. Full integration suite: 4/4 passed, none skipped. Browser tests: 2/2 passed, including offline replay across an innings change. Regular suite: 33/33; contract tests: 5/5; lint passed.

The SQL-only 50-client/100-new-ball run passed with exactly 5000 deliveries, 4970 connected latency samples, p50 237 ms, p95 500 ms, p99 514 ms, maximum 517 ms, maximum inter-ball gap 2025 ms, and maximum reconnect catch-up 10 ms for ten reconnecting clients. This explicitly verifies SQL recovery, not Redis transport.

The first long Redis run ended after 60 balls with an over-redacted failure whose cause could not be identified. The harness now records safe error categories and runs the retrying publisher independently of scoring, matching the production architecture. The fresh real-Redis run passed, as recorded below. Raw result files use ignored `backend/load-results/` so Playwright cannot delete them. Publication completion is part of the Redis acceptance gate.

Files changed: `backend/scripts/load-realtime.mjs`, `backend/src/services/realtime.mjs`, integration/browser realtime tests, backend package scripts, CI, `.gitignore`, README, API documentation and `docs/phase3-realtime.md`. The load tests use unique PostgreSQL schemas and Redis channel prefixes, preserving native match/account data. Public deployment, hosted CI and the public latency SLA remain separate open gates.

### Final Phase 3 result

VERIFIED locally: real Upstash + PostgreSQL, 50 clients, 100 new balls at two-second cadence, exactly 5000 client deliveries, and all 100 outbox records published. The 4970 connected latency samples measured p50 90 ms, p95 138 ms, p99 153 ms, max 158 ms; max near-commit-to-send 158 ms. Maximum inter-ball gap was 2015 ms. Ten clients replayed three missed deliveries each, with max catch-up 21 ms. Publisher retries: 0; hub errors: 0. SQL reconciliation recovered 750 deliveries during the real Redis run; the measurement includes those deliveries rather than hiding fallback activity.

Reviewed redacted evidence: `docs/phase3-load-report.json` (finished at 2026-12-23T05:18:17.673Z). The earlier aborted run remains documented above. The test uses the real production scoring/realtime/outbox modules inside one controlled local harness; it does not claim a public URL, hosted-CI result or independently scheduled production process proof.

Latest implementation checkpoint before this phase: `3c54932`. The Phase 3 verification commit includes this report; use `git log -1` for its own hash. Next task: Phase 4 atomic prediction locking, exactly-once settlement and live leaderboard. Gemini keys are not a Phase 3 blocker. Docker, Git origin/Railway linkage and Gemini configuration remain later/external gates.

## Phase 4 acceptance

Migration 005 applied locally without rewriting historical matches. Added prediction windows, per-fan uniqueness, shared producer/submission row locks, first-attempt locking including wides, all-run/extras buckets, exact/adjacent points, idempotent settlement and partial-over voids. Totals/ranks accumulate across global innings/cycles without exposing email. Fan routes retain server-side role enforcement; legacy writes remain admin-only. Added durable non-ball events with separate event IDs and prerequisite ball ordering, plus responsive prediction/history/leaderboard controls.

Tests: 35 regular tests; 5 contract tests; 5 PostgreSQL/real Redis integration cases; 3 Playwright tests including two fans using desktop/mobile and keyboard submission. All passed. Added a late transaction failure test proving points, RNG/state and events roll back together. Final lint passed; production build and native smoke passed. Full real Upstash regression: 50 clients, 100 balls, 5000 exact deliveries, all 133 outbox events published (100 balls), 0 retries/errors; max receive latency 188 ms, p95 134 ms, p99 171 ms, max gap 2045 ms, max reconnect catch-up 17 ms. Evidence: `docs/phase4-load-report.json`. Public SLA remains unverified.

Current blockers for mandatory Phase 5/6 acceptance: LLM_API_KEY and LLM_MODEL remain absent from ignored backend/.env; configure them privately to run real Gemini checks. No AI feature is marked verified. Next: real AI moderation, shared chat rate limit and match chat.

## Phase 5 unfinished checkpoint — 24 December 2026

IN PROGRESS. The user supplied Gemini configuration after the Phase 4 checkpoint; it is stored exclusively in ignored, untracked `backend/.env`. The earlier missing-configuration blocker above is resolved. Real Redis/Gemini connectivity passed, but moderation acceptance is not complete.

Saved implementation: additive migration 006 for approved chat messages, authenticated match chat/history routes, atomic shared Redis five-per-ten-second rolling limiter, real Gemini structured moderation with low thinking and bounded requests, fail-closed 503 responses, transactional approved-message events, and the fan chat UI. Rejected content is never stored publicly or broadcast. Moderation runs outside the delivery transaction.

Observed checks before this checkpoint: 36 regular tests passed. Real Upstash atomic concurrency/expiry checks passed. An abuse request returned 422 in one real-provider run, but the complete real-provider test did not pass: some concurrent submissions returned 503, and the latest attempt recorded `AI_HTTP_503` from Gemini. No Phase 5 acceptance pass is claimed. The earlier frontend lint error from calling Date.now during render was corrected with a lazy state initializer; final verification is recorded separately when run.

Checkpoint validation on 24 December: all 36 regular tests, backend syntax/frontend lint and production build passed. The known failing real-provider acceptance was not relabelled as a pass.

This checkpoint preserves unfinished changes at the user's request. Phase 4 remains verified at commit `7d9d54c`. Next task: investigate bounded retry/concurrency handling for provider 503/timeouts, rerun real Gemini chat acceptance, and then verify browser chat/fan-out and regressions. M6 and the full M7 product flow remain pending. No credentials are included in this checkpoint.

## Phase 5 verified locally ? 24 December 2026

The user authorized testing a faster Gemini model. The catalogue confirmed an available stable Flash-Lite model; ignored backend/.env now selects gemini-3.5-flash-lite. No key or Redis credential is tracked. Hydrogen's provider 503 and timeout failures were retained in history; no failing run was relabelled a pass.

Added bounded retry/backoff for transient provider/transport failures, strict deadline/attempt limits, provider concurrency/queue limits, admission accounting and redacted counters. No retry bypasses moderation. Nonretryable errors/invalid output still fail closed. Fault-injected real PostgreSQL tests prove delayed moderation does not block a committed delivery and a late chat/outbox failure rolls back public storage/events.

Verification: 38 regular tests and 5 HTTP contracts pass; 7 integration cases pass including real Upstash/Gemini chat; 5 browser cases pass including approved/blocked real AI chat in two fan contexts and draft preservation on 503. Browser fixture advisory locks were isolated to avoid collisions with concurrent scoring integration; seed accounts now allow each worker to start independently. The real chat integration admitted five clean messages, rejected the sixth with 429 and blocked abuse with 422, with zero provider failures. An earlier passing run used one bounded retry. Lint/build pass. Details: docs/phase5-chat.md.

Latest earlier checkpoint: c5ec73c (unfinished chat). The completion commit includes this evidence; use git log -1 for its hash. Next implementation task: Phase 6 asynchronous commentary worker and grounded Ask API. M7 full product flow, hosted CI, containers, Railway/public URL and public latency verification remain open.


## Phase 6 verified locally - 24 December 2026

Migration 007 is applied locally. Added an independent durable commentary worker with fenced leases, retry/backoff, immutable per-ball results and transactional outbox events. Real Gemini chooses a complete factual alternative generated from that ball only; the UI explicitly labels AI-selected grounded commentary. Fallback never counts as AI coverage. Ask the match classifies questions with Gemini, computes fixed SQL facts in a coherent read-only snapshot, and validates a verbatim answer. Unsupported questions are refused; unavailable/invalid provider output yields a safe retryable error.

The first 100-ball sample failed its coverage deadline; 95 lines were observed before failure, and its final count was not retained. A Q&A run during that busy sample hit provider HTTP 429. These failures were not counted as passes. Retry-After handling, durable quota backoff and partial-count reporting were improved. Final real Upstash/Gemini load passed with 100/100 validated AI lines, 5000 exact deliveries across 50 clients, 233 published events, no publisher retries/hub errors, and maximum connected latency 315 ms (p95 144 ms). Ten reconnects caught up exactly within 9 ms; maximum ball gap was 2020 ms. AI processing recovered 31 failed job attempts through durable retries, with 76 provider request retries. This verifies eventual coverage within the test drain deadline, not immediate AI text or a public capacity SLA. Redacted evidence: docs/phase6-load-report.json.

Eight browser tests pass, including real Q&A compared to stored score, refusal of an invented prediction, two-fan moderated chat, retryable AI errors and keyboard controls at 320/375/768/1440 px. Regular tests: 40; HTTP contracts: 5; lint/build and native API/Vite/WebSocket smoke pass. Final integration totals are recorded in docs/phase6-ai.md. Credentials remain ignored and untracked. Railway/Compose worker configuration is prepared, not deployed or container-verified.

Previous completion commit: a8f4171. The Phase 6 commit includes this evidence; use git log for its hash. Next: Phase 7 complete responsive, loading/empty/error and accessibility acceptance. Git origin/Railway linkage, Docker, hosted CI and public deployment checks remain genuine external blockers.


## Phase 7 verified locally - 24 December 2026

Added a sticky current-score summary with explicit simulated-demo/global-innings scope, meaningful desktop/mobile section navigation, a skip link, visible keyboard focus and reduced-motion styles. The score alone has a polite atomic live region; the entire commentary feed is not announced on every delivery. Recent outcomes have descriptive labels. Match details use a labelled native dialog with keyboard focus containment, Escape close and return focus. Historical scorecard requests are fenced against late responses and expose retry controls. The snapshot's last recorded ball/bowler now loads on refresh instead of showing a misleading waiting message.

Loading, empty, server-error and retry states are visible. Match-list failure does not hide the independently available demo score; other fixtures never borrow the demo's score. Chat history errors clear after recovery while rejected drafts stay intact. Rate-limit countdown starts immediately, disables sending and preserves the draft until expiry. Session expiry is visible outside the closed login dialog, and fan controls become unavailable. Removed external font loading so the font stack also works offline.

All 13 Playwright cases passed (48.2 s), including two authenticated fans completing prediction submission/settlement, live-score updates, real AI-moderated chat and real grounded Q&A on desktop/mobile with no page or console errors. Full-page overflow, sticky score, navigation and modal keyboard behavior pass at 320/375/768/1440 px. Loading/empty/history recovery, server retry, expired auth and countdown tests pass. Lint and production build pass. Screenshots in docs/screenshots were visually reviewed at mobile/desktop widths; they contain only isolated synthetic fixture data and visible pending fallbacks, not evidence of provider coverage.

Earlier new-test failures involved assuming a fresh fixture was live, native focus cycling, an uninitialized simulator state and starting scoring before the second prediction POST finished. The final tests initialize or handle these states and await server acceptance; failed attempts were not counted as passes. Keyboard focus containment was added explicitly. These checks establish screen-reader basics in the DOM and browser keyboard behavior, not exhaustive assistive-device certification.

Phase 6 is saved at 94f5c08. The Phase 7 completion commit includes this report. Phase 8 remains blocked: no Git origin, no linked Railway project, no Docker runtime, no hosted CI/public URL. Configuration, screenshots and a native demo walkthrough are prepared; no release tag/public SLA is claimed. Provider quota under the sustained combined public workload remains a deployment check.


## Phase 8 GitHub preparation - 24 December 2026

GitHub CLI authentication verified as Reckt-poision; Git authentication helper configured. Created the user-authorized private repository https://github.com/Reckt-poision/krikbuzz-live and configured this checkout's origin to its HTTPS clone URL. The GitHub app connector still authenticates a different account, so this operation used the verified CLI account.

Before upload, scanned all 282 unique committed blobs for configured sensitive values and selected token/private-key patterns: zero matches; zero tracked secret environment files; no oversized objects skipped. The scan produced only redacted counts. backend/.env remains ignored and untracked.

The initial main push was rejected by GitHub because the OAuth credential lacks the workflow scope needed to create .github/workflows/ci.yml. Remote heads remain empty; no successful code upload, hosted CI run or deployment is claimed. Add that scope through gh auth refresh --hostname github.com --scopes workflow, authorize through GitHub, then retry the normal main push without dropping or bypassing the workflow. Railway project linkage, Docker/container execution, hosted CI, a public URL and public load/SLA verification remain open.


## Phase 8 GitHub upload resumed - 24 December 2026

Verified the GitHub CLI account is Reckt-poision and the workflow scope is now active. Normal main push succeeded; origin/main tracks the local branch. The earlier scope rejection remains recorded above. Initial hosted Core checks run: https://github.com/Reckt-poision/krikbuzz-live/actions/runs/51580701782 (commit 2ad6591). Its installation, lint, regular, HTTP-contract, browser and integration steps passed; the full 100-ball load step was still running when this checkpoint was prepared. No complete CI pass is claimed here.

Added a separate Docker CI job after the core checks. It builds the production Dockerfile, starts a new uniquely named Compose project with synthetic credentials and no provider keys, verifies built assets and API/Vite WebSockets, observes scoring without viewers, stops only the API while the simulator continues, then verifies exact persisted reconnect replay after API restart. CI removes only that isolated project's test containers/volumes. compose.ci.yaml reuses the production image for API/simulator/publisher/AI. This is pending execution, not a successful Docker/runtime claim. Real AI acceptance remains the earlier local Gemini/Upstash evidence; provider tests without configured keys are skipped rather than counted as passes.

Railway connection was offered through its dedicated plugin; it is not yet confirmed connected. Railway project/public URL and public HTTPS/WSS/load verification remain open.


## Phase 8 hosted CI and container acceptance - 24 December 2026

Full hosted run https://github.com/Reckt-poision/krikbuzz-live/actions/runs/51581371820 passed on code commit 64c965e20430e6536640704a80e2522691b2490c. Both check (5m30s) and containers (1m45s) jobs succeeded. The earlier baseline run 51580701782 also passed; its max connected load latency was 172 ms. No failed hosted run was counted as a pass. GitHub workflow authorization and the initial upload blocker are resolved.

Latest core evidence: 40 regular tests, HTTP contracts, ten browser tests, seven integration cases, lint/build, migration/seed, native API/Vite/WebSocket smoke and Compose validation passed. Three real-Gemini browser cases and two provider integration cases were explicitly skipped because CI has no Gemini key. This does not replace the earlier local real Gemini/Upstash acceptance. Latest GitHub-service Redis load: 50 clients, 100 new balls, exactly 5000 deliveries, 133 published events, zero publisher retries/hub errors, max connected latency 155 ms (p50/p95/p99 59/109/114), max ball gap 2004 ms, ten exact reconnects with max catch-up 10 ms. Redacted report: docs/phase8-ci-load-report.json. This is runner-local Redis/PostgreSQL, not Upstash or a public latency SLA.

The fresh production-image Compose overlay passed with all seven services running and two built frontend assets served by Express. Both direct production and Vite-proxied WebSockets connected. Three deliveries committed without any fan connection; two live balls were observed; three balls committed while only the API was stopped. After restart, four balls replayed exactly against stored history (the extra delivery committed during recovery). Isolated containers and volumes were removed successfully. Redacted report: docs/phase8-ci-container-report.json. Provider keys were deliberately absent and no AI coverage is claimed from this container sample. Docker remains unavailable on this Windows host; execution was verified on the GitHub runner.

The user selected a new Krikbuzz Live Railway project. Creation is authorized, but Railway is not yet connected (latest confirmed plugin state: not connected); no project, service, domain, hosted PostgreSQL or release tag has been created. Connect Railway to proceed with the authorized project and deployment preparation. Public HTTPS/WSS, persistent hosted workers/database, combined provider quota and the actual public 50-client gate remain pending. Documentation-only evidence updates do not change the tested application code.

A repository sync added merge 3ae03bb while verification was running. Comparing its tree to tested commit 64c965e showed only the earlier load-report file differed; application and CI code remain identical. The evidence update preserves that merge history.


## Phase 8 target changed to Vercel - 24 December 2026

The user explicitly replaced Railway with Vercel and chose an existing hosted PostgreSQL database. Earlier Railway project authorization is superseded; no Railway project was created and none should be created. The native ignored backend/.env still points to local PostgreSQL; it has not been overwritten or treated as a hosted connection. No hosted provider/project or production DB credentials were supplied in chat.

Prepared vercel.json with one container-backed web service (built React assets, Express API and WebSocket endpoint) plus separate simulator, publisher and AI Daemons. This uses the current Vercel Services/Container/Daemons support rather than request-triggering the simulator. Workers keep their advisory locks, durable jobs/outbox and leases. Dockerfile.vercel uses a role bootstrap with serialized migrations/idempotent seeding and signal forwarding. API/WebSocket instances may recycle; durable shared SQL replay remains authoritative. See docs/vercel.md for official references, runtime requirements and source links.

Gemini/test keys continue to be read from the backend .env file. The image contains only an empty private-file placeholder; a sensitive platform variable can provision a 0600 runtime copy. The sync helper reads the original ignored backend/.env and sends only selected values through CLI stdin, suppressing credential output. No provider reads ambient LLM credentials directly. Existing local configuration is unchanged. Hosted PostgreSQL can enable DB_SSL=true for certificate-verified TLS; a direct session-capable connection is required by producer advisory locks.

41 regular tests and lint passed locally. Runtime private-file tests cover valid round-tripping, mode on Linux, rejection of malformed/unknown/newline values and keeping the existing file intact. vercel.json instance validation passed against the current published Vercel schema interpreted as draft-07 (the published document declares draft-04 but uses newer numeric exclusiveMinimum). No configuration constraints were removed. CI is expanded to build/smoke both the original production image and Vercel image; results are pending at this checkpoint. Vercel CLI 69.10.0 reports signed out, and the Vercel connection is not confirmed. No Vercel project, deployment, public URL or live hosted-database connectivity is claimed.


### Neon selected for the existing hosted PostgreSQL database

The user selected Neon. No Neon project has been created or modified. Prepared support for the integration-provided DATABASE_URL_UNPOOLED (and legacy POSTGRES_URL_NON_POOLING) with verified TLS, preserving other driver URL options. Pooled-only/malformed settings fail safely because the producer requires a session-capable direct connection. Existing explicit native DB_HOST configuration wins over unrelated ambient cloud settings. No connection strings were copied into source or displayed. 43 regular tests now pass, including both direct-URL/security cases and the runtime-file case. Account/project linkage and actual Neon connectivity are still pending; no hosted data or native scores were changed.


### Vercel image CI checkpoint

Run https://github.com/Reckt-poision/krikbuzz-live/actions/runs/51586048264 passed core checks and both container matrix jobs on c6ea2ea. The Vercel image exercised the runtime private-file bootstrap using an empty synthetic payload, concurrent idempotent startup, built assets, direct/proxied WebSockets, viewer-independent scoring and exact recovery after API restart. The original production image also passed. Machine evidence: docs/phase8-vercel-ci-report.json. These are runner-local PostgreSQL/Redis checks, not Vercel platform deployment, live Neon or real-provider AI tests. The later Neon adapter passed all 43 local tests and a real native PostgreSQL migration/auth/role integration check; a new hosted run will cover that final code change.

A driver-level compatibility check confirmed pg requires its explicit enableChannelBinding option in addition to retaining the URL query setting. The direct-connection adapter now enables it; an actual pg.Client construction test confirms TLS remains enabled and channel binding is selected. This is an offline driver/configuration test, not a live Neon authentication claim.


## Final roadmap: audit and visible demo repair checkpoint

Root cause: native API was healthy but demo seq=0 with no heartbeat; simulator/publisher were not running. Started the existing workers and observed persisted scores in two actual browser contexts. Added heartbeat/error/last-sync/retry feedback and removed the generic LIVE COVERAGE marketing label. The worker now advances cycles without viewers. Real browser evidence: 30-second offline interval, 15 missed balls replayed, zero duplicates/missing sequences, cycle 2 to 3, three more deliveries after all browsers closed, and maximum stored gap 2135 ms across 135 balls. See docs/final-live-report.json. This is native evidence, not a public deployment. Desktop/mobile screenshots are in ignored backend/load-results/.

Added npm run dev supervision for API/frontend/simulator/publisher, port checks and shutdown propagation. AI is opt-in only after owner-confirmed rotation. Added an initial protected admin overview endpoint/UI with server-side admin enforcement and controlled tick requests. Playwright fixture verifies anonymous 401, fan 403, administrator login, live overview and the controlled-delivery button. This limited dashboard remains PARTIAL; fixture/team management, chat restrictions, action auditing and operational error history remain outstanding.

Validation so far: 43 regular tests, lint/build and targeted admin browser acceptance passed. No previously exposed or newly pasted key was used; provider calls now require AI_KEY_ROTATION_CONFIRMED=true in ignored backend/.env. No owner admin credential was invented or committed. Local/CI evidence remains distinct from public results. Next independent work: complete admin management and final runtime acceptance, then G1, summaries and bonuses, with real AI acceptance gated on key rotation and public acceptance gated on account/project linkage.

Native restart acceptance passed after correcting a failed supervisor assumption: 6.5 seconds of API downtime, sequence 285 to 290, producer continuity and browser recovery. Source: docs/final-restart-report.json. Phase 1/2 checkpoint: 35b6f77; admin remains limited/partial, and all public/cloud/AI-rotation gates remain open.


## Final roadmap checkpoint - 24 December 2026, continued

- G1 ball transport verified locally with two independent hubs, real Upstash Redis, 25 initial clients per hub, 100 committed balls and 5000 exact deliveries. Maximum live sample 505 ms. Hub failover/restart and a three-ball Redis connectivity interruption passed. See docs/final-multi-hub-report.json. Cross-feature/public acceptance remains pending.
- Admin dashboard expanded with audited operations, unused teams/players, non-demo fixtures, score/innings inspection, redacted operational errors and chat restrictions fenced against pending moderation. Isolated PostgreSQL integration and administrator browser checks passed. No owner records were modified by acceptance fixtures.
- Bounded initial commentary history implemented; full cursor replay remains available without a limit.
- Voice permission/listening/stop/cancel/edit/review/explicit-submit flows implemented and browser-tested with a fake recognizer. Real microphone/device acceptance is pending; no completion claim.
- Local lint/build and all 43 unit checks passed. PostgreSQL/Redis integration: 8 passed, 2 real-Gemini cases skipped. The initial run's migration-count expectation was updated for additive migration 008, then the whole integration suite passed. Browser suite initially had one ambiguous selector after voice addition (11 passed, 3 provider-dependent skipped); named status/error regions fixed it, and all 3 affected admin/voice/Ask checks subsequently passed.
- Gemini remains disabled until owner confirms a fresh, unshared key was placed directly in ignored backend/.env. Latest chat-pasted key was neither copied nor invoked. Public Vercel/Neon linkage and provider/device gates remain genuine blockers, not passes.


## 25 December: M6 natural commentary and G2 checkpoint

Natural model commentary with source-bound validation, batch retries and legacy labels implemented. Exactly-three-highlight innings summaries now trigger durably, persist history and broadcast to the UI. A real AI-worker heartbeat is available in admin. All 49 local units, lint/build and 15 actual-service integration tests passed. The 100-ball real Gemini/Redis load produced 100 validated natural lines and 5000 exact deliveries, max 202 ms locally; see docs/final-natural-report.json. Browser run: 16/17 passed initially, one ambiguous status selector fixed and the complete real two-fan scenario passed on rerun. Full rerun pending. Provider quota failures and rejected drafts are preserved in docs/final-audit.md. Vercel/Neon/public/device gates remain open; web push implementation is next.


## 25 December: Web Push and final local regression

Real Web Push implementation added with private VAPID setup, persistent opt-in, committed wicket jobs, retries/expiry, production service-worker deduplication and unsubscribe. Personal prediction rank/top three and masked admin setup added. 50 units, 19 browser cases, 16 integration cases (real Gemini/Redis/PostgreSQL), lint/build and zero-vulnerability runtime audit passed. Migration 012/auth independently verified after the integration run. Native worker populated 275 natural lines and 12 summaries before its test-only pause; it has resumed with periodic indexed summary backfill. Device push/voice and public deployment remain unverified. Hosted 68e3eca run 51652679470 passed; final commit needs fresh CI. Owner authorized routine cloud resource/deployment operations, but actual Vercel/Neon authentication is still absent. Documentation and a draft demo/submission package are prepared.


## 25 December: public deployment checkpoint with failures preserved

Vercel authenticated, project/GitHub linked, free Neon resource provisioned, verified direct TLS and 12 migrations/seed. Public URL https://krikbuzz-live-plum.vercel.app serves a healthy advancing demo. Real public admin login/heartbeat and offline PWA recovery passed. Combined public load received 5000 exact deliveries but failed latency during rollouts and covered only 13/100 natural AI lines. Cloud Gemini reports its 500/day free request quota exhausted; paid quota action is pending. Client stalled-socket recovery is implemented/tested and deployed; stable transport rerun is in progress. Push provider attempt was denied by headless Chromium; no phone success claimed. Three Hobby workers exhaust free monthly memory in 5.8 days, blocking the January uptime target without a plan change. No paid upgrade, destructive database action, repository publication, release or final submission occurred. See docs/final-audit.md and preserved public attempt reports.


## 25 December: corrected public gates and review checkpoint

Public 50-fan/100-ball transport PASSED: 5000 exact deliveries, five hub IDs, max conservative live latency 475 ms / server fan-out 216 ms, max normal gap 2121 ms, forced reconnect recovery and scoring after all test fans closed. Added 250 ms heartbeats, burst tolerance, 100 ms reconciliation and environment-separated Redis identities. Earlier failed measurements remain in docs. Managed publisher restart verified with a new process heartbeat and seven subsequent notifications published. Genuine public Web Push reached the service worker after the page closed, with a first-attempt sent state / HTTP 201; phone display remains pending. Fresh public offline recovery passed six exact missed balls. Hosted 869280d run 51664418695 passed core and both container variants; provider skips remain explicit. Review package/evidence is prepared without secrets. Final acceptance still requires Gemini quota action, hosting-capacity approval for January, physical phone/microphone/mobile-network checks and judge/source/submission authorization. No paid upgrade or final submission performed.


## 25 December morning: quota-safe AI backlog

Fixed full-queue write amplification on Gemini 429 responses; only claimed jobs retry, and all AI job runners pause claims during the shared provider cooldown. No pending jobs or match records removed. All 52 units, three targeted PostgreSQL integration tests and lint passed. Commit 8993622 deployed to the existing public Vercel URL. Fresh public transport/database measurement is saved separately; provider quota, January hosting and physical-device acceptance remain open.

Post-deploy: 40 job row updates / approximately 47 seconds with 22 new balls; fresh 50-fan/20-ball transport passed 1,000 exact deliveries, 487 ms measured upper latency bound and 2,081 ms max gap. AI and publisher heartbeats fresh. Hosted run 51716315574 pending at this checkpoint; no CI success claimed prematurely.


## Admin refinement and delivery confirmation

Implemented a dedicated, responsive admin control room with focused management sections. Delivery requests now return a target sequence and are confirmed against committed state; offline producers return an actionable 503, pending clicks are disabled and success feedback survives refresh. Commit 772e62a passed 52 units, the admin PostgreSQL integration, three browser regressions, lint and build. Public verification follows the production rollout. Earlier quota-retry hosted run 51716315574 and docs run 51716658035 both completed successfully.

Public admin acceptance passed on deployed 772e62a: delivery #13,692 confirmed and persisted, all management tabs available, no horizontal overflow at seven widths and zero browser runtime errors. See docs/final-public-admin-delivery-report.json. Hosted CI 51718428315 remains pending at this checkpoint.


## Admin fixture simulations and public match visibility

Owner-created fixtures now refresh into an already-open match centre automatically. Added durable per-fixture start/pause/resume controls, explicit preparation of missing simulation squad players, 1-20 overs selection for new T20 fixtures and real score/recent-delivery views over the existing ordered WebSocket transport. Each custom match ends after two innings; the recurring demo keeps its existing cycles. Up to four custom fixtures run independently in the existing simulator daemon. Additive migration 013 preserves all records. Legacy scoring/status routes cannot race managed simulations.

Local verification: 52 unit tests passed, four PostgreSQL integrations passed (including 1000-ball demo regression, fixture worker/replay/completion, auth and admin). Existing admin and reconnect browser cases passed; the new fan/admin fixture workflow passed after correcting a test combobox selector. The first unit run exposed an HTTP mock missing the new no-store header method and a wall-clock pacing test flake; the mock now verifies the header and the pacing check uses controlled timers. Lint and build passed. Production deployment/public fixture lifecycle verification is in progress on 857ba3d.

Public fixture lifecycle PASSED on deployed 857ba3d: new fixture discovered by an already-open fan page, explicit squad preparation, live WebSocket scorecard, pause with stable sequence, resume, exactly two innings, ordered persisted deliveries and a valid final result. The verification fixture alone was flagged as test and its records retained. Owner fixtures were not changed. Public migration count is now 13. Hosted run 51721817694 remains pending at this checkpoint.


## Existing mixed-squad fixture startup repaired

A real owner fixture combined a partially populated Punjab squad with the complete Rajasthan squad used by the demo. Preparation incorrectly rejected the already-complete established squad and rolled back all additions. Complete squads are now reused without modification; started incomplete squads remain protected. Active custom matches also appear above the demo on the fan homepage with an automatic live delivery stream. Mixed-squad integration, fan-browser regression, lint and build passed on 23bf79a. Deployed to Vercel, then activated owner-approved latest fixture 4: six missing simulation players added, existing players preserved, delivery sequence 1 to 4 verified, producer healthy and anonymous mobile fan page/live stream visible without overflow. The older duplicate scheduled fixture was left unchanged. See docs/final-approved-fixture-report.json.


## Custom scorecard loading repair

Separated custom-fixture WebSocket startup, delivery history and stored player figures so a slow scorecard request cannot block the stream or history. Added bounded request timeouts, distinct loading/error states and retry/refresh controls. Replaced the compact player list with batting and bowling tables, extras, fall of wickets and an innings picker. A real-browser regression deliberately held the scorecard response: the stream and delivery list became live before release, then all 11 batting rows and bowling table rendered. Targeted browser check, lint and production build passed on 552be37. Public verification follows the rollout.

Public verification completed: live fixture player tables, recent deliveries, pause/resume, two-innings completion and ordered persisted history passed on the rerun. The initial public check loaded both tables but timed out in a later lifecycle request; retained as final-public-scorecard-attempt1.json. Actual owner fixture 4 completed normally, and both innings batting/bowling scorecards opened from View Result (final-public-owner-scorecard-report.json). Hosted CI 51723551125 passed on deployed 552be37.


## Varied custom simulation outcomes

Fixed shared default RNG seed on first fixture start. New custom matches now receive a random 32-bit seed; duplicate starts and resumes preserve persisted RNG/scoring state, and completed results remain unchanged. All 52 unit checks, syntax and real PostgreSQL fixture lifecycle/seed regression passed. A 100-match sample using the actual scoring engine at ten overs produced 53 batting-first wins, 47 chasing wins and 41 distinct winner/margin combinations. This is sample evidence, not a guarantee of alternating winners or unique margins. Commit 01b0fe8 deployed successfully to the canonical public Vercel URL as dpl_HBz6p78LouwLnxBrLQ7y6s5DcGnp; public health returned 200.


## Presentation-ready live status strip

Reworked the sticky demo strip into clearly spaced match, score and connection sections. Uses current innings 1/2 instead of the internal global counter, tabular score, fixed two-decimal run rate, compact sync time with full timestamp tooltip, connection indicator, styled refresh/retry and match navigation. Responsive rows and independent warning area prevent concatenated status labels. Lint/build passed on 9db51aa; public viewport verification follows rollout.

Public layout verification passed at 320, 375, 768, 1024 and 1440 px with no strip overflow; refresh/retry event works. Desktop/mobile screenshots inspected. Deployed 9db51aa as dpl_49zNdm5hJLoMoQPhVAYihjnXeyXB. See final-live-strip-report.json.


## Emerald live strip and page freshness

Polished the match strip with an emerald/navy background, a compact live status pill, icon navigation and clearer score grouping. Internal global innings and manual retry button remain removed. Confirmed canonical Vercel source already omitted old global/retry text before this update; an open older tab can still hold its loaded code. HTML and service-worker script responses now explicitly use no-store for subsequent online loads. Lint/build and five HTTP contract checks passed on 532c25b. Public viewport and cache-header verification follows rollout.

Public verification passed across five widths; no global counter or retry button present. Root/admin HTML and service-worker script return no-store. Deployed as dpl_6jWErKC2njnLPmaXSMXAgoh2Fb8e. Screenshots inspected; final-emerald-strip-report.json records checks.


## Innings highlights presentation

Rebuilt the recap panel to match the dark emerald theme, with clear Innings labels, a featured latest recap, distinct older cards, numbered highlights and compact timestamps. Styled Latest/Older/Refresh controls retain existing server pagination and real event updates. Polling/error/archive indicators describe actual state; queued summaries remain available in an expandable notice without implying provider completion. Existing loading/history/dedup browser regression, lint and build passed. Public Vercel verification passed Latest/Older navigation and 320/375/768/1440 px layouts. A final CSS adjustment prevents global page-footer rules from expanding mobile recap timestamps. See final-recap-presentation-report.json.


## Fan controls and wicket alert repair

Restyled notifications/predictions with emerald action buttons, explicit permission/fan guidance, device alert state, and a compact top-three leaderboard with expandable full ranking. Added direct sign-in actions. Alerts now verify the browser device against an authenticated owner-scoped server subscription; stale browser endpoints no longer show a false enabled state. Opt-in can await the service worker starting instead of incorrectly requiring an installed desktop app. Permission remains explicit. Existing subscriptions can be disabled when changing accounts. Public server push configuration was verified enabled.

Actual PostgreSQL push lifecycle/ownership tests, two focused browser controls/state tests, lint and build passed. The broad fan-flow test initially failed on its old expectation that the full ranking was always expanded; updated to explicitly expand it. No real Gemini success inferred from these UI checks. Real provider push and public visual verification follow deployment 97c0c33.

Fresh public background-push check PASSED_PROVIDER_TO_WORKER_PHONE_PENDING on deployed 97c0c33: subscription persisted at sequence 30,626, page closed at 30,627, a subsequent committed wicket delivered on attempt one, and a genuine provider PushEvent receipt was observed in the service worker. Device/OS notification enumeration was not confirmed; no physical-phone display claim. The test subscription was removed. See final-public-push-refinement-report.json. Public fan controls passed four viewport widths with no horizontal overflow; no provider credentials printed or committed.


## Cross-platform notification diagnostics

Owner reports no visible notifications across laptop/phone Chrome/Brave. Cloud query showed one active subscription, 30 first-attempt sent deliveries and a fresh publisher heartbeat; those counts do not establish device display. Removed forced silent mode from future real wicket notifications, leaving presentation to browser/OS policy. Added an explicit Send test notification action using ServiceWorkerRegistration.showNotification and a message that this device-only test does not verify background delivery. Added Chrome/Edge/Android permissions, Brave push messaging and iPhone/iPad Home Screen setup guidance. Unsupported-mode messaging explains installation/private-mode limitations. No attempt to bypass permissions.

Browser opt-in/device test regression and production service-worker deduplication/open-match regression passed; lint/build passed. Official platform guidance checked: Brave Privacy Settings (Use Google Services for Push Messaging) and WebKit Web Push on iOS/iPadOS. Actual physical-device display remains pending the owner device test. Commit 5a674e8 deployed to canonical Vercel URL. Actual Chrome accepted the device-test display request and deployed service worker no longer forces silent mode; physical-device display remains unverified. See final-device-alert-test-report.json.


## Scorecard refresh resilience and community panel redesign

Fresh public APIs returned 200 in approximately 225-370 ms; owner screenshot nevertheless showed saved data with failed refresh banners. Raised custom fixture request deadlines from 5 to 15 seconds, coalesced duplicate in-flight public reads across featured/modal views and reduced player-figure polling to five seconds. Old-innings figures are withheld across innings transitions. Existing figures/history remain visible with an accurate delayed-refresh note; initial failures retain an error and retry. Successful refresh clears the note and updates the displayed timestamp. No stored figures are fabricated.

Redesigned fan chat, commentary and Ask/voice controls with dark emerald cards, chat avatars, styled suggestion buttons, inputs, source badges, compact display-innings labels and sign-in action. Added colored fixture outcome chips and proper refresh buttons. Browser regressions passed for chat draft/error behavior, voice review/permission denial, fixture controls and a forced HTTP 503 figures outage followed by recovery while preserving the batting table. Lint/build passed. Production rollout on 06de8fb in progress; provider quota remains independent of UI styling.


## Public scorecard recovery and community presentation checkpoint

Deployed 06de8fb. Custom fixture reads now share in-flight public requests across featured/modal views, allow a 15-second deadline and refresh player figures every five seconds. A background failure retains saved figures with a delayed-sync timestamp notice; initial failure remains an explicit error, and success clears the notice. Live deliveries and new innings remain independent, and old innings figures are withheld after a transition. The forced HTTP 503 browser test verified retained batting figures and recovery; chat draft/error and voice controls also passed, as did lint/build.

Fan chat, commentary, Ask suggestions/voice/input controls and fixture deliveries use the dark emerald presentation. New actual public fixture lifecycle passed player figures, ordered stream, pause/resume, two innings, result and mobile layout. Public chat and commentary loaded successfully; community controls passed 320/375/768/1440 px checks, direct chat sign-in and zero page runtime errors. Reports: final-public-scorecard-refresh-report.json and final-community-presentation-report.json. Only the newly created verification fixture was hidden with its records preserved. No real Gemini acceptance is inferred from UI verification; provider quota remains an independent gate.


## Match centre moved to the top

Moved live/upcoming/completed counters and the existing Match Centre grid directly below the welcome heading, ahead of custom/featured scores and all fan features. Added semantic region labels and a match-centre anchor. Lint and production build passed on f17ca49. Public ordering verification follows deployment.

Deployed f17ca49 to the canonical Vercel URL; public browser verification confirmed welcome/counters/match-centre/featured/chat order and no overflow at 375/1440 px.


## Commentary below featured match

Moved the combined Ball-by-ball commentary / Ask the match panel immediately below the featured match, ahead of highlights, notifications, predictions and chat. Kept its offline action guard in a separate fieldset. Lint/build passed on 82cc16f.

Public browser verified one combined commentary/Ask panel directly after the featured section on deployed 82cc16f.


## Recorded voice fallback

Added an explicit recorded-question path when browser speech recognition is unavailable or fails. Recording is permission-based, stops before 30 seconds, releases microphone tracks, and stays local until Transcribe recording is pressed. Browser recordings normalize to bounded mono 16kHz PCM WAV. A dedicated rate/concurrency-limited endpoint validates WAV headers and size, invokes the existing Gemini provider and returns a transcript for review; raw audio is neither saved nor logged. Cancel fences late callbacks and aborts transcription. Use transcript fills the question without submitting it. Answers continue to use stored match facts and refusals.

All 54 unit tests, lint/build and two browser voice cases passed: browser speech review/cancel/permission and recorded fallback using a fake microphone with actual browser WAV conversion and mocked transcription. A separate actual Gemini test successfully transcribed a locally synthesized spoken question, Who is the top scorer? (final-voice-provider-report.json). This is a known spoken fixture, not a physical microphone acceptance claim. Official Gemini audio documentation verified for inline audio and transcription. Production verification follows e072fc1 deployment.

Public verification passed on deployed e072fc1: normalized spoken test fixture POST /api/voice/transcribe returned 200 and correct transcript; the real browser reviewed/used that transcript and Ask returned 200 at stored sequence 31,588. No physical microphone acceptance claimed. See final-public-voice-report.json.


## Bonus features applied to selected custom matches

Added Interactive match selection for voice/Ask, commentary and wicket alerts. Custom commentary opens its own ordered WebSocket; demo events cannot enter the selected custom feed. Switching match remounts question/voice state. Device subscription metadata includes match ID, with explicit disable/re-enable for switching an existing browser subscription (one match per device endpoint). Future committed wicket filtering is verified against a real PostgreSQL custom fixture, including no demo leakage.

Public-only custom scorecard snapshots retain up to five visited fixtures and twelve recent outcomes, restore match cards offline after a shell reload, clearly label saved/non-live state and disable refresh while offline. No credentials/account fields are persisted. Completed current-innings scorecard views can also save a snapshot. All 55 unit tests, lint/build, push integration and production PWA cases passed. New browser checks cover selected custom question routing, offline reload with player table, disabled offline actions and reconnect delivery recovery; existing demo offline and service-worker dedup tests passed. An older loading assertion was broadened to allow the newly available saved table, and an exact select label was corrected to its combobox role before the passing run.


## Selected-match bonus feature verification

Deployed 7a50dad as dpl_3ybmat7CpbuZ4dUXTEFyPNa3oSKM. Interactive match selection now scopes commentary/voice Ask and wicket alerts to demo or managed custom fixtures. Custom commentary uses an independent ordered stream; answer/voice state remounts on selection. A browser endpoint remains subscribed to one selected match at a time, with explicit disable/re-enable when switching. Existing server subscription ownership checks apply.

Custom scorecards save bounded public snapshots for up to five visited fixtures, including current player figures and twelve outcomes, and restore saved cards after an offline shell reload. Fields are whitelisted; no tokens, credentials or account data are cached. Offline state is labelled as saved/non-live, refresh is disabled, and online replay/figures recover. Initial or changed innings are not filled with another innings' figures.

Validation: 55 unit checks, actual PostgreSQL custom future-wicket isolation, browser selected-match routing, demo/custom production offline reload and reconnect, provider-event deduplication, recorded voice regression, lint/build passed. Public owner fixture 4 answered a reviewed question at its own sequence 128 (HTTP 200) and reopened its batting table after an offline reload. Actual public custom fixture 13 subscribed via real Chrome, received one future committed wicket after page close on attempt one, and recorded a genuine provider PushEvent receipt. OS notification enumeration and physical microphone/phone display remain unverified. Test subscription removed; only the uniquely created verification fixture was hidden, with records retained. Reports: final-custom-bonus-report.json and final-custom-push-report.json.


## Voice controls simplified

Removed the owner-selected Start microphone, Stop listening and Cancel voice input controls and their native browser-recognition implementation. Recorded questions, explicit transcription, review and Use transcript remain. Updated instructions/provider error wording to match the available flow. Recorded upload/review browser regression verifies removed buttons are absent and still submits only after explicit Ask; lint/build passed on 1d06a70.


## Friendly match assistant conversation

Added greeting, wellbeing, thanks and identity responses plus app, prediction, voice, notification, offline and cricket-scoring guidance intents. Standalone social phrases use trusted replies without a model request; mixed greetings/statistics still classify through Gemini and retrieve stored facts with a sequence header. Gemini chooses a supported help intent; trusted feature guidance avoids invented match numbers. Unsupported facts and score invention requests remain refused. Rate limits still apply. UI explains both friendly conversation and data-backed match questions.

All 57 unit tests, focused real PostgreSQL Ask/commentary integration, lint and production build passed. Tests cover provider-outage greetings, app-help classification, limits, unsupported/injection refusal and hello-plus-score returning the same trusted snapshot. Public verification follows deployment bdc7d4e.


## Public friendly Ask acceptance

Deployed bdc7d4e as dpl_FkJu6rd759hDPW5XrWKdRGr4ktvm. Public HTTP 200 checks passed for Hello, the owner's mixed greeting/getting-started wording, hello plus current score, and unsupported invented-result refusal. The mixed-statistics reply retained a stored snapshot sequence (33,809); greetings and app guidance had no match-statistic snapshot header. Real Gemini classified the feature-help and mixed-statistic requests. No open-ended model-generated match numbers were introduced. See final-friendly-ask-report.json.


## Automatic random match rotation

Added durable singleton rotation settings (migration 014) and a serialized scheduler in the existing simulator daemon. After active non-demo fixtures complete, it starts one random eligible scheduled fixture; when no ready fixtures remain, it creates a new random pairing from full regular squads, avoiding the previous pairing when at least three teams qualify. Verification/acceptance squads are excluded from automatic creation. Fresh starts use the randomized fixture seed. Explicit fixture overs are respected; otherwise the rotation default applies. Completed match records and results are preserved. Any live/paused non-demo fixture prevents rotation from bypassing manual control.

Admin Fixtures exposes enable/stop-after-current controls and default overs; changes are role-protected and audited. Disabling rotation leaves the current match intact. Local PostgreSQL tests passed for queue priority, random next pairing, concurrent duplicate protection, paused/disabled behavior, completion preservation and an independent restarted worker creating/scoring the next fixture without viewers. Four related integration checks, admin browser regression, lint/build passed. Native database received only additive migration 014. Public rollout/owner-authorized activation follows 46e0d46.


## Public automatic rotation acceptance

Enabled automatic rotation on the existing Vercel deployment 46e0d46, with a five-over default. The queued owner fixture 2 completed naturally at sequence 63; its result remained intact. The scheduler then started fixture 14 with a different team pairing, committed at least 35 deliveries and displayed its live card to fans. No owner fixture was reset or deleted. Rotation remains enabled; Admin > Fixtures > Automatic match rotation can stop scheduling after the current match. See final-public-rotation-report.json.

The initial observer stopped on a transient public read timeout; the retrying observer subsequently verified the original fixture and successor. Hosted CI identified three obsolete browser assertions after earlier presentation changes: the full leaderboard is now expandable, cleared chat errors are removed, and the navigation link is named Ask the match. Updated those assertions while preserving their behavior checks.


## Rotation follow-up validation

On 26 December, all three previously failing hosted-CI browser checks passed locally after updating obsolete UI assertions, including the four required viewport widths and modal keyboard focus. Backend syntax passed. The wider live-service browser run encountered AI answer unavailable and moderation unavailable responses in separate real-Gemini acceptance cases; these remain external-service acceptance failures, not successful AI checks. Public rotation handover passed independently. Follow-up GitHub Actions run 51906800548 was triggered by pushed commit 623ef33; its final result is pending.

Final browser run: 20 passed, 2 failed (real grounded Q&A and combined real moderated-chat flow). All three repaired UI regressions and all offline tests passed.


## Bounded public demo results

Automatic rotation fixtures now have an explicit auto_generated origin (migration 015, with existing reserved-arena fixtures marked). The public match list retains only the newest completed automatic fixture, alongside all active fixtures and owner-created results. Older records remain archived internally for replay and audit; nothing is permanently deleted. Queued owner fixtures retain their custom origin. Real PostgreSQL tests verified origin, newest-only listing, preserved custom results/history, rotation and idempotent migrations. Public rollout follows.

Public deployment 58a8db1 verified: six stored automatic results produce only one latest Completed card; all seven custom results and active matches remain visible. No records deleted. See final-public-demo-result-list-report.json. Lint and focused PostgreSQL migration/rotation/listing checks passed.


## One active match across the fan dashboard

The fixed demo daemon now pauses whenever rotation is enabled or a non-demo fixture is live. The public listing suppresses the fixed demo during that period, and manual fixture starts reject a second live fixture. The random scheduler continues one fixture at a time and preserves completed records.

The live header, Match Centre and Featured Match now follow the same active fixture through a parameterized stream hook. Featured Match displays both teams' innings totals, batting/bowling roles, current innings, target, ball and bowler, plus expandable batting/bowling figures. Removed the separate duplicate custom-match feature section. Predictions, standings, chat and innings recaps now scope to that active fixture; commentary, voice Ask and wicket alerts default to it and follow handovers. Custom offline snapshots still restore and replay on reconnect.

Focused real PostgreSQL checks passed for one-fixture enforcement, rotation, fixed-demo pause and latest-only results. Browser checks verify one Match Centre card, matching featured teams/header, selected feature scope, figures, pause/resume, mobile layout and custom offline reconnect. Lint and production build passed. Provider-dependent AI acceptance was not inferred from these UI checks.

Public deployment a074de7 passed: exactly one live fixture; fixed demo hidden and its sequence unchanged; active fixture advanced; featured teams, both team-score fields, player table and fan endpoints matched. Natural handover 39 -> 40 updated the featured dashboard and selected fan features without reload. No page runtime errors or mobile overflow. All 19 browser checks independent of Gemini passed locally. Report: final-public-single-match-report.json.


## Chat moderation capacity recovery

Diagnosed the actual provider response as HTTP 429: the shared gemini-3.5-flash-lite model had exhausted its 500-request free daily allowance. A real gemini-3.1-flash-lite probe accepted the owner's nice simulation message and rejected targeted abuse. Added an optional ignored-file LLM_INTERACTIVE_MODEL setting and separate interactive provider purpose for chat moderation, Ask and voice; commentary/recaps retain LLM_MODEL, so their requests do not spend the configured interactive model's allowance. Private runtime allowlist and secure Vercel synchronization now transport that setting. Existing AI approval, rate limits, persistence and outage rejection remain in force.

All 58 unit tests and lint passed. Real Upstash + PostgreSQL + Gemini integration accepted five clean chat messages (201), rate-limited the sixth (429), blocked abuse (422), verified two-socket fan-out and preserved fail-closed behavior during an injected provider outage. Six actual model requests had zero provider failures/retries. Private configuration synchronized securely; no credential values were logged or tracked. Public acceptance follows deployment.

Deployed ea9e715 and verified public fixture 43 with two real fan browsers: nice simulation returned 201, persisted and reached the second browser through a genuine chat WebSocket frame; the draft cleared only after success. Targeted abuse returned 422 and was absent from stored history. Mobile layout had no overflow. Focused real browser moderation also passed locally. The initial public observer had an HTTP-response status accessor error (fixed); a later observation crossed fixture 42 completion before the clean final run on 43. See final-public-chat-recovery-report.json. Background commentary still has its separate exhausted daily allowance; this change does not claim that backlog has recovered.


## Duplicate prediction panel removed

Reproduced two Predict the next over sections and two highlights sections on the public site. The three sibling fan components shared the same match-ID React key, allowing old sections to be left behind when the selected live fixture changed. Assigned distinct per-feature, per-match keys so React removes the old components and keeps exactly one prediction section, highlights section and chat. Existing fixture-switch browser acceptance now checks those counts and exactly three prediction buttons; two-fan prediction submission/settlement still passes. Lint and production build passed. Public verification follows rollout.

Public deployment 66ecb25 passed: one prediction section, one leaderboard, three bucket buttons, one highlights section and one chat section on initial load and after natural handover 47 -> 48. Mobile retained one section and no page runtime errors occurred. See final-public-prediction-panel-report.json.


## Professional administrator control room

Rebuilt the admin presentation around the site's dark slate and emerald palette: a clear operator header, icon navigation, live metrics, an active-match control area, service health and shortcuts. Replaced legacy light management forms and conflicting global CSS with scoped responsive layouts, accessible labels/focus states, 44-pixel controls, loading/empty/error states and readable record cards.

All existing administrative actions remain connected: team creation, guarded renaming, player creation, fixture creation/venue edits, squad preparation, simulation start/pause/resume, rotation enable/stop/default overs, innings/player figures, chat restriction/restoration and the activity log. Added team/fixture/chat/activity search, fixture status/archive filters and pagination, explicit moderation review reasons and CSV activity export. Completed/started records remain protected; exports guard spreadsheet formula prefixes. Team lock metadata comes from the database rather than the limited fixture list.

Overview now selects the active rotating/custom fixture instead of the retired fixed demo. Controlled deliveries carry the displayed match ID, verify the same match before queueing, and confirm its committed sequence. Stale requests return 409; paused/offline fixtures cannot queue hidden deliveries. The legacy endpoint and demo snapshot remain compatible. Background AI capacity reporting is separate from interactive chat availability. Administrator messages no longer offer fan-only restriction controls.

Validation: 58 unit tests; real PostgreSQL administrator, fixture and rotation checks; all 20 browser checks independent of the AI provider; lint and production build passed. New browser coverage exercises actual rotation settings/toggle, team search, fixture filtering, reviewed chat restriction/restoration, CSV download and every management tab at 320/375/768/1440 pixels. Existing create-team/fixture, preparation, pause/resume, scorecard and controlled-delivery flows remain verified. Public rollout follows.

Public deployment c5b8cc0 verified: the admin overview followed active fixture 58 and confirmed delivery #31 against that fixture's persisted ball history. Teams/players, fixture search and scorecard inspection, moderation, and activity export all opened successfully. Dark theme confirmed; overview passed 320/375/390/430/768/1024/1440-pixel checks, each management tab passed 320/375/768/1440, and no page runtime errors occurred. Public rotation settings, squad records and chat access were left unchanged. Updated the older public observer to account for multiple cards per management section. See final-public-admin-delivery-report.json.


## Browser push registration recovery and in-app wicket alerts

The owner's Registration failed - push service error occurs in the browser push-registration step, before a new server subscription is stored. Preflight verified public push enabled, the public key matching ignored backend configuration, and actual persistent Chrome registration succeeding. Brave's official help confirms that Use Google Services for Push Messaging enables push support; the app cannot change that browser privacy setting.

Added activated-service-worker readiness with a bounded wait; public-key format/mismatch checks; one bounded transient browser-registration retry; explicit device-only reset; and useful permission, service, ownership, finished-match and connection guidance instead of raw native errors. Alerts become enabled only after the existing authenticated API confirms storage. Reset leaves offline scorecards/caches intact. Finished fixtures now reject unusable new subscriptions.

Added an explicit in-app alternative for signed-in fans: future committed wicket banners while the page remains open, without PushManager or notification permission. Watermarks, match/user scope and expiry prevent old/replayed wickets or duplicate events from alerting. In-app banners are labelled separately from background push and do not claim delivery after the page closes. Notification permission remains an explicit button action.

Validation: 62 unit tests, real PostgreSQL future-wicket/ownership/retry/expiry and finished-match protection, all 21 browser tests independent of the AI provider, lint and production build passed. The browser-service failure fixture verified two bounded attempts, zero server subscription writes and recovery guidance; in-app mode then received an actual stored wicket through the application stream and ignored a replayed earlier wicket. A later successful browser fixture enabled background mode only after API acknowledgement. Real public Chrome/provider acceptance follows deployment. References: https://support.brave.app/hc/en-us/articles/360017989132-How-do-I-change-my-Privacy-Settings and MDN PushManager.subscribe / ServiceWorkerContainer.ready.

Public deployment 47f2221 passed actual persistent Chrome registration and provider-to-service-worker delivery for fixture 69. Subscription began after sequence 2; the page was closed before sequence 4; a later committed wicket was sent on attempt one and produced a genuine provider PushEvent receipt. The test subscription was removed. OS notification enumeration and physical-phone display remain unverified; this is not an all-platform popup claim. Server keys/configuration matched the ignored configuration. See final-public-push-report.json. Brave privacy settings and network policy remain under the device owner's control; the new UI gives recovery guidance and the explicit in-app alternative.


## Reliable completed-innings highlights

Public preflight found a live match with zero generated recaps and one pending summary, while completed previous matches already had saved recaps. The background Gemini model was reachable in the actual probe. The panel depended entirely on completed AI prose and reset to the new fixture at each rotation, which left it looking empty despite stored completed-innings facts.

The summary API now returns three immediate scorecard-grounded highlights for completed innings without AI output, clearly labelled source=scorecard; generated recaps replace those same innings with source=ai. Factual reads pass the same marker/number/qualifier grounding validator, use bounded short-lived shared reads, and do not persist fabricated AI output or new result records. An explicit includePrevious option returns the latest completed non-test fixture only while the requested live custom match has no completed innings. Context identifies both requested and displayed matches; regular default API reads stay scoped.

The UI labels Current match versus Previous completed match with real team names, retains the previous recap until the current innings completes, refreshes on completion, and upgrades cards on AI events. Live events are match-scoped and cannot be erased by an older in-flight REST response. Latest summaries now refreshes; pagination retains the correct match scope, and empty/loading/pending states explain the actual phase. Recap model work has its own background request queue so it cannot wait behind commentary pacing; it continues to use background capacity, preserving the separate interactive chat model. Reconciliation scans run once per minute, with durable new innings jobs polled every three seconds. Successful worker requests clear stale error status.

Validation: 63 unit tests, three summary integration checks (including a real Gemini request producing exactly three grounded highlights on its first attempt), all 22 browser checks independent of AI, lint and production build passed. Integration covers immediate facts with no stored AI rows, explicit previous-match context, AI upgrades and automatic return to current innings. Browser checks cover source labels, refresh, other-match isolation, live-event deduplication and REST race recovery. Public verification follows rollout.

Public deployment d6ae74f passed recap recovery acceptance across natural handover 162 -> 163: recaps visible on load, Latest summaries refresh working, previous completed match explicitly labelled, and three current scorecard highlights appeared automatically when the new innings completed. Mobile had no overflow and the browser reported no runtime errors. Public AI wording refinement was not observed; the live background worker reported AI_HTTP_429, so facts stayed visible with their correct Scorecard recap label. Local real-Gemini summary generation had passed, but no public AI-upgrade success is inferred. No paid upgrade or interactive-model capacity change was made. Report: final-public-recap-recovery-report.json.
