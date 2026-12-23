# Engineering decisions

## Existing stack

On 23 December 2026 the user selected **keep Express/React and implement the roadmap's requirements**. Retain Node/Express, React/JavaScript, PostgreSQL and native WebSockets, with the roadmap's public contract and correctness gates. Use Node's built-in test runner. No FastAPI rewrite is planned.

## Repository boundary

Git initially resolved to the user's home directory. Create a project-local repository and ignore secrets, dependencies and generated builds. Do not change the parent repository. A local checkpoint does not imply a remote push or deployment.

## Foundation

Backend loads `backend/.env`; process variables take precedence. Root `.env` is Compose-only. Frontend defaults to same-origin `/api` and `/ws`, with a server-side Vite proxy for development. HTTPS automatically selects WSS. Production TLS termination and deployment verification remain later work.

Health reports liveness only. Browser origins are explicit; originless API/WS tools remain supported. Origin checks do not replace Phase 1 authentication. Structured request logs contain method, path without query, status and duration rather than request bodies or credentials.

## Data and contracts

Preserve native PostgreSQL records. Compose uses a separate database and fresh legacy baseline. Versioned migrations, a public `demo` identifier and original squads are Phase 1 work. Preserve historical numeric match IDs while adding a public identifier.

Track the required public contract separately from legacy endpoints. The legacy `/api/matches` wrapper must be reconciled with the roadmap's JSON list and the frontend updated atomically. Existing broadcast-only WebSocket behavior does not prove replay correctness.

## Gates

Do not claim a passed gate without evidence. Docker startup and hosted CI remain unverified when their runtimes are unavailable. Subsequent phases follow the foundation gate. Prediction buckets, incomplete-over policy and cycle behavior will be finalized and tested in their phases.

## Container references

Image tags were checked against the official [Node image](https://hub.docker.com/_/node), [Redis image](https://hub.docker.com/_/redis) and [PostgreSQL image](https://hub.docker.com/_/postgres) documentation. PostgreSQL 18 mounts the parent `/var/lib/postgresql` directory. Compose dependencies use [health-based startup ordering](https://docs.docker.com/compose/how-tos/startup-order/). These documentation checks do not replace running the containers.
