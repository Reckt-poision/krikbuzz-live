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


## First public measurements (25 December IST)

Public URL: https://krikbuzz-live-plum.vercel.app. The first full combined run recovered 5000 exact deliveries but failed latency (69,855 ms conservative max during rollovers) and AI coverage (13/100). A subsequent stable raw-socket run timed out. Both failures are preserved in final-public-load-attempt1.json / attempt2.json. Do not cite the earlier local 202 ms sample as a public result.

After read-only 500 ms application heartbeats were added, a **20-ball diagnostic** passed: 50 fans / 1000 exact deliveries / two public hubs, zero peer errors, conservative max 614 ms, p95 549 ms, maximum generation gap 2087 ms. A production browser also recovered a deliberately silent socket in 12,497 ms with no sequence gaps or duplicates. The full 100-ball corrected public run is pending; the diagnostic is not a replacement.

Clock calibration bounds the client/web clock offset using an HTTP round trip. The report explicitly assumes synchronized Vercel service/simulator clocks. This is a measured bounded-window sample from the owner's Windows host in India, not an unconditional worldwide latency guarantee. Public AI is blocked by the provider's observed 500/day free-tier request quota. Public PWA offline reload/recovery passed; actual phone push/voice/mobile-network acceptance is pending.


## Corrected full public transport gate: PASS

The 250 ms heartbeat / 100 ms reconciliation profile passed 50 clients, 100 balls and exactly 5000 ordered deliveries across five hub identities. Of those, 3909 were live-latency samples: raw max 356 ms, conservative max **475 ms**, conservative p95 400 ms. Server fan-out max **216 ms**; generation gap max **2121 ms**. Planned offline recovery and three viewer-independent subsequent commits passed. All client cursors ended at the target with no missing/duplicate delivery. Reconnects and replay are explicitly recorded; replay is not presented as sub-second live delivery. See final-public-load-report.json.

The immediately preceding full 500 ms heartbeat attempt failed its conservative max at 1530 ms and remains in final-public-heartbeat-attempt100.json. Earlier failures are also retained. The exact public clock assumption and request-round-trip bounds are in each report. This verifies the sampled production profile, not every possible network/device condition.

The managed publisher restart also passed on the real public deployment with a new process UUID, continued contiguous deliveries and completed outbox publication. Real provider-to-worker Web Push and public PWA recovery passed separately; physical phone display/microphone remain unverified. Public AI performance is still blocked by the actual provider's daily quota. No skipped/provider-blocked case is a pass.
