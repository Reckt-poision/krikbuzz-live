ALTER TABLE matches ADD COLUMN simulation_queued_at TIMESTAMPTZ;
CREATE INDEX matches_simulation_queue_idx ON matches(simulation_queued_at,id)
    WHERE simulation_queued_at IS NOT NULL AND status='scheduled';
