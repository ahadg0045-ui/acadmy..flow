/**
 * AcademyFlow Cloudflare Worker API.
 * All D1 access goes through the typed `Database` wrapper with the `DB` binding.
 * No secrets in code: AUTH_TOKEN_SECRET and FRONTEND_ORIGIN are Worker configuration.
 */
import { Database, type Env, type StaffRow, type StudentRow } from './db';
import {
  authenticate, errorResponse, hashPassword, issueToken, json, preflight, requireRole,
  verifyPassword, withCors, type AuthUser,
} from './auth';

type Role = AuthUser['role'];
type Handler = (ctx: RequestContext) => Promise<Response>;

interface RequestContext {
  request: Request;
  env: Env;
  db: Database;
  url: URL;
  user: AuthUser | null;
  params: Record<string, string>;
}

interface RouteDef {
  method: string;
  pattern: RegExp;
  handler: Handler;
  roles?: Role[]; // presence requires auth; listed roles are allowed
}

const ALL_ROLES: Role[] = ['Attendance Tracker', 'Call Centre Operator', 'Administrator'];
const TRACKER_ONLY: Role[] = ['Attendance Tracker', 'Administrator'];
const OPERATOR_ONLY: Role[] = ['Call Centre Operator', 'Administrator'];
const ADMIN_ONLY: Role[] = ['Administrator'];

// Login throttle policy: lock the account for 15 minutes after 5 failed attempts.
const LOGIN_MAX_FAILURES = 5;
const LOGIN_LOCKOUT_MS = 15 * 60 * 1000;

const routes: RouteDef[] = [
  { method: 'GET', pattern: /^\/api\/health$/, handler: async () => json({ ok: true }) },

  // Auth
  { method: 'POST', pattern: /^\/api\/auth\/login$/, handler: login },

  // Students — read for all staff, writes for trackers/admins
  { method: 'GET', pattern: /^\/api\/classes$/, handler: listClasses, roles: ALL_ROLES },
  { method: 'GET', pattern: /^\/api\/class-sections$/, handler: listClassSections, roles: ALL_ROLES },
  { method: 'GET', pattern: /^\/api\/students$/, handler: listStudents, roles: ALL_ROLES },
  { method: 'POST', pattern: /^\/api\/students$/, handler: createStudent, roles: TRACKER_ONLY },
  { method: 'PATCH', pattern: /^\/api\/students\/(?<id>[\w-]+)$/, handler: updateStudent, roles: TRACKER_ONLY },
  { method: 'DELETE', pattern: /^\/api\/students\/(?<id>[\w-]+)$/, handler: deleteStudent, roles: ADMIN_ONLY },

  // Attendance
  { method: 'GET', pattern: /^\/api\/attendance\/(?<date>\d{4}-\d{2}-\d{2})$/, handler: marksForDate, roles: ALL_ROLES },
  { method: 'PUT', pattern: /^\/api\/attendance\/(?<date>\d{4}-\d{2}-\d{2})\/marks$/, handler: setMarks, roles: TRACKER_ONLY },
  { method: 'POST', pattern: /^\/api\/attendance\/(?<date>\d{4}-\d{2}-\d{2})\/sessions$/, handler: submitSession, roles: TRACKER_ONLY },
  { method: 'GET', pattern: /^\/api\/sessions\/(?<date>\d{4}-\d{2}-\d{2})$/, handler: sessionsForDate, roles: ALL_ROLES },

  // Verifications
  { method: 'PUT', pattern: /^\/api\/verifications\/(?<date>\d{4}-\d{2}-\d{2})\/(?<studentId>[\w-]+)$/, handler: setVerification, roles: TRACKER_ONLY },

  // Call jobs — operators work the queue; trackers/admins can view
  { method: 'GET', pattern: /^\/api\/call-jobs$/, handler: callJobs, roles: ALL_ROLES },
  { method: 'PATCH', pattern: /^\/api\/call-jobs\/(?<id>[\w-]+)$/, handler: updateCallJob, roles: OPERATOR_ONLY },
  { method: 'GET', pattern: /^\/api\/call-jobs\/(?<id>[\w-]+)\/events$/, handler: callJobEvents, roles: ALL_ROLES },

  // Analytics — aggregated attendance + call statistics (all staff roles may read)
  { method: 'GET', pattern: /^\/api\/analytics$/, handler: analytics, roles: ALL_ROLES },

  // Monthly fees — all roles read; only admins create/verify (trackers view only)
  { method: 'GET', pattern: /^\/api\/fees$/, handler: listFees, roles: ALL_ROLES },
  { method: 'POST', pattern: /^\/api\/fees\/generate$/, handler: generateFees, roles: ADMIN_ONLY },
  { method: 'PATCH', pattern: /^\/api\/fees\/(?<id>[\w-]+)$/, handler: updateFee, roles: ADMIN_ONLY },
  { method: 'PUT', pattern: /^\/api\/fees\/(?<id>[\w-]+)\/verify$/, handler: verifyFee, roles: ADMIN_ONLY },

  // Class/section archiving — admin only; soft archive, never delete
  { method: 'PUT', pattern: /^\/api\/classes\/(?<id>[\w-]+)\/archive$/, handler: archiveClass, roles: ADMIN_ONLY },
  { method: 'PUT', pattern: /^\/api\/class-sections\/(?<id>[\w-]+)\/archive$/, handler: archiveSection, roles: ADMIN_ONLY },

  // Staff management — admin only; password provisioning/reset included.
  { method: 'GET', pattern: /^\/api\/staff$/, handler: listStaff, roles: ADMIN_ONLY },
  { method: 'POST', pattern: /^\/api\/staff$/, handler: createStaff, roles: ADMIN_ONLY },
  { method: 'PATCH', pattern: /^\/api\/staff\/(?<id>[\w-]+)$/, handler: updateStaff, roles: ADMIN_ONLY },
  { method: 'PUT', pattern: /^\/api\/staff\/(?<id>[\w-]+)\/password$/, handler: resetStaffPassword, roles: ADMIN_ONLY },

  // Settings — admin only
  { method: 'GET', pattern: /^\/api\/settings$/, handler: getSettings, roles: ALL_ROLES },
  { method: 'PUT', pattern: /^\/api\/settings$/, handler: updateSettings, roles: ADMIN_ONLY },
];

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return preflight(env, request);

    const url = new URL(request.url);
    const db = new Database(env.DB);
    const user = await authenticate(request, env);

    for (const route of routes) {
      const match = url.pathname.match(route.pattern);
      if (!match || route.method !== request.method) continue;

      if (route.roles) {
        if (!user) return withCors(errorResponse('Unauthorized', 401), env, request);
        const denied = requireRole(user, ...route.roles);
        if (denied) return withCors(denied, env, request);
      }

      try {
        const res = await route.handler({
          request, env, db, url, user,
          params: match.groups ?? {},
        });
        return withCors(res, env, request);
      } catch {
        // Log server-side; return a generic message to the client.
        console.error('handler error', url.pathname);
        return withCors(errorResponse('Internal server error', 500), env, request);
      }
    }

    return withCors(errorResponse('Not found', 404), env, request);
  },
} satisfies ExportedHandler<Env>;

// ---- Helpers ----

async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}

function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

/** Resolve the display class name + section for a student row. */
async function classLabel(db: Database, student: StudentRow): Promise<{ className: string; section: string }> {
  const section = await db.getClassSection(student.section_id);
  const cls = await db.getClass(student.class_id);
  return { className: cls?.name ?? '', section: section?.section ?? '' };
}

// ---- Auth ----

async function login({ request, env, db }: RequestContext): Promise<Response> {
  const body = await readJson<{ email?: unknown; password?: unknown }>(request);
  if (!isNonEmptyString(body?.email) || !isNonEmptyString(body?.password)) {
    return errorResponse('Email and password are required', 400);
  }

  const staff = await db.getStaffByEmail(body.email);

  // Rate limiting: clear expired lockouts, then reject locked accounts.
  await db.clearExpiredLockouts();
  if (staff) {
    const throttle = await db.getThrottle(staff.id);
    if (throttle?.locked_until && new Date(throttle.locked_until) > new Date()) {
      return errorResponse('Too many failed attempts. Try again later.', 429);
    }
  }

  // Same generic error whether the email or password is wrong (no user enumeration).
  if (!staff?.password_hash || !(await verifyPassword(body.password, staff.password_hash))) {
    if (staff) await db.recordLoginFailure(staff.id, LOGIN_MAX_FAILURES, LOGIN_LOCKOUT_MS);
    return errorResponse('Invalid email or password', 401);
  }
  if (staff.status !== 'active') {
    return errorResponse('This account is inactive. Ask an administrator to reactivate it.', 403);
  }

  await db.resetThrottle(staff.id);
  const token = await issueToken(staff.id, staff.token_version, env.AUTH_TOKEN_SECRET);
  await db.audit('auth', staff.id, 'auth.login', { id: staff.id, role: staff.role }, {});
  return json({ token, user: { id: staff.id, name: staff.name, role: staff.role } });
}

// ---- Staff provisioning (admin only) ----

interface StaffPayload {
  name?: unknown;
  role?: unknown;
  email?: unknown;
  phone?: unknown;
}

interface PasswordPayload {
  password?: unknown;
}

const VALID_ROLES: Role[] = ['Attendance Tracker', 'Call Centre Operator', 'Administrator'];

/** Minimum length + at least one letter and one digit. */
function isAcceptablePassword(v: unknown): v is string {
  return typeof v === 'string' && v.length >= 10 && /[a-zA-Z]/.test(v) && /\d/.test(v);
}

async function listStaff({ db }: RequestContext): Promise<Response> {
  // Password hashes never leave the server.
  return json(await db.listStaff());
}

async function createStaff({ request, db, user }: RequestContext): Promise<Response> {
  const body = await readJson<StaffPayload & { password?: unknown }>(request);
  if (!body || !isNonEmptyString(body.name) || !isNonEmptyString(body.email)
    || typeof body.role !== 'string' || !VALID_ROLES.includes(body.role as Role)) {
    return errorResponse('name, email and a valid role are required', 400);
  }
  if (!isAcceptablePassword(body.password)) {
    return errorResponse('Password must be at least 10 characters with letters and digits', 400);
  }

  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(body.password);
  try {
    await db.createStaffWithPassword(id, {
      name: body.name.trim(),
      role: body.role,
      email: body.email.trim().toLowerCase(),
      phone: isNonEmptyString(body.phone) ? body.phone.trim() : null,
      password_hash: passwordHash,
    });
  } catch {
    return errorResponse('Could not create staff member (email already exists, or invalid role)', 409);
  }
  await db.audit('staff', id, 'staff.create', { id: user!.id, role: user!.role }, { email: body.email.trim().toLowerCase(), role: body.role });
  return json({ id }, 201);
}

interface StaffPatch {
  name?: unknown;
  role?: unknown;
  email?: unknown;
  phone?: unknown;
  status?: unknown;
}

async function updateStaff({ request, db, user, params }: RequestContext): Promise<Response> {
  const target = await db.getStaff(params.id);
  if (!target) return errorResponse('Staff member not found', 404);

  const body = await readJson<StaffPatch>(request);
  if (!body) return errorResponse('Invalid request body', 400);

  const next = {
    name: isNonEmptyString(body.name) ? body.name.trim() : target.name,
    role: typeof body.role === 'string' && VALID_ROLES.includes(body.role as Role) ? body.role : target.role,
    email: isNonEmptyString(body.email) ? body.email.trim().toLowerCase() : target.email,
    phone: isNonEmptyString(body.phone) ? body.phone.trim() : target.phone,
    status: body.status === 'on-leave' ? 'on-leave' : body.status === 'active' ? 'active' : target.status,
  };
  try {
    await db.run(
      'UPDATE staff SET name = ?, role = ?, email = ?, phone = ?, status = ? WHERE id = ?',
      next.name, next.role, next.email, next.phone, next.status, params.id
    );
  } catch {
    return errorResponse('Could not update staff member (email already exists, or invalid role)', 409);
  }
  await db.audit('staff', params.id, 'staff.update', { id: user!.id, role: user!.role }, { from: target.name, to: next.name });
  return json({ ok: true });
}

async function resetStaffPassword({ request, db, user, params }: RequestContext): Promise<Response> {
  const target = await db.getStaff(params.id);
  if (!target) return errorResponse('Staff member not found', 404);

  const body = await readJson<PasswordPayload>(request);
  if (!isAcceptablePassword(body?.password)) {
    return errorResponse('Password must be at least 10 characters with letters and digits', 400);
  }

  const passwordHash = await hashPassword(body.password);
  // Bump token_version so every token issued before the reset stops verifying.
  await db.run(
    'UPDATE staff SET password_hash = ?, token_version = token_version + 1 WHERE id = ?',
    passwordHash, params.id
  );
  // Invalidate any active sessions by force-locking nothing but recording the reset;
  // tokens remain valid until expiry — see report note on token revocation.
  await db.resetThrottle(params.id);
  await db.audit('staff', params.id, 'staff.password_reset', { id: user!.id, role: user!.role }, {});
  return json({ ok: true });
}

// ---- Students ----

interface StudentPayload {
  roll_number?: unknown;
  name?: unknown;
  class_id?: unknown;
  section_id?: unknown;
  parent_name?: unknown;
  parent_phone?: unknown;
  status?: unknown;
}

interface CreateStudentPayload extends StudentPayload {
  password?: unknown;
}

interface ArchivePayload {
  archived?: unknown;
}

async function listClasses({ db }: RequestContext): Promise<Response> {
  const rows = await db.query('SELECT * FROM classes WHERE archived = 0 ORDER BY name');
  return json(rows.results);
}

async function listClassSections({ db }: RequestContext): Promise<Response> {
  const rows = await db.query('SELECT * FROM class_sections WHERE archived = 0 ORDER BY class_id, section');
  return json(rows.results);
}

async function archiveClass({ request, db, user, params }: RequestContext): Promise<Response> {
  const body = await readJson<ArchivePayload>(request);
  const archived = body?.archived === true ? 1 : body?.archived === false ? 0 : null;
  if (archived === null) return errorResponse('archived (true/false) is required', 400);
  const existing = await db.getClass(params.id);
  if (!existing) return errorResponse('Class not found', 404);
  await db.run('UPDATE classes SET archived = ? WHERE id = ?', archived, params.id);
  await db.audit('staff', params.id, archived ? 'class.archive' : 'class.unarchive', { id: user!.id, role: user!.role }, { class: existing.name });
  return json({ ok: true });
}

async function archiveSection({ request, db, user, params }: RequestContext): Promise<Response> {
  const body = await readJson<ArchivePayload>(request);
  const archived = body?.archived === true ? 1 : body?.archived === false ? 0 : null;
  if (archived === null) return errorResponse('archived (true/false) is required', 400);
  const existing = await db.getClassSection(params.id);
  if (!existing) return errorResponse('Section not found', 404);
  await db.run('UPDATE class_sections SET archived = ? WHERE id = ?', archived, params.id);
  await db.audit('staff', params.id, archived ? 'section.archive' : 'section.unarchive', { id: user!.id, role: user!.role }, { section: existing.section });
  return json({ ok: true });
}

// ---- Monthly fees ----

interface RawFee {
  id: string; student_id: string; fee_month: string; amount_cents: number;
  due_date: string; status: 'not_paid' | 'paid'; slip_reference: string | null;
  paid_at: string | null; paid_by: string | null; paid_by_name?: string | null;
  student_name: string; roll_number: string; class_name: string; section: string;
}

interface GeneratePayload {
  fee_month?: unknown;       // 'YYYY-MM'
  amount_cents?: unknown;
  due_date?: unknown;
  class_id?: unknown;        // optional scope
  section_id?: unknown;      // optional scope
}

interface FeePatch {
  amount_cents?: unknown;
  due_date?: unknown;
  slip_reference?: unknown;
}

interface VerifyPayload {
  slip_reference?: unknown;
}

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

async function listFees({ db, url }: RequestContext): Promise<Response> {
  const month = url.searchParams.get('month');
  const studentId = url.searchParams.get('student_id');
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (month && MONTH.test(month)) { clauses.push('f.fee_month = ?'); params.push(month); }
  if (studentId) { clauses.push('f.student_id = ?'); params.push(studentId); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = await db.query<RawFee>(
    `SELECT f.id, f.student_id, f.fee_month, f.amount_cents, f.due_date, f.status,
       f.slip_reference, f.paid_at, f.paid_by, st.name AS paid_by_name,
       s.name AS student_name, s.roll_number, c.name AS class_name, sec.section
     FROM monthly_fees f
     JOIN students s ON s.id = f.student_id
     JOIN classes c ON c.id = s.class_id
     JOIN class_sections sec ON sec.id = s.section_id
     LEFT JOIN staff st ON st.id = f.paid_by
     ${where}
     ORDER BY f.fee_month DESC, s.roll_number`,
    ...params
  );
  return json(rows.results);
}

/** Create unpaid fee rows for every ACTIVE student in scope for the month. Idempotent. */
async function generateFees({ request, db, user }: RequestContext): Promise<Response> {
  const body = await readJson<GeneratePayload>(request);
  const month = typeof body?.fee_month === 'string' ? body.fee_month : '';
  const amount = Number(body?.amount_cents);
  const due = typeof body?.due_date === 'string' ? body.due_date : '';
  if (!MONTH.test(month)) return errorResponse('fee_month must be YYYY-MM', 400);
  if (!Number.isInteger(amount) || amount <= 0) return errorResponse('amount_cents must be a positive integer', 400);
  if (!DATE.test(due)) return errorResponse('due_date must be YYYY-MM-DD', 400);
  const classId = isNonEmptyString(body?.class_id) ? body.class_id : null;
  const sectionId = isNonEmptyString(body?.section_id) ? body.section_id : null;

  const created = await db.generateMonthlyFees(month, amount, due, classId, sectionId, user!.id);
  await db.audit('staff', month, 'fees.generate', { id: user!.id, role: user!.role }, { month, created });
  return json({ created }, 201);
}

async function updateFee({ request, db, user, params }: RequestContext): Promise<Response> {
  const fee = await db.getFee(params.id);
  if (!fee) return errorResponse('Fee record not found', 404);
  const body = await readJson<FeePatch>(request);
  if (!body) return errorResponse('Invalid request body', 400);

  const amount = Number.isInteger(body.amount_cents) && Number(body.amount_cents) > 0
    ? Number(body.amount_cents) : fee.amount_cents;
  const due = typeof body.due_date === 'string' && DATE.test(body.due_date) ? body.due_date : fee.due_date;
  const slip = isNonEmptyString(body.slip_reference) ? body.slip_reference.trim() : fee.slip_reference;
  if (fee.status === 'paid') return errorResponse('Paid fees cannot be edited; undo the payment first', 409);
  await db.run(
    'UPDATE monthly_fees SET amount_cents = ?, due_date = ?, slip_reference = ? WHERE id = ?',
    amount, due, slip, params.id
  );
  await db.audit('staff', params.id, 'fees.update', { id: user!.id, role: user!.role }, { amount, due });
  return json({ ok: true });
}

/** Mark as paid. Records who verified and preserves payment history. */
async function verifyFee({ request, db, user, params }: RequestContext): Promise<Response> {
  const fee = await db.getFee(params.id);
  if (!fee) return errorResponse('Fee record not found', 404);
  const body = await readJson<VerifyPayload>(request);
  const slip = isNonEmptyString(body?.slip_reference) ? body.slip_reference.trim() : fee.slip_reference;

  await db.run(
    `UPDATE monthly_fees SET status = 'paid', paid_at = datetime('now'), paid_by = ?, slip_reference = ? WHERE id = ?`,
    user!.id, slip, params.id
  );
  await db.audit('staff', params.id, 'fees.paid', { id: user!.id, role: user!.role }, { month: fee.fee_month, slip });
  return json({ ok: true });
}

async function listStudents({ db }: RequestContext): Promise<Response> {
  const rows = await db.query(
    'SELECT id, roll_number, name, class_id, section_id, parent_name, parent_phone, status FROM students ORDER BY roll_number'
  );
  return json(rows.results);
}

async function createStudent({ request, db, user }: RequestContext): Promise<Response> {
  const body = await readJson<StudentPayload>(request);
  if (!body || !isNonEmptyString(body.roll_number) || !isNonEmptyString(body.name)
    || !isNonEmptyString(body.class_id) || !isNonEmptyString(body.section_id)) {
    return errorResponse('roll_number, name, class_id and section_id are required', 400);
  }
  const status = body.status === 'inactive' ? 'inactive' : 'active';
  const id = crypto.randomUUID();
  try {
    await db.run(
      `INSERT INTO students (id, roll_number, name, class_id, section_id, parent_name, parent_phone, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      id, body.roll_number.trim(), body.name.trim(), body.class_id, body.section_id,
      isNonEmptyString(body.parent_name) ? body.parent_name.trim() : null,
      isNonEmptyString(body.parent_phone) ? body.parent_phone.trim() : null,
      status
    );
  } catch {
    return errorResponse('Could not create student (duplicate roll number for this class/section, or invalid class/section)', 409);
  }
  await db.audit('staff', id, 'student.create', { id: user!.id, role: user!.role }, { roll_number: body.roll_number });
  return json({ id }, 201);
}

async function updateStudent({ request, db, user, params }: RequestContext): Promise<Response> {
  const existing = await db.getStudent(params.id);
  if (!existing) return errorResponse('Student not found', 404);

  const body = await readJson<StudentPayload>(request);
  if (!body) return errorResponse('Invalid request body', 400);

  const next = {
    roll_number: isNonEmptyString(body.roll_number) ? body.roll_number.trim() : existing.roll_number,
    name: isNonEmptyString(body.name) ? body.name.trim() : existing.name,
    class_id: isNonEmptyString(body.class_id) ? body.class_id : existing.class_id,
    section_id: isNonEmptyString(body.section_id) ? body.section_id : existing.section_id,
    parent_name: isNonEmptyString(body.parent_name) ? body.parent_name.trim() : existing.parent_name,
    parent_phone: isNonEmptyString(body.parent_phone) ? body.parent_phone.trim() : existing.parent_phone,
    status: body.status === 'inactive' || body.status === 'active' ? body.status : existing.status,
  };
  try {
    await db.run(
      `UPDATE students SET roll_number = ?, name = ?, class_id = ?, section_id = ?,
         parent_name = ?, parent_phone = ?, status = ? WHERE id = ?`,
      next.roll_number, next.name, next.class_id, next.section_id,
      next.parent_name, next.parent_phone, next.status, params.id
    );
  } catch {
    return errorResponse('Could not update student (duplicate roll number for this class/section, or invalid class/section)', 409);
  }
  await db.audit('staff', params.id, 'student.update', { id: user!.id, role: user!.role }, { from: existing, to: next });
  return json({ ok: true });
}

async function deleteStudent({ db, user, params }: RequestContext): Promise<Response> {
  const existing = await db.getStudent(params.id);
  if (!existing) return errorResponse('Student not found', 404);
  try {
    await db.run('DELETE FROM students WHERE id = ?', params.id);
  } catch {
    return errorResponse('Could not delete student (attendance history references this student)', 409);
  }
  await db.audit('staff', params.id, 'student.delete', { id: user!.id, role: user!.role }, { roll_number: existing.roll_number });
  return json({ ok: true });
}

// ---- Attendance ----

async function marksForDate({ db, params }: RequestContext): Promise<Response> {
  const rows = await db.marksForDate(params.date);
  return json(rows);
}

interface MarksPayload {
  marks?: unknown; // { studentId: 'present' | 'absent' }
}

async function setMarks({ request, db, user, params }: RequestContext): Promise<Response> {
  const body = await readJson<MarksPayload>(request);
  const marks = body?.marks;
  if (!marks || typeof marks !== 'object') return errorResponse('marks object is required', 400);

  const entries = Object.entries(marks as Record<string, unknown>).filter(([sid, mark]) =>
    isNonEmptyString(sid) && (mark === 'present' || mark === 'absent')
  );
  if (entries.length === 0) return errorResponse('No valid marks provided', 400);

  // Lockout is enforced by DB triggers, but check first for a clean 409.
  for (const [studentId] of entries) {
    const student = await db.getStudent(studentId);
    if (!student) return errorResponse('Unknown student in marks', 400);
    if (await db.isSessionSubmitted(params.date, student.class_id, student.section_id)) {
      return errorResponse('Attendance is locked for this class and section', 409);
    }
  }

  // Transactional write: all marks are stored, or none are. A session submitted
  // concurrently trips the DB lockout trigger, which surfaces as a 409 below.
  try {
    const statements = entries.map(([studentId, mark]) =>
      db.prepare(
        `INSERT INTO attendance_records (id, student_id, record_date, mark, marked_by)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (student_id, record_date)
         DO UPDATE SET mark = excluded.mark, marked_by = excluded.marked_by, marked_at = datetime('now')`
      ).bind(crypto.randomUUID(), studentId, params.date, mark as string, user!.id)
    );
    await db.batch(statements);
  } catch {
    const stillUnlocked = await Promise.all(
      entries.map(async ([studentId]) => {
        const student = await db.getStudent(studentId);
        return student ? !(await db.isSessionSubmitted(params.date, student.class_id, student.section_id)) : true;
      })
    );
    if (stillUnlocked.some((unlocked) => !unlocked)) {
      return errorResponse('Attendance is locked for this class and section', 409);
    }
    return errorResponse('Could not save attendance marks', 500);
  }
  await db.audit('attendance_record', params.date, 'attendance.set_marks', { id: user!.id, role: user!.role }, { count: entries.length });
  return json({ ok: true, count: entries.length });
}

interface SubmitPayload {
  class_id?: unknown;
  section_id?: unknown;
  roster_count?: unknown;
  present_count?: unknown;
  absent_count?: unknown;
  unmarked_count?: unknown;
}

async function submitSession({ request, db, user, params }: RequestContext): Promise<Response> {
  const body = await readJson<SubmitPayload>(request);
  if (!body || !isNonEmptyString(body.class_id) || !isNonEmptyString(body.section_id)) {
    return errorResponse('class_id and section_id are required', 400);
  }
  const roster = Number(body.roster_count);
  const present = Number(body.present_count ?? 0);
  const absent = Number(body.absent_count ?? 0);
  const unmarked = Number(body.unmarked_count ?? 0);
  if (![roster, present, absent, unmarked].every((n) => Number.isInteger(n) && n >= 0)) {
    return errorResponse('Counts must be non-negative integers', 400);
  }
  if (await db.isSessionSubmitted(params.date, body.class_id, body.section_id)) {
    return errorResponse('Session already submitted for this date, class and section', 409);
  }

  const id = crypto.randomUUID();
  try {
    await db.run(
      `INSERT INTO attendance_sessions (id, session_date, class_id, section_id, submitted_by,
         roster_count, present_count, absent_count, unmarked_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id, params.date, body.class_id, body.section_id, user!.id,
      roster, present, absent, unmarked
    );
  } catch {
    return errorResponse('Could not submit session (incomplete counts or already submitted)', 409);
  }

  // Link the submitted marks to the session for the audit trail.
  await db.run(
    `UPDATE attendance_records SET session_id = ?
     WHERE record_date = ? AND student_id IN (SELECT id FROM students WHERE class_id = ? AND section_id = ?)`,
    id, params.date, body.class_id, body.section_id
  );
  await db.audit('attendance_session', id, 'session.submit', { id: user!.id, role: user!.role }, {
    date: params.date, class_id: body.class_id, section_id: body.section_id, roster, present, absent, unmarked,
  });
  return json({ id }, 201);
}

async function sessionsForDate({ db, params }: RequestContext): Promise<Response> {
  const rows = await db.query('SELECT * FROM attendance_sessions WHERE session_date = ?', params.date);
  return json(rows.results);
}

// ---- Verifications ----

interface VerificationPayload {
  status?: unknown; // 'pending' | 'verified-absent' | 'verified-present'
}

async function setVerification({ request, db, user, params }: RequestContext): Promise<Response> {
  const body = await readJson<VerificationPayload>(request);
  const status = body?.status;
  if (status !== 'pending' && status !== 'verified-absent' && status !== 'verified-present') {
    return errorResponse('status must be pending, verified-absent or verified-present', 400);
  }
  const student = await db.getStudent(params.studentId);
  if (!student) return errorResponse('Student not found', 404);

  const existing = await db.getVerification(params.studentId, params.date);
  try {
    if (existing) {
      await db.run(
        `UPDATE verifications SET status = ?, verified_by = ?, verified_at = datetime('now')
         WHERE student_id = ? AND verification_date = ?`,
        status, user!.id, params.studentId, params.date
      );
    } else {
      await db.run(
        'INSERT INTO verifications (id, student_id, verification_date, status, verified_by) VALUES (?, ?, ?, ?, ?)',
        crypto.randomUUID(), params.studentId, params.date, status, user!.id
      );
    }
  } catch {
    return errorResponse('Could not save verification', 409);
  }

  // INSERT as verified-absent and UPDATE to verified-absent both create/restore jobs.
  if (status === 'verified-absent') {
    const { className, section } = await classLabel(db, student);
    await db.upsertCallJobForVerifiedAbsent(student, className, section, params.date);
  }
  // Undo (verified-absent -> anything else): the DB trigger cancels a pending job;
  // a job already started or completed is historical and stays as is.

  await db.audit('verification', `${params.studentId}:${params.date}`,
    existing ? 'verification.update' : 'verification.create',
    { id: user!.id, role: user!.role },
    { from: existing?.status ?? null, to: status }
  );
  return json({ ok: true });
}

// ---- Call jobs ----

async function callJobs({ db, url }: RequestContext): Promise<Response> {
  const date = url.searchParams.get('date') ?? undefined;
  const rows = await db.activeCallJobs(date);
  return json(rows);
}

interface CallJobPatch {
  status?: unknown;
  note?: unknown;
}

async function updateCallJob({ request, db, user, params }: RequestContext): Promise<Response> {
  const job = await db.getCallJob(params.id);
  if (!job) return errorResponse('Call job not found', 404);

  const body = await readJson<CallJobPatch>(request);
  if (!body) return errorResponse('Invalid request body', 400);

  const VALID = ['pending', 'calling', 'completed', 'no-answer', 'cancelled'] as const;
  let status = job.status;
  let attempts = job.attempts;
  let lastCallAt = job.last_call_at;

  if (body.status !== undefined) {
    if (typeof body.status !== 'string' || !VALID.includes(body.status as typeof VALID[number])) {
      return errorResponse('Invalid status', 400);
    }
    status = body.status as typeof VALID[number];
    if (status === 'completed' || status === 'no-answer') {
      attempts += 1;
      lastCallAt = new Date().toISOString();
    } else if (status === 'calling') {
      lastCallAt = new Date().toISOString();
    }
  }

  const note = isNonEmptyString(body.note) ? body.note : job.note;
  try {
    await db.run(
      "UPDATE call_jobs SET status = ?, attempts = ?, last_call_at = ?, note = ? WHERE id = ?",
      status, attempts, lastCallAt, note, params.id
    );
  } catch {
    return errorResponse('Could not update call job', 409);
  }

  await db.audit('call_job', params.id,
    status !== job.status ? `call_job.${status}` : 'call_job.note',
    { id: user!.id, role: user!.role },
    { from: job.status, to: status, attempts, note: note !== job.note ? note : undefined }
  );
  return json({ ok: true });
}

async function callJobEvents({ db, params }: RequestContext): Promise<Response> {
  const rows = await db.query(
    'SELECT * FROM audit_events WHERE entity_type = ? AND entity_id = ? ORDER BY created_at ASC',
    'call_job', params.id
  );
  return json(rows.results);
}

// ---- Analytics ----

/**
 * GET /api/analytics?from=YYYY-MM-DD&to=YYYY-MM-DD[&class_id=...]
 * Returns attendance aggregates (per day, per class, totals) and call-job
 * status counts for the window. Call counts are not class-filtered when the
 * snapshot class names diverge; they are scoped to the date window only.
 */
async function analytics({ db, url }: RequestContext): Promise<Response> {
  const DATE = /^\d{4}-\d{2}-\d{2}$/;
  const to = url.searchParams.get('to') ?? '';
  const from = url.searchParams.get('from') ?? '';
  const classId = url.searchParams.get('class_id') ?? '';
  if (!DATE.test(from) || !DATE.test(to) || from > to) {
    return errorResponse('from and to (YYYY-MM-DD, from <= to) are required', 400);
  }
  // Cap the window to keep aggregation cheap.
  const dayCount = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1;
  if (dayCount > 366) return errorResponse('Date range must be 366 days or fewer', 400);
  if (classId && !(await db.getClass(classId))) {
    return errorResponse('Unknown class_id', 400);
  }

  const classFilter = classId ? 'AND s.class_id = ?' : '';
  const params: unknown[] = classId ? [from, to, classId] : [from, to];

  const totalsRow = await db.first<{ present: number; absent: number }>(
    `SELECT
       SUM(CASE WHEN ar.mark = 'present' THEN 1 ELSE 0 END) AS present,
       SUM(CASE WHEN ar.mark = 'absent' THEN 1 ELSE 0 END) AS absent
     FROM attendance_records ar
     JOIN students s ON s.id = ar.student_id
     WHERE ar.record_date BETWEEN ? AND ? ${classFilter}`,
    ...params
  );

  const daily = await db.query<{ date: string; present: number; absent: number }>(
    `SELECT ar.record_date AS date,
       SUM(CASE WHEN ar.mark = 'present' THEN 1 ELSE 0 END) AS present,
       SUM(CASE WHEN ar.mark = 'absent' THEN 1 ELSE 0 END) AS absent
     FROM attendance_records ar
     JOIN students s ON s.id = ar.student_id
     WHERE ar.record_date BETWEEN ? AND ? ${classFilter}
     GROUP BY ar.record_date ORDER BY ar.record_date`,
    ...params
  );

  const byClass = await db.query<{ class_id: string; class_name: string; present: number; absent: number; roster: number }>(
    `SELECT s.class_id AS class_id, c.name AS class_name,
       SUM(CASE WHEN ar.mark = 'present' THEN 1 ELSE 0 END) AS present,
       SUM(CASE WHEN ar.mark = 'absent' THEN 1 ELSE 0 END) AS absent,
       COUNT(DISTINCT s.id) AS roster
     FROM attendance_records ar
     JOIN students s ON s.id = ar.student_id
     JOIN classes c ON c.id = s.class_id
     WHERE ar.record_date BETWEEN ? AND ? ${classFilter}
     GROUP BY s.class_id, c.name ORDER BY c.name`,
    ...params
  );

  const calls = await db.first<{ pending: number; calling: number; completed: number; no_answer: number; cancelled: number }>(
    `SELECT
       SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
       SUM(CASE WHEN status = 'calling' THEN 1 ELSE 0 END) AS calling,
       SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
       SUM(CASE WHEN status = 'no-answer' THEN 1 ELSE 0 END) AS no_answer,
       SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) AS cancelled
     FROM call_jobs WHERE job_date BETWEEN ? AND ?`,
    from, to
  );

  return json({
    window: { from, to, class_id: classId || null },
    totals: { present: totalsRow?.present ?? 0, absent: totalsRow?.absent ?? 0 },
    daily: daily.results,
    byClass: byClass.results,
    calls: {
      pending: calls?.pending ?? 0,
      calling: calls?.calling ?? 0,
      completed: calls?.completed ?? 0,
      no_answer: calls?.no_answer ?? 0,
      cancelled: calls?.cancelled ?? 0,
    },
  });
}

// ---- Settings ----

async function getSettings({ db }: RequestContext): Promise<Response> {
  const row = await db.getSettings();
  if (!row) return errorResponse('Settings not initialised', 500);
  return json(row);
}

interface SettingsPayload {
  attendance_deadline?: unknown;
  deadline_grace_minutes?: unknown;
  call_hours_start?: unknown;
  call_hours_end?: unknown;
  max_call_attempts?: unknown;
}

async function updateSettings({ request, db, user }: RequestContext): Promise<Response> {
  const current = await db.getSettings();
  if (!current) return errorResponse('Settings not initialised', 500);

  const body = await readJson<SettingsPayload>(request);
  if (!body) return errorResponse('Invalid request body', 400);

  const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
  const next = {
    attendance_deadline: isNonEmptyString(body.attendance_deadline) && TIME.test(body.attendance_deadline)
      ? body.attendance_deadline : current.attendance_deadline,
    deadline_grace_minutes: Number.isInteger(body.deadline_grace_minutes) && Number(body.deadline_grace_minutes) >= 0
      ? Number(body.deadline_grace_minutes) : current.deadline_grace_minutes,
    call_hours_start: isNonEmptyString(body.call_hours_start) && TIME.test(body.call_hours_start)
      ? body.call_hours_start : current.call_hours_start,
    call_hours_end: isNonEmptyString(body.call_hours_end) && TIME.test(body.call_hours_end)
      ? body.call_hours_end : current.call_hours_end,
    max_call_attempts: Number.isInteger(body.max_call_attempts) && Number(body.max_call_attempts) >= 0
      ? Number(body.max_call_attempts) : current.max_call_attempts,
  };
  await db.run(
    `UPDATE settings SET attendance_deadline = ?, deadline_grace_minutes = ?,
       call_hours_start = ?, call_hours_end = ?, max_call_attempts = ? WHERE id = 'app'`,
    next.attendance_deadline, next.deadline_grace_minutes,
    next.call_hours_start, next.call_hours_end, next.max_call_attempts
  );
  await db.audit('settings', 'app', 'settings.update', { id: user!.id, role: user!.role }, { from: current, to: next });
  return json(next);
}
