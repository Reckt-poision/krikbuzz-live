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

Track the required public contract separately from legacy endpoints. Phase 2 changes `/api/matches` to the required JSON list and updates its frontend consumer together. Public string IDs include an additive numeric `database_id` for legacy innings/result routes. Existing broadcast-only WebSocket behavior does not prove replay correctness.

Phase 3 replaces broadcast-only sockets with durable match subscriptions. Redis carries wake-up notifications; PostgreSQL remains the ball source. Each connection has a serialized sender, bounded transport buffering and a durable cursor instead of an unbounded payload queue. Replay is paged per connection, and periodic high-water reconciliation recovers silent notification loss. The dashboard focuses on the managed demo; legacy unsequenced simulator balls cannot enter those streams. Real Redis transport verification and public latency measurement remain separate gates from the local injected-notification tests.

## Gates

Do not claim a passed gate without evidence. Docker startup and hosted CI remain unverified when their runtimes are unavailable. Subsequent phases follow the foundation gate. Prediction buckets, incomplete-over policy and cycle behavior will be finalized and tested in their phases.

## Container references

Image tags were checked against the official [Node image](https://hub.docker.com/_/node), [Redis image](https://hub.docker.com/_/redis) and [PostgreSQL image](https://hub.docker.com/_/postgres) documentation. PostgreSQL 18 mounts the parent `/var/lib/postgresql` directory. Compose dependencies use [health-based startup ordering](https://docs.docker.com/compose/how-tos/startup-order/). These documentation checks do not replace running the containers.

## Phase 1 accounts

Use the maintained [`argon2`](https://github.com/ranisalt/node-argon2) and [`jose`](https://github.com/panva/jose) libraries for password storage and JWT issuance/verification. Preserve integer account IDs from the existing schema; JWT subjects are their string representation. Add public user name and fan/admin role columns. Public signup accepts no role field; privileged accounts require a database-operator CLI with secret-injected credentials.

JWTs last at most one hour, have an explicit issuer/audience, and contain no authoritative role. Load the current user and role for every protected REST request. The frontend stores tokens only in memory and clears them on expiry, refresh and sign-out. No refresh-token mechanism is introduced in this phase.

Authentication attempt throttling uses an atomic PostgreSQL fixed window, shared between API processes. Chat's distinct rolling-window Redis limit remains Phase 5. Do not trust arbitrary forwarded IP headers before deployment has configured a known proxy.

The user authorized Phase 1 despite the outstanding Docker/hosted CI environment checks. Continue to report those checks as unverified rather than treating the authorization as a passing result.

Phase 4: buckets `0-5`, `6-10`, `11+`; exact earns 10, either adjacent earns 3, opposite extremes earn 0. Void incomplete final overs and impossible future predictions; settle a full sixth-ball ending. Sum settled prediction rows for cumulative points. Shared competition ranks use user ID for stable display. Non-ball events use their own event IDs and prerequisite ball cursors.
