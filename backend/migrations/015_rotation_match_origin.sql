ALTER TABLE matches ADD COLUMN auto_generated BOOLEAN NOT NULL DEFAULT FALSE;

-- This venue was reserved by the automatic scheduler before origin was explicit.
UPDATE matches SET auto_generated=TRUE
WHERE venue='Krikbuzz Auto Match Arena' AND simulation_managed;
