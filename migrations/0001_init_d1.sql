-- AcademyFlow — Cloudflare D1 schema (migration 0001)
-- 10 normalized tables + constraints, indexes, and attendance lockout triggers.
-- Apply with: wrangler d1 execute academyflow --file=./migrations/0001_init_d1.sql --remote

PRAGMA foreign_keys = ON;

-- 1. classes: one row per class; sections stored normalized in class_sections.
CREATE TABLE classes (
  id            TEXT PRIMARY KEY,
  name          TEXT NOT NULL UNIQUE,
  class_teacher TEXT,
  room          TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 2. class_sections: normalized sections per class.
CREATE TABLE class_sections (
  id        TEXT PRIMARY KEY,
  class_id  TEXT NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
  section   TEXT NOT NULL CHECK (length(section) BETWEEN 1 AND 8),
  UNIQUE (class_id, section)
);

-- 3. staff: academy employees; auth handled by Worker (no secrets stored here).
CREATE TABLE staff (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  role       TEXT NOT NULL CHECK (role IN ('Attendance Tracker', 'Call Centre Operator', 'Administrator')),
  email      TEXT NOT NULL UNIQUE,
  phone      TEXT,
  status     TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'on-leave')),
  password_hash TEXT, -- salted hash only, set via Worker; never returned by API
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. students
CREATE TABLE students (
  id           TEXT PRIMARY KEY,
  roll_number  TEXT NOT NULL,
  name         TEXT NOT NULL,
  class_id     TEXT NOT NULL REFERENCES classes(id),
  section_id   TEXT NOT NULL REFERENCES class_sections(id),
  parent_name  TEXT,
  parent_phone TEXT,
  status       TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'inactive')),
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (class_id, section_id, roll_number)
);

-- 5. attendance_sessions: one submitted session per date + class + section
--    (matches isSessionSubmitted / submitSession uniqueness rule).
CREATE TABLE attendance_sessions (
  id           TEXT PRIMARY KEY,
  session_date TEXT NOT NULL,
  class_id     TEXT NOT NULL REFERENCES classes(id),
  section_id   TEXT NOT NULL REFERENCES class_sections(id),
  submitted_by TEXT NOT NULL REFERENCES staff(id),
  submitted_at TEXT NOT NULL DEFAULT (datetime('now')),
  roster_count INTEGER NOT NULL CHECK (roster_count >= 0),
  present_count  INTEGER NOT NULL DEFAULT 0 CHECK (present_count >= 0),
  absent_count   INTEGER NOT NULL DEFAULT 0 CHECK (absent_count >= 0),
  unmarked_count INTEGER NOT NULL DEFAULT 0 CHECK (unmarked_count >= 0),
  UNIQUE (session_date, class_id, section_id)
);

-- 6. attendance_records: one mark per student per date.
CREATE TABLE attendance_records (
  id         TEXT PRIMARY KEY,
  session_id TEXT REFERENCES attendance_sessions(id) ON DELETE SET NULL,
  student_id TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  record_date TEXT NOT NULL,
  mark       TEXT NOT NULL CHECK (mark IN ('present', 'absent')),
  marked_by  TEXT REFERENCES staff(id),
  marked_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, record_date)
);

-- 7. verifications: absence verification per student per date.
CREATE TABLE verifications (
  id             TEXT PRIMARY KEY,
  student_id     TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  verification_date TEXT NOT NULL,
  status         TEXT NOT NULL CHECK (status IN ('pending', 'verified-absent', 'verified-present')),
  verified_by    TEXT REFERENCES staff(id),
  verified_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, verification_date)
);

-- 8. call_jobs: auto-created only for verified-absent students (enforced in Worker).
CREATE TABLE call_jobs (
  id            TEXT PRIMARY KEY,
  student_id    TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  job_date      TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending'
                CHECK (status IN ('pending', 'calling', 'completed', 'no-answer', 'cancelled')),
  attempts      INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  last_call_at  TEXT,
  note          TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, job_date)
);

-- 9. call_notes: append-only note history per job.
CREATE TABLE call_notes (
  id         TEXT PRIMARY KEY,
  job_id     TEXT NOT NULL REFERENCES call_jobs(id) ON DELETE CASCADE,
  author_id  TEXT REFERENCES staff(id),
  note       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 10. settings: single-row application settings (id always 'app').
CREATE TABLE settings (
  id                     TEXT PRIMARY KEY DEFAULT 'app' CHECK (id = 'app'),
  attendance_deadline    TEXT NOT NULL DEFAULT '08:30',
  deadline_grace_minutes INTEGER NOT NULL DEFAULT 15 CHECK (deadline_grace_minutes >= 0),
  call_hours_start       TEXT NOT NULL DEFAULT '08:00',
  call_hours_end         TEXT NOT NULL DEFAULT '17:00',
  max_call_attempts      INTEGER NOT NULL DEFAULT 3 CHECK (max_call_attempts >= 0)
);

-- Indexes for the app's hot query paths.
CREATE INDEX idx_students_class_section   ON students(class_id, section_id, status);
CREATE INDEX idx_students_roll            ON students(roll_number);
CREATE INDEX idx_attendance_records_date  ON attendance_records(record_date);
CREATE INDEX idx_attendance_records_sess  ON attendance_records(session_id);
CREATE INDEX idx_attendance_sessions_date ON attendance_sessions(session_date);
CREATE INDEX idx_verifications_date       ON verifications(verification_date);
CREATE INDEX idx_verifications_status     ON verifications(status);
CREATE INDEX idx_call_jobs_date_status    ON call_jobs(job_date, status);
CREATE INDEX idx_call_notes_job           ON call_notes(job_id);
CREATE INDEX idx_class_sections_class     ON class_sections(class_id);

-- Attendance lockout trigger: a session's marks are frozen once submitted.
-- Any INSERT/UPDATE on attendance_records for a submitted (date, class, section)
-- is rejected; UNMARKED students in a submitted session are implicitly absent.
CREATE TRIGGER trg_attendance_lock_insert
BEFORE INSERT ON attendance_records
WHEN EXISTS (
  SELECT 1
  FROM attendance_sessions s
  JOIN students st ON st.id = NEW.student_id
  WHERE s.session_date = NEW.record_date
    AND s.class_id = st.class_id
    AND s.section_id = st.section_id
)
BEGIN
  SELECT RAISE(ABORT, 'attendance locked: session already submitted for this date/class/section');
END;

CREATE TRIGGER trg_attendance_lock_update
BEFORE UPDATE OF mark ON attendance_records
WHEN EXISTS (
  SELECT 1
  FROM attendance_sessions s
  JOIN students st ON st.id = OLD.student_id
  WHERE s.session_date = OLD.record_date
    AND s.class_id = st.class_id
    AND s.section_id = st.section_id
)
BEGIN
  SELECT RAISE(ABORT, 'attendance locked: session already submitted for this date/class/section');
END;

-- Cancel (never delete) a pending call job when its verification is undone,
-- preserving historical records — mirrors setVerification's undo rule.
CREATE TRIGGER trg_call_job_cancel_on_verification_change
AFTER UPDATE OF status ON verifications
WHEN NEW.status <> 'verified-absent' AND OLD.status = 'verified-absent'
BEGIN
  UPDATE call_jobs
  SET status = 'cancelled',
      note = note || ' [Cancelled: verification undone]'
  WHERE student_id = NEW.student_id
    AND job_date = NEW.verification_date
    AND status = 'pending';
END;

-- Seed the single settings row.
INSERT INTO settings (id) VALUES ('app');
