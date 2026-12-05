CREATE TABLE IF NOT EXISTS beta_attempts (
  ip_hash TEXT NOT NULL,
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL CHECK (attempts >= 1),
  PRIMARY KEY (ip_hash)
) WITHOUT ROWID;
