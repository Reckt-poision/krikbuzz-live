# Measured performance

These are local or CI measurements, not public service guarantees.

| Check | Actual evidence |
|---|---|
| Native browser reconnect | 30 seconds offline; 15 missed balls recovered with no gaps/duplicates; cycle 2 to 3; three deliveries after all fans closed; max stored gap 2135 ms. final-live-report.json |
| Native API restart | 6.5 seconds API downtime; producer sequence 285 to 290; browser recovered. final-restart-report.json |
| Real Gemini commentary load | 50 fans, 100 balls, exactly 5000 deliveries; 100 validated natural lines, 94 distinct templates; max sampled local latency 202 ms, p95 136 ms; max ball gap 2019 ms. final-natural-report.json |
| Provider handling in that load | 35 requests / 44 attempts / nine internal retries; 18 invalid drafts rejected and retried; one HTTP 503 failed request; no invalid draft published. |
| Multi-hub real Redis | Independent hub processes, 25 fans each, failover/restart and SQL fallback during Redis proxy interruption; shared predictions/chat/job ownership. AI boundary explicitly fake. final-multi-hub-report.json |
| Production PWA | Offline saved scorecard reload and exact five-ball ordered recovery; Chromium installability errors empty. final-offline-report.json |

The two earlier natural-commentary experiments failed and remain in final-natural-attempt1.json and final-natural-attempt2.json. A combined integration run also encountered actual provider HTTP 429 quota limits; a subsequent quiet-window run passed all 15 tests. These failures are not reported as passes. The native worker paces attempts at eight seconds; the isolated load benchmark used a different provider scheduling profile. Native backlog recovery and public combined throughput require separate acceptance.

Latest hosted pre-push implementation CI: run 51612787986 passed on fffa35b. Run 51652679470 passed core checks and both container variants on 68e3eca (natural commentary/G2). Push/final UI changes require a subsequent hosted run. Final intended commit must pass CI and match the public deployment before release.

Final local regression before push: 50 unit tests, 19 browser tests and 16 integration tests passed with zero skips; lint/build passed and the runtime dependency audit found zero vulnerabilities. The actual Gemini/Upstash suite took 135 seconds. Real-device push and microphone, native full-backlog catch-up and public performance remain unverified.
