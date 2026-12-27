# Database quota outage and recovery

## 27 December local-data recovery

Production now connects to a new free Neon project in the owner's personal workspace. The browser login resolved to the existing account; a second account was unnecessary because quotas apply per project. The original Vercel-managed Neon database remains untouched and blocked by its transfer quota.

A private, Git-ignored backup of native PostgreSQL was created before restoring only its public application schema. All 27 application-table counts matched after import, including 7 matches, 12 teams, 66 players, 2 fan accounts and 16 migrations. Test schemas were excluded. Cloud-only records were not recovered from the blocked source and are not claimed as imported. A new app admin was created with credentials in `.vercel/admin-access.json`. Local accounts were preserved; application signing identity and Redis namespace changed to prevent old cloud sessions or notifications from being reused against different local record IDs.

The deployed API readiness, match listing, demo state, admin login and overview return 200; unauthenticated admin access returns 401. Five replay/live WebSocket balls arrived consecutively. Fresh 375px and 1440px browser checks passed without horizontal overflow, runtime errors or an outage banner. Simulator and publisher resumed; background AI remains paused and recovery made no Gemini requests.

The match listing now reads only the current demo cycle. An actual local SQL comparison returned identical public match output while reducing innings rows from 802 to 6 (201,573 to 1,391 JSON bytes). This addresses one repeated transfer source, not a guarantee of January uptime. See [redacted recovery verification](maintenance/neon-local-recovery.json). The sections below document the original outage and earlier attempts.

The public site returned `500 FUNCTION_INVOCATION_FAILED`. A direct connection to the existing Neon database returned PostgreSQL code `53000`. Authenticated management inspection subsequently confirmed monthly network-transfer exhaustion: 5,509,639,405 bytes used against the published 5 GB free allowance. The period ends on 1 January 2027 at 00:00 UTC (05:30 IST). Compute usage was about 12.98 CU-hours; this is not diagnosed as compute-time exhaustion. No project, database or historical record was deleted or replaced.

## Application fix

The Vercel API role now starts HTTP before database initialization. It serves the public shell and the exact liveness endpoint `GET /api/health` independently of database availability. `GET /api/readiness` reports actual readiness; database-backed routes return a safe HTTP 503 with `DATABASE_UNAVAILABLE` and `Retry-After` while initialization or recovery is pending.

Bootstrap remains serialized and idempotent. A restored database can be initialized through the same running process, without changing records or restarting the API. Readiness checks coalesce concurrent attempts, use a bounded connection timeout and back off five minutes on a resource-quota error. Ready instances perform bounded request-triggered probes rather than a permanent idle polling loop.

WebSockets reject new subscriptions while the database is unavailable, and the hub does not repeatedly reconcile SQL during that state. Previously saved public scores are labelled as saved rather than live. Fresh visitors receive an outage notice; no score data is invented to fill the empty state.

## Resource preservation

The production simulator and publisher were scaled to zero to avoid repeated failures and further worker usage. The AI daemon was already paused for the hackathon quota budget. These runtime overrides do not delete pending jobs, queued fixtures, subscriptions or match data. No Gemini calls were made for this repair.

## Capacity recovery still required

The owning Neon account is now connected through a private CLI profile. The supported endpoint-start request was rejected with `quota exceeded`. A 300-second idle-suspension configuration was also rejected as not permitted on this managed account. No plan or billing setting changed. See [authenticated recovery evidence](maintenance/neon-quota-recovery.json). Restoring capacity requires a provider allowance reset or additional provider-granted capacity. A paid upgrade is not authorized. A new Vercel project name or Gemini key does not resolve the existing database's quota.

After the database is available:

1. Check `/api/readiness` until it returns HTTP 200 with `{"status":"ready"}`. A quota backoff may take up to five minutes between attempts.
2. Verify the existing users, match records and all sixteen migration checksums. Do not seed a replacement empty database and claim historical records were recovered.
3. Resume the simulator and publisher with authenticated owner CLI commands:

```sh
npx vercel daemons scale simulator iad1=1 --project krikbuzz-live-arena --scope hacthon1
npx vercel daemons scale publisher iad1=1 --project krikbuzz-live-arena --scope hacthon1
```

4. Verify advancing saved sequences, scorecards, login and ordered WebSocket replay. Keep automatic AI paused unless the owner enables it for presentation use.

This repair restores graceful page availability; it does **not** turn a database quota failure into a claim of working live scores. Free-tier sustainability through 31 January remains a separate unresolved requirement.
