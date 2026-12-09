/**
 * Typed D1 access layer for the AcademyFlow Worker.
 * Shared row types mirror src/types.ts but are DB-shaped (normalized).
 * No secrets live here: D1 is reached via the `DB` binding configured in wrangler.toml.
 */

export interface Env {
  DB: D1Database;
  AUTH_TOKEN_SECRET: string; // set via `wrangler secret put`, never in code
  FRONTEND_ORIGIN: string; // exact origin allowed by CORS, e.g. https://app.example.com
}

// ---- DB row types (snake_case mirrors the schema) ----

export interface ClassRow {
  id: string;
  name: string;
  class_teacher: string | null;
  room: string | null;
}

export interface ClassSectionRow {
  id: string;
  class_id: string;
  section: string;
}

export interface StaffRow {
  id: string;
  name: string;
  role: 'Attendance Tracker' | 'Call Centre Operator' | 'Administrator';
  email: string;
  phone: string | null;
  status: 'active' | 'on-leave';
  password_hash: string | null;
  token_version: number;
}

export interface StudentRow {
  id: string;
  roll_number: string;
  name: string;
  class_id: string;
  section_id: string;
  parent_name: string | null;
  parent_phone: string | null;
  status: 'active' | 'inactive';
}

export interface AttendanceSessionRow {
  id: string;
  session_date: string;
  class_id: string;
  section_id: string;
  submitted_by: string;
  submitted_at: string;
  roster_count: number;
  present_count: number;
  absent_count: number;
  unmarked_count: number;
}

export interface AttendanceRecordRow {
  id: string;
  session_id: string | null;
  student_id: string;
  record_date: string;
  mark: 'present' | 'absent';
  marked_by: string | null;
  marked_at: string;
}

export interface VerificationRow {
  id: string;
  student_id: string;
  verification_date: string;
  status: 'pending' | 'verified-absent' | 'verified-present';
  verified_by: string | null;
  verified_at: string;
}

export interface CallJobRow {
  id: string;
  student_id: string;
  job_date: string;
  status: 'pending' | 'calling' | 'completed' | 'no-answer' | 'cancelled';
  attempts: number;
  last_call_at: string | null;
  note: string;
  // Snapshot frozen at creation; survives later student edits.
  student_name: string;
  class_name: string;
  section: string;
  parent_name: string;
  parent_phone: string;
}

export interface AuditEventRow {
  id: string;
  entity_type: 'verification' | 'call_job' | 'attendance_session' | 'attendance_record' | 'staff' | 'settings' | 'auth';
  entity_id: string;
  action: string;
  actor_id: string | null;
  actor_role: string | null;
  details: string;
  created_at: string;
}

export interface LoginThrottleRow {
  staff_id: string;
  failed_count: number;
  locked_until: string | null;
}

export interface CallNoteRow {
  id: string;
  job_id: string;
  author_id: string | null;
  note: string;
}

export interface SettingsRow {
  id: 'app';
  attendance_deadline: string;
  deadline_grace_minutes: number;
  call_hours_start: string;
  call_hours_end: string;
  max_call_attempts: number;
}

// ---- Typed helpers over the raw D1 binding ----

export class Database {
  constructor(private db: D1Database) {}

  async query<T>(sql: string, ...params: unknown[]): Promise<D1Result<T>> {
    return this.db.prepare(sql).bind(...params).all<T>();
  }

  async first<T>(sql: string, ...params: unknown[]): Promise<T | null> {
    const row = await this.db.prepare(sql).bind(...params).first<T>();
    return row ?? null;
  }

  async run(sql: string, ...params: unknown[]): Promise<D1Result> {
    return this.db.prepare(sql).bind(...params).run();
  }

  batch(statements: D1PreparedStatement[]): Promise<D1Result[]> {
    return this.db.batch(statements);
  }

  prepare(sql: string): D1PreparedStatement {
    return this.db.prepare(sql);
  }

  // Common domain queries used by the API routes.

  getSettings(): Promise<SettingsRow | null> {
    return this.first<SettingsRow>('SELECT * FROM settings WHERE id = ?', 'app');
  }

  getStudentByRoll(classId: string, sectionId: string, roll: string): Promise<StudentRow | null> {
    return this.first<StudentRow>(
      'SELECT * FROM students WHERE class_id = ? AND section_id = ? AND roll_number = ?',
      classId, sectionId, roll
    );
  }

  isSessionSubmitted(date: string, classId: string, sectionId: string): Promise<boolean> {
    return this.first<{ one: 1 }>(
      'SELECT 1 AS one FROM attendance_sessions WHERE session_date = ? AND class_id = ? AND section_id = ?',
      date, classId, sectionId
    ).then((r) => r !== null);
  }

  marksForDate(date: string): Promise<AttendanceRecordRow[]> {
    return this.query<AttendanceRecordRow>(
      'SELECT * FROM attendance_records WHERE record_date = ?',
      date
    ).then((r) => r.results);
  }

  activeCallJobs(date?: string): Promise<CallJobRow[]> {
    const sql = date
      ? 'SELECT * FROM call_jobs WHERE job_date = ? ORDER BY created_at DESC'
      : 'SELECT * FROM call_jobs ORDER BY created_at DESC';
    return (date ? this.query<CallJobRow>(sql, date) : this.query<CallJobRow>(sql)).then((r) => r.results);
  }

  getStaffByEmail(email: string): Promise<StaffRow | null> {
    return this.first<StaffRow>('SELECT * FROM staff WHERE email = ?', email.trim().toLowerCase());
  }

  getStaff(id: string): Promise<StaffRow | null> {
    return this.first<StaffRow>('SELECT id, name, role, email, phone, status, password_hash FROM staff WHERE id = ?', id);
  }

  listStaff(): Promise<Omit<StaffRow, 'password_hash'>[]> {
    return this.query<Omit<StaffRow, 'password_hash'>>(
      'SELECT id, name, role, email, phone, status FROM staff ORDER BY name'
    ).then((r) => r.results);
  }

  /** Throws if the insert violates a constraint. */
  async createStaffWithPassword(id: string, fields: {
    name: string; role: string; email: string; phone: string | null; password_hash: string;
  }): Promise<void> {
    await this.run(
      `INSERT INTO staff (id, name, role, email, phone, status, password_hash) VALUES (?, ?, ?, ?, ?, 'active', ?)`,
      id, fields.name, fields.role, fields.email, fields.phone, fields.password_hash
    );
  }

  // ---- Login throttle ----

  getThrottle(staffId: string): Promise<LoginThrottleRow | null> {
    return this.first<LoginThrottleRow>('SELECT * FROM login_throttle WHERE staff_id = ?', staffId);
  }

  async recordLoginFailure(staffId: string, maxFailures: number, lockoutMs: number): Promise<void> {
    const now = new Date();
    const row = await this.getThrottle(staffId);
    const failed = (row?.failed_count ?? 0) + 1;
    const lockedUntil = failed >= maxFailures
      ? new Date(now.getTime() + lockoutMs).toISOString()
      : row?.locked_until ?? null;
    if (row) {
      await this.run(
        "UPDATE login_throttle SET failed_count = ?, locked_until = ?, updated_at = datetime('now') WHERE staff_id = ?",
        failed, lockedUntil, staffId
      );
    } else {
      await this.run('INSERT INTO login_throttle (staff_id, failed_count, locked_until) VALUES (?, ?, ?)', staffId, failed, lockedUntil);
    }
  }

  resetThrottle(staffId: string): Promise<D1Result> {
    return this.run(
      "UPDATE login_throttle SET failed_count = 0, locked_until = NULL, updated_at = datetime('now') WHERE staff_id = ?",
      staffId
    );
  }

  async clearExpiredLockouts(): Promise<void> {
    await this.run("UPDATE login_throttle SET failed_count = 0, locked_until = NULL WHERE locked_until IS NOT NULL AND locked_until <= ?", new Date().toISOString());
  }

  getStudent(id: string): Promise<StudentRow | null> {
    return this.first<StudentRow>('SELECT * FROM students WHERE id = ?', id);
  }

  getClassSection(id: string): Promise<ClassSectionRow & { archived: number } | null> {
    return this.first<ClassSectionRow & { archived: number }>('SELECT *, archived FROM class_sections WHERE id = ?', id);
  }

  async generateMonthlyFees(
    month: string, amountCents: number, dueDate: string,
    classId: string | null, sectionId: string | null, createdBy: string
  ): Promise<number> {
    // One idempotent INSERT..SELECT: active students in scope, skipping
    // (student, month) rows that already exist. COUNT(*) over an explicit
    // scope match, computed in a single round trip afterwards.
    await this.run(
      `INSERT INTO monthly_fees (id, student_id, fee_month, amount_cents, due_date, status, created_by)
       SELECT 'fee-' || s.id || '-' || ?, s.id, ?, ?, ?, 'not_paid', ?
       FROM students s
       WHERE s.status = 'active'
         AND (? IS NULL OR s.class_id = ?)
         AND (? IS NULL OR s.section_id = ?)
       ON CONFLICT (student_id, fee_month) DO NOTHING`,
      month, month, amountCents, dueDate, createdBy, classId, classId, sectionId, sectionId
    );
    const row = await this.first<{ created: number }>(
      `SELECT COUNT(*) AS created FROM monthly_fees WHERE fee_month = ?`, month
    );
    return row?.created ?? 0;
  }

  getFee(id: string): Promise<{ id: string; fee_month: string; amount_cents: number; due_date: string; status: 'not_paid' | 'paid'; slip_reference: string | null } | null> {
    return this.first('SELECT id, fee_month, amount_cents, due_date, status, slip_reference FROM monthly_fees WHERE id = ?', id);
  }

  getClass(id: string): Promise<ClassRow | null> {
    return this.first<ClassRow>('SELECT * FROM classes WHERE id = ?', id);
  }

  getVerification(studentId: string, date: string): Promise<VerificationRow | null> {
    return this.first<VerificationRow>(
      'SELECT * FROM verifications WHERE student_id = ? AND verification_date = ?',
      studentId, date
    );
  }

  getCallJob(id: string): Promise<CallJobRow | null> {
    return this.first<CallJobRow>('SELECT * FROM call_jobs WHERE id = ?', id);
  }

  /**
   * Idempotent verified-absent handling: creates the call job if none exists,
   * restores a cancelled one (clearing attempts), keeps existing jobs untouched.
   * Snapshots the student's current details at that moment.
   */
  async upsertCallJobForVerifiedAbsent(student: StudentRow, className: string, section: string, date: string): Promise<void> {
    const existing = await this.first<{ status: CallJobRow['status'] }>(
      'SELECT status FROM call_jobs WHERE student_id = ? AND job_date = ?',
      student.id, date
    );
    if (existing?.status === 'cancelled') {
      await this.run(
        "UPDATE call_jobs SET status = 'pending', attempts = 0, note = note || ' [Restored: re-verified absent]' WHERE student_id = ? AND job_date = ?",
        student.id, date
      );
      return;
    }
    if (existing) return; // already pending/calling/completed/no-answer — keep it
    await this.run(
      `INSERT INTO call_jobs (id, student_id, job_date, status, attempts, last_call_at, note,
         student_name, class_name, section, parent_name, parent_phone)
       VALUES (?, ?, ?, 'pending', 0, NULL, '', ?, ?, ?, ?, ?)`,
      crypto.randomUUID(), student.id, date,
      student.name, className, section,
      student.parent_name ?? 'Not provided', student.parent_phone ?? 'Not provided'
    );
  }

  /** Append-only audit write. Never updated or deleted. */
  async audit(
    entityType: AuditEventRow['entity_type'],
    entityId: string,
    action: string,
    actor: { id: string; role: string } | null,
    details: unknown
  ): Promise<void> {
    await this.run(
      'INSERT INTO audit_events (id, entity_type, entity_id, action, actor_id, actor_role, details) VALUES (?, ?, ?, ?, ?, ?, ?)',
      crypto.randomUUID(), entityType, entityId, action,
      actor?.id ?? null, actor?.role ?? null,
      JSON.stringify(details ?? {})
    );
  }
}
