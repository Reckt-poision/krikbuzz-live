# Krikbuzz Live

Cricket simulation and live scorecards built with React/Vite, Express, PostgreSQL and native WebSockets.

The roadmap is being delivered in order on the existing stack. Phase 0 establishes the foundation; Phase 1 adds migrations, a seeded `demo`, signup/login and fan/admin permissions. The always-live producer, durable replay, predictions, moderated chat and AI remain later phases. There is no public deployment or measured 50-client SLA yet.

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

Both database setup commands are repeatable. They preserve historical matches. Migrations are transactional, serialized with a PostgreSQL advisory lock and recorded with checksums; applied migration files must not be edited. The `demo` match starts scheduled, with two original 11-player squads and a five-over setting. Its independent producer is Phase 2 work.

Run these commands in separate terminals from the repository root:

```sh
npm run dev:backend
npm run dev:frontend
```

Open http://localhost:5173. The API defaults to port 5000. Vite proxies `/api` and `/ws` to that port. For another backend port, set `API_PROXY_TARGET` in `frontend/.env.local`; see `frontend/.env.example`. `VITE_*` values are public browser configuration, so never put secrets in them.

Health: `GET http://localhost:5000/api/health` returns HTTP 200 and exactly `{"status":"ok"}`. This is application liveness, not database readiness.

## Local Docker Compose

Requires Docker Engine/Desktop and Compose. Copy the root `.env.example` to `.env` only if no root `.env` exists, then supply `POSTGRES_PASSWORD` and a randomly generated `JWT_SECRET` of at least 32 bytes. If the file exists, add values without overwriting existing secrets. There is no built-in signing secret or administrator password.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Open http://localhost:5173. Services are PostgreSQL, Redis, API and the Vite development frontend, with health-based dependencies and separate persistent volumes. PostgreSQL binds to loopback port 5433 and Redis to 6380 by default. Override `API_PORT` if a native backend already uses 5000. Native browser origins are configured in `backend/.env`; Compose derives them from `WEB_PORT`.

An empty volume initializes with the legacy baseline. The API then runs versioned migrations and the idempotent demo seed before startup. This database is separate from native PostgreSQL. `docker compose down` retains the named volumes. Redis is provisioned but is not yet used by the application.

The frontend container is for local development. Public deployment will use built static assets behind HTTPS with `/api` and `/ws` proxying, WSS, explicit origins and independent simulator/worker processes.

## Checks

```sh
npm run lint
npm test
npm run build
# Optional database integration check using backend/.env:
npm --prefix backend run test:schema
# PostgreSQL-backed auth/migration checks in an isolated temporary schema:
npm --prefix backend run test:integration
# Optional native stack check (starts temporary API/Vite processes):
npm --prefix backend run test:smoke
```

Regular tests exercise the HTTP layer, real Argon2id/JWT libraries and stubbed database boundaries. They do not require PostgreSQL. The baseline schema check rolls back its fixtures. Integration tests create a unique schema, exercise real transactions/concurrent requests, then remove it. The smoke command starts temporary API/Vite processes, reads the project database and verifies denied anonymous writes without starting the simulator. CI includes PostgreSQL integration and native smoke checks. Hosted CI and container execution remain separately verifiable.

## Accounts

Use **Sign in → Create an account** in the navbar. Signup always creates a fan; refresh signs you out because tokens stay in memory. Tokens expire after at most 60 minutes. Authenticated fan/admin identities are available at `GET /api/auth/me`. Public scorecards and WebSocket reads remain anonymous.

All existing match/team/player/innings/delivery writes and simulator start/stop routes now require a current administrator role. Required `POST /api/matches/demo/simulate` verifies admin access but explicitly reports the Phase 2 producer as unavailable; it does not pretend to start it. See [account setup and authentication](docs/auth.md) for restricted admin creation and API details.

## Project map

- `backend/src/server.mjs`: API routing, WebSocket server, simulator controls and innings transition.
- `backend/src/http.mjs`: HTTP foundation, origin checks, JSON limits and error responses.
- `backend/src/controllers/`: team/player/match/innings/delivery/scorecard handlers.
- `backend/src/services/`: transactional scoring and result validation.
- `backend/src/simulator/`: delivery generation, batting state and bowler rotation.
- `frontend/src/App.jsx`: dashboard, match/result modals and scorecards.
- `infra/postgres/`: empty development database baseline.
- `docs/`: roadmap, decisions, API contract and verification status.

See [implementation status](docs/implementation-status.md), [decisions](docs/decisions.md) and [API contract](docs/api-contract.md).
