-- Fresh development baseline. Runs only on an empty Compose data volume.
-- Versioned migrations and the original demo seed follow in Phase 1.
CREATE TABLE teams (
    id SERIAL PRIMARY KEY, name VARCHAR(100) NOT NULL,
    short_name VARCHAR(10) NOT NULL UNIQUE, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE players (
    id SERIAL PRIMARY KEY, team_id INTEGER REFERENCES teams(id),
    name VARCHAR(100) NOT NULL, role VARCHAR(50), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE users (
    id SERIAL PRIMARY KEY, username VARCHAR(100) NOT NULL UNIQUE,
    email VARCHAR(255) NOT NULL UNIQUE, password_hash TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE matches (
    id SERIAL PRIMARY KEY, team1_id INTEGER REFERENCES teams(id),
    team2_id INTEGER REFERENCES teams(id), match_type VARCHAR(20) DEFAULT 'T20',
    venue VARCHAR(255), status VARCHAR(20) DEFAULT 'scheduled',
    winner_team_id INTEGER REFERENCES teams(id), created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    first_innings_runs INTEGER, is_test BOOLEAN DEFAULT FALSE
);
CREATE TABLE innings (
    id SERIAL PRIMARY KEY, match_id INTEGER REFERENCES matches(id) ON DELETE CASCADE,
    batting_team_id INTEGER REFERENCES teams(id), bowling_team_id INTEGER REFERENCES teams(id),
    innings_number INTEGER NOT NULL, total_runs INTEGER DEFAULT 0, wickets INTEGER DEFAULT 0,
    overs NUMERIC DEFAULT 0, legal_balls INTEGER DEFAULT 0, status VARCHAR(20) DEFAULT 'in_progress',
    CONSTRAINT unique_match_innings UNIQUE(match_id, innings_number)
);
CREATE TABLE deliveries (
    id BIGSERIAL PRIMARY KEY, innings_id INTEGER REFERENCES innings(id) ON DELETE CASCADE,
    over_number INTEGER NOT NULL, ball_number INTEGER NOT NULL,
    batter_id INTEGER REFERENCES players(id), bowler_id INTEGER REFERENCES players(id),
    runs_scored INTEGER DEFAULT 0, extras INTEGER DEFAULT 0, extra_type VARCHAR(20),
    is_wicket BOOLEAN DEFAULT FALSE, wicket_type VARCHAR(50), commentary TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE scorecards (
    id SERIAL PRIMARY KEY, innings_id INTEGER REFERENCES innings(id) ON DELETE CASCADE,
    player_id INTEGER REFERENCES players(id), runs_scored INTEGER DEFAULT 0,
    balls_faced INTEGER DEFAULT 0, fours INTEGER DEFAULT 0, sixes INTEGER DEFAULT 0,
    wickets_taken INTEGER DEFAULT 0, runs_conceded INTEGER DEFAULT 0,
    CONSTRAINT unique_innings_player UNIQUE(innings_id, player_id)
);
CREATE TABLE innings_batting_state (
    id SERIAL PRIMARY KEY, innings_id INTEGER NOT NULL UNIQUE REFERENCES innings(id) ON DELETE CASCADE,
    striker_id INTEGER REFERENCES players(id), non_striker_id INTEGER REFERENCES players(id),
    next_batter_index INTEGER DEFAULT 2, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX deliveries_innings_id_idx ON deliveries(innings_id, id);
