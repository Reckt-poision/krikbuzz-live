CREATE TABLE match_rotation (
    id INTEGER PRIMARY KEY CHECK(id=1),
    enabled BOOLEAN NOT NULL DEFAULT FALSE,
    max_overs INTEGER NOT NULL DEFAULT 5 CHECK(max_overs BETWEEN 1 AND 20),
    current_match_id INTEGER REFERENCES matches(id),
    started_matches INTEGER NOT NULL DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
INSERT INTO match_rotation(id) VALUES (1);
