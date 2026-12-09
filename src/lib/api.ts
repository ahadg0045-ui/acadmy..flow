/**
 * Typed API client for the AcademyFlow Cloudflare Worker.
 * - Base URL comes from VITE_API_URL (build-time env, not a secret — the URL is public).
 * - Auth token is held in memory/localStorage and sent as a Bearer header.
 * - Responses are mapped from snake_case DB rows to the app's camelCase types.
 * - Offline/network failures surface as ApiError with kind 'network'.
 */
import type {
  AttendanceMark, AttendanceSession, AppSettings, CallJob, CallStatus, FeeRecord, FeeStatus,
  StaffMember, StaffRole, Student, VerificationStatus,
} from '../types';

export interface AnalyticsWindow { from: string; to: string; class_id: string | null }

export interface AnalyticsDailyPoint { date: string; present: number; absent: number }

export interface AnalyticsClassRow {
  class_id: string; class_name: string; present: number; absent: number; roster: number;
}

export interface AnalyticsCallStats {
  pending: number; calling: number; completed: number; no_answer: number; cancelled: number;
}

export interface AnalyticsResponse {
  window: AnalyticsWindow;
  totals: { present: number; absent: number };
  daily: AnalyticsDailyPoint[];
  byClass: AnalyticsClassRow[];
  calls: AnalyticsCallStats;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public kind: 'network' | 'server' = 'server') {
    super(message);
  }
}

// ---- Raw (snake_case) response shapes from the Worker ----

interface RawStudent {
  id: string; roll_number: string; name: string; class_id: string; section_id: string;
  parent_name: string | null; parent_phone: string | null; status: 'active' | 'inactive';
}

interface RawClass {
  id: string; name: string; class_teacher: string | null; room: string | null;
}

interface RawSection {
  id: string; class_id: string; section: string;
}

interface RawSession {
  id: string; session_date: string; class_id: string; section_id: string;
  submitted_by: string; submitted_at: string;
  roster_count: number; present_count: number; absent_count: number; unmarked_count: number;
}

interface RawStaff {
  id: string; name: string; role: string; email: string; phone: string | null; status: string;
}

interface RawCallJob {
  id: string; student_id: string; job_date: string;
  status: CallStatus; attempts: number; last_call_at: string | null; note: string;
  student_name: string; class_name: string; section: string;
  parent_name: string; parent_phone: string;
}

interface RawSettings {
  attendance_deadline: string; deadline_grace_minutes: number;
  call_hours_start: string; call_hours_end: string; max_call_attempts: number;
}

interface RawMark {
  id: string; student_id: string; record_date: string; mark: AttendanceMark;
}

interface RawFee {
  id: string; student_id: string; fee_month: string; amount_cents: number;
  due_date: string; status: FeeStatus; slip_reference: string | null;
  paid_at: string | null; paid_by: string | null; paid_by_name: string | null;
  student_name: string; roll_number: string; class_name: string; section: string;
}

function mapFee(r: RawFee): FeeRecord {
  return {
    id: r.id,
    studentId: r.student_id,
    studentName: r.student_name,
    rollNumber: r.roll_number,
    className: r.class_name,
    section: r.section,
    feeMonth: r.fee_month,
    amountCents: r.amount_cents,
    dueDate: r.due_date,
    status: r.status,
    slipReference: r.slip_reference,
    paidAt: r.paid_at,
    paidByName: r.paid_by_name ?? null,
  };
}

// ---- mappers: DB shape -> app shape ----

function mapStudent(r: RawStudent): Student {
  // The client pre-loads the class directory; id -> name resolution happens
  // through it. Raw ids are shown only as a last-resort fallback.
  const dir = directoryRef?.value;
  const cls = dir?.classes.find((c) => c.id === r.class_id);
  const sec = dir?.classes.find((c) => c.sectionId === r.section_id);
  return {
    id: r.id,
    rollNumber: r.roll_number,
    name: r.name,
    className: cls?.name ?? r.class_id,
    section: sec?.section ?? r.section_id,
    parentName: r.parent_name ?? 'Not provided',
    parentPhone: r.parent_phone ?? 'Not provided',
    status: r.status,
  };
}

// Module-scoped pointer so mappers can resolve ids without threading a parameter
// through every call. Refreshed by loadDirectory() via the client's dirRef.
let directoryRef: { value: ClassDirectory | null } = { value: null };

export function bindDirectoryRef(client: ApiClient): void {
  directoryRef = client.dirRef;
}

function mapSession(r: RawSession, classes: ClassDirectory): AttendanceSession {
  return {
    id: r.id,
    date: r.session_date,
    className: classes.className(r.class_id),
    section: classes.sectionName(r.section_id),
    submittedBy: r.submitted_by,
    submittedAt: r.submitted_at,
    totals: {
      present: r.present_count,
      absent: r.absent_count,
      unmarked: r.unmarked_count,
      roster: r.roster_count,
    },
  };
}

function mapStaff(r: RawStaff): StaffMember {
  return {
    id: r.id,
    name: r.name,
    role: r.role as StaffRole,
    email: r.email,
    phone: r.phone ?? '',
    status: r.status === 'on-leave' ? 'on-leave' : 'active',
  };
}

function mapCallJob(r: RawCallJob): CallJob {
  return {
    id: r.id,
    studentId: r.student_id,
    studentName: r.student_name,
    className: r.class_name,
    section: r.section,
    parentName: r.parent_name,
    parentPhone: r.parent_phone,
    status: r.status,
    attempts: r.attempts,
    lastCallTime: r.last_call_at,
    note: r.note,
  };
}

function mapSettings(r: RawSettings): AppSettings {
  return {
    attendanceDeadline: r.attendance_deadline,
    deadlineGraceMinutes: String(r.deadline_grace_minutes),
    callHoursStart: r.call_hours_start,
    callHoursEnd: r.call_hours_end,
    maxCallAttempts: String(r.max_call_attempts),
  };
}

// ---- Class directory: resolves id -> display name ----

export interface ClassDirectory {
  classes: { id: string; name: string; sectionId: string; section: string; classTeacher: string; room: string }[];
  className(classId: string): string;
  sectionName(sectionId: string): string;
  find(name: string, section: string): { classId: string; sectionId: string } | undefined;
}

function buildDirectory(rawClasses: RawClass[], rawSections: RawSection[]): ClassDirectory {
  const classes = rawSections.map((sec) => {
    const cls = rawClasses.find((c) => c.id === sec.class_id)!;
    return { id: cls.id, name: cls.name, sectionId: sec.id, section: sec.section, classTeacher: cls.class_teacher ?? '', room: cls.room ?? '' };
  });
  return {
    classes,
    className: (id) => classes.find((c) => c.id === id)?.name ?? id,
    sectionName: (id) => classes.find((c) => c.sectionId === id)?.section ?? id,
    find: (name, section) => {
      const hit = classes.find((c) => c.name === name && c.section === section);
      return hit ? { classId: hit.id, sectionId: hit.sectionId } : undefined;
    },
  };
}

// ---- Token storage ----

const TOKEN_KEY = 'academyflow.token';

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // storage unavailable — session won't persist across reloads
  }
}

// ---- Client ----

const BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export class ApiClient {
  private token: string | null = getToken();
  private directory: ClassDirectory | null = null;
  private directoryRef: { value: ClassDirectory | null } = { value: null };

  get dirRef(): { value: ClassDirectory | null } {
    return this.directoryRef;
  }

  setToken(token: string | null): void {
    this.token = token;
    setToken(token);
  }

  private async fetch<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (!BASE) throw new ApiError(0, 'API URL is not configured', 'network');
    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
          ...init.headers,
        },
      });
    } catch {
      throw new ApiError(0, 'Cannot reach the server. Check your connection.', 'network');
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({ error: 'Request failed' })) as { error?: string };
      throw new ApiError(res.status, body.error ?? 'Request failed');
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  /** Load (or refresh) the class directory used for id -> name resolution. */
  async loadDirectory(): Promise<ClassDirectory> {
    const [rawClasses, rawSections] = await Promise.all([
      this.fetch<RawClass[]>('/api/classes'),
      this.fetch<RawSection[]>('/api/class-sections'),
    ]);
    this.directory = buildDirectory(rawClasses, rawSections);
    directoryRef.value = this.directory;
    return this.directory;
  }

  private dir(): ClassDirectory {
    if (!this.directory) throw new ApiError(0, 'Class directory not loaded', 'server');
    return this.directory;
  }

  // ---- auth ----

  async login(email: string, password: string): Promise<{ token: string; user: StaffMember }> {
    const res = await this.fetch<{ token: string; user: RawStaff }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    this.token = res.token;
    setToken(res.token);
    return { token: res.token, user: mapStaff(res.user) };
  }

  // ---- students ----

  async listStudents(): Promise<Student[]> {
    const raw = await this.fetch<RawStudent[]>('/api/students');
    if (!this.directory) await this.loadDirectory();
    return raw.map((r) => mapStudent(r));
  }

  async createStudent(s: Omit<Student, 'id' | 'status'>): Promise<void> {
    const dir = this.dir();
    const ids = dir.find(s.className, s.section);
    if (!ids) throw new ApiError(400, 'Unknown class or section');
    await this.fetch('/api/students', {
      method: 'POST',
      body: JSON.stringify({
        roll_number: s.rollNumber, name: s.name,
        class_id: ids.classId, section_id: ids.sectionId,
        parent_name: s.parentName, parent_phone: s.parentPhone,
      }),
    });
  }

  async updateStudent(id: string, s: Omit<Student, 'id' | 'status'>): Promise<void> {
    const dir = this.dir();
    const ids = dir.find(s.className, s.section);
    if (!ids) throw new ApiError(400, 'Unknown class or section');
    await this.fetch(`/api/students/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        roll_number: s.rollNumber, name: s.name,
        class_id: ids.classId, section_id: ids.sectionId,
        parent_name: s.parentName, parent_phone: s.parentPhone,
      }),
    });
  }

  async deleteStudent(id: string): Promise<void> {
    await this.fetch(`/api/students/${id}`, { method: 'DELETE' });
  }

  async setStudentStatus(id: string, status: 'active' | 'inactive'): Promise<void> {
    await this.fetch(`/api/students/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) });
  }

  // ---- attendance ----

  async listMarks(date: string): Promise<Record<string, AttendanceMark>> {
    const raw = await this.fetch<RawMark[]>(`/api/attendance/${date}`);
    const out: Record<string, AttendanceMark> = {};
    for (const m of raw) out[`${m.record_date}|${m.student_id}`] = m.mark;
    return out;
  }

  async setMarks(date: string, marks: Record<string, AttendanceMark>): Promise<void> {
    await this.fetch(`/api/attendance/${date}/marks`, {
      method: 'PUT',
      body: JSON.stringify({ marks }),
    });
  }

  async listSessions(date: string): Promise<AttendanceSession[]> {
    const raw = await this.fetch<RawSession[]>(`/api/sessions/${date}`);
    return raw.map((r) => mapSession(r, this.dir()));
  }

  async submitSession(
    date: string, classId: string, sectionId: string, roster: number,
    present: number, absent: number, unmarked: number
  ): Promise<void> {
    await this.fetch(`/api/attendance/${date}/sessions`, {
      method: 'POST',
      body: JSON.stringify({
        class_id: classId, section_id: sectionId,
        roster_count: roster, present_count: present,
        absent_count: absent, unmarked_count: unmarked,
      }),
    });
  }

  // ---- verifications ----

  async setVerification(date: string, studentId: string, status: VerificationStatus): Promise<void> {
    await this.fetch(`/api/verifications/${date}/${studentId}`, {
      method: 'PUT',
      body: JSON.stringify({ status }),
    });
  }

  // ---- call jobs ----

  async listCallJobs(date?: string): Promise<CallJob[]> {
    const raw = await this.fetch<RawCallJob[]>(`/api/call-jobs${date ? `?date=${encodeURIComponent(date)}` : ''}`);
    return raw.map(mapCallJob);
  }

  async updateCallJob(id: string, patch: { status?: CallStatus; note?: string }): Promise<void> {
    await this.fetch(`/api/call-jobs/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        status: patch.status,
        note: patch.note,
      }),
    });
  }

  // ---- staff ----

  async listStaff(): Promise<StaffMember[]> {
    const raw = await this.fetch<RawStaff[]>('/api/staff');
    return raw.map(mapStaff);
  }

  async createStaff(fields: { name: string; role: StaffRole; email: string; phone: string; password: string }): Promise<void> {
    await this.fetch('/api/staff', {
      method: 'POST',
      body: JSON.stringify({
        name: fields.name, role: fields.role,
        email: fields.email, phone: fields.phone,
        password: fields.password,
      }),
    });
  }

  async updateStaff(id: string, fields: Partial<{ name: string; role: StaffRole; email: string; phone: string; status: string }>): Promise<void> {
    await this.fetch(`/api/staff/${id}`, { method: 'PATCH', body: JSON.stringify(fields) });
  }

  async resetStaffPassword(id: string, password: string): Promise<void> {
    await this.fetch(`/api/staff/${id}/password`, {
      method: 'PUT',
      body: JSON.stringify({ password }),
    });
  }

  // ---- analytics ----

  async getAnalytics(from: string, to: string, classId?: string): Promise<AnalyticsResponse> {
    const qs = new URLSearchParams({ from, to });
    if (classId) qs.set('class_id', classId);
    return this.fetch<AnalyticsResponse>(`/api/analytics?${qs.toString()}`);
  }

  // ---- fees ----

  async listFees(month?: string, studentId?: string): Promise<FeeRecord[]> {
    const qs = new URLSearchParams();
    if (month) qs.set('month', month);
    if (studentId) qs.set('student_id', studentId);
    const raw = await this.fetch<RawFee[]>(`/api/fees${qs.toString() ? `?${qs}` : ''}`);
    return raw.map(mapFee);
  }

  async generateFees(month: string, amountCents: number, dueDate: string, scope?: { classId?: string; sectionId?: string }): Promise<number> {
    const res = await this.fetch<{ created: number }>('/api/fees/generate', {
      method: 'POST',
      body: JSON.stringify({
        fee_month: month, amount_cents: amountCents, due_date: dueDate,
        class_id: scope?.classId, section_id: scope?.sectionId,
      }),
    });
    return res.created;
  }

  async updateFee(id: string, patch: { amountCents?: number; dueDate?: string; slipReference?: string }): Promise<void> {
    await this.fetch(`/api/fees/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        amount_cents: patch.amountCents, due_date: patch.dueDate, slip_reference: patch.slipReference,
      }),
    });
  }

  async verifyFee(id: string, slipReference?: string): Promise<void> {
    await this.fetch(`/api/fees/${id}/verify`, {
      method: 'PUT',
      body: JSON.stringify({ slip_reference: slipReference }),
    });
  }

  // ---- archiving ----

  async setClassArchived(id: string, archived: boolean): Promise<void> {
    await this.fetch(`/api/classes/${id}/archive`, { method: 'PUT', body: JSON.stringify({ archived }) });
  }

  async setSectionArchived(id: string, archived: boolean): Promise<void> {
    await this.fetch(`/api/class-sections/${id}/archive`, { method: 'PUT', body: JSON.stringify({ archived }) });
  }

  // ---- settings ----

  async getSettings(): Promise<AppSettings> {
    const raw = await this.fetch<RawSettings>('/api/settings');
    return mapSettings(raw);
  }

  async updateSettings(s: AppSettings): Promise<void> {
    await this.fetch('/api/settings', {
      method: 'PUT',
      body: JSON.stringify({
        attendance_deadline: s.attendanceDeadline,
        deadline_grace_minutes: Number(s.deadlineGraceMinutes) || 0,
        call_hours_start: s.callHoursStart,
        call_hours_end: s.callHoursEnd,
        max_call_attempts: Number(s.maxCallAttempts) || 0,
      }),
    });
  }
}

export const api = new ApiClient();
bindDirectoryRef(api);
