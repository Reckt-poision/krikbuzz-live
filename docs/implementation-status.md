# Roadmap execution

Source: the user-supplied Engineering Implementation Roadmap, copied to `implementation-roadmap.md`. Work follows its order on the existing Express/React stack selected by the user.

## Phase 0 — foundation

- [x] Preserve the working application and implement the exact health response.
- [x] Configure same-origin API/WS, environment overrides and allowed browser origins.
- [x] Add request limits, structured request logging and stable foundation errors.
- [x] Remove four unused-state/variable frontend lint errors.
- [x] Add backend syntax checking, HTTP tests, CI and run documentation.
- [x] Prepare Compose, Dockerfiles, environment templates and an empty database baseline.
- [x] Create isolated project Git repository; save the foundation checkpoint.
- [x] Record local test, lint, build and baseline integration results in `test-report.md`.
- [ ] Verify `docker compose config` and a fresh `docker compose up --build`.
- [ ] Observe successful remote CI after a remote is configured.

Docker was not found in this environment. Prepared configuration is not a measured container startup. Native PostgreSQL match records are preserved.

## Following phases

1. Migrations, original demo seed, authentication and roles.
2. Pure scoring, durable sequences and independent always-live simulator.
3. Outbox/Redis fan-out, ordered replay and 50-client verification.
4. Prediction locking, exactly-once settlement and live leaderboard.
5. Chat, atomic rate limiting and real AI moderation.
6. Nonblocking commentary and grounded match Q&A.
7. Responsive accessible interface and authenticated fan flows.
8. Reliability, public deployment and measured evaluation.

G1/G2 and bonuses remain gated on mandatory requirements. No public deployment, load SLA or real-provider AI validation is claimed.

## Phase 1 — migrations, authentication and roles

The user explicitly requested this next phase while Docker/hosted CI verification remained pending; that environment limitation is still recorded above.

- [x] Ordered, checksummed, transactional migrations; adopt the existing schema.
- [x] Apply migrations locally and verify six historical matches and ten historical innings are unchanged.
- [x] Seed one public `demo` with two original squads (22 players), first innings and five-over configuration.
- [x] Verify setup is repeatable without duplicating or overwriting the demo.
- [x] Signup/login with normalized email, input validation, salted Argon2id and short-lived verified JWTs.
- [x] Public fan-only signup; current DB role checks and restricted administrator CLI.
- [x] Protect legacy mutations and simulator controls; add the required admin simulation placeholder.
- [x] Shared PostgreSQL authentication throttling, bounded hashing concurrency and generic credential errors.
- [x] Frontend signup/sign-in/sign-out; in-memory tokens and automatic session expiry.
- [x] Local regular tests, real PostgreSQL integration, native smoke, lint and build pass.
- [ ] Run full browser auth E2E, Docker startup and hosted CI in their target environments.

The `demo` is scheduled until Phase 2 supplies the independent producer. The Phase 1 simulation endpoint explicitly reports `simulation.available: false`. No default admin/password or test account was left in the project database. Next: Phase 2 scoring, durable delivery sequences and the always-live demo producer.
