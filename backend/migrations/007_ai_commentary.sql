ALTER TABLE ai_jobs ADD COLUMN lease_token UUID;
CREATE TABLE commentary (
    ball_id BIGINT PRIMARY KEY REFERENCES balls(id) ON DELETE CASCADE,
    text TEXT NOT NULL CHECK(char_length(text) BETWEEN 1 AND 500),
    source TEXT NOT NULL CHECK(source='ai'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
