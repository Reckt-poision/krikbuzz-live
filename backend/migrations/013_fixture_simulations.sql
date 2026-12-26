ALTER TABLE matches ADD COLUMN simulation_managed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE matches ADD COLUMN simulation_enabled BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX matches_active_simulations ON matches(id) WHERE simulation_managed AND simulation_enabled AND status='live';
