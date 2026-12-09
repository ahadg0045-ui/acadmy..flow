import {
  createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode,
} from 'react';
import { api, ApiError } from '../lib/api';
import type {
  AttendanceMark, AttendanceSession, AppSettings, CallJob, ClassInfo, FeeRecord, StaffMember, Student, VerificationStatus,
} from '../types';

interface AppState {
  students: Student[];
  staff: StaffMember[];
  classes: ClassInfo[];
  attendance: Record<string, AttendanceMark>; // key: `${date}|${studentId}`
  sessions: AttendanceSession[];
  verifications: Record<string, VerificationStatus>; // key: `${date}|${studentId}`
  callJobs: CallJob[];
  fees: FeeRecord[];
  settings: AppSettings;
  // Expose today's local date for pages that keyed attendance by DEMO_TODAY.
  today: string;
  // Connection state
  loading: boolean;
  offline: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  // Mutations (async; throw ApiError on failure)
  addStudent: (s: Omit<Student, 'id' | 'status'>) => Promise<void>;
  updateStudent: (id: string, s: Omit<Student, 'id' | 'status'>) => Promise<void>;
  importStudents: (rows: Omit<Student, 'id' | 'status'>[]) => Promise<number>;
  removeStudent: (id: string) => Promise<void>;
  setStudentStatus: (id: string, status: 'active' | 'inactive') => Promise<void>;
  setMark: (date: string, studentId: string, mark: AttendanceMark | null) => Promise<void>;
  markAllForGroup: (date: string, studentIds: string[], mark: AttendanceMark) => Promise<void>;
  isSessionSubmitted: (date: string, className: string, section: string) => boolean;
  submitSession: (date: string, className: string, section: string, rosterCount: number) => Promise<void>;
  setVerification: (date: string, studentId: string, v: VerificationStatus) => Promise<void>;
  setCallJobStatus: (jobId: string, status: CallJob['status']) => Promise<void>;
  addNote: (jobId: string, note: string) => Promise<void>;
  updateSettings: (s: Partial<AppSettings>) => Promise<void>;
  getMark: (date: string, studentId: string) => AttendanceMark | undefined;
  addStaff: (s: Omit<StaffMember, 'id'>) => Promise<void>;
  updateStaff: (id: string, s: Partial<Omit<StaffMember, 'id'>>) => Promise<void>;
  setStaffStatus: (id: string, status: StaffMember['status']) => Promise<void>;
  generateFees: (month: string, amountCents: number, dueDate: string, scope?: { classId?: string; sectionId?: string }) => Promise<number>;
  verifyFee: (feeId: string, slipReference?: string) => Promise<void>;
  archiveClass: (classId: string, archived: boolean) => Promise<void>;
  archiveSection: (sectionId: string, archived: boolean) => Promise<void>;
}

const AppContext = createContext<AppState | null>(null);

export type { AppContext };

function keyFor(date: string, studentId: string) {
  return `${date}|${studentId}`;
}

const DEFAULT_SETTINGS: AppSettings = {
  attendanceDeadline: '08:30',
  deadlineGraceMinutes: '15',
  callHoursStart: '08:00',
  callHoursEnd: '17:00',
  maxCallAttempts: '3',
};

export function AppProvider({ children }: { children: ReactNode }) {
  const [students, setStudents] = useState<Student[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [attendance, setAttendance] = useState<Record<string, AttendanceMark>>({});
  const [sessions, setSessions] = useState<AttendanceSession[]>([]);
  const [verifications, setVerifications] = useState<Record<string, VerificationStatus>>({});
  const [callJobs, setCallJobs] = useState<CallJob[]>([]);
  const [fees, setFees] = useState<FeeRecord[]>([]);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [classes, setClasses] = useState<ClassInfo[]>([]);

  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await api.loadDirectory();
      const today = localDateKey();
      const [studentRows, staffRows, marks, sessionRows, jobRows, feeRows, settingsRow] = await Promise.all([
        api.listStudents(),
        safe(() => api.listStaff(), [] as StaffMember[]),
        safe(() => api.listMarks(today), {} as Record<string, AttendanceMark>),
        safe(() => api.listSessions(today), [] as AttendanceSession[]),
        api.listCallJobs(),
        safe(() => api.listFees(), [] as FeeRecord[]),
        safe(() => api.getSettings(), DEFAULT_SETTINGS),
      ]);
      setStudents(studentRows);
      setStaff(staffRows);
      setAttendance((prev) => ({ ...prev, ...marks }));
      setSessions(sessionRows);
      setCallJobs(jobRows);
      setFees(feeRows);
      setSettings(settingsRow);
      const dir = api.dirRef.value;
      const classList: ClassInfo[] = [];
      for (const entry of dir?.classes ?? []) {
        let info = classList.find((c) => c.name === entry.name);
        if (!info) {
          info = { id: entry.id, name: entry.name, sections: [], classTeacher: entry.classTeacher, room: entry.room, studentCount: 0 };
          classList.push(info);
        }
        info.sections.push(entry.section);
        info.studentCount += studentRows.filter((s) => s.className === entry.name && s.section === entry.section && s.status === 'active').length;
      }
      setClasses(classList);
      setOffline(false);
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Failed to load data';
      setError(message);
      setOffline(e instanceof ApiError && e.kind === 'network');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const goOnline = () => setOffline(false);
    const goOffline = () => setOffline(true);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, [refresh]);

  // Track verification rows per date so undo can call the API. Keyed `${date}|${studentId}`.
  const [verificationDates, setVerificationDates] = useState<Record<string, string>>({});

  const value = useMemo<AppState>(() => {
    const findStudent = (id: string) => students.find((s) => s.id === id);

    const applyOptimistic = async (fn: () => Promise<void>) => {
      try {
        await fn();
        setError(null);
        setOffline(false);
      } catch (e) {
        const message = e instanceof ApiError ? e.message : 'Operation failed';
        setError(message);
        if (e instanceof ApiError && e.kind === 'network') setOffline(true);
        throw e;
      }
    };

    const applyReturning = async <T,>(fn: () => Promise<T>): Promise<T> => {
      try {
        const result = await fn();
        setError(null);
        setOffline(false);
        return result;
      } catch (e) {
        const message = e instanceof ApiError ? e.message : 'Operation failed';
        setError(message);
        if (e instanceof ApiError && e.kind === 'network') setOffline(true);
        throw e;
      }
    };

    return {
      students,
      staff,
      classes,
      attendance,
      sessions,
      verifications,
      callJobs,
      fees,
      settings,
      today: localDateKey(),
      loading,
      offline,
      error,
      refresh,
      addStudent: (s) => applyOptimistic(async () => {
        await api.createStudent(s);
        await refresh();
      }),
      updateStudent: (id, s) => applyOptimistic(async () => {
        await api.updateStudent(id, s);
        await refresh();
      }),
      importStudents: async (rows) => {
        let inserted = 0;
        for (const row of rows) {
          try {
            await api.createStudent(row);
            inserted += 1;
          } catch {
            // duplicate roll numbers are skipped; the rest still import
          }
        }
        if (inserted > 0) await refresh();
        return inserted;
      },
      removeStudent: (id) => applyOptimistic(async () => {
        await api.deleteStudent(id);
        await refresh();
      }),
      setStudentStatus: (id, status) => applyOptimistic(async () => {
        await api.setStudentStatus(id, status);
        await refresh();
      }),
      setMark: (date, studentId, mark) => applyOptimistic(async () => {
        setAttendance((prev) => {
          const next = { ...prev };
          const k = keyFor(date, studentId);
          if (mark === null) delete next[k];
          else next[k] = mark;
          return next;
        });
        if (mark !== null) {
          await api.setMarks(date, { [studentId]: mark });
        }
        // mark === null (undo) is local-only; the mark will be overwritten on next save
      }),
      markAllForGroup: (date, ids, mark) => applyOptimistic(async () => {
        setAttendance((prev) => {
          const next = { ...prev };
          for (const id of ids) next[keyFor(date, id)] = mark;
          return next;
        });
        const payload: Record<string, AttendanceMark> = {};
        for (const id of ids) payload[id] = mark;
        await api.setMarks(date, payload);
      }),
      isSessionSubmitted: (date, className, section) =>
        sessions.some((s) => s.date === date && s.className === className && s.section === section),
      submitSession: (date, className, section, rosterCount) => applyOptimistic(async () => {
        const group = students.filter(
          (s) => s.className === className && s.section === section && s.status === 'active'
        );
        const present = group.filter((s) => attendance[keyFor(date, s.id)] === 'present').length;
        const absent = group.filter((s) => attendance[keyFor(date, s.id)] === 'absent').length;
        const unmarked = group.filter((s) => !attendance[keyFor(date, s.id)]).length;
        // Resolve display names to ids via the API client's directory.
        const dir = api.dirRef.value;
        const ids = dir?.find(className, section);
        if (!ids) throw new ApiError(400, `Unknown class or section: ${className} ${section}`);
        await api.submitSession(date, ids.classId, ids.sectionId, rosterCount, present, absent, unmarked);
        await refresh();
      }),
      setVerification: (date, studentId, v) => applyOptimistic(async () => {
        setVerifications((prev) => ({ ...prev, [keyFor(date, studentId)]: v }));
        setVerificationDates((prev) => ({ ...prev, [keyFor(date, studentId)]: date }));
        await api.setVerification(date, studentId, v);
        // Job creation/restoration/cancellation happens server-side; refresh jobs.
        await refresh();
      }),
      setCallJobStatus: (jobId, status) => applyOptimistic(async () => {
        setCallJobs((prev) =>
          prev.map((j) => {
            if (j.id !== jobId) return j;
            const now = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
            if (status === 'completed' || status === 'no-answer') {
              return { ...j, status, attempts: j.attempts + 1, lastCallTime: now };
            }
            return { ...j, status, lastCallTime: status === 'calling' ? now : j.lastCallTime };
          })
        );
        await api.updateCallJob(jobId, { status });
      }),
      addNote: (jobId, note) => applyOptimistic(async () => {
        setCallJobs((prev) => prev.map((j) => (j.id === jobId ? { ...j, note } : j)));
        await api.updateCallJob(jobId, { note });
      }),
      updateSettings: (s) => applyOptimistic(async () => {
        const next = { ...settings, ...s };
        setSettings(next);
        await api.updateSettings(next);
      }),
      getMark: (date, studentId) => attendance[keyFor(date, studentId)],
      addStaff: (s) => applyOptimistic(async () => {
        // Password provisioning is a separate admin action; new staff get a
        // generated placeholder they must reset via an administrator.
        const generated = `Academy-${Math.random().toString(36).slice(2, 10)}1`;
        await api.createStaff({ ...s, password: generated });
        await refresh();
      }),
      updateStaff: (id, s) => applyOptimistic(async () => {
        await api.updateStaff(id, s);
        await refresh();
      }),
      setStaffStatus: (id, status) => applyOptimistic(async () => {
        await api.updateStaff(id, { status });
        await refresh();
      }),
      generateFees: (month, amountCents, dueDate, scope) => applyReturning(async () => {
        const created = await api.generateFees(month, amountCents, dueDate, scope);
        await refresh();
        return created;
      }),
      verifyFee: (feeId, slipReference) => applyOptimistic(async () => {
        await api.verifyFee(feeId, slipReference);
        await refresh();
      }),
      archiveClass: (classId, archived) => applyOptimistic(async () => {
        await api.setClassArchived(classId, archived);
        await refresh();
      }),
      archiveSection: (sectionId, archived) => applyOptimistic(async () => {
        await api.setSectionArchived(sectionId, archived);
        await refresh();
      }),
    };
  }, [students, staff, classes, attendance, sessions, verifications, callJobs, fees, settings, loading, offline, error, refresh]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppState {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}

async function safe<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/** Local calendar date (not UTC) so the key never shifts a day across timezones. */
function localDateKey(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
