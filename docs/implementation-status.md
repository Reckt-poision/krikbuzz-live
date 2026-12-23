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
