# Krikbuzz Live development progress

Audit date: 23 December 2026. Stack: React/JavaScript, Express/Node, PostgreSQL, ws, Redis; Gemini is required for later AI phases. The attached roadmap is the acceptance plan, adapted to this stack. Existing code and uncommitted Phase 2/3 work are preserved.

Current phase: **IN PROGRESS — earliest outstanding verification gates in Phases 0–3**. No later feature phase is being marked complete or bypassed.

| Phase | Status | Actual implementation and remaining acceptance |
|---|---|---|
| 0 Foundation | BLOCKED | Native health, syntax, lint, build and CI definition exist and pass locally. Docker is absent; fresh Compose startup and hosted CI cannot be claimed. No Git remote is configured. |
| 1 Authentication/roles | VERIFIED | Real Argon2id/JWT, fan signup, admin enforcement, PostgreSQL concurrency/rate-limit tests and two-context desktop/mobile browser auth pass. |
| 2 Persistent simulator | VERIFIED | Local reducer, 1000 durable deliveries, ownership/rollback/restart, innings/target/results, sequence and native worker cadence pass. Deployment uptime remains Phase 8 verification. |
| 3 Realtime/replay | IN PROGRESS | Durable paged replay, outbox/Redis adapter, SQL gap reconciliation, browser reconnect, match isolation, local 50-client tests exist. Real Redis test is skipped without a service URL. The roadmap's 100-new-ball production-cadence load sample and public measurements are not yet present. |
| 4 Predictions/leaderboard | PENDING | No prediction/over tables, API, atomic locks, settlement or leaderboard events. |
| 5 Chat/moderation | BLOCKED | No chat API/UI, shared rolling limiter or AI moderation. Redis runtime and Gemini credentials are absent. |
| 6 Commentary/Q&A | BLOCKED | Factual fallback commentary and pending jobs exist; no Gemini worker, provider coverage or grounded Ask API. Gemini key/model are absent. |
| 7 Responsive frontend | IN PROGRESS | Dashboard/auth/demo reconnect UI exists. Prediction/chat/Ask panels, complete loading/error UX and width/accessibility/browser acceptance remain pending. |
| 8 Reliability/deployment | BLOCKED | CI/Compose definitions and native smoke exist. No remote, public URL, hosting configuration, provider verification or release. |
| 9 G1/G2/bonuses | PENDING | Gated on mandatory acceptance; no two-hub proof, AI highlights, PWA/push/voice. |

## Evaluation readiness

| Requirement | Status | Evidence / gap |
|---|---|---|
| M1 | VERIFIED | Unit/HTTP/real PostgreSQL checks and two-context browser auth pass locally. |
| M2 | VERIFIED | Local 1000-delivery and independent worker recovery tests. |
| M3 | IN PROGRESS | Local 50-client/replay/recovery checks pass; real Redis and full/public load gates remain. |
| M4 | PENDING | Predictions and leaderboard absent. |
| M5 | BLOCKED | Chat/moderation absent; real provider required. |
| M6 | BLOCKED | Real AI commentary/Q&A absent; fallback is explicitly not AI. |
| M7 | IN PROGRESS | Partial UI, missing fan flows and browser/responsive verification. |
| G1 / G2 / bonuses | PENDING | Mandatory gates not met. |

## Audit evidence

- Git history: foundation `88acf97`, authentication `822300f`, demo-team/fixture fix `fba4587` (HEAD at audit start). No remote. Phase 2/3 changes were uncommitted at audit start.
- Reviewed repository file inventory, Git history/status, roadmap, docs, four migrations, auth/scoring/simulator/realtime/outbox and frontend flows. Native database is reachable through ignored configuration; integration tests use disposable schemas and never rewrite historical scores.
- `npm test`: 33 passed. `npm run lint`: passed. `npm run build`: passed.
- `npm --prefix backend run test:integration`: 3 passed, 1 skipped (real Redis). Local maximum sampled live latency 204 ms in this audit run; worker gaps 2030, 2021, 2026 ms. This is a short local sample, not the full roadmap load gate.
- Mandatory endpoints present: health, signup/login, matches/balls, WS replay, admin simulate. Missing: predictions, leaderboard, chat, Ask. Current general write guard is admin-only and will need route-specific fan authorization when those APIs are introduced.

## Active changes

Added the requested Vitest/Supertest and Playwright verification without replacing existing Node tests. Browser auth passed after fixing the signup dialog retaining signup mode when reopened for login. The first browser storage assertion was too broad because Vite tooling stores its own preferences; it now checks specifically that the issued bearer token is absent from both storage mechanisms. No app security control was weakened.

Added a production Dockerfile and static frontend middleware, a Railway service-settings blueprint, TLS-capable Upstash test proxy, and a redacted external-service preflight. These are preparation, not proof of deployment/provider acceptance. No later feature phase is marked complete.

Files modified in this continuation: `DEVELOPMENT_PROGRESS.md`, `.gitignore`, `.dockerignore`, root `Dockerfile`, `backend/package.json`, `backend/package-lock.json`, `backend/vitest.config.mjs`, `backend/playwright.config.mjs`, `backend/test/contracts/foundation.spec.mjs`, `backend/test/browser/auth.spec.mjs`, `backend/src/config/externalTests.mjs`, `backend/scripts/test-external.mjs`, `backend/test/integration/realtime.test.mjs`, `backend/src/services/frontend.mjs`, `backend/src/server.mjs`, `frontend/src/components/AuthPanel.jsx`, `.github/workflows/ci.yml`, `infra/railway/service-settings.json`, `docs/railway.md`, README and test/status documentation. Existing Phase 2/3 changes are retained in the checkpoint commit.

New verification: Vitest/Supertest 5/5 passed; Playwright Chromium 1/1 passed, exercising two independent fan contexts at 1440px and 375px. Baseline schema rollback and native proxy smoke passed. Final lint/build passed. Repeated PostgreSQL integration: 3 passed and real Redis test skipped; maximum sampled local latency 148 ms. External preflight correctly failed with only missing variable names; no credentials were printed. Public/provider acceptance remains unverified.

## External blockers

- No Docker engine/CLI, usable local Redis service, or configured `REDIS_TEST_URL`. Upstash is the selected external Redis target; TLS test support is prepared but unexecuted.
- `LLM_API_KEY` and `LLM_MODEL` are absent from ignored `backend/.env`. Gemini is selected. Credentials are read exclusively from that file for external integration tests, without ambient-variable fallback.
- `git ls-files -- backend/.env` returns no tracked file; `git check-ignore backend/.env` confirms it is ignored. Only credential-presence booleans were inspected.
- Railway is the selected deployment destination. There is no Git origin to identify a GitHub repository, nor a linked Railway project. No remote was invented or changed. Root image/configuration have not been container-tested because Docker is absent.

Latest implementation checkpoint: see `git log -1` (the checkpoint includes this file). Previous audit-start commit: `fba4587`. Next task: configure the three missing values in ignored `backend/.env` and the real origin/project, then run Upstash recovery, the full 50-client/100-new-ball load gate and deployment verification before advancing past unresolved earlier gates. M4–M6 are not implemented and all mandatory acceptance is not yet met.
