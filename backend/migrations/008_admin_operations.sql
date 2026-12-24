CREATE TABLE admin_actions (
    id BIGSERIAL PRIMARY KEY,
    actor_id INTEGER NOT NULL REFERENCES users(id),
    action TEXT NOT NULL,
    target_id INTEGER,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE chat_restrictions (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    actor_id INTEGER NOT NULL REFERENCES users(id),
    reason VARCHAR(200) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
