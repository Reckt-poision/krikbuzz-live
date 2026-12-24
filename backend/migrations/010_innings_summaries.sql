CREATE TABLE innings_summaries (
    innings_id INTEGER PRIMARY KEY REFERENCES innings(id) ON DELETE CASCADE,
    after_seq BIGINT NOT NULL,
    highlights JSONB NOT NULL CHECK(jsonb_typeof(highlights)='array' AND jsonb_array_length(highlights)=3),
    templates JSONB NOT NULL,
    facts JSONB NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE worker_heartbeats (
    instance_id UUID PRIMARY KEY,
    kind TEXT NOT NULL,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    completed_jobs INTEGER NOT NULL DEFAULT 0,
    failed_attempts INTEGER NOT NULL DEFAULT 0,
    last_error_code TEXT
);
CREATE INDEX worker_heartbeats_kind_seen ON worker_heartbeats(kind,last_seen_at DESC);
