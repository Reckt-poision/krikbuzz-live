CREATE TABLE push_subscriptions (
    id UUID PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    match_id INTEGER NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
    endpoint_hash TEXT NOT NULL UNIQUE,
    subscription JSONB NOT NULL,
    after_seq BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX push_subscriptions_match ON push_subscriptions(match_id);
CREATE TABLE push_deliveries (
    subscription_id UUID NOT NULL REFERENCES push_subscriptions(id) ON DELETE CASCADE,
    ball_id BIGINT NOT NULL REFERENCES balls(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','expired')),
    attempts INTEGER NOT NULL DEFAULT 0,
    available_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
    lease_until TIMESTAMPTZ,
    claim_token UUID,
    PRIMARY KEY(subscription_id,ball_id)
);
CREATE INDEX push_pending ON push_deliveries(status,available_at);
CREATE TABLE push_cursors (
    match_id INTEGER PRIMARY KEY REFERENCES matches(id) ON DELETE CASCADE,
    seq BIGINT NOT NULL DEFAULT 0
);
