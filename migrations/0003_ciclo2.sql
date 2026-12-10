CREATE TABLE special_days (
  day TEXT PRIMARY KEY,
  closed INTEGER NOT NULL,
  opens TEXT NOT NULL DEFAULT '',
  closes TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT ''
);

CREATE TABLE push_subscriptions (
  endpoint TEXT PRIMARY KEY,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_hash TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  last_ok_at INTEGER
);
CREATE INDEX push_user ON push_subscriptions(user_id);

CREATE TABLE app_keys (
  name TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
