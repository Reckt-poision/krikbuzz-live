# Final roadmap audit — 24 December 2026

Active specification: [final roadmap](final-roadmap.md), supplied by the owner. It supersedes the earlier phase numbering. Deadline: 26 December 2026, 23:59 IST; requested demo availability through 31 January 2027. Branch: `feat/hackathon-final-completion`. Existing records and the private repository are preserved.

## Immediate findings from the running application

The native API on port 5000 returned demo sequence 0, score 0/0, no last-ball timestamp and no producer heartbeat. PostgreSQL and the API were reachable; the independent simulator was absent. The frontend listened on IPv6 localhost at 5173, explaining the failed IPv4 probe. Starting the existing simulator acquired its PostgreSQL ownership lock and committed increasing deliveries immediately. The publisher was also started. Two actual browser contexts subsequently showed an identical 43/1 score in the chase. This is native evidence, not a public URL.

The existing app had server-enforced admin permissions and a restricted account-provisioning CLI, but no dashboard component or route. A first `/admin` overview and protected `/api/admin/overview` now exist. An isolated PostgreSQL/Playwright check verified administrator login and visible operational data; broader dashboard management/moderation/auditing remain incomplete. No administrator was created in the owner's native database with a hardcoded password.

The API was deliberately restarted for native recovery testing. An initial probe incorrectly assumed supervisor recovery; it failed and the API was restored. The corrected controlled test proved browser recovery while the independent producer continued (see evidence below).

## Current acceptance classification

| Area | Status | Evidence or remaining work |
|---|---|---|
| M1 authentication/roles | VERIFIED LOCAL / CI / PUBLIC | Real public signup/login, fan admin denial and owner admin login passed. Server database roles remain authoritative. |
| M2 scoring/durability | VERIFIED LOCALLY / CI; native browser verified | Existing 1000-ball/restart tests and fresh container tests; native producer now advancing. Native real-browser offline/cycle evidence is saved below. |
| M3 replay/fan-out | VERIFIED LOCAL / CI / bounded PUBLIC sample | 50 fans / 100 balls / 5000 exact deliveries, five hub IDs, 30-second outages, 475 ms conservative max live latency and 216 ms server fan-out. See final-public-load-report.json; earlier public failures remain preserved. |
| M4 predictions | VERIFIED LOCALLY / CI | Atomic locks, uniqueness and settlement; personal rank and top-three UI also passed the full two-fan mobile/desktop browser flow. |
| M5 moderation/chat | VERIFIED LOCALLY with real Gemini / Redis | Fresh integration and browser moderation, abuse rejection and rate-limit checks passed. Public acceptance pending. |
| M6 commentary | VERIFIED LOCALLY with real Gemini | 100 consecutive stored balls received source-validated natural model sentences; 5000 exact fan deliveries, max sample 202 ms. See final-natural-report.json. Public throughput and quota acceptance pending. |
| M6 Ask | VERIFIED LOCALLY with real Gemini | Nine grounded statistics/refusal cases passed against known SQL fixtures. One model intent classification selects a server-owned numeric answer; no generated numeric answer is displayed. Public acceptance pending. |
| M7 quality | VERIFIED automated local/CI; public mobile UI checked | Seven widths, keyboard/dialog/labels, loading/error/empty states, bounded history and runtime feedback passed. Actual phone/screen-reader checks remain pending. |
| Always-live demo | VERIFIED native / bounded PUBLIC | Independent public producer, ordered recovery and managed publisher restart passed; continuous January availability remains capacity-blocked. |
| Admin dashboard | VERIFIED local / PUBLIC login | Protected overview and audited management/moderation implemented; actual cloud owner login and operational dashboard passed. Credentials remain in ignored .vercel/admin-access.json. |
| Vercel/Neon deployment | LIVE; public acceptance incomplete | https://krikbuzz-live-plum.vercel.app; verified Neon direct TLS, 12 migrations, cloud simulator and all three Daemons ready. Public transport passed; AI quota, January capacity and device acceptance remain open. |
| G1 multi-hub | VERIFIED local shared-state/fault tests; PUBLIC transport verified | Two independent local processes and real Redis fault/restart tests; shared predictions/chat/job fencing with explicitly fake AI boundaries. Public diagnostic proved two simultaneous hubs; full 100-ball transport used five distinct hubs. Public AI/chat acceptance remains quota-blocked. |
| G2 summaries | VERIFIED LOCALLY with real Gemini | Automatic durable jobs, exactly three validated highlights, persistence/history/live UI, lease fencing and retries passed. A real completed-innings provider test passed; public acceptance pending. |
| Offline PWA | VERIFIED local / PUBLIC; physical phone pending | Public offline shell/scorecard reload, disabled online actions and six exact missed balls recovered. Chromium installability errors empty; actual phone installation remains pending. |
| Wicket Web Push | VERIFIED local / PUBLIC provider-to-worker; phone display pending | Real Chrome subscription, committed background wicket, first-attempt sent state, HTTP 201 and genuine service-worker receipt passed. No synthetic push was injected in the public check. Physical phone display remains unverified. |
| Voice Ask | PARTIAL | Browser recognition, permission/listening/stop/cancel, editable preview and explicit Ask submission implemented. Mocked browser interaction test passed; actual microphone/device acceptance pending. |
| Public release/submission | NOT READY | Public runtime exists; AI daily quota and some public acceptance gates are failing. Separate mobile network/device checks remain pending. Repository remains private; no release/tag/final submission performed. |

## Security and operations

Current private configuration is ignored/untracked and its owner rotation attestation is valid. Actual-service tests passed locally before the public model exhausted its daily free quota; that quota, not a repeated key-entry request, is the current AI blocker. The runtime copy preserves the attestation. Shared chat keys are never reproduced here. Tests with fake providers and CI provider skips remain distinct from real-provider acceptance; earlier configuration failures are historical checkpoints below.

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


### 25 December: authenticated cloud deployment and genuine public failures

Owner explicitly authorized routine development/deployment operations, resource creation, migrations and repository linkage; paid upgrades, destructive database changes, account security changes and unrelated-project access remain excluded. Browser Vercel sign-in completed as reckt-poision. Created and linked krikbuzz-live, connected the existing private origin and provisioned a new **free** Neon resource krikbuzz-live-db through its Vercel integration after no linked resources were found. No prior/native database was overwritten. The first successful public URL is **https://krikbuzz-live-plum.vercel.app**.

Verified direct Neon TLS with the actual Node TLS socket (`encrypted` and certificate `authorized` true), applied 12 additive migrations and seeded demo idempotently. PostgreSQL's pg_stat_ssl initially returned false because that view reflects the backend connection behind the provider; the transport verification is the Node client socket, not a relabelled view result. See final-cloud-database-report.json. Runtime secrets were uploaded via captured stdin; signing credentials persist in an ignored private local file. No secret values were printed. Public health returned 200, the cloud simulator advanced with no test fans, and all three Daemons reported ready. Vercel Pro was not enabled; the actual plan is Hobby.

A unique cloud administrator was provisioned using the authenticated owner identity and a random private password. Credentials are only in ignored .vercel/admin-access.json. Public real-browser admin login/dashboard, visible running AI-worker heartbeat, Redis health and responsive layout passed; see final-public-admin-report.json. This does not create a native administrator.

**Failed public combined load, preserved in final-public-load-attempt1.json:** 50 fans received exactly 5000 ordered deliveries for seq 118-218, with 30-second planned outages and three more deliveries after all test fans closed. Maximum generation gap was 2086 ms. During deployment changes all 50 sockets reconnected and some connected-delivery samples were delayed up to 69,855 ms (conservative clock bound); this failed the under-one-second gate. Only 13 of the 100 sampled balls had natural AI lines at the post-test deadline, also a failure. These measurements are not a public SLA pass. A stable-deployment transport-only rerun is pending.

Added a ten-second delivery-progress watchdog to the client after observing the stalled-socket behavior. It abandons obsolete sockets immediately, resumes from the accepted sequence and ignores obsolete frames. An injected half-open/never-closing socket regression passed, as did three affected browser cases and the PostgreSQL/Redis realtime integration cases. A non-secret instance ID now identifies each hub in ready frames/metrics for public attribution. No producer was stopped by this client change.

**Actual AI blocker:** cloud diagnostics show HTTP 429, metric generate_content_free_tier_requests, quota ID GenerateRequestsPerDayPerProjectPerModel-FreeTier, limit **500/day**. Public abuse and Ask probes returned correct retryable HTTP 503 errors; they did not pass moderation/grounding acceptance. The public browser did verify fan login, admin 403, one prediction per over, scoring (10 points), personal rank/top three and a real approved chat on one attempt. The complete flow still failed; earlier harness errors/attempt reports are retained separately. Batches increased to 20 and background attempts slowed to 15 seconds, but this cannot restore an exhausted daily quota. Owner attention is pending for paid-tier quota; no provider key rotation or billing change was performed. Native background AI is paused to prioritize public quota; native scoring/publisher remain active.

**Public production PWA passed:** offline shell/scorecard reload, disabled online actions and six exactly ordered missed deliveries on reconnect, with no Chromium installability errors or mobile horizontal overflow. See final-public-offline-report.json. Actual installed-phone use is still pending. Actual headless Chromium PushManager testing returned `Registration failed - permission denied`; no external notification/device success is claimed. Local encrypted request, persistence, UI and synthetic service-worker tests remain distinct. See final-public-push-report.json.

The actual Hobby quota is 420 GB-hours/month for workers: three 1 GiB Daemons exhaust it in about 5.8 days. The free deployment cannot promise uptime through January 31. Free Neon also has compute/storage limits. Paid hosting approval and actual-device/separate-mobile-network acceptance are pending. Preview Git deployments were disabled on this project to avoid unnecessary broken previews without production-only secrets; GitHub Actions still runs and production deployments remain explicit CLI operations from the tested feature branch.


### Public transport investigation follow-up

The first stable raw-socket rerun timed out after 300 seconds as well (final-public-load-attempt2.json), disproving the initial assumption that rollout alone explained the failure. The verifier also briefly had an incorrect derived transport-status assignment; it was corrected before subsequent diagnostics. Its timeout report is retained, not relabelled. Vercel invocation records showed the raw requests reaching the 300-second function duration. No cryptographic or credential issue was inferred from that symptom.

Added an application heartbeat: production clients send only a small read-only ping every 500 ms, and the hub can wake coalesced SQL reconciliation and reply with pong. Malformed/write payloads and flooding remain rejected. A PostgreSQL integration case verified that a heartbeat does not insert balls, and writes/floods close with 1008. Do not infer an unverified internal Vercel scheduling cause solely from the improvement.

**20-ball public diagnostic passed:** 50 fans, 1000 exact deliveries, **two actual hub instance IDs**, zero peer errors/reconnects, max conservative latency 614 ms, p95 549 ms, max generation gap 2087 ms, three deliveries after all test clients closed. This is a diagnostic, not the required 100-ball acceptance. See final-public-heartbeat-diagnostic.json. A full 100-ball run with this production heartbeat is in progress. AI acceptance is explicitly not run in that transport-only command because of the daily quota blocker.

**Real public browser stalled-socket test passed:** the first connection's outbound messages were deliberately dropped while its socket stayed open. The deployed client opened a second connection, recovered in 12,497 ms and accepted every sequence exactly once. This is an injected network-fault test against the actual public app, not a physical server-restart claim. See final-public-stalled-socket-report.json.

Latest local regression after the client/protocol changes: 51 unit tests passed; five targeted stream/PostgreSQL/Redis checks passed; 16 browser cases passed with the three actual-provider cases excluded intentionally because quota acceptance is blocked. Lint/build passed. Earlier complete 19-browser / 16-integration provider evidence remains a historical local checkpoint. A tracked-file credential-pattern scan found only a reserved-example-host fixture in runtimeFile.test.mjs, not an operational secret. No private .env/.vercel data was committed.


### Final public verification checkpoint (25 December IST)

**The corrected full public transport gate passed.** final-public-load-report.json records 50 fans, 100 new balls, exactly 5000 accepted deliveries and five distinct hub instances. All cursors ended at 1595 from baseline 1495. Ten clients had a deliberate 30-second outage; managed connections also reconnected, and every replay remained contiguous. There were 3909 live-latency samples (replay is counted separately): raw maximum 356 ms, conservative clock-bound maximum **475 ms**, conservative p95 400 ms. Server fan-out peaked at **216 ms**. Maximum generation gap was **2121 ms**. Three more deliveries committed after all test fans closed, and the sampled hub then had zero connections. These are bounded observations from the documented test host, with the report's clock assumptions, not an unconditional global SLA. The AI gate was explicitly NOT RUN in this transport-only run because its quota is exhausted.

The previous 500 ms heartbeat full run also delivered all 5000 frames but failed its maximum latency bound at 1530 ms; preserved as final-public-heartbeat-attempt100.json. The final protocol uses 250 ms client pings, a burst-tolerant per-connection limit, coalesced pongs and 100 ms SQL reconciliation. It rejects write/flood messages. No failed report was relabelled. Source-level namespace isolation now keeps native and production rate-limit identities separate even when their independent database IDs overlap; a real Redis integration case proved that property without flushing Redis.

**Public managed publisher restart passed.** Durable per-process heartbeats verified an actual process replacement independently of Vercel's logical instance metadata. The latest final-public-restart-report.json records sequence 2314 before restart to 2320 after, ten contiguous accepted balls, all seven sampled ball notifications published afterward, healthy producer and max generation gap 2092 ms. The stream stayed live through SQL fallback. The earlier metadata-based verifier timeout is retained in final-public-restart-attempt1.json.

**Real Web Push reached the public service worker with the app page closed.** A persistent Chrome profile registered through the real opt-in UI. After background baseline 1986, a committed wicket produced one sent delivery on its first attempt. Vercel logs reported provider HTTP **201**, and the worker's genuine receipt record confirmed receipt/decryption through the native Push API; no synthetic event or mocked transport was used for this check. The test subscription was removed afterward. Notification enumeration/physical phone display was not confirmed, so the report explicitly says PROVIDER_TO_WORKER_PHONE_PENDING. The profile's earlier private-context permission denial and first inconclusive persistent notification check remain documented, rather than being counted as passes. Safe provider diagnostics also observed an expired endpoint's HTTP 410 cleanup. See final-public-push-report.json.

A fresh public PWA check again passed on the deployed app: saved sequence 2193, offline shell/scorecard reload and disabled online actions, six exact missed balls recovered through 2199, no Chromium installability errors and no mobile horizontal overflow. Real phone installation and microphone recognition remain owner/device checks, not fabricated automation results.

Latest deployed application **869280d** passed hosted run **51664418695**, including core checks and both production-container matrix jobs. Hosted unit results: 50 pass / one Windows-only helper skip; browser: 16 pass / three provider skips; integration: 14 pass / four provider skips, zero failures. The complete 51-unit suite passed on Windows earlier; the latest 16 browser regression cases and real Redis namespace/heartbeat checks passed locally. Earlier actual Gemini integration evidence remains separate from these skips and from the currently blocked public AI acceptance.

Vercel dry-run inspection found 252 source files and **zero private environment or .vercel profile paths**. Added an explicit .vercel exclusion in addition to the CLI defaults; Docker already excluded it. GitHub remains private, main was not merged/rewritten, and no release/tag/final submission was made. Safe archive/review packaging excludes actual .env files, private profiles, signing secrets and admin credentials. See final-deployment-safety-report.json.

**Remaining external gates:** (1) owner action for the exhausted Gemini 500/day quota, followed by renewed public moderation, grounded Ask and 100-ball AI coverage; (2) owner decision on paid hosting/capacity for January 31, without deleting history or silently upgrading; (3) physical phone notification display, voice/microphone and a separate mobile network; (4) judge access to the private source and owner authorization for final submission. Routine development/deployment is authorized; these gates have not been claimed complete. No new key is requested in chat.


## 25 December morning: quota retry write amplification fixed

A fresh cloud check found 83,299,882 cumulative AI-job row updates at 13,133 balls and 13,476 pending jobs. Each failed commentary batch had retried its claimed jobs by repeatedly rewriting the entire pending commentary queue. Removed that global update: only lease-owned jobs are rescheduled. The shared Gemini client exposes its remaining cooldown; commentary and summary runners skip database claims during that interval and resume afterward. No queued jobs or history were deleted.

Commit 8993622 passed all 52 Windows unit tests, three focused real-PostgreSQL integration checks and lint. Regression checks prove unclaimed rows retain their PostgreSQL row version and timestamps, cooldown performs no database claims, scoring continues and valid work resumes. Deployed to the existing public URL as dpl_AhDSCCsUWKpWeKdE5QAvM36Z7wSk. Fresh public database/transport evidence and hosted CI status are recorded separately; real Gemini success is still quota-blocked.

Post-deploy measurement: 40 AI-job row updates over approximately 47 seconds while 22 balls committed, versus 83 million cumulative updates observed before the fix. Both AI/publisher heartbeats were fresh; actual /api/health returned 200 with status ok. The fresh 50-fan/20-ball public diagnostic delivered all 1,000 balls exactly, used three hubs, measured a conservative max live latency of 487 ms and max generation gap 2,081 ms, then committed three more balls after all test clients closed. This short regression sample supplements the earlier full 100-ball acceptance rather than replacing it. See final-public-quota-retry-report.json and final-public-quota-retry-transport.json. Hosted CI 51716315574 is still in progress at this checkpoint; it is not recorded as passed.


## Admin refinement and controlled-delivery repair

Owner-reported issues: cluttered admin page and delivery control without a visible result. The admin route now presents a dedicated dashboard with overview metrics, live score, system health and separate teams/fixtures/moderation/activity sections. Fan content is accessed through Live match instead of appearing below the dashboard. Browser history navigation is synchronized; mobile layout checked at seven widths.

The delivery endpoint locks the demo row, verifies the producer heartbeat, queues the next tick, audits the action and returns its target sequence. An offline producer returns explicit HTTP 503 without queueing or auditing a successful request. The dashboard disables repeat clicks while waiting, refreshes at 500 ms during confirmation, updates the score and retains the confirmed delivery number across normal refreshes. Failed or unconfirmed requests have distinct messages. No scoring or producer ownership was moved into the HTTP process.

Local verification on 772e62a: all 52 units, admin PostgreSQL integration, lint and production build passed. Three real-browser regression cases passed: fan authentication, score reconnect/replay and admin controls. The admin case proved one committed ball per controlled request with a request-only fixture producer, explicit offline error, successful recovery, confirmation surviving the next refresh, management writes/audit visibility, seven-width layout and return to live match. Quota-retry commit 8993622 and documentation commit 3051dac have since passed hosted CI; the new admin build has a separate hosted run. Public deployed acceptance is recorded in final-public-admin-delivery-report.json after the rollout.

Public acceptance PASSED on the deployed admin update: actual owner login, controlled request acknowledged sequence 13,692, dashboard confirmation, matching persisted ball, all five management sections visible, seven viewport widths with no horizontal overflow and zero browser runtime errors. Report: final-public-admin-delivery-report.json. Screenshots remain in ignored backend/load-results. No credentials were printed or committed. Hosted run 51718428315 is still in progress at this checkpoint.


## Owner-created fixtures: visibility and simulation controls

Implemented durable custom fixture simulations on 857ba3d, deployed as dpl_Em5CmrCwcg6e11QxNDQhw5MEDaKd. Additive migration 013 adds managed/enabled flags; no records were deleted or replaced. Admin Fixtures exposes squad preparation and start/pause/resume, with persisted ownership, RNG, score, sequence, outbox and AI jobs per match. Missing squad places are explicitly prepared as simulation players; existing players are preserved. Started squads are frozen. Each custom match completes after two innings instead of entering the recurring demo cycle; up to four custom simulations run alongside the independent demo.

The public match list refreshes every two seconds and shows stored custom scores. An open custom scorecard subscribes to ordered WebSocket deliveries and displays recent balls and stored player figures. Existing demo scoring/replay and legacy data protections remain enforced.

Verification: 52 unit tests; four real PostgreSQL integrations including 1000-ball demo regression and independent custom worker/scoping/replay/completion; existing admin/reconnect browser checks plus the new fan/admin fixture workflow; lint and build passed. Initial HTTP mock/header and wall-clock pacing test failures were corrected, and a browser combobox selector failure was corrected before the passing workflow. No real-provider success is inferred from these checks.

Actual Vercel lifecycle PASSED (final-public-fixture-report.json): an already-open fan page discovered new fixture 3, squads were prepared, its live stream was visible, pause preserved the sequence, resume advanced it, eight ordered deliveries completed exactly two innings with an available result, and mobile controls had no overflow. Only this named verification fixture was hidden via its test flag, preserving all records; owner fixtures remained unchanged. Public schema now has 13 migrations. Hosted run 51721817694 is pending at this checkpoint; quota/device/January availability gates remain open.


## Existing owner fixture startup and featured fan visibility

Fixed a missed mixed-squad case: preparation checked whether a full existing squad was frozen before checking whether it needed any additions. Reusing Rajasthan alongside a partial Punjab squad therefore rolled back preparation. Complete squads are now skipped before the mutation guard, and regression checks prove all established player rows remain unchanged while only the missing new-squad places are filled. Started incomplete squads are still protected.

Custom live matches are now featured above the demo on the fan homepage, with the first custom fixture automatically opening its own live score/delivery stream. Real local PostgreSQL mixed-squad and full browser lifecycle checks, lint and build passed. Deployed 23bf79a as dpl_GPFuNEQ7x37gtyFKbL5jKMj3Ydr7. Owner-approved existing fixture 4 was prepared and started through the real authenticated API. Public verification confirmed six added simulation players, all preexisting players preserved, sequence 1 to 4 progressing, healthy producer, visible anonymous fan stream and no mobile horizontal overflow. Existing duplicate fixture 2 remains scheduled and unchanged. See final-approved-fixture-report.json.


## Custom player scorecard visibility

Deployed 552be37 separates WebSocket startup, history and figures requests; a slow figures call no longer blocks deliveries. Full batting/bowling tables, extras, wicket history, innings selection and refresh/retry controls are available. Local browser regression held back the figures request, verified live deliveries first, released it and verified the batting XI and bowling table. Lint/build passed. Hosted CI 51723551125 succeeded.

Public rerun passed live player tables, ordered delivery history, pause/resume, result and mobile layout; the first public attempt loaded both tables but timed out later and is preserved in final-public-scorecard-attempt1.json. Public fixture report covers the completed rerun. The owner Punjab-Rajasthan fixture 4 has completed, and an independent public browser opened both innings batting/bowling scorecards through View Result; see final-public-owner-scorecard-report.json. No owner match was reset or restarted.


## Random custom match outcomes

Fixed the cause of repeated margins: every new fixture inherited the same persisted default RNG seed. On first managed start only, the backend now selects a random 32-bit seed using the runtime random source. Duplicate starts and pause/resume retain saved state; historical results are preserved. Winners and margins continue to be calculated from actual deliveries and scores. Real PostgreSQL regression verifies first-start initialization and repeated-start stability, plus pause/resume/completion/replay. All 52 units and syntax passed. A 100-match ten-over engine sample produced 53 batting-first and 47 chasing wins with 41 distinct winner/margin combinations; this does not promise any fixed distribution or prevent repeated results by chance. See final-random-simulation-report.json.


## Notification controls, subscription state and fan panel presentation

Owner screenshot showed signed-out disabled controls; replaced ambiguity with direct sign-in actions and a permission guide. Notification state now verifies browser storage/subscription against an authenticated owner-scoped server endpoint; a stale browser-only subscription is not labelled enabled. Opt-in waits for registration if needed, preserves explicit permission and can reconnect missing server records. Account-switch browser subscriptions can be disabled. New real-PostgreSQL tests verify subscription visibility for the owner, denial to another fan and unauthenticated requests. Focused browser tests verify no unsolicited permission, opt-in, stale server registration detection, re-opt-in, unsubscribe, and sign-in actions.

Notifications and predictions now share dark emerald styling with responsive buttons, status badges and clean typography. Prediction windows show the display innings, not the global counter. Top-three standings remain visible; full rankings expand on demand rather than duplicating the same rows. A previous broad browser test failed because it assumed the full list was always expanded; updated its UI interaction and added a passing focused disclosure/sign-in test. Lint/build, PostgreSQL push lifecycle, and focused browser checks passed. Public layout verified at 320/375/768/1440 px. Real background delivery verification is recorded separately; server sends alone do not prove device display.

Fresh public background-push check PASSED_PROVIDER_TO_WORKER_PHONE_PENDING on deployed 97c0c33: subscription persisted at sequence 30,626, page closed at 30,627, a subsequent committed wicket delivered on attempt one, and a genuine provider PushEvent receipt was observed in the service worker. Device/OS notification enumeration was not confirmed; no physical-phone display claim. The test subscription was removed. See final-public-push-refinement-report.json. Public fan controls passed four viewport widths with no horizontal overflow; no provider credentials printed or committed.


## Public scorecard recovery and community presentation checkpoint

Deployed 06de8fb. Custom fixture reads now share in-flight public requests across featured/modal views, allow a 15-second deadline and refresh player figures every five seconds. A background failure retains saved figures with a delayed-sync timestamp notice; initial failure remains an explicit error, and success clears the notice. Live deliveries and new innings remain independent, and old innings figures are withheld after a transition. The forced HTTP 503 browser test verified retained batting figures and recovery; chat draft/error and voice controls also passed, as did lint/build.

Fan chat, commentary, Ask suggestions/voice/input controls and fixture deliveries use the dark emerald presentation. New actual public fixture lifecycle passed player figures, ordered stream, pause/resume, two innings, result and mobile layout. Public chat and commentary loaded successfully; community controls passed 320/375/768/1440 px checks, direct chat sign-in and zero page runtime errors. Reports: final-public-scorecard-refresh-report.json and final-community-presentation-report.json. Only the newly created verification fixture was hidden with its records preserved. No real Gemini acceptance is inferred from UI verification; provider quota remains an independent gate.


## Selected-match bonus feature verification

Deployed 7a50dad as dpl_3ybmat7CpbuZ4dUXTEFyPNa3oSKM. Interactive match selection now scopes commentary/voice Ask and wicket alerts to demo or managed custom fixtures. Custom commentary uses an independent ordered stream; answer/voice state remounts on selection. A browser endpoint remains subscribed to one selected match at a time, with explicit disable/re-enable when switching. Existing server subscription ownership checks apply.

Custom scorecards save bounded public snapshots for up to five visited fixtures, including current player figures and twelve outcomes, and restore saved cards after an offline shell reload. Fields are whitelisted; no tokens, credentials or account data are cached. Offline state is labelled as saved/non-live, refresh is disabled, and online replay/figures recover. Initial or changed innings are not filled with another innings' figures.

Validation: 55 unit checks, actual PostgreSQL custom future-wicket isolation, browser selected-match routing, demo/custom production offline reload and reconnect, provider-event deduplication, recorded voice regression, lint/build passed. Public owner fixture 4 answered a reviewed question at its own sequence 128 (HTTP 200) and reopened its batting table after an offline reload. Actual public custom fixture 13 subscribed via real Chrome, received one future committed wicket after page close on attempt one, and recorded a genuine provider PushEvent receipt. OS notification enumeration and physical microphone/phone display remain unverified. Test subscription removed; only the uniquely created verification fixture was hidden, with records retained. Reports: final-custom-bonus-report.json and final-custom-push-report.json.


## Public friendly Ask acceptance

Deployed bdc7d4e as dpl_FkJu6rd759hDPW5XrWKdRGr4ktvm. Public HTTP 200 checks passed for Hello, the owner's mixed greeting/getting-started wording, hello plus current score, and unsupported invented-result refusal. The mixed-statistics reply retained a stored snapshot sequence (33,809); greetings and app guidance had no match-statistic snapshot header. Real Gemini classified the feature-help and mixed-statistic requests. No open-ended model-generated match numbers were introduced. See final-friendly-ask-report.json.


## Public automatic rotation acceptance

Enabled automatic rotation on the existing Vercel deployment 46e0d46, with a five-over default. The queued owner fixture 2 completed naturally at sequence 63; its result remained intact. The scheduler then started fixture 14 with a different team pairing, committed at least 35 deliveries and displayed its live card to fans. No owner fixture was reset or deleted. Rotation remains enabled; Admin > Fixtures > Automatic match rotation can stop scheduling after the current match. See final-public-rotation-report.json.

The initial observer stopped on a transient public read timeout; the retrying observer subsequently verified the original fixture and successor. Hosted CI identified three obsolete browser assertions after earlier presentation changes: the full leaderboard is now expandable, cleared chat errors are removed, and the navigation link is named Ask the match. Updated those assertions while preserving their behavior checks.


## Rotation follow-up validation

On 26 December, all three previously failing hosted-CI browser checks passed locally after updating obsolete UI assertions, including the four required viewport widths and modal keyboard focus. Backend syntax passed. The wider live-service browser run encountered AI answer unavailable and moderation unavailable responses in separate real-Gemini acceptance cases; these remain external-service acceptance failures, not successful AI checks. Public rotation handover passed independently. Follow-up GitHub Actions run 51906800548 was triggered by pushed commit 623ef33; its final result is pending.

Final browser run: 20 passed, 2 failed (real grounded Q&A and combined real moderated-chat flow). All three repaired UI regressions and all offline tests passed.


## Bounded public demo results

Automatic rotation fixtures now have an explicit auto_generated origin (migration 015, with existing reserved-arena fixtures marked). The public match list retains only the newest completed automatic fixture, alongside all active fixtures and owner-created results. Older records remain archived internally for replay and audit; nothing is permanently deleted. Queued owner fixtures retain their custom origin. Real PostgreSQL tests verified origin, newest-only listing, preserved custom results/history, rotation and idempotent migrations. Public rollout follows.

Public deployment 58a8db1 verified: six stored automatic results produce only one latest Completed card; all seven custom results and active matches remain visible. No records deleted. See final-public-demo-result-list-report.json. Lint and focused PostgreSQL migration/rotation/listing checks passed.


## One active match across the fan dashboard

The fixed demo daemon now pauses whenever rotation is enabled or a non-demo fixture is live. The public listing suppresses the fixed demo during that period, and manual fixture starts reject a second live fixture. The random scheduler continues one fixture at a time and preserves completed records.

The live header, Match Centre and Featured Match now follow the same active fixture through a parameterized stream hook. Featured Match displays both teams' innings totals, batting/bowling roles, current innings, target, ball and bowler, plus expandable batting/bowling figures. Removed the separate duplicate custom-match feature section. Predictions, standings, chat and innings recaps now scope to that active fixture; commentary, voice Ask and wicket alerts default to it and follow handovers. Custom offline snapshots still restore and replay on reconnect.

Focused real PostgreSQL checks passed for one-fixture enforcement, rotation, fixed-demo pause and latest-only results. Browser checks verify one Match Centre card, matching featured teams/header, selected feature scope, figures, pause/resume, mobile layout and custom offline reconnect. Lint and production build passed. Provider-dependent AI acceptance was not inferred from these UI checks.

Public deployment a074de7 passed: exactly one live fixture; fixed demo hidden and its sequence unchanged; active fixture advanced; featured teams, both team-score fields, player table and fan endpoints matched. Natural handover 39 -> 40 updated the featured dashboard and selected fan features without reload. No page runtime errors or mobile overflow. All 19 browser checks independent of Gemini passed locally. Report: final-public-single-match-report.json.


## Chat moderation capacity recovery

Diagnosed the actual provider response as HTTP 429: the shared gemini-3.5-flash-lite model had exhausted its 500-request free daily allowance. A real gemini-3.1-flash-lite probe accepted the owner's nice simulation message and rejected targeted abuse. Added an optional ignored-file LLM_INTERACTIVE_MODEL setting and separate interactive provider purpose for chat moderation, Ask and voice; commentary/recaps retain LLM_MODEL, so their requests do not spend the configured interactive model's allowance. Private runtime allowlist and secure Vercel synchronization now transport that setting. Existing AI approval, rate limits, persistence and outage rejection remain in force.

All 58 unit tests and lint passed. Real Upstash + PostgreSQL + Gemini integration accepted five clean chat messages (201), rate-limited the sixth (429), blocked abuse (422), verified two-socket fan-out and preserved fail-closed behavior during an injected provider outage. Six actual model requests had zero provider failures/retries. Private configuration synchronized securely; no credential values were logged or tracked. Public acceptance follows deployment.

Deployed ea9e715 and verified public fixture 43 with two real fan browsers: nice simulation returned 201, persisted and reached the second browser through a genuine chat WebSocket frame; the draft cleared only after success. Targeted abuse returned 422 and was absent from stored history. Mobile layout had no overflow. Focused real browser moderation also passed locally. The initial public observer had an HTTP-response status accessor error (fixed); a later observation crossed fixture 42 completion before the clean final run on 43. See final-public-chat-recovery-report.json. Background commentary still has its separate exhausted daily allowance; this change does not claim that backlog has recovered.


## Duplicate prediction panel removed

Reproduced two Predict the next over sections and two highlights sections on the public site. The three sibling fan components shared the same match-ID React key, allowing old sections to be left behind when the selected live fixture changed. Assigned distinct per-feature, per-match keys so React removes the old components and keeps exactly one prediction section, highlights section and chat. Existing fixture-switch browser acceptance now checks those counts and exactly three prediction buttons; two-fan prediction submission/settlement still passes. Lint and production build passed. Public verification follows rollout.

Public deployment 66ecb25 passed: one prediction section, one leaderboard, three bucket buttons, one highlights section and one chat section on initial load and after natural handover 47 -> 48. Mobile retained one section and no page runtime errors occurred. See final-public-prediction-panel-report.json.


## Professional administrator control room

Rebuilt the admin presentation around the site's dark slate and emerald palette: a clear operator header, icon navigation, live metrics, an active-match control area, service health and shortcuts. Replaced legacy light management forms and conflicting global CSS with scoped responsive layouts, accessible labels/focus states, 44-pixel controls, loading/empty/error states and readable record cards.

All existing administrative actions remain connected: team creation, guarded renaming, player creation, fixture creation/venue edits, squad preparation, simulation start/pause/resume, rotation enable/stop/default overs, innings/player figures, chat restriction/restoration and the activity log. Added team/fixture/chat/activity search, fixture status/archive filters and pagination, explicit moderation review reasons and CSV activity export. Completed/started records remain protected; exports guard spreadsheet formula prefixes. Team lock metadata comes from the database rather than the limited fixture list.

Overview now selects the active rotating/custom fixture instead of the retired fixed demo. Controlled deliveries carry the displayed match ID, verify the same match before queueing, and confirm its committed sequence. Stale requests return 409; paused/offline fixtures cannot queue hidden deliveries. The legacy endpoint and demo snapshot remain compatible. Background AI capacity reporting is separate from interactive chat availability. Administrator messages no longer offer fan-only restriction controls.

Validation: 58 unit tests; real PostgreSQL administrator, fixture and rotation checks; all 20 browser checks independent of the AI provider; lint and production build passed. New browser coverage exercises actual rotation settings/toggle, team search, fixture filtering, reviewed chat restriction/restoration, CSV download and every management tab at 320/375/768/1440 pixels. Existing create-team/fixture, preparation, pause/resume, scorecard and controlled-delivery flows remain verified. Public rollout follows.

Public deployment c5b8cc0 verified: the admin overview followed active fixture 58 and confirmed delivery #31 against that fixture's persisted ball history. Teams/players, fixture search and scorecard inspection, moderation, and activity export all opened successfully. Dark theme confirmed; overview passed 320/375/390/430/768/1024/1440-pixel checks, each management tab passed 320/375/768/1440, and no page runtime errors occurred. Public rotation settings, squad records and chat access were left unchanged. Updated the older public observer to account for multiple cards per management section. See final-public-admin-delivery-report.json.


## Browser push registration recovery and in-app wicket alerts

The owner's Registration failed - push service error occurs in the browser push-registration step, before a new server subscription is stored. Preflight verified public push enabled, the public key matching ignored backend configuration, and actual persistent Chrome registration succeeding. Brave's official help confirms that Use Google Services for Push Messaging enables push support; the app cannot change that browser privacy setting.

Added activated-service-worker readiness with a bounded wait; public-key format/mismatch checks; one bounded transient browser-registration retry; explicit device-only reset; and useful permission, service, ownership, finished-match and connection guidance instead of raw native errors. Alerts become enabled only after the existing authenticated API confirms storage. Reset leaves offline scorecards/caches intact. Finished fixtures now reject unusable new subscriptions.

Added an explicit in-app alternative for signed-in fans: future committed wicket banners while the page remains open, without PushManager or notification permission. Watermarks, match/user scope and expiry prevent old/replayed wickets or duplicate events from alerting. In-app banners are labelled separately from background push and do not claim delivery after the page closes. Notification permission remains an explicit button action.

Validation: 62 unit tests, real PostgreSQL future-wicket/ownership/retry/expiry and finished-match protection, all 21 browser tests independent of the AI provider, lint and production build passed. The browser-service failure fixture verified two bounded attempts, zero server subscription writes and recovery guidance; in-app mode then received an actual stored wicket through the application stream and ignored a replayed earlier wicket. A later successful browser fixture enabled background mode only after API acknowledgement. Real public Chrome/provider acceptance follows deployment. References: https://support.brave.app/hc/en-us/articles/360017989132-How-do-I-change-my-Privacy-Settings and MDN PushManager.subscribe / ServiceWorkerContainer.ready.

Public deployment 47f2221 passed actual persistent Chrome registration and provider-to-service-worker delivery for fixture 69. Subscription began after sequence 2; the page was closed before sequence 4; a later committed wicket was sent on attempt one and produced a genuine provider PushEvent receipt. The test subscription was removed. OS notification enumeration and physical-phone display remain unverified; this is not an all-platform popup claim. Server keys/configuration matched the ignored configuration. See final-public-push-report.json. Brave privacy settings and network policy remain under the device owner's control; the new UI gives recovery guidance and the explicit in-app alternative.


## Reliable completed-innings highlights

Public preflight found a live match with zero generated recaps and one pending summary, while completed previous matches already had saved recaps. The background Gemini model was reachable in the actual probe. The panel depended entirely on completed AI prose and reset to the new fixture at each rotation, which left it looking empty despite stored completed-innings facts.

The summary API now returns three immediate scorecard-grounded highlights for completed innings without AI output, clearly labelled source=scorecard; generated recaps replace those same innings with source=ai. Factual reads pass the same marker/number/qualifier grounding validator, use bounded short-lived shared reads, and do not persist fabricated AI output or new result records. An explicit includePrevious option returns the latest completed non-test fixture only while the requested live custom match has no completed innings. Context identifies both requested and displayed matches; regular default API reads stay scoped.

The UI labels Current match versus Previous completed match with real team names, retains the previous recap until the current innings completes, refreshes on completion, and upgrades cards on AI events. Live events are match-scoped and cannot be erased by an older in-flight REST response. Latest summaries now refreshes; pagination retains the correct match scope, and empty/loading/pending states explain the actual phase. Recap model work has its own background request queue so it cannot wait behind commentary pacing; it continues to use background capacity, preserving the separate interactive chat model. Reconciliation scans run once per minute, with durable new innings jobs polled every three seconds. Successful worker requests clear stale error status.

Validation: 63 unit tests, three summary integration checks (including a real Gemini request producing exactly three grounded highlights on its first attempt), all 22 browser checks independent of AI, lint and production build passed. Integration covers immediate facts with no stored AI rows, explicit previous-match context, AI upgrades and automatic return to current innings. Browser checks cover source labels, refresh, other-match isolation, live-event deduplication and REST race recovery. Public verification follows rollout.
