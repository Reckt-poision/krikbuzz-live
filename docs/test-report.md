# Phase 0 verification — 23 December 2026

Environment: Windows, Node.js 24.12.0, existing native PostgreSQL connection. Stack retained as Express/React per the user's choice.

| Check | Observed result |
|---|---|
| `npm test` | 17/17 passed: result validation plus real HTTP health/CORS/preflight/error/logging checks |
| `npm run lint` | Backend JavaScript syntax and frontend ESLint passed |
| `npm run build` | Vite production build passed |
| `npm --prefix backend run test:schema` | Fresh schema and fixture operations passed in an isolated transaction, rolled back afterward |
| `npm --prefix backend run test:smoke` | Temporary API/Vite stack passed direct and proxied health, real DB-backed match listing, frontend HTML and proxied WebSocket handshake |
| Project Git root | Initialized at `C:/Users/arman/krikbuzz-live`, separate from the user's home repository |
| Ignore rules | Root/backend `.env`, dependency directories and frontend build output are ignored |
| Docker startup | Not run: Docker CLI/engine unavailable in this environment |
| Remote CI | Definition added; no configured project remote or observed hosted run |

The first HTTP run exposed incorrect request-path logging after Express router mounting. Capturing the path before routing fixed it; the final suite passed. An already-running Vite process prevented another dev instance under its project lock. The smoke command uses a separate port and Vite's explicit multi-instance option without stopping the user's server; the final smoke passed.

Smoke checks do not start the simulator or submit mutation requests. Historical match rows remain unchanged. The schema check creates temporary tables and fixtures in one transaction and rolls them back.

Container and hosted-CI gates remain open. These checks do not establish an always-live demo, authentication compliance, replay correctness, real-provider AI coverage, browser accessibility or a public 50-client latency SLA. Those require later phases and their measurements.
