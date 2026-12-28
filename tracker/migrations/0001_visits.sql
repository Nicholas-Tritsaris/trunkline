CREATE TABLE IF NOT EXISTS visits (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  ts      TEXT NOT NULL,
  ip      TEXT,
  page    TEXT,
  referer TEXT,
  ua      TEXT,
  screen  TEXT,
  tz      TEXT,
  lang    TEXT
);
CREATE INDEX IF NOT EXISTS idx_visits_ts ON visits(ts);
