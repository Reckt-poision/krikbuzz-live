# Phase 0 verification — 23 December 2026

Environment: Windows, Node.js 24.12.0, existing native PostgreSQL connection. Stack retained as Express/React per the user's choice.

| Check | Observed result |
|---|---|
| `npm test` | 17/17 passed: result validation plus real HTTP health/CORS/preflight/error/logging checks |
| `npm run lint` | Backend JavaScript syntax and frontend ESLint passed |
| `npm run build` | Vite production build passed |
| `npm --prefix backend run test:schema` | Fresh schema and fixture operations passed in an isolated transaction, rolled back afterward |
| `npm --prefix backend run test:smoke` | Temporary API/Vite stack passed direct and proxied health, real DB-backed match listing, frontend HTML and proxied WebSocket handshake |
| Project Git root | Initialized at `C:/Users/arman/krikbuzz-live`, separate from the user's home repository |
| Ignore rules | Root/backend `.env`, dependency directories and frontend build output are ignored |
| Docker startup | Not run: Docker CLI/engine unavailable in this environment |
| Remote CI | Definition added; no configured project remote or observed hosted run |

The first HTTP run exposed incorrect request-path logging after Express router mounting. Capturing the path before routing fixed it; the final suite passed. An already-running Vite process prevented another dev instance under its project lock. The smoke command uses a separate port and Vite's explicit multi-instance option without stopping the user's server; the final smoke passed.

Smoke checks do not start the simulator or submit mutation requests. Historical match rows remain unchanged. The schema check creates temporary tables and fixtures in one transaction and rolls them back.

Container and hosted-CI gates remain open. These checks do not establish an always-live demo, authentication compliance, replay correctness, real-provider AI coverage, browser accessibility or a public 50-client latency SLA. Those require later phases and their measurements.

## Phase 1 verification — 23 December 2026

| Check | Observed result |
|---|---|
| Regular suite (`npm test`) | 25/25 passed, including real Argon2id/JWT behavior, account HTTP contracts and the earlier result/foundation tests |
| PostgreSQL integration | Passed in an isolated temporary schema: migrations and seeding twice, 22-player original squads, concurrent duplicate signup, login, current-role checks, restricted admin CLI, shared 20-of-24 attempt limit and window expiry |
| Native migration/seed application | Two migrations applied; created `demo` as database match 8; six existing matches and ten existing innings compared before/after and preserved |
| Repeated native setup | No pending migration; same demo reused without duplicate seed records |
| Lint/build | Backend syntax, frontend ESLint and Vite production build passed |
| Native smoke | Public health/demo/matches, frontend serving, WebSocket proxy and denied anonymous simulator writes passed; no simulator was started |
| Existing backend on port 5000 | Health 200 with exact status; anonymous `/api/auth/me` 401; `/api/matches/demo` 200 with ID `demo` |
| Production dependency audit | `npm --prefix backend audit --omit=dev` reported zero vulnerabilities at check time |

No administrator or test fan was created in the public application schema. Restricted CLI creation was exercised only in the disposable integration schema. The local signing secret was generated in ignored `backend/.env` without printing its value. No historical match or innings was overwritten.

Initial checks found and corrected a 400-versus-422 response for valid JSON `null` on auth routes, a test-pool connection configuration issue and explicit type inference needed in the seed SQL. The final listed checks passed after those corrections.

Known limits: Docker execution, hosted CI and full browser auth E2E are unverified. The pre-existing development-only nodemon dependency tree still reports two moderate audit findings; the production dependency audit is clean. Public match list contract migration, the independent demo producer, durable replay and multi-client performance remain subsequent phases. The admin simulation route currently returns an explicit unavailable-producer placeholder.

## Phase 2 verification — 23 December 2026

- Regular suite: 32/32 passing, including free hits/extras, strike/over changes, all-out/target/over-limit completion, 1000 deterministic reducer deliveries, custom-format results and winner masking on public detail.
- PostgreSQL integration: 2/2 passing in disposable schemas. The producer test commits 1000 balls and checks matching delivery/outbox/job counts, scorecard/legal-ball totals, switched teams, targets, persisted winner/tie results and globally ordered REST replay without truncation.
- Ownership/recovery: a second producer cannot acquire the lock; a non-owner cannot append a ball. An injected late outbox constraint failure rolls back scores, deliveries, RNG and sequence. Reopening the producer resumes saved state.
- Actual independent worker: no API or browser running; sampled delivery gaps were 2018, 2051 and 2014 ms at the default 2000 ms interval. A worker process restart resumed the global sequence. This short local sample does not establish deployment uptime or latency guarantees.
- Native migration 004 applied successfully; repeated seeding reused existing demo database ID 8. The 1000-ball load ran only in a disposable schema.
- Final backend syntax/frontend lint, production build and native API/Vite/WebSocket-proxy smoke checks all passed. Smoke did not start the simulator or mutate match records.

Outbox publication, demo WebSocket fan-out/replay, browser live transitions, real AI commentary and the 50-client measurement remain future work. Fallback commentary and queued AI jobs do not establish real-provider AI compliance.

## Phase 3 local verification — 23 December 2026

- Regular suite: 33/33 passed, including browser reconnect cursor, duplicate rejection and gap-triggered replay.
- PostgreSQL integration: auth, durable scoring and the new real-WebSocket test pass; the optional real Redis test is skipped locally because `REDIS_TEST_URL` is not configured and no usable Redis/Docker runtime is installed. The existing WSL distribution cannot mount its missing disk. CI now provisions Redis and sets the test URL; no hosted execution result is claimed.
- Fifty clients each received exact sequences 1–33 while new balls were committed/published during one client's paused replay: 1650 ordered deliveries, with no duplicates or missing sequences. Further live deliveries, offline reconnect, late/duplicate notifications and a lost tail were verified. At the production 500 ms SQL reconciliation interval, the maximum sampled local live latency was 518 ms, including recovery without Redis notification. Notification callbacks were injected for this measurement; it does not establish real Redis transport or public deployment latency.
- Publisher failure leaves outbox rows pending for retry. Concurrent publishers claim a ten-ball batch without double-publishing. Hub restart replays from the saved cursor, and another match subscription receives no demo balls. Injected transport backpressure disconnects only the slow peer with 1013.
- Invalid/missing/duplicate query fields, future/unsafe cursors and unknown matches close with 1008. Untrusted origins fail the handshake with HTTP 403. The first test exposed the WebSocket library's default 401 origin denial; explicit 403 handling fixed the mismatch.
- Backend syntax, frontend lint and production build passed. Native smoke passed through the Vite proxy with subscribed WebSocket replay through `ready`; it did not start the simulator or mutate historical match data.
- Real Redis interruption/recovery coverage is implemented using unique channels and a TCP proxy, without stopping or flushing the supplied Redis service. It must pass in CI or an environment with `REDIS_TEST_URL` before that runtime gate is closed.

Remaining gates: real Redis execution, full browser E2E, Docker startup, hosted CI and a public 50-client run. AI commentary, predictions and moderated chat are subsequent phases. All integration fixtures were isolated in disposable schemas.

## Acceptance audit continuation — 23 December 2026

- Re-ran baseline: 33 Node tests passed; lint/build passed; integration 3 passed/1 real-Redis skip. Native baseline schema rollback and proxy smoke passed.
- Added Vitest/Supertest: 5 HTTP contracts passed, including production static frontend routing without masking API/WS 404s.
- Installed Playwright Chromium and verified signup, sign-out, rejected login, successful login, refresh expiry and absence of persisted bearer tokens for independent desktop/mobile fans: 1 test passed. Fixed signup mode persisting into the next sign-in dialog. Vite storage preferences are allowed; only token persistence is prohibited.
- Final integration run: 3 passed/1 skipped, local maximum sampled live latency 148 ms. This is still not the full 100-new-ball/provider/public acceptance sample.
- Redacted external preflight failed because `REDIS_TEST_URL`, `LLM_API_KEY`, `LLM_MODEL` are absent from ignored `backend/.env`. The file is ignored and untracked. No external tests are reported as passed. No origin remote or Railway project is configured; deployment artifacts are prepared but unexecuted.

## Phase 3 completed locally — real Upstash verification

The user supplied Redis configuration, stored only in ignored/untracked `backend/.env`. LLM credentials were not needed or used. Network access outside the sandbox was needed for Upstash; a sandboxed readiness attempt failed before the network-enabled test passed.

- Integration suite: 4/4 passed, no skips, including actual Redis notification interruption/recovery. Browser suite: 2/2 passed, including visible score recovery after offline replay across an innings change. Regular tests 33/33, contract tests 5/5 and lint passed.
- SQL-only load: 50 clients, 100 new balls, 5000 exact deliveries; max 517 ms, p95 500 ms, max cadence gap 2025 ms; ten clients replayed missed deliveries. This is recorded separately from Redis acceptance.
- First long Redis attempt aborted after 60 balls with insufficiently specific redacted diagnostics; no successful load result was claimed from that attempt. The harness was improved to report safe failure categories and run the retrying publisher independently from scoring.
- Fresh real Upstash load passed: 5000 exact deliveries, 100 published outbox rows, no publish retries or hub errors. Connected samples: 4970; p50 90 ms, p95 138 ms, p99 153 ms, max 158 ms. Max server send-completion latency: 158 ms; max inter-ball gap: 2015 ms. Ten reconnecting clients caught up exactly; max catch-up: 21 ms. SQL reconciliation accounted for 750 deliveries during this Redis run.
- Raw reviewed/redacted report: `docs/phase3-load-report.json`. Test data used unique schemas/channels and was cleaned up without modifying historical application rows. Future raw reports use ignored `backend/load-results/`, separately from Playwright's cleaned output directory.

This verifies local Phase 3 acceptance. The public deployment SLA, hosted CI and container startup are not claimed. Phase 4 is next.

## Phase 4 local verification

35 regular, 5 HTTP contracts, 5 PostgreSQL/real Redis integration tests and 3 browser tests pass. Covered eight concurrent duplicate requests, submit/start race, first-ball wide, nine score outcomes, rollback on late outbox failure, idempotent resettlement and partial-over voids. Two browser fans submit with keyboard controls and see settled leaderboard updates. Upstash delivers non-ball events independently of ball sequences. Full regression: 100 balls, 50 clients, 5000 exact deliveries, 133 published outbox events, 0 retries/errors, maximum receive latency 188 ms; p50/p95/p99 90/134/171 ms, maximum cadence gap 2045 ms, max catch-up 17 ms. Report: `phase4-load-report.json`. These are local measurements; no public deployment is claimed.

## Phase 5 completion checks ? 24 December 2026

38 regular tests, 5 contracts, 7 PostgreSQL/real Redis/Gemini integration cases and 5 browser cases passed. Real chat acceptance: five 201 responses, one 429 response for the sixth concurrent clean submission, abuse 422, five approved rows and approved-only fan-out to both viewers. Final complete integration run: six provider requests, six attempts, no retries/failures; earlier passing run recovered one transient error. Local fault-injected PostgreSQL check proves scoring commits during delayed moderation and chat/outbox rollback prevents partial persistence. Lint/build pass. Full details and limitations: `phase5-chat.md`. Older provider failures and browser fixture isolation failures were fixed or explicitly recorded, not counted as passes.


## Phase 6 completion - 24 December 2026

40 regular tests, five HTTP contracts, nine integration cases (none skipped), eight browser tests, lint/build and native API/Vite/WebSocket smoke passed. Durable worker tests cover paused-AI scoring isolation, concurrent claims, invalid-output retries, expired lease recovery and fencing of late results. Real Q&A matched stored score/top-scorer/run-rate/extras snapshots using eight requests/attempts with no failures; unsupported questions were refused. Real chat regression used six attempts with no failures.

First AI coverage sample failed its drain deadline; 95 lines were observed before failure, and final partial count was not captured by the old harness. Q&A during that busy sample hit HTTP 429. Improved Retry-After handling, durable quota backoff and partial-count reporting preceded the passing run; no earlier failure is relabelled. Final real Upstash/Gemini sample: 100 validated AI-selected lines, 5000 exact deliveries to 50 fans, 233 published events, no publisher retries/hub errors. Latency p50/p95/p99/max: 70/144/311/315 ms; max gap 2020 ms; ten exact reconnects, max catch-up 9 ms. AI used 131 requests, 207 attempts, 76 provider retries and 31 durable job retries. This establishes eventual coverage within the test deadline while live scoring continued, not fault-free provider service or immediate commentary. See phase6-load-report.json and phase6-ai.md.

Browser coverage includes grounded real Q&A/refusal, provider-down errors without invented answers, moderated two-fan chat and keyboard question controls at 320/375/768/1440 px. Full Phase 7 product-quality audit and public deployment/CI/container checks remain open. All test data stayed in isolated schemas/channels; native historical scores were preserved. backend/.env remains ignored and untracked.


## Phase 7 UI acceptance - 24 December 2026

Thirteen Playwright cases passed in 48.2 seconds; lint and production build passed after final UI changes. The suite includes a complete two-fan desktop/mobile prediction-to-leaderboard, real moderated chat and grounded Q&A flow with no page/console errors. Full-page overflow checks, sticky score, keyboard navigation, dialog containment/Escape/return focus and screenshots cover 320, 375, 768 and 1440 px. Fault/recovery cases cover loading/empty feeds, history recovery, server retry, visible session expiry, unavailable AI and draft-preserving chat countdown. Existing real-service abuse/refusal and WebSocket offline/replay checks pass.

The first new layout test assumed a fresh fixture exposed View Scorecard; a later check found native Shift+Tab cycling outside the content, prompting explicit keyboard containment. A standalone flow initially expected initialized simulator state; the test now handles null state. One combined run advanced scoring while the second prediction POST was still pending; final acceptance waits for HTTP 201 and the submitted state before advancing. All failures were diagnosed and are not counted as passes. Final status: 13 passed, no skips/failures. Screenshots contain isolated fixture data; commentary fallbacks shown there do not count as AI coverage. The separate real 100-ball coverage evidence remains phase6-load-report.json. Screen-reader basics were checked through semantics/live regions/labels; no exhaustive physical-device certification is claimed.


## Hosted CI and production containers - 24 December 2026

Run 51581371820 passed both jobs on code commit 64c965e. Core: 40 regular tests, HTTP contracts, ten browser cases (three provider cases skipped), seven integration cases (two provider cases skipped), lint/build, migration/seed, native proxy smoke and Compose validation. CI intentionally has no Gemini key; real Gemini/Upstash evidence remains the prior local runs.

Runner-local Redis/PostgreSQL full load: 50 clients, 100 new balls, 5000 exact deliveries, all 133 outbox events published, no publisher retries/hub errors. Connected p50/p95/p99/max: 59/109/114/155 ms; maximum cadence gap 2004 ms; ten exact reconnects, maximum catch-up 10 ms. Initial hosted run 51580701782 also passed, maximum latency 172 ms. Reports: phase8-ci-load-report.json and phase8-ci-container-report.json.

Fresh Docker build/Compose startup passed on the GitHub runner with the production root image for API/workers and all seven services running. Built JS/CSS, direct production and Vite-proxied WS, three viewer-independent balls, two live balls, three commits while API stopped, and exact four-ball replay after restart passed. Cleanup removed only the uniquely named CI project's containers/volumes. Real AI is not claimed from the empty-provider container test. Windows Docker remains unavailable, but that environment limitation no longer blocks runner container evidence. Railway/public deployment remains unverified.


## Vercel target and Neon adapter preparation - 24 December 2026

Vercel image run 51586048264 passed all three jobs on c6ea2ea: core, original production containers, and Vercel containers. The new image's private-file bootstrap ran with a synthetic empty payload; built frontend assets, direct/proxied WS, worker independence during API outage and exact persisted replay passed. No real Gemini key or live Neon database was used on the runner. Redacted metrics: phase8-vercel-ci-report.json.

After Neon was selected, added direct-URL integration support with native-setting precedence, enforced TLS verification and safe pooled/malformed-setting rejection. All 43 local regular tests passed. The native PostgreSQL migration/seed/auth races/roles/throttle integration case passed after the connection change, using an isolated schema. Hosted verification for the final adapter is pending, and no cloud database data has been modified.
