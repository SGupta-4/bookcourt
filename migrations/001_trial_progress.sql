CREATE TABLE IF NOT EXISTS trial_progress (
  reader_key text NOT NULL,
  book_id text NOT NULL,
  edition_id text NOT NULL,
  case_id text NOT NULL,
  case_revision text NOT NULL,
  version integer NOT NULL DEFAULT 0,
  state jsonb NOT NULL,
  expires_at timestamptz NOT NULL,
  PRIMARY KEY (reader_key, book_id, edition_id, case_id)
);
CREATE INDEX IF NOT EXISTS trial_progress_expires_at ON trial_progress (expires_at);

CREATE TABLE IF NOT EXISTS model_requests (
  reader_key text PRIMARY KEY,
  count integer NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS model_requests_expires_at ON model_requests (expires_at);
