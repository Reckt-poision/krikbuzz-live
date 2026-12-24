# Final roadmap audit — 24 December 2026

Active specification: [final roadmap](final-roadmap.md), supplied by the owner. It supersedes the earlier phase numbering. Deadline: 26 December 2026, 23:59 IST; requested demo availability through 31 January 2027. Branch: `feat/hackathon-final-completion`. Existing records and the private repository are preserved.

## Immediate findings from the running application

The native API on port 5000 returned demo sequence 0, score 0/0, no last-ball timestamp and no producer heartbeat. PostgreSQL and the API were reachable; the independent simulator was absent. The frontend listened on IPv6 localhost at 5173, explaining the failed IPv4 probe. Starting the existing simulator acquired its PostgreSQL ownership lock and committed increasing deliveries immediately. The publisher was also started. Two actual browser contexts subsequently showed an identical 43/1 score in the chase. This is native evidence, not a public URL.

The existing app had server-enforced admin permissions and a restricted account-provisioning CLI, but no dashboard component or route. A first `/admin` overview and protected `/api/admin/overview` now exist. An isolated PostgreSQL/Playwright check verified administrator login and visible operational data; broader dashboard management/moderation/auditing remain incomplete. No administrator was created in the owner's native database with a hardcoded password.

The API's existing nodemon supervisor restarted it after the controlled restart; a concurrent manual start hit EADDRINUSE and was allowed to exit. The supervised API now returns 401 for anonymous admin overview access. No competing API process was left running by that attempt.

## Current acceptance classification

| Area | Status | Evidence or remaining work |
|---|---|---|
| M1 authentication/roles | VERIFIED LOCALLY / CI | Existing Argon2/JWT and server role checks, native PostgreSQL auth regression and hosted core tests. Public verification pending. |
| M2 scoring/durability | VERIFIED LOCALLY / CI; visible-runtime recheck in progress | Existing 1000-ball/restart tests and fresh container tests; native producer now advancing. New real-browser offline/cycle acceptance is running. |
| M3 replay/fan-out | VERIFIED LOCALLY / CI | Earlier exact 5000-delivery samples and Redis recovery; no public SLA proof. New 30-second real-browser outage check pending. |
| M4 predictions | VERIFIED LOCALLY / CI | Atomic window locks, uniqueness and settlement tests exist; requested richer personal-rank/top-three UI is partial. |
| M5 moderation/chat | BLOCKED for renewed provider acceptance | Prior real-provider evidence exists. New roadmap requires rotation of exposed keys before further provider use. |
| M6 commentary | PARTIAL / BLOCKED | Existing output is model selection among factual alternatives. New requirement explicitly demands natural model-generated lines with factual validation; this needs implementation and fresh real-provider coverage. |
| M6 Ask | PARTIAL | Existing fixed-SQL snapshot intents/refusal work; new partnership/boundary/bowling questions and conversational suggestions remain incomplete. |
| M7 quality | PARTIAL | Existing mobile/keyboard/dialog tests; expanded seven-width acceptance, bounded initial history and new runtime feedback need completion. |
| Always-live native demo | PARTIAL | Root cause fixed operationally by starting workers; final visible cycle/reconnect evidence still being collected. |
| Admin dashboard | PARTIAL | Protected first overview and controlled delivery request; fixture/team management, restrictions and admin audit trail remain. |
| Vercel/Neon deployment | BLOCKED | Prepared service/daemon/direct-URL config; no confirmed Vercel/Neon account/project linkage or public URL. |
| G1 multi-hub | PARTIAL | Shared SQL/Redis design exists; required two independent hubs, 25 clients each and failover load evidence missing. |
| G2 summaries | MISSING | No persisted three-highlight innings-summary workflow/UI. |
| Offline PWA | MISSING | No manifest/service-worker/offline score persistence. |
| Wicket Web Push | MISSING | No subscription persistence/VAPID delivery worker or actual device delivery evidence. |
| Voice Ask | MISSING | No permission/listening/transcript/cancel flow or real microphone acceptance. |
| Public release/submission | BLOCKED | No public runtime or separate-mobile-network test. Repository remains private; no release/submission or publicity authorized. |

## Security and operations

The replacement key supplied in chat was also exposed. It has not been copied or used. Owner action is required to revoke shared keys and configure an unshared replacement directly in ignored backend/.env. `AI_KEY_ROTATION_CONFIRMED=true` is now required in that file before the provider loader exposes a key; the secure upload path preserves that attestation. Tests with fake providers remain distinct from real-provider acceptance. CI without provider keys skips those cases.

Added `npm run dev` to supervise API, frontend, simulator and publisher with coordinated shutdown and port-conflict rejection. `--with-ai` additionally requires explicit rotation confirmation. Existing individual commands remain available. The running native producer/publisher were started independently because the existing API/frontend already owned their ports.

Previous hosted run 51588091514 completed successfully on d016a1c for the pre-final-roadmap code, including both container variants. Its CLI watcher had a transient GitHub HTTP 504; direct run metadata confirmed success. This does not verify the new admin/runtime changes or a public deployment.

Next: finish visible native replay/cycle acceptance, complete the limited admin operations, then continue independent mandatory/G1/PWA/voice implementation while account access and key rotation are pending. Preserve all failed, skipped and blocked results in subsequent reports.


### Completed native runtime evidence

The real-browser probe recovered 15 deliveries after 30 seconds offline with no gaps or duplicates, observed cycle 2 to 3, and measured three more commits after both browsers closed. Maximum stored gap was 2135 ms across 135 deliveries. A first API-restart probe failed because it assumed the old supervisor would restart the process automatically; the API was explicitly restored immediately. A second controlled probe deliberately restarted the API after 6.5 seconds down and verified persisted sequence 285 to 290 and browser recovery. See final-restart-report.json. The standalone API is currently running; the simulator/publisher remain independent. The failed first probe is not counted as a pass.
