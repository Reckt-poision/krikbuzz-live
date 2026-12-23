ALTER TABLE matches ADD COLUMN last_seq BIGINT NOT NULL DEFAULT 0 CHECK(last_seq >= 0);
ALTER TABLE matches ADD COLUMN game_state JSONB;
ALTER TABLE matches ADD COLUMN rng_state BIGINT NOT NULL DEFAULT 20261223;
ALTER TABLE matches ADD COLUMN current_innings INTEGER REFERENCES innings(id) ON DELETE SET NULL;
ALTER TABLE matches ADD COLUMN producer_heartbeat_at TIMESTAMPTZ;
ALTER TABLE matches ADD COLUMN last_ball_at TIMESTAMPTZ;
ALTER TABLE matches ADD COLUMN max_ball_gap_ms INTEGER NOT NULL DEFAULT 0;
ALTER TABLE matches ADD COLUMN tick_requested BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE innings ADD COLUMN cycle_no INTEGER NOT NULL DEFAULT 1;
ALTER TABLE innings ADD COLUMN display_innings INTEGER;
ALTER TABLE innings ADD COLUMN target INTEGER;
ALTER TABLE innings ADD COLUMN ended_at TIMESTAMPTZ;
UPDATE innings SET display_innings=innings_number WHERE innings_number IN (1,2);
CREATE TABLE balls (
    id BIGSERIAL PRIMARY KEY,
    match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    innings_id INTEGER NOT NULL REFERENCES innings(id) ON DELETE CASCADE,
    delivery_id BIGINT NOT NULL UNIQUE REFERENCES deliveries(id),
    seq BIGINT NOT NULL CHECK(seq > 0),
    payload JSONB NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL,
    UNIQUE(match_id,seq)
);
CREATE TABLE demo_cycles (
    match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    cycle_no INTEGER NOT NULL,
    first_innings INTEGER NOT NULL REFERENCES innings(id),
    second_innings INTEGER NOT NULL REFERENCES innings(id),
    winner_team_id INTEGER REFERENCES teams(id),
    result TEXT NOT NULL,
    ended_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    PRIMARY KEY(match_id,cycle_no)
);
CREATE TABLE outbox (
    id BIGSERIAL PRIMARY KEY, event_type TEXT NOT NULL,
    match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    ball_seq BIGINT NOT NULL, payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    published_at TIMESTAMPTZ, attempts INTEGER NOT NULL DEFAULT 0,
    UNIQUE(match_id,event_type,ball_seq)
);
CREATE INDEX outbox_unpublished_idx ON outbox(id) WHERE published_at IS NULL;
CREATE TABLE ai_jobs (
    id BIGSERIAL PRIMARY KEY, job_type TEXT NOT NULL,
    ball_id BIGINT NOT NULL REFERENCES balls(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0,
    available_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(), lease_until TIMESTAMPTZ,
    UNIQUE(job_type,ball_id)
);
CREATE INDEX ai_jobs_pending_idx ON ai_jobs(status,available_at);
