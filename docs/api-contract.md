# API contract progress

## Phase 0 implemented

`GET /api/health` is public and returns HTTP 200 with exactly `{"status":"ok"}`. It requires neither authentication nor a database query and reports application liveness only.

HTTP foundation errors use `{"detail":"...","code":"..."}`: unknown browser origin 403, malformed JSON 400, JSON over 32 KiB 413 and unknown route 404. Legacy controllers retain `{success,message}` errors until their contract work.

## Existing legacy API

Team, player, match, match status/result, innings, delivery, scorecard and simulator start/stop/status routes remain. `GET /api/matches` returns `{success,matches}`. `/ws` broadcasts live simulated balls without durable replay or match subscriptions. These capabilities are not proof of M1–M6 compliance.

## Required subsequent contracts

| Phase | Contract | Status |
|---|---|---|
| 1 | `/api/auth/signup`, `/api/auth/login`, `/api/auth/me`, bearer auth and fan/admin roles | Implemented; HTTP and PostgreSQL integration checks pass |
| 1–2 | `/api/matches` JSON list including `demo`, additive match state endpoint | Pending |
| 2 | `/api/matches/:id/balls?since=0`, durable ascending sequences | Pending |
| 3 | `/ws?matchId=demo&since=0`, ordered replay before live | Pending |
| 4 | `/api/matches/:id/predictions`, `/api/matches/:id/leaderboard` | Pending |
| 5 | `/api/matches/:id/chat`, moderation and shared rolling rate limit | Pending |
| 6 | `/api/matches/:id/ask`, asynchronous grounded commentary | Pending |
| 1–2 | `/api/matches/:id/simulate`, admin only | Admin authorization implemented; controlled producer is Phase 2 |

Phase 1 also adds public `GET /api/matches/demo` (match and innings state), and all legacy mutations now require an admin. Signup/login use 422 validation, 409 duplicate email, generic 401 credentials and 429 attempt limits. See `auth.md` for request/session fields and account provisioning. The existing match list wrapper remains until the Phase 2 contract transition.

A public deployment and measured realtime compliance remain later gates.
