-- Keep the invalid historical fixture for reference, outside the public dashboard.
UPDATE matches m SET is_test = TRUE
FROM teams a, teams b
WHERE a.id=m.team1_id AND b.id=m.team2_id AND m.status='completed'
  AND a.name='Chennai Super Kings' AND b.name='Mumbai Indians'
  AND EXISTS (
      SELECT 1 FROM innings i WHERE i.match_id=m.id
      AND (i.wickets > 10 OR i.legal_balls > CASE UPPER(m.match_type)
          WHEN 'T10' THEN 60 WHEN 'T20' THEN 120 WHEN 'ODI' THEN 300 END)
  );

-- Reuse the existing DC/RR records rather than creating duplicate team identities.
DO $$
DECLARE
    demo matches%ROWTYPE;
    delhi INTEGER;
    rajasthan INTEGER;
BEGIN
    SELECT m.* INTO demo FROM matches m
    JOIN teams a ON a.id=m.team1_id JOIN teams b ON b.id=m.team2_id
    WHERE m.public_id='demo' AND a.short_name='KBH' AND b.short_name='KBS'
    FOR UPDATE OF m;
    IF NOT FOUND THEN RETURN; END IF;

    IF EXISTS (SELECT 1 FROM matches m WHERE m.id<>demo.id AND
        (m.team1_id IN (demo.team1_id,demo.team2_id) OR m.team2_id IN (demo.team1_id,demo.team2_id))) THEN
        RAISE EXCEPTION 'Original demo squads are shared by another match; reconcile teams before retrying';
    END IF;

    INSERT INTO teams(name,short_name) VALUES ('Delhi Capitals','DC'),('Rajasthan Royals','RR')
        ON CONFLICT (short_name) DO NOTHING;
    SELECT id INTO delhi FROM teams WHERE short_name='DC' AND name='Delhi Capitals';
    SELECT id INTO rajasthan FROM teams WHERE short_name='RR' AND name='Rajasthan Royals';
    IF delhi IS NULL OR rajasthan IS NULL THEN
        RAISE EXCEPTION 'DC/RR team codes belong to different team names';
    END IF;

    UPDATE players SET team_id=CASE team_id WHEN demo.team1_id THEN delhi ELSE rajasthan END
        WHERE team_id IN (demo.team1_id,demo.team2_id);
    UPDATE innings SET
        batting_team_id=CASE batting_team_id WHEN demo.team1_id THEN delhi WHEN demo.team2_id THEN rajasthan ELSE batting_team_id END,
        bowling_team_id=CASE bowling_team_id WHEN demo.team1_id THEN delhi WHEN demo.team2_id THEN rajasthan ELSE bowling_team_id END
        WHERE match_id=demo.id;
    UPDATE matches SET team1_id=delhi,team2_id=rajasthan,
        winner_team_id=CASE winner_team_id WHEN demo.team1_id THEN delhi WHEN demo.team2_id THEN rajasthan ELSE winner_team_id END
        WHERE id=demo.id;
END $$;
