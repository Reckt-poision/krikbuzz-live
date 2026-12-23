# Krikbuzz Live

Cricket simulation and live scorecards built with React/Vite, Express, PostgreSQL and native WebSockets.

The roadmap is being delivered in order on the existing stack. Phase 0 establishes the foundation. Authentication, an always-live `demo`, durable replay, predictions, moderated chat and AI are later phases. There is no public deployment or measured 50-client SLA yet.

## Native development

Use Node.js 24 and a reachable PostgreSQL database. Install locked dependencies:

```sh
npm ci --prefix backend
npm ci --prefix frontend
```

Copy `backend/.env.example` to `backend/.env` only if that file does not already exist. Set the database connection and password locally. The backend reads **backend/.env**; the root `.env` is for Compose. Process environment variables take precedence over files.

Reuse the existing development database. For a brand-new native database, execute `infra/postgres/001_legacy_schema.sql` once against an empty database using your PostgreSQL client. It creates empty tables; it does not copy historical test data. Versioned migrations and demo seeding follow in Phase 1.

Run these commands in separate terminals from the repository root:

```sh
npm run dev:backend
npm run dev:frontend
```

Open http://localhost:5173. The API defaults to port 5000. Vite proxies `/api` and `/ws` to that port. For another backend port, set `API_PROXY_TARGET` in `frontend/.env.local`; see `frontend/.env.example`. `VITE_*` values are public browser configuration, so never put secrets in them.

Health: `GET http://localhost:5000/api/health` returns HTTP 200 and exactly `{"status":"ok"}`. This is application liveness, not database readiness.

## Local Docker Compose

Requires Docker Engine/Desktop and Compose. Copy the root `.env.example` to `.env` only if no root `.env` exists, then supply `POSTGRES_PASSWORD`. If the file exists, add Compose values without overwriting existing secrets.

```sh
docker compose config --quiet
docker compose up --build -d
docker compose ps
```

Open http://localhost:5173. Services are PostgreSQL, Redis, API and the Vite development frontend, with health-based dependencies and separate persistent volumes. PostgreSQL binds to loopback port 5433 and Redis to 6380 by default. Override `API_PORT` if a native backend already uses 5000. Native browser origins are configured in `backend/.env`; Compose derives them from `WEB_PORT`.

An empty database volume initializes with the legacy schema, only on first creation. It is separate from your native database. `docker compose down` retains the named volumes. Redis is provisioned but is not yet used by the application.

The frontend container is for local development. Public deployment will use built static assets behind HTTPS with `/api` and `/ws` proxying, WSS, explicit origins and independent simulator/worker processes.

## Checks

```sh
npm run lint
npm test
npm run build
# Optional database integration check using backend/.env:
npm --prefix backend run test:schema
# Optional native stack check (starts temporary API/Vite processes):
npm --prefix backend run test:smoke
```

Regular tests exercise the HTTP layer and stub database boundaries. They do not require a database or modify match data. The opt-in schema check creates an isolated schema and fixtures in a transaction, then rolls everything back. CI runs syntax checks, ESLint, backend tests, frontend build and Compose configuration validation. Remote CI and container execution require verification in the corresponding environment.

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
