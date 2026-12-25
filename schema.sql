CREATE TABLE IF NOT EXISTS users (
 id BIGSERIAL PRIMARY KEY, username VARCHAR(150) UNIQUE NOT NULL,
 email VARCHAR(254) UNIQUE NOT NULL, password_hash TEXT NOT NULL,
 first_name VARCHAR(150) DEFAULT '', last_name VARCHAR(150) DEFAULT '',
 date_of_birth DATE, marital_status VARCHAR(30),
 is_active BOOLEAN DEFAULT TRUE, created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS date_of_birth DATE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS marital_status VARCHAR(30);
CREATE TABLE IF NOT EXISTS profiles (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role VARCHAR(20) NOT NULL DEFAULT 'user' CHECK(role IN ('user','player','coach')),
 phone VARCHAR(20) DEFAULT '', phone_key VARCHAR(10) UNIQUE,
 location VARCHAR(120) DEFAULT '', pincode VARCHAR(6) DEFAULT '',
 bio TEXT DEFAULT '', interests TEXT DEFAULT '', photo TEXT DEFAULT '', cover_image TEXT DEFAULT '',
 created_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE profiles ALTER COLUMN interests TYPE TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS cover_image TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS coach_profiles (
 id BIGSERIAL PRIMARY KEY, profile_id BIGINT UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 age INT, gender VARCHAR(30) DEFAULT '', sport VARCHAR(50) DEFAULT '', experience INT DEFAULT 0,
 academy VARCHAR(150) DEFAULT '', certificate TEXT DEFAULT '', government_recognition VARCHAR(150) DEFAULT '',
 verified BOOLEAN DEFAULT FALSE, verification_status VARCHAR(20) NOT NULL DEFAULT 'not_submitted',
 verification_note TEXT DEFAULT ''
);
ALTER TABLE coach_profiles ADD COLUMN IF NOT EXISTS verification_status VARCHAR(20) NOT NULL DEFAULT 'not_submitted';
ALTER TABLE coach_profiles ADD COLUMN IF NOT EXISTS verification_note TEXT DEFAULT '';
UPDATE coach_profiles SET verification_status=CASE WHEN verified THEN 'verified' WHEN certificate<>'' THEN 'pending' ELSE 'not_submitted' END WHERE verification_status='not_submitted';
CREATE TABLE IF NOT EXISTS player_profiles (
 id BIGSERIAL PRIMARY KEY, profile_id BIGINT UNIQUE NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
 age INT, gender VARCHAR(30) DEFAULT '', sport VARCHAR(50) DEFAULT '', level VARCHAR(30) DEFAULT '', district VARCHAR(80) DEFAULT '',
 state VARCHAR(80) DEFAULT '', experience INT DEFAULT 0, ranking VARCHAR(80) DEFAULT '', statistics TEXT DEFAULT '',
 verified BOOLEAN DEFAULT FALSE, verification_status VARCHAR(20) NOT NULL DEFAULT 'not_submitted',
 verification_note TEXT DEFAULT ''
);
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS gender VARCHAR(30) DEFAULT '';
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS verified BOOLEAN DEFAULT FALSE;
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS verification_status VARCHAR(20) NOT NULL DEFAULT 'not_submitted';
ALTER TABLE player_profiles ADD COLUMN IF NOT EXISTS verification_note TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS achievements (
 id BIGSERIAL PRIMARY KEY, player_id BIGINT NOT NULL REFERENCES player_profiles(id) ON DELETE CASCADE,
 title VARCHAR(160) NOT NULL, description TEXT DEFAULT '', year INT, proof TEXT DEFAULT '', created_at TIMESTAMPTZ DEFAULT NOW()
);
UPDATE player_profiles pp SET verification_status=CASE WHEN pp.verified THEN 'verified' WHEN EXISTS(SELECT 1 FROM achievements a WHERE a.player_id=pp.id AND a.proof<>'') THEN 'pending' ELSE 'not_submitted' END WHERE pp.verification_status='not_submitted';
CREATE TABLE IF NOT EXISTS opportunities (
 id BIGSERIAL PRIMARY KEY, coach_id BIGINT NOT NULL REFERENCES coach_profiles(id) ON DELETE CASCADE,
 title VARCHAR(180) NOT NULL, description TEXT NOT NULL, sport VARCHAR(50) NOT NULL, location VARCHAR(150) NOT NULL,
 event_date DATE NOT NULL, event_end_date DATE NOT NULL, last_date DATE NOT NULL, eligibility TEXT DEFAULT '', slots INT DEFAULT 20,
 created_at TIMESTAMPTZ DEFAULT NOW(), active BOOLEAN DEFAULT TRUE, image TEXT DEFAULT ''
);
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS event_end_date DATE;
UPDATE opportunities SET event_end_date=event_date WHERE event_end_date IS NULL;
ALTER TABLE opportunities ALTER COLUMN event_end_date SET NOT NULL;
ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS image TEXT DEFAULT '';
CREATE TABLE IF NOT EXISTS opportunity_applications (
 id BIGSERIAL PRIMARY KEY, opportunity_id BIGINT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
 player_id BIGINT NOT NULL REFERENCES player_profiles(id) ON DELETE CASCADE, message TEXT DEFAULT '',
 status VARCHAR(20) DEFAULT 'pending', applied_at TIMESTAMPTZ DEFAULT NOW(), UNIQUE(opportunity_id,player_id)
);
CREATE TABLE IF NOT EXISTS posts (
 id BIGSERIAL PRIMARY KEY, author_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 content TEXT NOT NULL, image TEXT DEFAULT '', post_type VARCHAR(30) DEFAULT 'discussion',
 sport VARCHAR(50) DEFAULT '', created_at TIMESTAMPTZ DEFAULT NOW(), updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS comments (
 id BIGSERIAL PRIMARY KEY, post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS likes (
 id BIGSERIAL PRIMARY KEY, post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ DEFAULT NOW(), UNIQUE(post_id,user_id)
);
CREATE TABLE IF NOT EXISTS post_reposts (
 id BIGSERIAL PRIMARY KEY, post_id BIGINT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ DEFAULT NOW(),
 UNIQUE(post_id,user_id)
);
CREATE TABLE IF NOT EXISTS follows (
 id BIGSERIAL PRIMARY KEY, follower_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 following_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ DEFAULT NOW(),
 UNIQUE(follower_id,following_id), CHECK(follower_id <> following_id)
);
CREATE TABLE IF NOT EXISTS news (
 id BIGSERIAL PRIMARY KEY, title VARCHAR(220) NOT NULL, summary TEXT NOT NULL, content TEXT DEFAULT '',
 location VARCHAR(120) DEFAULT '', pincode VARCHAR(6) DEFAULT '', sport VARCHAR(50) DEFAULT '',
 source_url TEXT DEFAULT '', image TEXT DEFAULT '', published_at TIMESTAMPTZ DEFAULT NOW(),
 featured BOOLEAN DEFAULT FALSE, active BOOLEAN DEFAULT TRUE
);
CREATE TABLE IF NOT EXISTS conversations (
 id BIGSERIAL PRIMARY KEY, user1_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 user2_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, updated_at TIMESTAMPTZ DEFAULT NOW(),
 UNIQUE(user1_id,user2_id), CHECK(user1_id <> user2_id)
);
CREATE TABLE IF NOT EXISTS messages (
 id BIGSERIAL PRIMARY KEY, conversation_id BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
 sender_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, text TEXT NOT NULL,
 created_at TIMESTAMPTZ DEFAULT NOW(), read BOOLEAN DEFAULT FALSE
);
CREATE TABLE IF NOT EXISTS notifications (
 id BIGSERIAL PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 message VARCHAR(255) NOT NULL, link VARCHAR(255) DEFAULT '', read BOOLEAN DEFAULT FALSE, created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS kabaddi_matches (
 id BIGSERIAL PRIMARY KEY, team_a VARCHAR(80) NOT NULL, team_b VARCHAR(80) NOT NULL,
 venue VARCHAR(120) DEFAULT '', score_a INT NOT NULL DEFAULT 0, score_b INT NOT NULL DEFAULT 0,
 team_photo_a TEXT DEFAULT '', team_photo_b TEXT DEFAULT '',
 sport VARCHAR(40) NOT NULL DEFAULT 'Kabaddi', period INT NOT NULL DEFAULT 1, clock_seconds INT NOT NULL DEFAULT 1200,
 period_minutes SMALLINT NOT NULL DEFAULT 20,
 overs_limit SMALLINT NOT NULL DEFAULT 20, wickets_a SMALLINT NOT NULL DEFAULT 0, wickets_b SMALLINT NOT NULL DEFAULT 0,
 balls_a INT NOT NULL DEFAULT 0, balls_b INT NOT NULL DEFAULT 0, sets_a SMALLINT NOT NULL DEFAULT 0, sets_b SMALLINT NOT NULL DEFAULT 0,
 active_team CHAR(1) NOT NULL DEFAULT 'a' CHECK(active_team IN ('a','b')),
 clock_started_at TIMESTAMPTZ, status VARCHAR(20) NOT NULL DEFAULT 'live' CHECK(status IN ('live','paused','halftime','finished')),
 created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ DEFAULT NOW(),
 updated_at TIMESTAMPTZ DEFAULT NOW()
);
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS team_photo_a TEXT DEFAULT '';
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS team_photo_b TEXT DEFAULT '';
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS sport VARCHAR(40) NOT NULL DEFAULT 'Kabaddi';
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS overs_limit SMALLINT NOT NULL DEFAULT 20;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS wickets_a SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS wickets_b SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS balls_a INT NOT NULL DEFAULT 0;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS balls_b INT NOT NULL DEFAULT 0;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS sets_a SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS sets_b SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS active_team CHAR(1) NOT NULL DEFAULT 'a';
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS period_minutes SMALLINT;
UPDATE kabaddi_matches SET period_minutes=CASE sport WHEN 'Football' THEN 45 WHEN 'Kho-Kho' THEN 9 ELSE 20 END WHERE period_minutes IS NULL;
ALTER TABLE kabaddi_matches ALTER COLUMN period_minutes SET DEFAULT 20;
ALTER TABLE kabaddi_matches ALTER COLUMN period_minutes SET NOT NULL;
ALTER TABLE kabaddi_matches DROP CONSTRAINT IF EXISTS kabaddi_matches_period_check;
CREATE TABLE IF NOT EXISTS kabaddi_match_events (
 id BIGSERIAL PRIMARY KEY, match_id BIGINT NOT NULL REFERENCES kabaddi_matches(id) ON DELETE CASCADE,
 team CHAR(1) NOT NULL CHECK(team IN ('a','b')), event_type VARCHAR(20) NOT NULL,
 points INT NOT NULL CHECK(points > 0), created_by BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS tournaments (
 id BIGSERIAL PRIMARY KEY, organizer_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 name VARCHAR(180) NOT NULL, sport VARCHAR(80) NOT NULL,
 level VARCHAR(20) NOT NULL CHECK(level IN ('District','Mandal','State')),
 start_date DATE NOT NULL, end_date DATE NOT NULL, venue VARCHAR(180) NOT NULL DEFAULT '',
 village VARCHAR(100) NOT NULL DEFAULT '', mandal VARCHAR(100) NOT NULL DEFAULT '',
 district VARCHAR(100) NOT NULL DEFAULT '', state VARCHAR(100) NOT NULL DEFAULT '',
 description TEXT NOT NULL DEFAULT '', status VARCHAR(20) NOT NULL DEFAULT 'pending'
  CHECK(status IN ('pending','approved','rejected','suspended')),
 rejection_reason TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 CHECK(end_date >= start_date)
);
CREATE TABLE IF NOT EXISTS tournament_teams (
 id BIGSERIAL PRIMARY KEY, tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
 name VARCHAR(120) NOT NULL, captain_name VARCHAR(120) NOT NULL DEFAULT '',
 logo TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(tournament_id,name)
);
CREATE TABLE IF NOT EXISTS tournament_verification_history (
 id BIGSERIAL PRIMARY KEY, tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
 admin_id BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 decision VARCHAR(20) NOT NULL CHECK(decision IN ('approved','rejected','suspended')),
 reason TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS tournament_follows (
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 tournament_id BIGINT NOT NULL REFERENCES tournaments(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(user_id,tournament_id)
);
CREATE TABLE IF NOT EXISTS tournament_team_follows (
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 team_id BIGINT NOT NULL REFERENCES tournament_teams(id) ON DELETE CASCADE,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(user_id,team_id)
);
CREATE TABLE IF NOT EXISTS tournament_alert_preferences (
 user_id BIGINT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 enabled BOOLEAN NOT NULL DEFAULT FALSE, sport VARCHAR(80) NOT NULL DEFAULT '',
 state VARCHAR(100) NOT NULL DEFAULT '', district VARCHAR(100) NOT NULL DEFAULT '',
 mandal VARCHAR(100) NOT NULL DEFAULT '', village VARCHAR(100) NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS tournament_match_staff (
 match_id BIGINT NOT NULL REFERENCES kabaddi_matches(id) ON DELETE CASCADE,
 user_id BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 role VARCHAR(20) NOT NULL CHECK(role IN ('scorer','referee')),
 assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(match_id,user_id)
);
CREATE TABLE IF NOT EXISTS match_score_corrections (
 id BIGSERIAL PRIMARY KEY, match_id BIGINT NOT NULL REFERENCES kabaddi_matches(id) ON DELETE CASCADE,
 old_score_a INT NOT NULL, old_score_b INT NOT NULL, new_score_a INT NOT NULL, new_score_b INT NOT NULL,
 reason TEXT NOT NULL, corrected_by BIGINT NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS tournament_id BIGINT REFERENCES tournaments(id) ON DELETE SET NULL;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS team_a_id BIGINT REFERENCES tournament_teams(id) ON DELETE SET NULL;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS team_b_id BIGINT REFERENCES tournament_teams(id) ON DELETE SET NULL;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS captain_a VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE kabaddi_matches ADD COLUMN IF NOT EXISTS captain_b VARCHAR(120) NOT NULL DEFAULT '';
ALTER TABLE kabaddi_matches DROP CONSTRAINT IF EXISTS kabaddi_matches_status_check;
ALTER TABLE kabaddi_matches ADD CONSTRAINT kabaddi_matches_status_check CHECK(status IN ('scheduled','live','paused','halftime','finished'));
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key VARCHAR(180);
CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_dedupe_key ON notifications(dedupe_key) WHERE dedupe_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_post_reposts_created ON post_reposts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id);
CREATE INDEX IF NOT EXISTS idx_opportunities_created ON opportunities(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id,created_at);
CREATE INDEX IF NOT EXISTS idx_kabaddi_matches_updated ON kabaddi_matches(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_kabaddi_match_events_created ON kabaddi_match_events(match_id,created_at DESC);
CREATE INDEX IF NOT EXISTS idx_tournaments_public ON tournaments(status,start_date DESC);
CREATE INDEX IF NOT EXISTS idx_tournaments_location ON tournaments(state,district,mandal,village);
CREATE INDEX IF NOT EXISTS idx_tournaments_organizer ON tournaments(organizer_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_tournament_teams_tournament ON tournament_teams(tournament_id,name);
CREATE INDEX IF NOT EXISTS idx_tournament_team_follows_team ON tournament_team_follows(team_id,user_id);
CREATE INDEX IF NOT EXISTS idx_tournament_matches_schedule ON kabaddi_matches(tournament_id,scheduled_at);
CREATE INDEX IF NOT EXISTS idx_tournament_match_staff_user ON tournament_match_staff(user_id,match_id);
