ALTER TABLE users ADD COLUMN IF NOT EXISTS name VARCHAR(100);
UPDATE users SET name = username WHERE name IS NULL;
ALTER TABLE users ALTER COLUMN name SET NOT NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(10) NOT NULL DEFAULT 'fan'
    CHECK (role IN ('fan', 'admin'));
CREATE UNIQUE INDEX IF NOT EXISTS users_normalized_email_key ON users (LOWER(email));

ALTER TABLE matches ADD COLUMN IF NOT EXISTS public_id TEXT UNIQUE;
ALTER TABLE matches ADD COLUMN IF NOT EXISTS max_overs INTEGER CHECK (max_overs BETWEEN 1 AND 50);

CREATE TABLE IF NOT EXISTS auth_rate_limits (
    key TEXT PRIMARY KEY,
    window_start TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    attempts INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS auth_rate_limits_window_idx ON auth_rate_limits(window_start);
