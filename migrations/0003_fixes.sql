-- AcademyFlow — Cloudflare D1 schema (migration 0003)
-- Fixes from the pre-deployment review:
--   * audit_events entity types for auth/settings/audit logs
--   * attendance totals reconciled against actual attendance_records rows
--   * per-account login rate limiting table
-- Apply with: wrangler d1 execute academyflow --file=./migrations/0003_fixes.sql --remote

-- Extend audit entity types so login/settings/audit rows are typed correctly
-- (previously mislabelled 'call_job').
CREATE TABLE audit_events_new (
  id           TEXT PRIMARY KEY,
  entity_type  TEXT NOT NULL CHECK (entity_type IN (
                 'verification', 'call_job', 'attendance_session', 'attendance_record',
                 'staff', 'settings', 'auth')),
  entity_id    TEXT NOT NULL,
  action       TEXT NOT NULL,
  actor_id     TEXT REFERENCES staff(id),
  actor_role   TEXT,
  details      TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO audit_events_new SELECT * FROM audit_events;
DROP TABLE audit_events;
ALTER TABLE audit_events_new RENAME TO audit_events;

CREATE INDEX idx_audit_events_entity ON audit_events(entity_type, entity_id, created_at);
CREATE INDEX idx_audit_events_actor  ON audit_events(actor_id, created_at);

-- Per-account login throttle: one row per staff id, a rolling failure counter
-- and lockout timestamp. The Worker resets it on successful login.
CREATE TABLE login_throttle (
  staff_id        TEXT PRIMARY KEY REFERENCES staff(id) ON DELETE CASCADE,
  failed_count    INTEGER NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  locked_until    TEXT, -- ISO timestamp; NULL when not locked
  updated_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Attendance totals must reconcile with the actual attendance_records rows:
-- present and absent counts must match the marks stored for that date/class/section,
-- and unmarked must equal roster minus the number of rows recorded.
CREATE TRIGGER trg_session_row_reconciliation_insert
BEFORE INSERT ON attendance_sessions
WHEN
  (SELECT COUNT(*) FROM attendance_records ar
    JOIN students st ON st.id = ar.student_id
    WHERE ar.record_date = NEW.session_date
      AND st.class_id = NEW.class_id
      AND st.section_id = NEW.section_id
      AND ar.mark = 'present') <> NEW.present_count
  OR (SELECT COUNT(*) FROM attendance_records ar
    JOIN students st ON st.id = ar.student_id
    WHERE ar.record_date = NEW.session_date
      AND st.class_id = NEW.class_id
      AND st.section_id = NEW.section_id
      AND ar.mark = 'absent') <> NEW.absent_count
  OR NEW.roster_count - NEW.present_count - NEW.absent_count <> NEW.unmarked_count
BEGIN
  SELECT RAISE(ABORT, 'session counts do not match recorded attendance rows');
END;

CREATE TRIGGER trg_session_row_reconciliation_update
BEFORE UPDATE OF present_count, absent_count, unmarked_count, roster_count ON attendance_sessions
WHEN
  (SELECT COUNT(*) FROM attendance_records ar
    JOIN students st ON st.id = ar.student_id
    WHERE ar.record_date = NEW.session_date
      AND st.class_id = NEW.class_id
      AND st.section_id = NEW.section_id
      AND ar.mark = 'present') <> NEW.present_count
  OR (SELECT COUNT(*) FROM attendance_records ar
    JOIN students st ON st.id = ar.student_id
    WHERE ar.record_date = NEW.session_date
      AND st.class_id = NEW.class_id
      AND st.section_id = NEW.section_id
      AND ar.mark = 'absent') <> NEW.absent_count
  OR NEW.roster_count - NEW.present_count - NEW.absent_count <> NEW.unmarked_count
BEGIN
  SELECT RAISE(ABORT, 'session counts do not match recorded attendance rows');
END;
