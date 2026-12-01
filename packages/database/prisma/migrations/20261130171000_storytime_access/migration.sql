CREATE TABLE learning.storytime_grants (
  code_digest text PRIMARY KEY,
  grant_digest text UNIQUE,
  user_id uuid NOT NULL REFERENCES identity.users(user_id) ON UPDATE CASCADE ON DELETE CASCADE,
  cycle_id uuid NOT NULL REFERENCES learning.class_book_cycles(class_book_cycle_id) ON UPDATE CASCADE ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('student','tutor')),
  week integer NOT NULL CHECK (week BETWEEN 1 AND 8),
  locale text NOT NULL CHECK (locale IN ('th','en')),
  part text CHECK (part IN ('book','decodable','song')),
  day integer CHECK (day BETWEEN 1 AND 5),
  code_expires_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL
);
CREATE INDEX storytime_grants_expires_at_idx ON learning.storytime_grants(expires_at);

CREATE TABLE learning.storytime_completions (
  cycle_id uuid NOT NULL REFERENCES learning.class_book_cycles(class_book_cycle_id) ON UPDATE CASCADE ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES identity.users(user_id) ON UPDATE CASCADE ON DELETE CASCADE,
  week integer NOT NULL CHECK (week BETWEEN 1 AND 7),
  part text NOT NULL CHECK (part IN ('book','decodable','song')),
  completed_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (cycle_id, user_id, week, part)
);

CREATE TABLE learning.storytime_teaching_days (
  cycle_id uuid NOT NULL REFERENCES learning.class_book_cycles(class_book_cycle_id) ON UPDATE CASCADE ON DELETE CASCADE,
  week integer NOT NULL CHECK (week BETWEEN 1 AND 8),
  day integer NOT NULL CHECK (day BETWEEN 1 AND 5),
  tutor_id uuid NOT NULL REFERENCES identity.users(user_id) ON UPDATE CASCADE ON DELETE CASCADE,
  taught_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (cycle_id, week, day)
);
