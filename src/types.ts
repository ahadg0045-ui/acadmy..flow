export type StudentStatus = 'active' | 'inactive';

export type AttendanceMark = 'present' | 'absent';

export type VerificationStatus = 'pending' | 'verified-absent' | 'verified-present';

export type CallStatus = 'pending' | 'calling' | 'completed' | 'no-answer' | 'cancelled';

export type StaffRole = 'Attendance Tracker' | 'Call Centre Operator' | 'Administrator';

export type StaffStatus = 'active' | 'on-leave';

export interface Student {
  id: string;
  rollNumber: string;
  name: string;
  className: string;
  section: string;
  parentName: string;
  parentPhone: string;
  status: StudentStatus;
}

export interface ClassInfo {
  id: string;
  name: string;
  sections: string[];
  classTeacher: string;
  room: string;
  studentCount: number;
}

export interface AttendanceRecord {
  // key: `${date}|${className}|${section}|${studentId}`
  [key: string]: AttendanceMark;
}

// One submitted attendance session per date + class + section.
export interface AttendanceSession {
  id: string;
  date: string;
  className: string;
  section: string;
  submittedBy: string;
  submittedAt: string; // display time
  totals: { present: number; absent: number; unmarked: number; roster: number };
}

export interface StaffMember {
  id: string;
  name: string;
  role: StaffRole;
  email: string;
  phone: string;
  status: StaffStatus;
}

export interface CallJob {
  id: string;
  studentId: string;
  studentName: string;
  className: string;
  section: string;
  parentName: string;
  parentPhone: string;
  status: CallStatus;
  attempts: number;
  lastCallTime: string | null;
  note: string;
}

export interface AppSettings {
  attendanceDeadline: string; // "HH:MM"
  deadlineGraceMinutes: string;
  callHoursStart: string;
  callHoursEnd: string;
  maxCallAttempts: string;
}

export type FeeStatus = 'not_paid' | 'paid';

export interface FeeRecord {
  id: string;
  studentId: string;
  studentName: string;
  rollNumber: string;
  className: string;
  section: string;
  feeMonth: string; // YYYY-MM
  amountCents: number;
  dueDate: string;
  status: FeeStatus;
  slipReference: string | null;
  paidAt: string | null;
  paidByName: string | null;
}
