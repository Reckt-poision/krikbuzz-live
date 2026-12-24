# Roadmap execution

Source: the user-supplied Engineering Implementation Roadmap, copied to `implementation-roadmap.md`. Work follows its order on the existing Express/React stack selected by the user.

Current audited phase/acceptance status, external blockers and verification updates are maintained in the repository-root `DEVELOPMENT_PROGRESS.md`. Historical phase notes below record earlier checkpoints; subsequent verification does not imply public deployment or real-provider acceptance.

## Phase 0 — foundation

- [x] Preserve the working application and implement the exact health response.
- [x] Configure same-origin API/WS, environment overrides and allowed browser origins.
- [x] Add request limits, structured request logging and stable foundation errors.
- [x] Remove four unused-state/variable frontend lint errors.
- [x] Add backend syntax checking, HTTP tests, CI and run documentation.
- [x] Prepare Compose, Dockerfiles, environment templates and an empty database baseline.
- [x] Create isolated project Git repository; save the foundation checkpoint.
- [x] Record local test, lint, build and baseline integration results in `test-report.md`.
- [x] Verify Compose configuration and fresh production-image Compose startup on the GitHub runner with the isolated CI overlay.
- [x] Observe successful hosted core and production-container CI after configuring the private origin.

Docker was not found in this environment. Prepared configuration is not a measured container startup. Native PostgreSQL match records are preserved.

## Following phases

1. Migrations, original demo seed, authentication and roles.
2. Pure scoring, durable sequences and independent always-live simulator.
3. Outbox/Redis fan-out, ordered replay and 50-client verification.
4. Prediction locking, exactly-once settlement and live leaderboard.
5. Chat, atomic rate limiting and real AI moderation.
6. Nonblocking commentary and grounded match Q&A.
7. Responsive accessible interface and authenticated fan flows.
8. Reliability, public deployment and measured evaluation.

G1/G2 and bonuses remain gated on mandatory requirements. No public deployment, load SLA or real-provider AI validation is claimed.

## Phase 1 — migrations, authentication and roles

The user explicitly requested this next phase while Docker/hosted CI verification remained pending; that environment limitation is still recorded above.

- [x] Ordered, checksummed, transactional migrations; adopt the existing schema.
- [x] Apply migrations locally and verify six historical matches and ten historical innings are unchanged.
- [x] Seed one public `demo` with two original squads (22 players), first innings and five-over configuration.
- [x] Verify setup is repeatable without duplicating or overwriting the demo.
- [x] Signup/login with normalized email, input validation, salted Argon2id and short-lived verified JWTs.
- [x] Public fan-only signup; current DB role checks and restricted administrator CLI.
- [x] Protect legacy mutations and simulator controls; add the required admin simulation placeholder.
- [x] Shared PostgreSQL authentication throttling, bounded hashing concurrency and generic credential errors.
- [x] Frontend signup/sign-in/sign-out; in-memory tokens and automatic session expiry.
- [x] Local regular tests, real PostgreSQL integration, native smoke, lint and build pass.
- [ ] Run full browser auth E2E, Docker startup and hosted CI in their target environments.

The `demo` is scheduled until Phase 2 supplies the independent producer. The Phase 1 simulation endpoint explicitly reports `simulation.available: false`. No default admin/password or test account was left in the project database. Next: Phase 2 scoring, durable delivery sequences and the always-live demo producer.

## Phase 2 — scoring and durable simulator

- [x] Pure scoring reducer: runs, simple wickets, legal balls, extras, free hits, strike and bowler rotation.
- [x] Five-over innings, automatic chase with switched teams, target completion and persisted cycle results.
- [x] Independent producer with dedicated advisory-lock ownership and transactional delivery/state/statistics updates.
- [x] Persisted RNG, globally increasing ball/innings sequences and restart recovery.
- [x] Durable ball history, outbox events and pending commentary jobs; fallback commentary is explicit.
- [x] Public JSON match list, match state/heartbeat and complete ascending REST ball replay.
- [x] Admin tick requests use the controlled producer; legacy mutations reject demo state.
- [x] Apply migration 004 locally; idempotent seed reuses demo database ID 8.
- [x] Verify 1000 committed deliveries, rollback, competing ownership, restarts, cycle results and independent process cadence in an isolated schema.
- [ ] Verify sustained cadence in the deployment environment; local sampling is not an uptime SLA.

Start the native producer with `npm run dev:simulator`; Compose defines a separate simulator service. Docker startup and hosted CI remain unverified.

## Phase 3 — WebSocket delivery and ordered replay

- [x] Public match/cursor validation, origin checks and explicit WebSocket close behavior.
- [x] Independent retryable outbox publisher and one shared Redis subscription per match per hub.
- [x] Register-before-high-water replay, bounded SQL pages and serialized per-client delivery.
- [x] Deduplicate notifications; reconcile every 500 ms to recover silent pub/sub gaps.
- [x] Bounded transport buffering, isolated senders, send timeouts and ping/pong liveness.
- [x] Browser snapshot/cursor, reconnect backoff/jitter, duplicate/gap handling and connection-state display.
- [x] Local 50-client integration, commit-during-replay, reconnect, lost-tail recovery, publisher failure/concurrency, hub restart and match isolation.
- [x] Add real Redis transport interruption/recovery test and Redis CI service.
- [x] Real Upstash interruption/recovery test, including observed notifications before and after interruption.
- [x] Real Upstash 50-client/100-new-ball load: exact 5000 deliveries, maximum sampled latency 158 ms, ten reconnecting clients with exact replay.
- [x] Browser demo disconnect/reconnect and score recovery across an innings transition.
- [ ] Docker startup, hosted CI, full future fan-flow E2E and the public 50-client latency gate remain later/environment checks.

Run `npm run dev:publisher` alongside the API/simulator and point `REDIS_URL` at Redis. SQL reconciliation continues to deliver committed balls while Redis is unavailable; the outbox remains pending for retry. Phase 3 is locally verified; public deployment gates remain open. Redacted load measurements are in `phase3-load-report.json`. Next: Phase 4 predictions and leaderboard.

## Phase 4 ? locally verified

Prediction API, atomic first-attempt locks, per-fan uniqueness, scoring/voids, exactly-once settlement, cumulative ranks, durable non-ball events and the fan UI pass local unit/HTTP/PostgreSQL/Redis/browser gates. The real 50-client regression passes with max latency 188 ms; see `phase4-load-report.json`. Phase 5 is next; real Gemini credentials are still absent. Public deployment and hosted CI remain unverified.

## Phase 5 ? locally verified

Real Gemini moderation now passes using the user-authorized Flash-Lite configuration. Atomic Redis five-per-ten-second limiting, blocked/unchecked-message privacy, transactional approved chat events, history, responsive UI and two-fan browser flow pass. Added bounded provider retries/concurrency and proved slow moderation does not block scoring. Seven integration cases, five browser cases, 38 regular tests and five contract tests pass. See `phase5-chat.md`; Phase 6 commentary/Q&A remain pending.


## Phase 6 - locally verified

Independent commentary worker, recoverable fenced leases, immutable AI results, transactional event publication, cursor-based history and late UI merging are implemented. Gemini selects a factual alternative verbatim; the UI labels this constraint and distinguishes pending fallback. Ask the match uses an allowlisted intent and fixed SQL snapshot, validates exact factual output, refuses unsupported requests and fails safely on provider outage.

Real Upstash/Gemini coverage passed for 100 balls and 50 fans: all 100 AI lines validated, all 5000 client deliveries exact, maximum connected latency 315 ms. Provider quota errors required durable retries; the earlier failed coverage attempt remains documented. Eight browser tests and native smoke pass. See phase6-ai.md and phase6-load-report.json. Phase 7 full product-quality audit is next; no public deployment or hosted CI/container result is claimed.


## Phase 7 - locally verified

Sticky score/global-innings scope, functional desktop/mobile navigation, recent deliveries, keyboard/dialog focus handling, reduced motion and loading/empty/error/retry/expiry states are implemented. Chat recovery and countdown preserve drafts. Refresh recovers the stored last ball/bowler; late historical scorecard responses are fenced. Thirteen browser cases pass, including all four widths and two fans completing predictions, real chat and grounded questions without page/console errors. Lint/build pass. See phase7-ui.md and screenshots/. Phase 8 is blocked on the absent Git origin/Railway project and container/hosted/public runtime; no public SLA is claimed.


## Phase 8 - hosted core and containers verified; public deployment pending

Private origin/main is uploaded. GitHub run 51581371820 passed core checks and fresh production-image container startup/restart replay on code commit 64c965e. The full 50-client/100-ball runner-local Redis load passed with 5000 exact deliveries and maximum connected latency 155 ms. Provider cases without CI keys are explicitly skipped; local real Gemini/Upstash evidence remains separate. Reports: phase8-ci.md and its two JSON artifacts. A new Krikbuzz Live Railway project is authorized; Railway is not yet connected, so no project/public domain or release exists.
