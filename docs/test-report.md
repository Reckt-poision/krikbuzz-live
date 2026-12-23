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

## Phase 1 verification — 23 December 2026

| Check | Observed result |
|---|---|
| Regular suite (`npm test`) | 25/25 passed, including real Argon2id/JWT behavior, account HTTP contracts and the earlier result/foundation tests |
| PostgreSQL integration | Passed in an isolated temporary schema: migrations and seeding twice, 22-player original squads, concurrent duplicate signup, login, current-role checks, restricted admin CLI, shared 20-of-24 attempt limit and window expiry |
| Native migration/seed application | Two migrations applied; created `demo` as database match 8; six existing matches and ten existing innings compared before/after and preserved |
| Repeated native setup | No pending migration; same demo reused without duplicate seed records |
| Lint/build | Backend syntax, frontend ESLint and Vite production build passed |
| Native smoke | Public health/demo/matches, frontend serving, WebSocket proxy and denied anonymous simulator writes passed; no simulator was started |
| Existing backend on port 5000 | Health 200 with exact status; anonymous `/api/auth/me` 401; `/api/matches/demo` 200 with ID `demo` |
| Production dependency audit | `npm --prefix backend audit --omit=dev` reported zero vulnerabilities at check time |

No administrator or test fan was created in the public application schema. Restricted CLI creation was exercised only in the disposable integration schema. The local signing secret was generated in ignored `backend/.env` without printing its value. No historical match or innings was overwritten.

Initial checks found and corrected a 400-versus-422 response for valid JSON `null` on auth routes, a test-pool connection configuration issue and explicit type inference needed in the seed SQL. The final listed checks passed after those corrections.

Known limits: Docker execution, hosted CI and full browser auth E2E are unverified. The pre-existing development-only nodemon dependency tree still reports two moderate audit findings; the production dependency audit is clean. Public match list contract migration, the independent demo producer, durable replay and multi-client performance remain subsequent phases. The admin simulation route currently returns an explicit unavailable-producer placeholder.
