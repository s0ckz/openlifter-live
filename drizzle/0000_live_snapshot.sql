CREATE TABLE live_snapshot (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision INTEGER NOT NULL,
  hash TEXT NOT NULL,
  state_json TEXT NOT NULL,
  publisher_id TEXT NOT NULL,
  sequence INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);
