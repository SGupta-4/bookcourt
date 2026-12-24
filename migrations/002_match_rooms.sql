CREATE TABLE IF NOT EXISTS match_rooms (
  code text PRIMARY KEY,
  version integer NOT NULL,
  state jsonb NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS match_rooms_expires_at ON match_rooms (expires_at);
