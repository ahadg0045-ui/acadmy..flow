-- AcademyFlow — Cloudflare D1 schema (migration 0005)
-- Monthly fees module + class/section archiving (no historical data loss).
-- Apply with: wrangler d1 execute academyflow --remote --file=./migrations/0005_fees_archiving.sql --remote

-- Monthly fee record per student per month. One row per (student, month).
-- status: 'not_paid' until verified; 'paid' records who verified and when.
CREATE TABLE monthly_fees (
  id            TEXT PRIMARY KEY,
  student_id    TEXT NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  fee_month     TEXT NOT NULL CHECK (fee_month ~ '^\d{4}-\d{2}$'),
  amount_cents  INTEGER NOT NULL CHECK (amount_cents >= 0),
  due_date      TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'not_paid' CHECK (status IN ('not_paid', 'paid')),
  slip_reference TEXT,
  paid_at       TEXT,
  paid_by       TEXT REFERENCES staff(id),
  created_by    TEXT REFERENCES staff(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, fee_month)
);

CREATE INDEX idx_monthly_fees_month  ON monthly_fees(fee_month);
CREATE INDEX idx_monthly_fees_status ON monthly_fees(status);
CREATE INDEX idx_monthly_fees_student ON monthly_fees(student_id);

-- Soft-archive for classes and sections: archived rows are hidden from new
-- workflows but every historical reference (attendance, fees, call jobs)
-- remains intact. Rows are never deleted.
ALTER TABLE classes ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1));
ALTER TABLE class_sections ADD COLUMN archived INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1));
