CREATE INDEX balls_innings_complete_idx ON balls(innings_id) WHERE payload->>'inningsComplete'='true';
