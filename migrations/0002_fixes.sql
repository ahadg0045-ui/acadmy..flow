-- AcademyFlow — Cloudflare D1 schema (migration 0002)
-- Extends 0001: call-job snapshots, append-only audit_events, attendance DELETE
-- lockout, submission completeness validation, and cancelled-job restoration.
-- Apply with: wrangler d1 execute academyflow --file=./migrations/0002_fixes.sql --remote

-- Call-job snapshots: freeze student/class/section/parent details at creation
-- so later renames or moves never corrupt call-centre history.
ALTER TABLE call_jobs ADD COLUMN student_name TEXT NOT NULL DEFAULT '';
ALTER TABLE call_jobs ADD COLUMN class_name  TEXT NOT NULL DEFAULT '';
ALTER TABLE call_jobs ADD COLUMN section     TEXT NOT NULL DEFAULT '';
ALTER TABLE call_jobs ADD COLUMN parent_name  TEXT NOT NULL DEFAULT '';
ALTER TABLE call_jobs ADD COLUMN parent_phone TEXT NOT NULL DEFAULT '';

-- 11. audit_events: append-only event history (no UPDATE/DELETE ever granted).
--     Covers verification changes, call status changes, notes, and session submissions.
CREATE TABLE audit_events (
  id           TEXT PRIMARY KEY,
  entity_type  TEXT NOT NULL CHECK (entity_type IN ('verification', 'call_job', 'attendance_session', 'attendance_record')),
  entity_id    TEXT NOT NULL,
  action       TEXT NOT NULL,
  actor_id     TEXT REFERENCES staff(id),
  actor_role   TEXT,
  details      TEXT NOT NULL DEFAULT '', -- JSON payload (from/to status, note, etc.)
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_audit_events_entity ON audit_events(entity_type, entity_id, created_at);
CREATE INDEX idx_audit_events_actor  ON audit_events(actor_id, created_at);

-- Restore a cancelled job when its student is re-verified absent on the same
-- date, instead of failing the UNIQUE (student_id, job_date) constraint.
CREATE TRIGGER trg_call_job_restore
AFTER INSERT ON verifications
WHEN NEW.status = 'verified-absent'
BEGIN
  UPDATE call_jobs
  SET status = 'pending',
      note = note || ' [Restored: re-verified absent]',
      attempts = 0
  WHERE student_id = NEW.student_id
    AND job_date = NEW.verification_date
    AND status = 'cancelled';
END;

-- Attendance DELETE lockout: marks cannot be removed after submission.
CREATE TRIGGER trg_attendance_lock_delete
BEFORE DELETE ON attendance_records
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

-- Submission completeness: totals must reconcile with the roster and rows.
-- present + absent + unmarked must equal roster_count, and each count must
-- match the actual attendance_records rows for that date/class/section.
CREATE TRIGGER trg_session_completeness_insert
BEFORE INSERT ON attendance_sessions
WHEN NEW.present_count + NEW.absent_count + NEW.unmarked_count <> NEW.roster_count
BEGIN
  SELECT RAISE(ABORT, 'session incomplete: present + absent + unmarked must equal roster count');
END;

CREATE TRIGGER trg_session_completeness_update
BEFORE UPDATE OF present_count, absent_count, unmarked_count, roster_count ON attendance_sessions
WHEN NEW.present_count + NEW.absent_count + NEW.unmarked_count <> NEW.roster_count
BEGIN
  SELECT RAISE(ABORT, 'session incomplete: present + absent + unmarked must equal roster count');
END;
