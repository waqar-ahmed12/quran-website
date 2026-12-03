-- 0001_init.sql: the first schema. Applied once, in a transaction, by db/migrate.js; PRAGMA user_version records it.
-- Ids are random text ('acc_…', 'lrn_…'), never counters: nothing to guess in a URL, and the browser can make its own
-- (progress events). Times are Unix milliseconds. Every table is STRICT, so a wrong type is an error, not a surprise.

CREATE TABLE account (
  id           TEXT PRIMARY KEY,
  email        TEXT NOT NULL UNIQUE COLLATE NOCASE CHECK (length(email) BETWEEN 3 AND 254),
  role         TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'teacher')),
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER
) STRICT;

-- A person learning. An adult learning alone has one, for themselves; a parent has one per child (ADR-0008).
-- A display name (a nickname is fine) and the two choices the Qaida asks for. No age, no photo, no school.
CREATE TABLE learner (
  id           TEXT PRIMARY KEY,
  account_id   TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL CHECK (length(display_name) BETWEEN 1 AND 40),
  script       TEXT NOT NULL DEFAULT 'madani' CHECK (script IN ('madani', 'indopak')),
  names        TEXT NOT NULL DEFAULT 'fatha' CHECK (names IN ('fatha', 'zabar')),
  created_at   INTEGER NOT NULL
) STRICT;
CREATE INDEX learner_by_account ON learner (account_id);

-- Only the SHA-256 of a cookie or an emailed token is kept: a copy of this database signs nobody in.
CREATE TABLE session (
  token_hash   BLOB PRIMARY KEY,
  account_id   TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  created_at   INTEGER NOT NULL,
  expires_at   INTEGER NOT NULL
) STRICT;
CREATE INDEX session_by_account ON session (account_id);

CREATE TABLE login_token (
  token_hash   BLOB PRIMARY KEY,
  email        TEXT NOT NULL COLLATE NOCASE,
  expires_at   INTEGER NOT NULL,
  used_at      INTEGER
) STRICT;

-- What happened on the device, append-only (ADR-0006, docs/architecture/06-sync.md). The id is made by the browser, so
-- sending the same event twice changes nothing: insert with ON CONFLICT (id) DO NOTHING. Never INSERT OR IGNORE, which
-- also drops a row that breaks a CHECK, silently. `lesson` and `item` name content that lives in files
-- (ADR-0002): a lesson number from shell.js's LESSONS, an item id as shell.js already stores it (1 to 24 characters).
CREATE TABLE progress_event (
  id           TEXT PRIMARY KEY CHECK (length(id) BETWEEN 8 AND 64),
  learner_id   TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  lesson       INTEGER NOT NULL CHECK (lesson BETWEEN 1 AND 29),
  kind         TEXT NOT NULL CHECK (kind IN ('answer', 'seen', 'done', 'undone', 'reset', 'baseline')),
  item         TEXT CHECK (item IS NULL OR length(item) BETWEEN 1 AND 24),
  correct      INTEGER CHECK (correct IS NULL OR correct IN (0, 1)),
  data         TEXT CHECK (data IS NULL OR json_valid(data)),
  occurred_at  INTEGER NOT NULL,
  received_at  INTEGER NOT NULL,
  CHECK ((kind = 'answer') = (correct IS NOT NULL)),
  CHECK (kind NOT IN ('answer', 'seen', 'baseline') OR item IS NOT NULL),
  CHECK ((kind = 'baseline') = (data IS NOT NULL))
) STRICT;
CREATE INDEX progress_event_by_item ON progress_event (learner_id, lesson, item, occurred_at);

-- Projections: rebuilt from progress_event at any time, kept up to date in the same transaction as each insert.
CREATE TABLE item_progress (
  learner_id   TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  lesson       INTEGER NOT NULL,
  item         TEXT NOT NULL,
  seen         INTEGER NOT NULL DEFAULT 0 CHECK (seen IN (0, 1)),
  right_count  INTEGER NOT NULL DEFAULT 0 CHECK (right_count >= 0),
  wrong_count  INTEGER NOT NULL DEFAULT 0 CHECK (wrong_count >= 0),
  streak       INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
  last_at      INTEGER NOT NULL,
  PRIMARY KEY (learner_id, lesson, item)
) STRICT, WITHOUT ROWID;

CREATE TABLE lesson_progress (
  learner_id   TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  lesson       INTEGER NOT NULL,
  done         INTEGER NOT NULL DEFAULT 0 CHECK (done IN (0, 1)),
  updated_at   INTEGER NOT NULL,
  PRIMARY KEY (learner_id, lesson)
) STRICT, WITHOUT ROWID;

-- The teacher reads a short code out in a lesson; the parent types it in to share one learner's progress.
CREATE TABLE invite (
  code_hash    BLOB PRIMARY KEY,
  teacher_id   TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  note         TEXT CHECK (note IS NULL OR length(note) <= 80),
  expires_at   INTEGER NOT NULL,
  used_at      INTEGER
) STRICT;

-- Which learners a teacher may see. Every teacher query joins through here (07-security-and-privacy.md).
CREATE TABLE enrolment (
  learner_id   TEXT NOT NULL REFERENCES learner(id) ON DELETE CASCADE,
  teacher_id   TEXT NOT NULL REFERENCES account(id) ON DELETE CASCADE,
  started_at   INTEGER NOT NULL,
  ended_at     INTEGER,
  PRIMARY KEY (learner_id, teacher_id)
) STRICT;
CREATE INDEX enrolment_by_teacher ON enrolment (teacher_id, ended_at);

-- The contact form (ADR-0010). Deleted 12 months after it is closed.
CREATE TABLE enquiry (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  email        TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 254),
  for_whom     TEXT CHECK (for_whom IS NULL OR for_whom IN ('me', 'my-child', 'someone-else')),
  level        TEXT CHECK (level IS NULL OR length(level) <= 80),
  timezone     TEXT CHECK (timezone IS NULL OR length(timezone) <= 64),
  message      TEXT NOT NULL CHECK (length(message) BETWEEN 1 AND 4000),
  status       TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'replied', 'closed')),
  created_at   INTEGER NOT NULL,
  closed_at    INTEGER
) STRICT;
CREATE INDEX enquiry_by_status ON enquiry (status, created_at);

-- Who did what to whose data: exports, deletions, enrolments, sign-ins. No message text, no names. Kept 12 months.
CREATE TABLE audit_event (
  id           INTEGER PRIMARY KEY,
  account_id   TEXT,
  action       TEXT NOT NULL,
  subject_id   TEXT,
  at           INTEGER NOT NULL
) STRICT;
CREATE INDEX audit_event_by_time ON audit_event (at);
