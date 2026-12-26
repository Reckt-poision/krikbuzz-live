# Initial audit, before application fixes

Application revision: `841a588`. Recorded 2026-12-26. Only test harnesses and test dependencies changed while this baseline ran. Production requests were read-only; local mutations used randomly named, independently migrated PostgreSQL schemas, then removed only those schemas.

| Evidence | Actual result |
|---|---|
| checks-commands.json | Syntax/lint, 5 contract tests and production build passed |
| unit-commands.json | 63 passed; measured unit-loaded files: 86.13% lines, 84.65% branches, 93.96% functions; not whole-application coverage |
| integration-commands.json | 20/22 passed; actual background Gemini commentary and highlights failed with provider HTTP 429 |
| browser-commands.json | 24/25 passed; push permission UI timed out once, isolated repeat passed (push-recheck.log); not evidence of physical delivery |
| accessibility.json | Exact five requested viewports: no overflow/runtime exceptions; serious footer contrast failure at each |
| lighthouse-summary.json | Public mobile accessibility 95, best practices 100, SEO 82; contrast, heading order, metadata and robots findings |
| public.json | 50 simultaneous production WSS clients for 120.528s; demo seq 60414 never advanced, missing from match listing; latency cannot be measured without balls |
| multi-hub-load.json | Two independent processes, real Upstash, 50 clients, 100 balls, exact 5000 deliveries, max latency 213ms; disconnect gap was three balls, not the required five |
| system.json | 24 actual HTTP/security/persistence/stress checks passed. Independently reduced 90 persisted balls across 3 innings; restart preserved user, ball, prediction, awarded points and chat. Short local stress at 1/10/50/100/200; separate backend CPU/RSS recorded |
| moderation.json | All 11 real Gemini moderation fixtures passed through HTTP; 26 checks total including repeated authentication/security setup |
| ai-evaluation.json | Paced, real Gemini: 30 stored-snapshot questions, 22 correct, 8 relevance/precision failures; 8/8 adversarial refusals passed; no provider blocks. Numerical answers reviewed against persisted events: no fabricated statistics observed. Accuracy 73.33%, hallucination 0/30 observed; these are distinct measures |
| ai-evaluation-burst.json | Retained earlier burst: 19 requests blocked by provider/cooldown; not substituted for paced results |
| discovery.json | Local PostgreSQL and production Neon reachable; 15/15 migration checksums valid; backend/.env ignored and untracked; no current configured secret found in tracked files |
| security-commands.json | Two moderate advisory package entries in root and backend, same nodemon/minimatch dependency chain; frontend zero |

## Initial rubric estimate

Auth 10/10; live feed 6/12 (canonical feed stalled); realtime 10/20 (local gate passes, deployed canonical gate fails); predictions 15/15; chat 10/10; AI 8/18 (22/30 answers, real background provider gate blocked); engineering/UX 11/15 (contrast, dev dependencies, stale docs). **70/100 mandatory.**

Bonus weights are not specified by the rubric. Proposed equal 6-point weights: Redis scaling 6, AI highlights 2, push 2, offline PWA 6, voice 2 = **18/30 estimated**. Synthetic platform/AI boundaries do not establish actual device push or actual speech recognition. Actual phone, Brave, iOS, physical microphone and assistive-technology acceptance: NOT TESTED. Public authentication write checks: NOT TESTED under the no-production-data-change instruction; authenticated flows executed locally.

Verdict before fixes: **NO**. The external evaluator's always-live `demo` contract is not met. Baseline captures precede application fixes; raw command logs and browser screenshots/traces are under ignored backend/load-results/qa/baseline and backend/test-results on this machine. Structured, credential-free evidence is versioned here.
