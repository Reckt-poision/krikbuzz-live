# Vercel deployment preparation

Vercel is the user-selected host as of 24 December 2026, replacing Railway. The user chose an existing hosted PostgreSQL database and selected Neon as its provider. The current public deployment is https://krikbuzz-live-arena.vercel.app under the owner-selected hacthon account. It reuses the existing dedicated Neon database; the former deployment was https://krikbuzz-live-plum.vercel.app. The native PostgreSQL connection is still local and has not been replaced. See deployment.md and final-audit.md for current evidence and remaining gates.

## Runtime layout

vercel.json defines a single `web` Container service and three Daemons. Express serves the built React bundle, `/api` and `/ws` from one origin. The simulator, publisher and AI workers run as separate continuous processes using the same image and shared PostgreSQL/Upstash. Region `iad1` is the initial worker setting; confirm/co-locate the hosted database and service region before deployment.

Vercel currently supports [Container Functions](https://vercel.com/docs/functions/runtimes/container), [WebSockets with Fluid compute](https://vercel.com/docs/functions/websockets) and [continuous Daemons](https://vercel.com/docs/daemons). Functions can scale down and connections have duration limits; the client reconnects using its accepted ball cursor. Workers belong in Daemons rather than a request handler. Daemons currently start in production, not Preview/Development. A preview deployment without running workers does not establish a live demo.

Workers have one instance each, request 1 GiB memory and allow 60 seconds for graceful termination. Confirm the account's [Daemon quotas](https://vercel.com/docs/daemons/limits) before production; idle memory also counts toward quota. No paid-plan upgrade is authorized by this file. Configuration fields follow the [Daemon reference](https://vercel.com/docs/daemons/config-reference) and [Services routing](https://vercel.com/docs/services).

Dockerfile.vercel uses a small role launcher. Every role can serialize migrations and seed idempotently, independent of viewers; the native workers retain their transaction/ownership rules. SIGTERM is forwarded to the worker. The existing root Dockerfile and native development commands remain available. The Vercel image gets a separate CI smoke test through compose.vercel-ci.yaml.

## Account and database prerequisites

1. Connect the intended Vercel account, then link the `krikbuzz-live-arena` project in the `hacthon1` scope to this repository at its root. The earlier Railway plan is superseded. Direct CLI deployment is available; automatic GitHub linking requires a GitHub login connection on this Vercel account.
2. Connect the existing Neon project/branch through the [Neon integration](https://neon.com/docs/guides/vercel-managed-integration), selecting the production environment and unprefixed variable names. The backend accepts `DATABASE_URL_UNPOOLED` (or legacy `POSTGRES_URL_NON_POOLING`) and requires verified TLS. A pooled-only URL is rejected because transaction-mode poolers cannot preserve the simulator's session advisory lock. Explicit `DB_HOST`/`DB_PORT`/`DB_NAME`/`DB_USER`/`DB_PASSWORD` settings remain supported and take precedence; `DB_SSL=true` enables certificate verification for that mode. Do not copy localhost settings into Vercel or overwrite the native ignored backend/.env database connection.
3. Set `PORT=5000` in Vercel so routing matches the container, `SIMULATOR_INTERVAL_MS=2000`, a new strong production `JWT_SECRET`, the existing issuer/session settings, and `ALLOWED_ORIGINS` with the exact production HTTPS origin. Verify the platform-provided client-IP/proxy configuration before accepting auth/rate-limit results. No wildcard origin or TLS-verification bypass is part of this setup.

## Private AI/Redis configuration

The original `LLM_API_KEY`, `LLM_MODEL` and `REDIS_TEST_URL` are read exclusively from ignored backend/.env. They are never frontend variables or build constants. To keep the provider file-based on Vercel, `KRIKBUZZ_PRIVATE_CONFIG_B64` is a sensitive production secret containing only a serialized copy of those allowed fields. Base64 is encoding; protection comes from the platform's sensitive-secret storage and transport. At runtime the launcher validates the payload, writes `/app/.env` with mode 0600 and removes the transport variable from its child environment. `/app` is the image's backend root. Providers continue to load that private file through the existing loader. The image includes only an empty placeholder; `.dockerignore` and `.vercelignore` exclude actual environment files.

After signing into Vercel CLI and linking the correct project, run:

```sh
node backend/scripts/vercel-sync-private.mjs
```

The helper checks the linked project name, reads only ignored backend/.env, and uploads the private payload plus `REDIS_URL` using CLI stdin and `--sensitive`. It captures CLI output and reports only redacted status. No value is put in command arguments. It refuses an unlinked/unrecognized project (the original and replacement project names are allowlisted) and requires a TLS Redis URL. It does not upload/change database or JWT credentials. Account/plan checks and the actual hosted database connection are still required before launch.

Absent or invalid provider configuration never becomes fake AI success. Ball commits and persisted jobs remain independent; fallback is visibly marked, and provider failures remain retryable. Validate actual provider coverage/quota after deployment.

## Acceptance still required

Historical preparation result (superseded by the live evidence in final-audit.md): 43 regular tests plus lint; configuration instance validation passed against the published Vercel schema. Hosted run 51586048264 passed core checks and both original/Vercel container smoke jobs on c6ea2ea; see [redacted evidence](phase8-vercel-ci-report.json). The later Neon direct-URL adapter has 43 passing local tests plus native PostgreSQL migration/auth integration; its final hosted run is pending. Neither run establishes a live Vercel/Neon deployment. Re-run auth/fan flows, public HTTPS/WSS, forced-duration reconnect replay, producer independence, hosted PostgreSQL TLS, real Gemini/Upstash, combined job backlog and the 50-client/100-ball public load gate on the actual Vercel deployment. No public SLA or deployment success is claimed from configuration alone.


The Neon connection adapter preserves non-TLS driver query options, enables pg channel binding and enforces `sslmode=verify-full`; malformed or pooled direct settings fail with a redacted configuration error. Tests verify native connection precedence, verified TLS, preserved channel-binding options, pooled rejection and no credential-bearing parse error. These are functional configuration tests, not a live Neon connection test. Neon and Vercel account connections/project linkage remain required before accessing or migrating the chosen hosted database.


Private runtime configuration now also permits VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and VAPID_SUBJECT. Generate once in ignored backend/.env using `npm --prefix backend run configure:push`; the guarded sync helper includes configured values. Notification delivery shares the publisher Daemon and never blocks its outbox loop. See [current deployment gates](deployment.md) and [security details](security.md).
