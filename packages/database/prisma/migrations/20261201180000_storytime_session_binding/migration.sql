CREATE TABLE learning.storytime_sessions (
  digest text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  revoked boolean NOT NULL DEFAULT false
);
CREATE INDEX storytime_sessions_expires_at_idx ON learning.storytime_sessions(expires_at);

-- Grants issued by the earlier release have no verified parent session. Readers
-- reject these and the next launch from a class issues a session-bound grant.
ALTER TABLE learning.storytime_grants ADD COLUMN session_digest text
  REFERENCES learning.storytime_sessions(digest) ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX storytime_grants_session_digest_idx ON learning.storytime_grants(session_digest);
