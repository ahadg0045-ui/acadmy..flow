import type { AppSettings } from '../types';

/**
 * Deadline logic (demo): unmarked students become absence candidates only after
 * the configured attendance deadline + grace period has passed for the session date.
 * For past dates the deadline has always passed; for future dates it never has.
 */
export function deadlineHasPassed(date: string, settings: AppSettings, now: Date = new Date()): boolean {
  const sessionDate = new Date(`${date}T00:00:00`);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (sessionDate < today) return true;
  if (sessionDate > today) return false;

  const [h, m] = settings.attendanceDeadline.split(':').map(Number);
  const grace = Number(settings.deadlineGraceMinutes) || 0;
  const deadline = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h || 0, (m || 0) + grace);
  return now.getTime() >= deadline.getTime();
}
