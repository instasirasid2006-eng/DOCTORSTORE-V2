-- Lucky Box for DoctorStore. Run once against the existing doctorstore-db D1 database.
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS lucky_boxes (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  price REAL NOT NULL CHECK (price >= 0),
  max_rounds INTEGER NOT NULL DEFAULT 1000 CHECK (max_rounds > 0),
  rounds_played INTEGER NOT NULL DEFAULT 0 CHECK (rounds_played >= 0),
  is_active INTEGER NOT NULL DEFAULT 0 CHECK (is_active IN (0,1)),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lucky_box_prizes (
  id TEXT PRIMARY KEY,
  box_id TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image_url TEXT NOT NULL DEFAULT '',
  prize_type TEXT NOT NULL DEFAULT 'normal' CHECK (prize_type IN ('normal','compensation','grand')),
  draw_mode TEXT NOT NULL DEFAULT 'rate' CHECK (draw_mode IN ('rate','guaranteed')),
  total_quantity INTEGER NOT NULL DEFAULT 0 CHECK (total_quantity >= 0),
  remaining_quantity INTEGER NOT NULL DEFAULT 0 CHECK (remaining_quantity >= 0),
  rate_percent REAL NOT NULL DEFAULT 0 CHECK (rate_percent >= 0 AND rate_percent <= 100),
  guaranteed_round INTEGER,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (box_id) REFERENCES lucky_boxes(id) ON DELETE CASCADE,
  CHECK (remaining_quantity <= total_quantity),
  CHECK ((draw_mode = 'rate' AND guaranteed_round IS NULL) OR (draw_mode = 'guaranteed' AND guaranteed_round > 0))
);
CREATE INDEX IF NOT EXISTS idx_lucky_prizes_box ON lucky_box_prizes(box_id, sort_order);

CREATE TABLE IF NOT EXISTS lucky_box_draws (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  box_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  round_number INTEGER NOT NULL,
  prize_id TEXT,
  prize_name TEXT NOT NULL,
  prize_type TEXT NOT NULL,
  price REAL NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (box_id) REFERENCES lucky_boxes(id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (prize_id) REFERENCES lucky_box_prizes(id),
  UNIQUE (box_id, round_number)
);
CREATE INDEX IF NOT EXISTS idx_lucky_draws_user ON lucky_box_draws(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lucky_draws_box ON lucky_box_draws(box_id, round_number DESC);

-- One default box is intentionally not inserted: admin creates/configures it explicitly.
