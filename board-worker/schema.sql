CREATE TABLE IF NOT EXISTS likes (
  category TEXT NOT NULL,
  post TEXT NOT NULL,
  visitor TEXT NOT NULL,
  PRIMARY KEY (category, post, visitor)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY,
  category TEXT NOT NULL,
  post TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'approved' CHECK (status IN ('pending', 'approved')),
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX IF NOT EXISTS comments_by_post ON comments(category, post, status, id);
CREATE INDEX IF NOT EXISTS comments_by_status ON comments(status, id);

CREATE TABLE IF NOT EXISTS rate_limits (
  window INTEGER NOT NULL,
  fingerprint TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (window, fingerprint)
) WITHOUT ROWID;
