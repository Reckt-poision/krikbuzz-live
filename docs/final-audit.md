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
| M4 predictions | VERIFIED LOCALLY / CI | Atomic window locks, uniqueness and settlement tests exist; requested richer personal-rank/top-three UI is partial. |
| M5 moderation/chat | BLOCKED for renewed provider acceptance | Prior real-provider evidence exists. New roadmap requires rotation of exposed keys before further provider use. |
| M6 commentary | PARTIAL / BLOCKED | Existing output is model selection among factual alternatives. New requirement explicitly demands natural model-generated lines with factual validation; this needs implementation and fresh real-provider coverage. |
| M6 Ask | PARTIAL / PROVIDER GATE PENDING | Expanded fixed-SQL snapshots cover partnership, boundaries, credited bowling wickets, completed overs and legal balls remaining. Known-statistics PostgreSQL fixtures and responsive controls passed; renewed real-Gemini classification/answers remain blocked by file validation. |
| M7 quality | PARTIAL | Existing mobile/keyboard/dialog tests; expanded seven-width acceptance, bounded initial history and new runtime feedback need completion. |
| Always-live native demo | PARTIAL | Native visible cycle/reconnect and viewer-independent production passed; cloud supervisor and public availability remain blocked. |
| Admin dashboard | PARTIAL | Protected overview, unused-team/player creation, scheduled fixture edits, chat restriction fencing and audited actions implemented and verified locally. Broader final acceptance remains pending. |
| Vercel/Neon deployment | BLOCKED | Prepared service/daemon/direct-URL config; no confirmed Vercel/Neon account/project linkage or public URL. |
| G1 multi-hub | VERIFIED LOCALLY; public acceptance pending | Two hub processes, 25 clients each, 100 balls, 5000 exact deliveries, failover/restart and real Redis interruption passed. Shared prediction uniqueness/settlement/leaderboard, 250 chat deliveries, shared rate limiting and cross-process job fencing passed with explicitly fake AI boundaries. |
| G2 summaries | MISSING | No persisted three-highlight innings-summary workflow/UI. |
| Offline PWA | VERIFIED LOCALLY; public/device checks pending | Production shell, manifest, install affordance, original icon and bounded public score/history cache. Offline reload and exact five-ball recovery passed; Chromium installability errors empty. See final-offline-checkpoint.md. |
| Wicket Web Push | MISSING | No subscription persistence/VAPID delivery worker or actual device delivery evidence. |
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
