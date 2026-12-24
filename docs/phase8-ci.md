# Hosted core checks and production containers

[GitHub run 51581371820](https://github.com/Reckt-poision/krikbuzz-live/actions/runs/51581371820) succeeded on application/CI commit `64c965e20430e6536640704a80e2522691b2490c`, on 24 December 2026. The core job took 5m30s and the container job 1m45s. The private repository is Reckt-poision/krikbuzz-live. The earlier upload rejection was resolved through GitHub workflow-scope authorization.

| Gate | Verified result |
|---|---|
| Core | 40 regular tests, HTTP contracts, lint, build, migrations/seed, native API/Vite/WebSocket smoke and Compose configuration passed. |
| Browser | Ten passed; three real-provider cases skipped because CI has no Gemini key. The earlier local 13-case real-provider pass is separate evidence. |
| Integration | Seven passed; two provider cases skipped. Runner PostgreSQL/Redis are real service containers; they are not the external Upstash account. |
| Full load | 50 clients, 100 new balls, 5000 exact deliveries, 133 published events, no publisher retries/hub errors. Receive p50/p95/p99/max: 59/109/114/155 ms. Maximum ball gap 2004 ms. Ten reconnects caught up exactly within 10 ms. |
| Production image | Root Dockerfile built successfully. Fresh isolated Compose stack started all seven services; Express served both linked built assets. Direct production and Vite-proxied WebSockets connected. |
| Worker independence / restart | Three balls committed without viewers; two live balls were received. The simulator committed three balls while only the API was stopped. Four balls replayed exactly against stored history after API restart, including a delivery committed during recovery. |
| Cleanup | The uniquely named CI project's containers and volumes were removed. Native historical match data was untouched. |

Reviewed, redacted machine evidence is in [load report](phase8-ci-load-report.json) and [container report](phase8-ci-container-report.json). The initial baseline run 51580701782 also passed; its maximum connected load latency was 172 ms. These are two separate measurements. No failing hosted run was relabelled as a pass.

The workflow creates only an ignored test configuration file with a runner-local Redis URL, and deliberately supplies no Gemini key. Real AI commentary/moderation/questions and external Upstash evidence remain the prior local acceptance runs. The container test never counts pending fallback as AI. Docker is still absent on the Windows development host; the successful build/startup evidence came from the GitHub runner.

The deployment target has since changed to Vercel with an existing hosted PostgreSQL database; see [active Vercel setup](vercel.md). Account/database linkage and public-runtime verification remain pending. The measurements above concern the original production image and do not claim Vercel platform acceptance. Later documentation-only evidence commits do not alter that tested application code.
