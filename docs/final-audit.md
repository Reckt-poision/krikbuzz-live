# Final roadmap audit — 24 December 2026

Active specification: [final roadmap](final-roadmap.md), supplied by the owner. It supersedes the earlier phase numbering. Deadline: 26 December 2026, 23:59 IST; requested demo availability through 31 January 2027. Branch: `feat/hackathon-final-completion`. Existing records and the private repository are preserved.

## Immediate findings from the running application

The native API on port 5000 returned demo sequence 0, score 0/0, no last-ball timestamp and no producer heartbeat. PostgreSQL and the API were reachable; the independent simulator was absent. The frontend listened on IPv6 localhost at 5173, explaining the failed IPv4 probe. Starting the existing simulator acquired its PostgreSQL ownership lock and committed increasing deliveries immediately. The publisher was also started. Two actual browser contexts subsequently showed an identical 43/1 score in the chase. This is native evidence, not a public URL.

The existing app had server-enforced admin permissions and a restricted account-provisioning CLI, but no dashboard component or route. A first `/admin` overview and protected `/api/admin/overview` now exist. An isolated PostgreSQL/Playwright check verified administrator login and visible operational data; broader dashboard management/moderation/auditing remain incomplete. No administrator was created in the owner's native database with a hardcoded password.

The API was deliberately restarted for native recovery testing. An initial probe incorrectly assumed supervisor recovery; it failed and the API was restored. The corrected controlled test proved browser recovery while the independent producer continued (see evidence below).

## Current acceptance classification

| Area | Status | Evidence or remaining work |
|---|---|---|
| M1 authentication/roles | VERIFIED LOCALLY / CI | Existing Argon2/JWT and server role checks, native PostgreSQL auth regression and hosted core tests. Public verification pending. |
| M2 scoring/durability | VERIFIED LOCALLY / CI; native browser verified | Existing 1000-ball/restart tests and fresh container tests; native producer now advancing. Native real-browser offline/cycle evidence is saved below. |
| M3 replay/fan-out | VERIFIED LOCALLY / CI | Earlier exact 5000-delivery samples and Redis recovery; no public SLA proof. Native 30-second real-browser outage check passed; see final-live-report.json. |
| M4 predictions | VERIFIED LOCALLY / CI | Atomic locks, uniqueness and settlement; personal rank and top-three UI also passed the full two-fan mobile/desktop browser flow. |
| M5 moderation/chat | VERIFIED LOCALLY with real Gemini / Redis | Fresh integration and browser moderation, abuse rejection and rate-limit checks passed. Public acceptance pending. |
| M6 commentary | VERIFIED LOCALLY with real Gemini | 100 consecutive stored balls received source-validated natural model sentences; 5000 exact fan deliveries, max sample 202 ms. See final-natural-report.json. Public throughput and quota acceptance pending. |
| M6 Ask | VERIFIED LOCALLY with real Gemini | Nine grounded statistics/refusal cases passed against known SQL fixtures. One model intent classification selects a server-owned numeric answer; no generated numeric answer is displayed. Public acceptance pending. |
| M7 quality | PARTIAL | Existing mobile/keyboard/dialog tests; expanded seven-width acceptance, bounded initial history and new runtime feedback need completion. |
| Always-live native demo | PARTIAL | Native visible cycle/reconnect and viewer-independent production passed; cloud supervisor and public availability remain blocked. |
| Admin dashboard | PARTIAL | Protected overview, unused-team/player creation, scheduled fixture edits, chat restriction fencing and audited actions implemented and verified locally. Broader final acceptance remains pending. |
| Vercel/Neon deployment | BLOCKED | Prepared service/daemon/direct-URL config; no confirmed Vercel/Neon account/project linkage or public URL. |
| G1 multi-hub | VERIFIED LOCALLY; public acceptance pending | Two hub processes, 25 clients each, 100 balls, 5000 exact deliveries, failover/restart and real Redis interruption passed. Shared prediction uniqueness/settlement/leaderboard, 250 chat deliveries, shared rate limiting and cross-process job fencing passed with explicitly fake AI boundaries. |
| G2 summaries | VERIFIED LOCALLY with real Gemini | Automatic durable jobs, exactly three validated highlights, persistence/history/live UI, lease fencing and retries passed. A real completed-innings provider test passed; public acceptance pending. |
| Offline PWA | VERIFIED LOCALLY; public/device checks pending | Production shell, manifest, install affordance, original icon and bounded public score/history cache. Offline reload and exact five-ball recovery passed; Chromium installability errors empty. See final-offline-checkpoint.md. |
| Wicket Web Push | VERIFIED LOCALLY; real device/public acceptance pending | Persistent owner-scoped opt-in, committed future wicket jobs, VAPID encryption, leases/retries/expiry, service-worker durable deduplication and UI controls tested. Actual provider-to-phone delivery not yet verified. |
| Voice Ask | PARTIAL | Browser recognition, permission/listening/stop/cancel, editable preview and explicit Ask submission implemented. Mocked browser interaction test passed; actual microphone/device acceptance pending. |
| Public release/submission | BLOCKED | No public runtime or separate-mobile-network test. Repository remains private; no release/submission or publicity authorized. |

## Security and operations

The replacement key supplied in chat was also exposed. It has not been copied or used. Owner action is required to revoke shared keys and configure an unshared replacement directly in ignored backend/.env. `AI_KEY_ROTATION_CONFIRMED=true` is now required in that file before the provider loader exposes a key; the secure upload path preserves that attestation. Tests with fake providers remain distinct from real-provider acceptance. CI without provider keys skips those cases.

Added `npm run dev` to supervise API, frontend, simulator and publisher with coordinated shutdown and port-conflict rejection. `--with-ai` additionally requires explicit rotation confirmation. Existing individual commands remain available. The running native producer/publisher were started independently because the existing API/frontend already owned their ports.

Previous hosted run 51588091514 completed successfully on d016a1c for the pre-final-roadmap code, including both container variants. Its CLI watcher had a transient GitHub HTTP 504; direct run metadata confirmed success. This does not verify the new admin/runtime changes or a public deployment.

Next: finish visible native replay/cycle acceptance, complete the limited admin operations, then continue independent mandatory/G1/PWA/voice implementation while account access and key rotation are pending. Preserve all failed, skipped and blocked results in subsequent reports.


### Completed native runtime evidence

The real-browser probe recovered 15 deliveries after 30 seconds offline with no gaps or duplicates, observed cycle 2 to 3, and measured three more commits after both browsers closed. Maximum stored gap was 2135 ms across 135 deliveries. A first API-restart probe failed because it assumed the old supervisor would restart the process automatically; the API was explicitly restored immediately. A second controlled probe deliberately restarted the API after 6.5 seconds down and verified persisted sequence 285 to 290 and browser recovery. See final-restart-report.json. The standalone API is currently running; the simulator/publisher remain independent. The failed first probe is not counted as a pass.


### Multi-hub and administrator checkpoint

`npm --prefix backend run test:load -- --multi-hub` passed twice using real Upstash Redis and independent Node hub PIDs, an isolated PostgreSQL schema and the production realtime modules. The second report is saved in final-multi-hub-report.json: 5000 exact deliveries, maximum sampled live latency 505 ms, maximum commit gap 2013 ms, 25 distinct reconnecting clients / 35 reconnection sessions. Hub 0 was stopped after sequence 25; 25 clients replayed through the surviving hub at 28. Redis proxy connectivity was interrupted at 45 and restored at 48, with all clients receiving those three deliveries through SQL recovery. Hub 0 restarted and ten clients replayed through it at 65. A second producer could not acquire ownership. The external Redis service was not stopped, flushed or modified globally. These are same-host local measurements, not public network guarantees. An initial report had incorrect inherited reconnect/clock metadata; the script metadata was corrected and the test rerun, rather than relabelling that old report.

Additive migration 008 introduces administrative action records and chat restrictions. The admin API rechecks database roles, omits account emails/passwords, protects demo/history from its edit controls and records mutations transactionally. A user-row lock fences chat approval against a restriction applied during slow moderation. No native fan was restricted and no owner fixture was created by tests; all writes used isolated schemas. Dashboard exposes recent redacted process error categories, current score and latest AI completion time; the latter is explicitly not claimed as an AI worker heartbeat.

Public history endpoints now accept optional limit=1..200. The feed requests the latest 40; omitted limits retain complete ordered ball replay. PostgreSQL checks cover bounded ascending results, complete default replay and malformed limits. Voice interaction checks use a fake browser recognizer and a fixture answer, without a real provider or microphone; they must not be reported as real-device voice acceptance. The first voice test failed on an incorrectly encoded test selector, which was corrected. A full browser run then exposed ambiguous status/alert selectors after voice was added; named answer/error regions resolve that regression.


### 25 December: natural commentary and innings highlights

Additive migrations 009 and 010 preserve existing rows. New commentary is authored by the model from each stored delivery using source-bound names/statistics; unsupported text is rejected and retried. Batches amortize provider calls without blocking scoring. Old selection-mode commentary remains correctly labelled. Innings completion queues a durable summary job; exactly three meaningful, validated highlights are persisted with a facts snapshot and emitted to fans. Historical completions are backfilled idempotently. Admin now has a genuine AI-worker heartbeat, counters and redacted error categories.

Fresh local verification: 49 unit tests, lint and production build passed; all 15 integration tests passed with actual PostgreSQL, Upstash Redis and Gemini. The browser suite passed 16 of 17 initially; the remaining test failed because its generic status selector matched both microphone and answer statuses. Naming the answer selector fixed it, and that complete two-fan mobile/desktop real-provider scenario passed on rerun. A fresh full browser run is still required for a single all-pass report.

The passing 100-ball real-provider load report is final-natural-report.json: 100 accepted natural lines, 94 distinct model sentence templates, exactly 5000 ball deliveries, max measured local latency 202 ms and maximum delivery gap 2019 ms. Eighteen invalid drafts were rejected, not published; one HTTP 503 failed call was retried through the job workflow. Provider totals: 35 requests / 44 attempts / nine internal retries. Two earlier failed experiments are retained in final-natural-attempt1.json and final-natural-attempt2.json; neither is counted as a pass.

The ignored backend/.env is untracked and its configured rotation attestation is now valid. Real provider calls above used that file. Historical key-gate statements describe earlier checkpoints, not the current blocker. Combined tests encountered genuine Gemini HTTP 429 quota limits; a quiet provider window made the unchanged five-message chat burst pass. The native background worker now paces attempts at eight seconds and batches commentary; no paid tier was enabled. The isolated benchmark is not a public quota or latency guarantee. Actual native AI backlog catch-up and public service capacity remain to be measured.

Vercel CLI still reports signed out; Neon/Vercel project linkage and a public deployment are absent. No cloud database, production URL, owner admin account, phone notification or microphone test is claimed. Latest committed hosted CI run 51612787986 passed on fffa35b, before these new application changes.


### 25 December: push, complete browser regression and delivery documentation

Implemented real Web Push plumbing using web-push 4.0.0: secure private VAPID generation, owner-scoped persistent subscriptions, strict supported-provider HTTPS endpoint validation, future-wicket opt-in snapshots, committed-ball scan cursors, leased delivery/retry/expiry and 404/410 cleanup. Notification work shares the publisher process concurrently with outbox work. Production service-worker IndexedDB receipts deduplicate repeat event IDs, preserve out-of-order wickets and open only the same-origin live match. Controls request permission only on explicit enable, support unsubscribe and show unavailable/permission errors. Notifications are silent. Browser/provider/OS delivery is best effort; no actual external push or phone success is claimed.

Fresh complete browser regression: **19 passed, zero skipped**, including real Gemini moderation/grounded Ask, two fans/mobile/desktop, personal rank/top-three, summary events, offline replay, opt-in controls and the production service worker. Push controls used mocked browser PushManager; service-worker tests dispatched synthetic PushEvent objects with intercepted display, not external network delivery. Real established-library request construction verified VAPID/authenticated encrypted payload generation without printing any keys. Database push tests used an injected transport and covered concurrent claims, retries, expired subscriptions and owner-only unsubscribe.

Fresh integration suite: **16 passed, zero skipped**, actual PostgreSQL/Upstash/Gemini, 135 seconds. Nine grounded questions used nine provider requests/ten attempts. Real natural batch and summary cases each required two requests; invalid source text was rejected before retry. The unchanged real chat burst gave five 201 responses and one application 429, with six actual moderation requests including the abuse check and no provider failures. A provider quiet window is explicit in the test. The native AI worker was paused only during combined real-provider acceptance and resumed afterward; scoring remained independent. All 50 unit tests, lint/build and runtime dependency audit passed (zero runtime vulnerabilities).

Migrations 011 and 012 are additive. Migration 012 indexes completed-innings payloads for periodic compatibility backfill; its migration/auth check passed separately after the complete suite. The older running native simulator predates the summary job insert. Automatic approval review rejected its proposed replacement as blocked by policy. Instead of stopping it, the AI worker now periodically discovers completed innings through an indexed, idempotent query. This safely covers old producer processes while updated producers queue jobs atomically. The publisher was updated successfully. Native observation before the test pause: 275 natural lines, 12 summaries, advancing healthy demo sequence 9226. Native numbers are snapshots, not whole-backlog acceptance.

Added masked owner-chosen admin setup (`configure:admin`); no native administrator account was invented. Added architecture, deployment, security, performance, demo and three-line draft submission documents. The private VAPID pair was generated directly into ignored backend/.env, without printing it; private sync/runtime allowlists include these fields. No credentials are staged. Current owner authorization permits routine resource creation/configuration/migration/deployment, but paid upgrades, destructive database actions, account security changes and unrelated-project access still require approval.

Hosted run **51652679470 passed** core and both container matrix jobs on **68e3eca** (natural commentary/G2). A new hosted run is required for the push and final UI changes. Vercel whoami still reported logged out and both cloud plugins reported installed=false after the owner authorized account use. A browser device sign-in was initiated; cloud authentication, Neon linkage, public URL and actual-device gates remain open.
