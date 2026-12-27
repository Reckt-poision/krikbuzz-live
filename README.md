# Krikbuzz Live

Cricket simulation and live scorecards built with React/Vite, Express, PostgreSQL and native WebSockets.

Open admin login

Email: recovery-admin@krikbuzz.local

Password: 7w3bxQKzTEbMxXPR3Wcn77BaAnJE3RS6

Run `npm run qa` for the supported audit suite and regenerated reports: [QA report](QA_REPORT.md), [test results](TEST_RESULTS.json), [bugs](BUG_REPORT.md), [performance](PERFORMANCE_REPORT.md) and [AI evaluation](AI_EVALUATION_REPORT.md). It includes actual PostgreSQL/Upstash/Gemini integration, browsers, two-hub load, isolated restart tests and read-only public checks. Real-provider tests intentionally pace requests against the shared project quota and take several minutes. Missing provider capacity remains a failed or blocked gate. See the immutable baseline in `docs/qa/baseline`; production user records are never used as write fixtures.

Production builds include offline public scorecards and recent deliveries. Serve `frontend/dist` through the backend using `FRONTEND_DIST`; Vite development intentionally does not register a service worker. Supported browsers offer installation. Cached scores are clearly labelled and network actions wait for synchronization. See [offline acceptance and limitations](docs/final-offline-checkpoint.md).

Voice Ask requests microphone access after **Record question**. Choose **Stop recording**, then **Transcribe recording** to explicitly send the bounded audio clip to Gemini. Review and correct the text, choose **Use transcript**, then submit the question. Audio remains in memory and is not saved by this app. Unsupported or permission-denied browsers retain text input. Physical microphone and phone acceptance remain separate device checks.

The project preserves its existing React/Express stack. Current feature status and limitations are listed below; historical phase reports are retained as dated evidence. Implemented functionality does not imply every live provider or device gate currently passes.

## Current database recovery

The live site now uses a new free Neon project restored from the local PostgreSQL database. All 27 application tables were verified: 7 matches, 12 teams, 66 players, 2 existing fan accounts and all 16 migrations. A separate admin account was added. Public data, admin login and ordered WebSocket replay/live delivery pass fresh checks. The old cloud database remains untouched and quota-blocked; its cloud-only accounts and fixtures have not been imported. No Gemini calls were made during recovery. See [recovery evidence](docs/maintenance/neon-local-recovery.json).

## Current hosted setup

- **Live app:** [Open Krikbuzz Live Arena](https://krikbuzz-live-arena.vercel.app)
- **Admin dashboard:** [Open the admin dashboard](https://krikbuzz-live-arena.vercel.app/admin)
- **Production database:** the new free Neon recovery project, connected through the sensitive Vercel variable `DATABASE_URL_UNPOOLED` with verified TLS. It contains the verified local records and all 16 migrations; the former cloud project remains preserved separately.
- **Vercel account:** the owner-selected `hacthon1` scope, project `krikbuzz-live-arena`. Neon is connected directly through environment configuration; a Vercel Storage integration listing is not required for this connection.
- **Local development:** `backend/.env` retains the separate native PostgreSQL configuration. Cloud restoration does not replace that local database.

See [deployment verification](docs/maintenance/fixture-controls-verification.json) for the restored site's admin, fixture controls, schema and live-stream checks. GitHub automatic deployments require a GitHub Login Connection on the new Vercel account; the current deployment was published directly with Vercel CLI. Connection strings, API keys and signing secrets remain outside Git.

## Free-tier availability target

Three short simulated showcase fixtures are saved permanently in the completed-match list: **#9 Chennai Super Kings vs Mumbai Indians**, **#10 Royal Challengers Bengaluru vs Kolkata Knight Riders**, and **#11 Delhi Capitals vs Rajasthan Royals**. All completed through the existing simulator; results, ordered delivery history and both innings' player scorecards were verified through the public site. Imported unfinished fixture #5 was also completed without replacing its earlier deliveries. The dashboard follows the managed live simulator rather than treating imported unmanaged fixtures as stalled streams. See [showcase and dashboard verification](docs/maintenance/showcase-matches.json). No Gemini calls were made for this work.

The live-link target is **31 January 2027**. Automatic background AI is paused; chat and Ask remain available on demand. No paid service has been enabled. The current always-on Vercel workers do **not** fit a full January in the free worker allowance, so availability through that date is not yet established. The brief's allowed free hosts and cold-start rules are needed before selecting a compliant alternative. See [free-tier plan and presentation controls](docs/free-tier-availability-plan.md).

## Submission documentation

- [Submission checklist and blockers](SUBMISSION_CHECKLIST.md)
- [Architecture, data model and trade-offs](ARCHITECTURE.md)
- [AI usage log and provider status](AI_USAGE_LOG.md)
- Environment templates: [backend](backend/.env.example), [frontend](frontend/.env.example), [Compose](.env.example). These contain placeholders, not production credentials.

## Feature status

| Feature | Latest evidence and current limitation |
| --- | --- |
| Auth and roles | New production admin login/overview pass; anonymous admin access returns 401. Two local fan accounts retain their password hashes; old cloud-only accounts were not imported. |
| Live feed and scorecards | Database readiness, match listing and demo data return 200 after local-data recovery. Simulator and publisher resumed. |
| WebSocket replay | Fresh production check received five consecutive replay/live balls in order, advancing beyond the initial stored sequence. Earlier load checks remain historical. |
| Predictions and leaderboard | Previous storage/concurrency/browser tests pass. Database restored; fresh prediction mutations were not exercised during recovery. |
| Fixture controls | Queue, cancel, preparation, automatic start and pause/resume pass isolated tests. Admin overview now responds; cloud-only fixtures remain in the preserved old database. |
| Fan chat / freeform Ask | Database restored. No new Gemini calls were made during recovery to reserve the hackathon quota; provider availability is not reasserted. |
| AI commentary / recaps / voice | Thirty grounded commentary lines pass with the replacement key. Automatic commentary/highlights are currently paused to reserve quota; saved content and factual fallback remain. Fresh recap/voice checks are deferred. |
| Offline PWA | Earlier offline public-scorecard tests pass; private data and offline mutations are excluded. |
| Wicket notifications | Earlier Chrome push receipt passed. Publisher resumed after recovery; fresh delivery and physical device coverage remain unverified. |

## Test logins and reviewer access

Live scorecards need no login. For fan features, choose **Sign in / Create an account** and register your own fan account; there is no shared production password in these instructions. A new administrator account was created for the recovery database and its login was verified. Its email, password and dashboard URL are stored privately in the Git-ignored `.vercel/admin-access.json`; credentials must be handed to reviewers privately, never committed here.

| Admin access | Details |
| --- | --- |
| Login page | [Krikbuzz Live admin dashboard](https://krikbuzz-live-arena.vercel.app/admin) |
| Email | `recovery-admin@krikbuzz.local` |
| Password | Available to the project owner in the Git-ignored `.vercel/admin-access.json`; share privately with authorized reviewers. |

Automated browser tests create isolated, disposable users such as `browser0@example.test` and `browser1@example.test` inside their own PostgreSQL schema. These are test fixtures, not production judge accounts; run `npm --prefix backend run test:browser` rather than trying those identities on the live site. If the submission requires a pre-provisioned reviewer account, that access handoff is still pending. Never publish a real administrator password as a test login.

## Native development

Use Node.js 24 and a reachable PostgreSQL database. Install locked dependencies:

```sh
npm ci --prefix backend
npm ci --prefix frontend
```

Copy `backend/.env.example` to `backend/.env` only if that file does not already exist. Set the database connection and password locally. The backend reads **backend/.env**; the root `.env` is for Compose. Process environment variables take precedence over files.

Reuse the existing development database or supply a new empty PostgreSQL database. Initialize the local signing secret, apply versioned migrations and seed the original demo squads:

```sh
npm --prefix backend run auth:init-local
npm --prefix backend run db:setup
```

Both database setup commands are repeatable. They preserve historical matches. Migrations are transactional, serialized with a PostgreSQL advisory lock and recorded with checksums; applied migration files must not be edited. The `demo` match starts scheduled with two 11-player squads and a five-over setting. Its independent producer marks it live on its first committed delivery.

Run these commands in separate terminals from the repository root:

```sh
npm run dev:backend
npm run dev:frontend
npm run dev:simulator
npm run dev:publisher
npm run dev:ai
```

Open http://localhost:5173. The API defaults to port 5000. Vite proxies `/api` and `/ws` to that port. For another backend port, set `API_PROXY_TARGET` in `frontend/.env.local`; see `frontend/.env.example`. `VITE_*` values are public browser configuration, so never put secrets in them.

For native event transport, run Redis separately and set `REDIS_URL` in `backend/.env` (default `redis://127.0.0.1:6379/0`). Compose supplies Redis and the publisher automatically. The API reconciles committed balls from PostgreSQL every 100 ms even if Redis or the publisher is unavailable; unpublished outbox rows remain pending for retry.

Health: `GET http://localhost:5000/api/health` returns HTTP 200 and exactly `{"status":"ok"}`. This is application liveness, not database readiness.

## Local Docker Compose

Requires Docker Engine/Desktop and Compose. The ignored `backend/.env` must provide `LLM_API_KEY` and `LLM_MODEL`; API/AI services mount that file read-only, and secrets are excluded from images. Copy the root `.env.example` to `.env` only if no root `.env` exists, then supply `POSTGRES_PASSWORD` and a randomly generated `JWT_SECRET` of at least 32 bytes. If the file exists, add values without overwriting existing secrets. There is no built-in signing secret or administrator password.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Open http://localhost:5173. Services are PostgreSQL, Redis, API, independent simulator, outbox publisher, AI worker and the Vite development frontend, with health-based dependencies and separate persistent volumes. PostgreSQL binds to loopback port 5433 and Redis to 6380 by default. Override `API_PORT` if a native backend already uses 5000. Native browser origins are configured in `backend/.env`; Compose derives them from `WEB_PORT`.

An empty volume initializes with the legacy baseline. The API then runs versioned migrations and the idempotent demo seed before startup. This database is separate from native PostgreSQL. `docker compose down` retains the named volumes. The publisher sends committed event notifications through Redis; durable ball history remains in PostgreSQL.

The frontend container is for local development. Public deployment will use built static assets behind HTTPS with `/api` and `/ws` proxying, WSS, explicit origins and independent simulator/worker processes.

## Checks

```sh
npm run lint
npm test
npm --prefix backend run test:contract
# First install the browser: node backend/node_modules/@playwright/test/cli.js install chromium
npm --prefix backend run test:browser
npm run build
# Optional database integration check using backend/.env:
npm --prefix backend run test:schema
# PostgreSQL-backed auth/migration checks in an isolated temporary schema:
npm --prefix backend run test:integration
# Full 50-client / 100-new-ball load test (~200 seconds), with REDIS_TEST_URL in backend/.env:
npm --prefix backend run test:load
# Explicitly measure SQL recovery only when Redis is unavailable (does not close the Redis gate):
npm --prefix backend run test:load -- --sql-only
# Real 100-ball AI coverage with 50 live clients (requires Gemini/Redis in backend/.env):
npm --prefix backend run test:load -- --with-ai
# Optional native stack check (starts temporary API/Vite processes):
npm --prefix backend run test:smoke
```

Regular tests exercise the HTTP layer, real Argon2id/JWT libraries, pure scoring and browser cursor/reconnect logic. They do not require PostgreSQL. The baseline schema check rolls back its fixtures. Integration tests create unique schemas, exercise real transactions, 50 WebSocket clients, concurrent replay, reconnect, notification loss, backpressure and hub restart, then remove their data. Set `REDIS_TEST_URL` to run the additional real Redis test; it uses unique channels and a TCP proxy to interrupt/recover subscriber connections without stopping or flushing Redis. That test is skipped when the variable is absent. CI supplies PostgreSQL and Redis; hosted core checks and a fresh production-image container stack pass. See [hosted CI evidence](docs/phase8-ci.md). The smoke command starts temporary API/Vite processes and verifies proxied replay/ready without starting the simulator.

## Custom fixture simulations

In **Admin dashboard / Fixtures**, prepare squads only when players are missing. A ready fixture offers **Start simulation** when the pitch is free, or **Queue next** while another fixture is live. Next-up requests persist in order, take priority over random rotation and start automatically after the current match, even with rotation off. A paused current match must be resumed before the queue can advance. **Cancel queue** removes the priority request; automatic rotation can still select that upcoming fixture later.

Once play starts, fans see the match and score in Match Centre. Pause/resume preserves committed deliveries and the saved simulation state.

## Administrator access and credentials

Open the production [admin dashboard](https://krikbuzz-live-arena.vercel.app/admin) and sign in with the existing cloud administrator account.

| Login field | Where to find your value |
| --- | --- |
| Email | `email` in your local `.vercel/admin-access.json` |
| Password | Retrieve `password` from your private local `.vercel/admin-access.json`; never commit it. |

The administrator password above is included at the project owner?s explicit request. Anyone with repository access can use it, and it remains in Git history. The local `.vercel/admin-access.json` file is still ignored by Git.

The cloud account belongs to the deployed database. To create a separate administrator for your local database on Windows, run:

```sh
npm --prefix backend run configure:admin
```

Then sign in at `http://localhost:5173/admin` with the credentials you chose. Public signup creates fan accounts only; administrator permissions are enforced on the server. See [security setup](docs/security.md) for details.

## Accounts

Use **Sign in → Create an account** in the navbar. Signup always creates a fan; refresh signs you out because tokens stay in memory. Tokens expire after at most 60 minutes. Authenticated fan/admin identities are available at `GET /api/auth/me`. Public scorecards and WebSocket reads remain anonymous.

All existing match/team/player/innings/delivery writes and simulator start/stop routes require a current administrator role. `POST /api/matches/demo/simulate` queues a delivery request for the independent producer and returns 202; it does not start a missing worker. Legacy mutations cannot change demo scores or innings. See [account setup and authentication](docs/auth.md) for restricted admin creation and API details.

The producer defaults to one delivery every two seconds (`SIMULATOR_INTERVAL_MS`, 1000–3000). A dedicated PostgreSQL advisory lock permits one owner per demo; a transaction commits each delivery, scorecard, sequence, RNG state, outbox event and commentary job together. It resumes stored state after restart, switches teams for the chase, records a winner/tie and begins a new cycle. Global ball and innings sequences never reset. `GET /api/matches/demo` exposes heartbeat, current state and the last cycle result; `GET /api/matches/demo/balls?since=0` returns all recorded balls in sequence order. The independent AI worker completes persisted commentary jobs without blocking scoring. Gemini selects a factual ball-only alternative; fallback remains visibly labelled until it arrives. Ask the match answers from a stored-data snapshot and refuses unsupported questions; see [Phase 6 grounding and verification](docs/phase6-ai.md).

The dashboard subscribes to `/ws?matchId=demo&since=N`, keeps its snapshot/cursor together in memory, ignores duplicates and reconnects with exponential backoff and jitter. It displays connection state and refreshes scorecards across innings without allowing a late response to overwrite a newer delivery. The hub reads history in bounded pages, serializes each client's sender and bounds transport buffering. Slow clients close and resume from their accepted cursor. `GET /api/realtime` exposes replay/recovery counts and Redis readiness.

The old bare `/ws` connection now requires `matchId`; legacy simulator broadcasts cannot enter subscribed demo streams. Only balls recorded in durable history are streamed.

## Project map

- `backend/src/server.mjs`: API routing, WebSocket server, simulator controls and innings transition.
- `backend/src/http.mjs`: HTTP foundation, origin checks, JSON limits and error responses.
- `backend/src/controllers/`: team/player/match/innings/delivery/scorecard handlers.
- `backend/src/services/`: transactional scoring and result validation.
- `backend/src/services/realtime.mjs`: subscribed streams, replay, reconciliation and per-client senders.
- `backend/src/workers/publisher.mjs`: retryable PostgreSQL outbox to Redis notifications.
- `frontend/src/hooks/useDemoMatch.js`: demo snapshot, stream and scorecard updates.
- `backend/src/simulator/`: delivery generation, batting state and bowler rotation.
- `frontend/src/App.jsx`: dashboard, match/result modals and scorecards.
- `infra/postgres/`: empty development database baseline.
- `docs/`: roadmap, decisions, API contract and verification status.

See [implementation status](docs/implementation-status.md), [decisions](docs/decisions.md) and [API contract](docs/api-contract.md).

The current acceptance audit is in [docs/final-audit.md](docs/final-audit.md). Tests read private configuration exclusively from ignored `backend/.env` and print only redacted results. On Windows, `npm --prefix backend run configure:ai` offers masked local key entry after rotation confirmation while preserving database and other settings. Never send keys in chat. Real Redis, admin, replay and offline PWA checks have local evidence; natural commentary and G2 now have real Gemini acceptance. Web Push has local database/service-worker/UI tests; public deployment and actual-device gates remain incomplete. The target is [Vercel with Neon](docs/vercel.md), and the existing public repository is [Reckt-poision/krikbuzz-live](https://github.com/Reckt-poision/krikbuzz-live). Public deployment is live at https://krikbuzz-live-arena.vercel.app; public AI quota and acceptance/device gates remain open.

Phase 3 redacted evidence: [load report](docs/phase3-load-report.json) and [realtime verification](docs/phase3-realtime.md). The local real Upstash run delivered 5000 exact messages to 50 clients, with a maximum sampled connected latency of 158 ms and exact catch-up for ten reconnecting clients. This does not establish a public deployment SLA.

[Phase 5 chat verification](docs/phase5-chat.md) and the older Phase 6/7 reports preserve historical evidence under the previous specification. They do not establish completion of the owner's expanded final roadmap or validate a newly rotated provider key. Cloud account/database linkage and public-runtime verification remain pending. Railway is no longer the target.


[Phase 7 UI acceptance](docs/phase7-ui.md) includes four-width layout checks and a full two-fan flow. Preview the [320px mobile layout](docs/screenshots/phase7-320.png) and [1440px desktop layout](docs/screenshots/phase7-1440.png); screenshots use synthetic test fixtures. Follow the [demo walkthrough](docs/demo-walkthrough.md) for the hackathon. The current public URL is https://krikbuzz-live-arena.vercel.app.

```mermaid
flowchart LR
  Fan[React fan browser] -->|REST + WebSocket| API[Express API / shared replay hub]
  API --> PG[(PostgreSQL: balls, scores, predictions, chat, AI jobs)]
  Simulator[Independent simulator] -->|Atomic ball + outbox + AI job| PG
  Publisher[Independent publisher] -->|Claim outbox| PG
  Publisher --> Redis[(Redis / Upstash notifications)]
  Redis -->|Wake senders| API
  API -->|Ordered SQL replay / recovery| PG
  AI[Independent commentary worker] -->|Claim / complete fenced jobs| PG
  AI --> Gemini[Gemini]
  API -->|Moderation + grounded questions| Gemini
```


[Vercel deployment setup](docs/vercel.md): vercel.json declares a container web service and three independent Daemons. Dockerfile.vercel uses the existing backend/frontend and a private-file bootstrap; the local backend/.env stays ignored and is never bundled. Connect Vercel and Neon, then link the existing Neon project/branch before a production deployment. The backend supports the private direct-URL integration variable without replacing local database settings. The native local database and earlier CI measurements are preserved.


The owner-supplied [final roadmap](docs/final-roadmap.md) now supersedes the old phase numbering. [Current audit](docs/final-audit.md) records the visible-demo diagnosis and remaining submission requirements. Start core local processes with `npm run dev` after stopping older project terminals. Open http://127.0.0.1:5173. AI stays paused until a fresh, unshared key is configured in ignored backend/.env and the owner sets `AI_KEY_ROTATION_CONFIRMED=true`; then `npm run dev -- --with-ai` includes the AI worker. Never paste replacement keys into chat.

The protected dashboard at `/admin` includes operational data, unused team/player creation, scheduled non-demo fixtures, innings/scorecards, chat restrictions and an audit trail. Sign in using a separately provisioned administrator account. Server checks reject fans and anonymous users; no public admin registration or built-in admin password exists. See docs/auth.md and the final audit for verification and remaining limitations.


Administrator setup on Windows: `npm --prefix backend run configure:admin`, then sign in at `/admin`. Generate private VAPID keys once with `npm --prefix backend run configure:push`. See [architecture](docs/architecture.md), [security](docs/security.md), [deployment](docs/deployment.md), [performance](docs/performance-report.md) and the [demo script](docs/demo-walkthrough.md).

Current public URL: **https://krikbuzz-live-arena.vercel.app**. Cloud admin access is documented in [security setup](docs/security.md); its private credentials file is `.vercel/admin-access.json`. Do not paste that file into chat. The previous Gemini project exhausted its quota; the replacement key from a different project passes limited checks. Further AI tests are paused to reserve hackathon capacity. The replacement Vercel project runs under the owner-selected hacthon account; see [restored deployment verification](docs/maintenance/fixture-controls-verification.json) and [the current audit](docs/final-audit.md).
