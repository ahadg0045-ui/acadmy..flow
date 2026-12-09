import type { StaffRole } from '../types';

export type PageId =
  | 'dashboard'
  | 'students'
  | 'classes'
  | 'attendance'
  | 'verification'
  | 'calls'
  | 'reports'
  | 'analytics'
  | 'fees'
  | 'staff'
  | 'settings';

// Centralized page-level permissions: the single source of truth for which
// roles may open which page. The sidebar and the page guard both read this.
export const PAGE_ROUTES: Record<PageId, StaffRole[]> = {
  dashboard: ['Administrator', 'Attendance Tracker', 'Call Centre Operator'],
  students: ['Administrator', 'Attendance Tracker'],
  classes: ['Administrator', 'Attendance Tracker'],
  attendance: ['Administrator', 'Attendance Tracker'],
  verification: ['Administrator', 'Attendance Tracker'],
  calls: ['Administrator', 'Call Centre Operator'],
  reports: ['Administrator'],
  analytics: ['Administrator'],
  fees: ['Administrator', 'Attendance Tracker', 'Call Centre Operator'],
  staff: ['Administrator'],
  settings: ['Administrator'],
};

export function canViewPage(role: StaffRole, page: PageId): boolean {
  return PAGE_ROUTES[page]?.includes(role) ?? false;
}

export const canManageStudents = (role: StaffRole) => role === 'Administrator';
export const canManageAttendance = (role: StaffRole) =>
  role === 'Administrator' || role === 'Attendance Tracker';
export const canVerifyAbsences = (role: StaffRole) =>
  role === 'Administrator' || role === 'Attendance Tracker';
export const canManageCalls = (role: StaffRole) =>
  role === 'Administrator' || role === 'Call Centre Operator';
export const canManageStaff = (role: StaffRole) => role === 'Administrator';
export const canManageSettings = (role: StaffRole) => role === 'Administrator';
// Fee verification is admin-only; trackers and operators can view status.
export const canManageFees = (role: StaffRole) => role === 'Administrator';
