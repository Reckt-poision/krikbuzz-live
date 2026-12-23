# Phase 1 — accounts and database setup

## Setup

Configure PostgreSQL in `backend/.env`, then run:

```sh
npm --prefix backend run auth:init-local
npm --prefix backend run db:setup
```

The local secret initializer preserves an existing usable signing secret and otherwise generates a random value in the ignored file without printing it. Deployed instances must share a securely supplied `JWT_SECRET`; missing/short secrets prevent startup. `JWT_ISSUER` defaults to `krikbuzz-live`; `JWT_TTL_MINUTES` is 1–60, default 60. Rotating the secret invalidates existing tokens.

`db:migrate` applies ordered, checksummed SQL in one transaction under an advisory lock. The initial migration adopts the legacy schema if tables already exist. The second adds user names/roles, case-insensitive email uniqueness, public match identifiers, max overs and authentication throttling counters. Existing account roles default to fan. Conflicting legacy emails cause migration failure and rollback rather than silently deleting accounts.

`db:seed` uses a transaction/advisory lock and leaves existing demo state untouched. Following the user's naming change, it creates Delhi Capitals and Rajasthan Royals with 22 simulated players, the scheduled public `demo` match and its first innings. Migration 003 updates the previously seeded demo to those team identities and excludes the invalid historical CSK/MI fixture from the dashboard. Numeric match and innings IDs are preserved. Its five-over setting becomes active when the Phase 2 producer is implemented; the old simulator refuses to run `demo` with incorrect format handling.

## Public account API

| Endpoint | Body | Success |
|---|---|---|
| `POST /api/auth/signup` | `{email,password,name}` | 201, `{token,token_type,expires_in,user}` |
| `POST /api/auth/login` | `{email,password}` | 200, same session shape |
| `GET /api/auth/me` | Bearer token | 200, `{user}` |

Public user fields are exactly `id`, `email`, `name`, `role`; hashes and passwords are never returned. Names are trimmed, 2–80 characters; emails are trimmed/lowercased, syntactically validated and at most 254 characters. New passwords are 12–128 characters without trimming. Extra request fields, including `role`, are rejected with 422. Duplicate email is 409. Unknown email and incorrect password share a generic 401 response.

Argon2id uses a maintained library with 64 MiB memory, three passes, one lane and a library-generated salt. JWTs use the established `jose` library, an explicit algorithm, issuer, audience, subject, issued-at and expiry checks. Every protected request reloads the user and current role from PostgreSQL, so role changes/deletion take effect without waiting for token expiry.

Send `Authorization: Bearer <token>`. Invalid/missing/expired tokens produce 401 with `WWW-Authenticate: Bearer`; fan access to admin writes returns 403. Auth responses use `Cache-Control: no-store`. The UI keeps tokens only in memory, clears them on expiry/sign-out/401, and signs out on full refresh.

## Administrator creation

There is no public admin signup or default admin account. A machine/operator with database access can run:

```sh
npm --prefix backend run auth:create-admin
```

Supply `ADMIN_EMAIL`, `ADMIN_NAME` and `ADMIN_PASSWORD` through a secret-injected process environment. The script refuses credential command-line arguments, enforces signup validation, hashes the password and never prints credentials. It refuses an existing email and does not overwrite its password or role.

For a native PowerShell terminal, prompt rather than entering a literal password into command history:

```powershell
$env:ADMIN_EMAIL = Read-Host 'Admin email'
$env:ADMIN_NAME = Read-Host 'Admin name'
$adminPassword = Read-Host 'Admin password' -AsSecureString
try {
    $env:ADMIN_PASSWORD = [System.Net.NetworkCredential]::new('', $adminPassword).Password
    npm --prefix backend run auth:create-admin
} finally {
    Remove-Item Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
    $adminPassword.Dispose()
}
```

## Authorization and throttling

All legacy API mutations, including simulator start/stop, require admin access. `POST /api/matches/:id/simulate` supports `demo` and its numeric ID and verifies admin permissions. It returns 202 and sets a pending tick flag; only the independent producer may record the delivery. The request does not launch a stopped producer. Public `GET /api/matches/demo` includes producer health and current match state. Legacy scoring, innings creation and status writes reject the managed demo.

Signup/login share an atomic PostgreSQL-backed fixed window: 20 attempts per client IP per 10 minutes, including malformed/failed requests. The next attempt returns 429 and `Retry-After`; counters expire logically when the next window begins. Hashing work is additionally bounded to four concurrent operations per process; overload returns 503 rather than exhausting memory. The app does not trust arbitrary forwarded IP headers; trusted reverse-proxy configuration belongs to deployment. Rate-limit table housekeeping is an operational follow-up.

## Verification

`npm test` covers validation, password hashing, token verification, duplicate signup, generic errors, account projection, role injection, role changes/deletion and throttling. `test:integration` uses real PostgreSQL in a unique temporary schema to verify migration/seed idempotence, concurrent email uniqueness, permission checks and an exact 20-of-24 concurrent attempt limit with expiry. No administrator account or test fan is left in the project database by these checks.

Full browser authentication E2E, container execution and hosted CI remain separately tracked; unit and native smoke checks are not substitutes for them.
