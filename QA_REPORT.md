# Krikbuzz Live QA audit

**Later hosting migration:** the replacement https://krikbuzz-live-arena.vercel.app passed the same 50-client/120-second public WebSocket gate (2,900/2,900 updates; maximum conservative latency 832 ms; three reconnect rounds). Gemini remains blocked on its daily quota. See [migration results](docs/maintenance/new-account-migration.json). The full audit below is historical and has not been regenerated or relabeled by these targeted checks.

Generated 2026-12-26T12:48:17.292Z; code revision 0ea0c4d6b38d479e7843f7313b878386e0583c35. Baseline was recorded and committed before application fixes. **Deployment ready: NO.** Mandatory **90/100**, bonus **28/30 estimated**, overall **118/130 estimated**. This is an evidence-based engineering assessment, not an official evaluator award.

## Release blockers

- Critical: public 50-client ordered-live delivery/latency/continuity gate fails.
- Fresh production AI recap not observed within the final 150-second window.
- Production signup/login write checks were intentionally not run; physical device/microphone/screen-reader checks remain NOT TESTED.

Remaining critical bug: **QA-012, public WebSocket continuity**. The final passive test received 1137/2950 messages (38.54%), max conservative live latency 63290ms, with 50 unexpected disconnects. HTTP-wake and app-heartbeat diagnostics did not reliably cure the stall. Producer REST sequence continued; local real-Redis two-hub transport passed. Root cause is not proven; no paid upgrade, alternate host or speculative production transport change was made.

The final production AI monitor confirmed 10/10 consecutive natural commentary lines after the fairness fix, but did not observe a fresh recap within 150 seconds. Earlier public AI recaps and real local recap/idempotence tests passed. This is retained as a separate optional gate failure.

Test totals use latest suite/case outcomes. Earlier failures and candidate probes are preserved separately, not erased or double-counted.

## Architecture and data safety

React/Vite frontend, Express ESM API, PostgreSQL/Neon, durable per-match producer, SQL replay/outbox and Redis wakeups; separate simulator, publisher and AI/push workers on Vercel container services. Every test write uses a random, exclusively owned local schema. Public HTTPS/WSS/Neon checks use GET, socket subscriptions and read-only SELECTs. No owner records, roles or credentials were changed. Configuration values are never included in evidence. See discovery.json for migration and ignore checks.

## Rubric

| Category | Earned / max | Evidence in docs/qa/final | Deductions |
|---|---|---|---|
| Auth and roles | 10/10 | system.json; auth unit/integration/browser tests | None |
| Live feed and data model | 12/12 | public.json; system.json independent 90-ball reduction; scoring integration and unit edge cases | None |
| Realtime and reconnection | 10/20 | public.json; multi-hub-load.json; system.json stress; realtime integration | Public strict latency/cadence/replay gate incomplete; inspect metrics |
| Predictions and leaderboard | 15/15 | predictions unit 9-cell matrix + real HTTP/concurrency/settlement + multi-hub standings | None |
| Fan chat | 10/10 | moderation.json 11 real fixtures; chat integration 5/10sec and recovery/fail closed | None on executed fixture set |
| AI features | 18/18 | ai-evaluation.json independent frozen snapshots; real-ai-load.json; fault injection integration | Full 100-ball real commentary observed; 30/30 precise grounded answers |
| Engineering and UX | 15/15 | exact viewport axe; browser suite; unit coverage; build/lint; dependency scans; discovery; versioned docs | Automated evidence only; physical screen-reader/device checks remain separate |

Initial mandatory score: **70/100**, initial estimated bonus: **18/30**. Source: docs/qa/baseline/README.md; baseline remains immutable.

## Test execution

213 test cases counted: 211 PASS, 2 FAIL, 0 BLOCKED, 0 skipped/NOT TESTED. Cases count executed test-runner cases plus explicitly identified extended checks and one public monitor; assertions, browser viewports and load deliveries are not inflated into test counts. Raw Node/Playwright failures remain failures even where the root cause is provider quota. Dependency/lint/build commands are additional command checks, not test cases. TEST_RESULTS.json preserves per-command exits and all detailed cases.

## API contract

Actual local HTTP checks cover exact health, {token,user} authentication (existing expires_in preserved), {balls}, prediction, leaderboard, moderated chat, {answer}, admin-only simulate and WS replay. Actual JWT expiry/tampering, signup role injection, malformed JSON, cursor validation, SQL-shaped IDs, CORS/WS origin denial and role separation are exercised. Existing contract tests include stubbed handlers; those are not used as proof of database/provider behavior. Existing integration and extended HTTP suites provide real storage/roles/provider evidence. Production authentication writes were intentionally not run.

## Persistence and correctness

Independent event reduction checked 90 balls across 3 innings against payloads and PostgreSQL totals, overs and run rate. Existing deterministic units exercise legal-ball/extras/free-hit/byes/run-out edges and all nine prediction outcomes/boundaries. Actual server restart preserved {"users":1,"balls":90,"predictions":1,"scored":1,"chat":1,"duplicateScoring":false}. Chat inserted for the restart fixture is explicitly not moderation acceptance. Multi-hub tests cover shared limits, locks, chat and standings; fake AI in that scaling harness is explicitly labelled.

## UI, accessibility and security

Exact 320x568, 375x667, 390x844, 768x1024, 1440x900 axe results: docs/qa/final/accessibility.json. Browser tests also cover account, admin, scoreboard, loading/error/empty states, keyboard/modal focus, offline/replay, permission recovery, chat/prediction/Ask flows. Retained screenshots and traces are under ignored backend/test-results; structured findings are versioned. Tests using route mocks validate UI boundary behavior, not real AI/push delivery. Dependency audits and configured-secret/tracking checks are recorded separately. Unit-only coverage is not whole-app coverage; baseline measured 86.13% lines/84.65% branches/93.96% functions in loaded files.

## Remaining gates

See BUG_REPORT.md and AI_EVALUATION_REPORT.md for genuine provider limitations. Physical phones, Brave/iOS, actual microphone capture, manual permission dialogs and human screen-reader review are NOT TESTED, not PASS. Bonus weighting is estimated and device limitations are not hidden by synthetic tests. Public performance is assessed independently of local load.

## Reproduction

Run **npm run qa** for the full supported suite, real providers, isolated storage, read-only public 50-client monitor and report generation. Expected duration is several minutes; a provider gate failure deliberately returns a failing exit status. Credentials must be in ignored backend/.env; REDIS_TEST_URL must reach real Upstash and LLM rotation confirmation must be present. Native PostgreSQL is required. Run categories with node scripts/qa.mjs --group checks|unit|integration|browser|load|security|extended|public|report. Use --phase baseline only for a new explicit baseline, never overwrite this recorded audit casually. Direct scripts: node backend/scripts/qa-system.mjs; node backend/scripts/qa-ai.mjs; node backend/scripts/qa-bonus.mjs; node backend/scripts/qa-public.mjs. Detailed command evidence and local redacted log paths are in TEST_RESULTS.json. Lighthouse evidence is separate from automated WCAG checks.

## Evidence index

All machine-readable final evidence is in docs/qa/final; initial evidence is in docs/qa/baseline. Detailed report regeneration: node scripts/qa-report.mjs. Target one supported job with node scripts/qa.mjs --group extended --only system (or ai-evaluation); group public runs the strict passive monitor, production AI monitor and Lighthouse. Baseline unit coverage and current measured unit coverage are distinct from integration and whole-app coverage.
