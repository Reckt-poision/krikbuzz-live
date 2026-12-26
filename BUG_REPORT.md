# Verified audit findings

Baseline application: `841a588`; baseline evidence is in `docs/qa/baseline`. Status below is recorded before fixes. Final verification will be added after regression execution.

| ID | Severity | Requirement | Initial status | Finding / owner |
|---|---|---|---|---|
| QA-001 | Critical | M2/M3, evaluator contract | FAIL | Fixed `demo` producer pauses and match list hides it when rotating fixtures exist |
| QA-002 | Medium | M6 | FAIL | Most-sixes, legal-ball-count and previous-delivery questions are mapped to different, less precise statistics |
| QA-003 | Medium | M7 | FAIL | Footer copyright contrast fails WCAG AA at all five required viewports |
| QA-004 | Medium | Engineering/security | FAIL | Development nodemon dependency brings vulnerable minimatch; two moderate package entries in each root/backend audit |
| QA-005 | High | M6/G2 | BLOCKED | Real background Gemini commentary and AI highlights return HTTP 429; durable fallback is not real AI acceptance |
| QA-006 | Low | M7/engineering | FAIL | Heading skips h1 to h3; missing page description; SPA fallback makes robots.txt invalid |
| QA-007 | Low | Engineering/docs | FAIL | README describes removed native speech controls and an obsolete 500ms reconciliation interval |
| QA-008 | Low | Test reliability | FAIL then PASS on repeat | Push permission browser test timed out at 30 seconds once; same isolated case passed in 2.6 seconds. No reproducible application defect established |

## QA-001 — canonical demo stalled

Files: backend/src/workers/simulator.mjs; backend/src/services/matchListing.mjs. Reproduce: connect 50 peers to `/ws?matchId=demo&since=60414`, GET `/api/matches/demo`, wait at least 120 seconds. Expected: delivery at least every three seconds, durable increasing seq, demo in `/api/matches`. Actual: seq remains 60414, zero balls, demo excluded. Cause: dedicated-fixture pause predicate and list suppression introduced for the previous single-visible-match requirement. The new explicit evaluator contract requires the independent canonical feed to continue. Fix: restore it without resetting, relabelling or deleting custom matches; retain frontend single-visible-match filtering. Evidence: baseline/public.json. Do not alias `demo` to rotating IDs, which would break replay continuity.

## QA-002 — answer intent precision

Files: backend/src/domain/grounding.mjs; backend/src/services/matchFacts.mjs; backend/src/routes/askRoutes.mjs. Reproduce: ask ten standard questions at frozen seq 1, 13 and 29 using real Gemini, independently reduce stored payloads. Expected: sixes-only leader, integer legal deliveries, one previous delivery including identity/outcome. Actual: combined-boundary leader, overs instead of ball count, up to six recent outcomes. Cause: these three dedicated intents are absent. Recommended fix: extend validated enum/help and trusted snapshot queries; preserve `{answer}` and X-Match-Seq. Evidence: baseline/ai-evaluation.json (8/30 failed).

## QA-003 / QA-006 — accessibility and metadata

Files: frontend/src/App.css, frontend/src/App.jsx, frontend/index.html, frontend/public/robots.txt. Reproduce: new exact-viewport axe test and public Lighthouse. Expected: AA contrast, sequential semantic headings, valid metadata/robots. Actual: .copyright foreground #68768a too dim; statistics labels are h3 after h1; missing resources. Fix text token/semantic labels and static metadata, preserving layout. Evidence: baseline/accessibility.json and lighthouse-summary.json.

## QA-004 — development dependency advisories

Files: root/backend package.json and lockfiles. Reproduce: npm audit --json in root/backend/frontend. Expected: no known advisories. Actual: moderate minimatch amplification and escaping advisories inherited through nodemon. This is a development tool dependency, not evidence of a remotely exploitable API. Recommended fix: use a supported non-vulnerable dependency chain and rerun all checks. Advisory sources: https://github.com/advisories/GHSA-g3hv-75wg-m249 and https://github.com/advisories/GHSA-c859-jr93-m5j4. Evidence: baseline/security-commands.json.

## QA-005 — external AI quota

Reproduce: execute the existing real commentary and real summary integration cases with ignored-file credentials. Expected: genuine grounded output for every ball/exactly three highlights. Actual: HTTP 429; jobs persist and scoring continues. This is an external provider capacity gate, not permission to mock output, bypass moderation or erase queued jobs. Keep fail-closed interactive moderation and explicit factual-fallback labels. Evidence: baseline/integration-commands.json and redacted integration.log. Owner action may be required if quota persists; no paid upgrade authorized.

## QA-007 — README drift

Reproduce: compare README voice/reconciliation instructions with VoiceQuestion.jsx and realtime.mjs. Expected: review/upload recorded-audio flow and actual default interval. Actual: obsolete Start microphone controls and 500ms. Fix docs after code regression.

## QA-008 — transient browser timeout

Evidence: baseline/browser-commands.json and ignored baseline/push-recheck.log. Preserve the failed attempt and the successful exact-case repeat. Do not weaken assertions or classify a simulated PushManager test as real push-provider delivery. Further final full-suite execution determines reproducibility.

## Additional findings from final production verification

**QA-009 — High, M6, recent commentary starvation.** A read-only production monitor observed only 6/10 consecutive balls acquire natural AI commentary after 150 seconds. SELECT inspection proved the four missing jobs were pending with attempts=0, while later sequences were already done (commentary-starvation-before.json). Two 20-ball lanes sharing four paced requests/minute reserved only about 40 recent balls/minute for two streams producing about 60/minute. Newest-first repeatedly skipped middle jobs. A new deterministic regression failed on the original policy, picking historical seq 1–20 instead of eligible recent seq 21–40 (commentary-priority-before.log). Fix: oldest-first selection within the recent two-minute window, up to 30 items/batch, most request capacity reserved for recent jobs, historical lane limited to one attempt/minute. All historical jobs remain retained. Provider request pacing, leases, strict output validation and the nonblocking producer are preserved. Targeted batching/quota/fairness regressions: 3/3 PASS; real 30-line batch and final deployed monitoring pending at this point.

**QA-010 — Medium, performance instrumentation, clock offset sign.** The initial final public monitor had perfect 2950/2950 delivery and replay but incorrectly reported upper latency 1324ms. It defined offset=server−local, then subtracted it from local receipts. The correct conversion is receipt_local+offset. A separate read-only Neon calibration found DB offset −425ms, near API offset −418.5ms, and outbox/producer timestamps within 2–3ms, confirming the source clocks rather than assuming clock skew. Fix the test formula, retain public-clock-before.json and clock-diagnosis.json, and rerun the complete 120-second gate. No application transport assertion was relaxed.

**QA-011 — Low, push observer interference.** Opening a nonexistent receipt database in the monitor created an empty version-1 IndexedDB before the real service worker could initialize its store. Fix: inspect indexedDB.databases() first and never create that database from the observer. A subsequent actual Chrome run received the real FCM HTTP-201 delivery in the background (page closed, wicket seq 50, sent in one attempt). A later fresh-profile run could not establish push service within its deadline; preserve that external limitation and distinguish it from UI mocks and actual successful delivery. Physical phones and OS presentation remain untested.

QA-008 root cause was confirmed by the failed trace: first login HTTP 200, later login HTTP 429 after preceding independent scenarios consumed the shared 20-attempt auth-IP budget. Test-only per-scenario cleanup of the exclusively owned auth-limit schema fixed the suite: 28/28 PASS, without changing production throttling. The updated rotation regression also now waits for both independent producers rather than asserting the demo's second tick at the custom producer's exact second tick.
