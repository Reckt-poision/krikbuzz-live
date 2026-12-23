ALTER TABLE matches ADD COLUMN last_event_id BIGINT NOT NULL DEFAULT 0;
CREATE TABLE match_events (
    id BIGSERIAL PRIMARY KEY,
    match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    after_seq BIGINT NOT NULL,
    payload JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX match_events_cursor_idx ON match_events(match_id,id);
CREATE TABLE prediction_overs (
    match_id INTEGER NOT NULL,
    innings INTEGER NOT NULL,
    over_no INTEGER NOT NULL CHECK(over_no>0),
    status TEXT NOT NULL DEFAULT 'open' CHECK(status IN ('open','locked','settled','void')),
    first_delivery_seq BIGINT,
    actual_runs INTEGER NOT NULL DEFAULT 0 CHECK(actual_runs>=0),
    final_bucket TEXT CHECK(final_bucket IN ('0-5','6-10','11+')),
    PRIMARY KEY(match_id,innings,over_no),
    FOREIGN KEY(match_id,innings) REFERENCES innings(match_id,innings_number) ON DELETE CASCADE
);
CREATE TABLE predictions (
    id BIGSERIAL PRIMARY KEY,
    match_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    innings INTEGER NOT NULL,
    over_no INTEGER NOT NULL,
    bucket TEXT NOT NULL CHECK(bucket IN ('0-5','6-10','11+')),
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','scored','void')),
    points INTEGER CHECK(points IN (0,3,10)),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    settled_at TIMESTAMPTZ,
    UNIQUE(match_id,user_id,innings,over_no),
    FOREIGN KEY(match_id,innings,over_no) REFERENCES prediction_overs(match_id,innings,over_no) ON DELETE CASCADE,
    CHECK((status='scored' AND points IS NOT NULL) OR (status<>'scored' AND points IS NULL))
);
CREATE INDEX predictions_leaderboard_idx ON predictions(match_id,user_id);
