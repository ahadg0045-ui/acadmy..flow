import type { ClassInfo } from '../types';

export interface StudentRecordInput {
  rollNumber: string;
  name: string;
  className: string;
  section: string;
  parentName: string;
  parentPhone: string;
}

export type RecordErrors = Partial<Record<keyof StudentRecordInput, string>>;

// Single source of truth for admission validation — used by manual add, edit, and CSV import.
export function validateStudentRecord(
  r: StudentRecordInput,
  existingRolls: Set<string>,
  classes: ClassInfo[]
): RecordErrors {
  const errors: RecordErrors = {};

  if (!r.rollNumber.trim()) errors.rollNumber = 'Roll Number is required.';
  else if (existingRolls.has(r.rollNumber.trim()))
    errors.rollNumber = `Roll Number ${r.rollNumber.trim()} is already in use.`;

  if (!r.name.trim()) errors.name = 'Student Name is required.';

  if (!r.className.trim()) errors.className = 'Class is required.';
  else if (!classes.some((c) => c.name === r.className.trim()))
    errors.className = `Unknown class "${r.className.trim()}".`;

  if (!r.section.trim()) errors.section = 'Section is required.';
  else {
    const cls = classes.find((c) => c.name === r.className.trim());
    if (cls && !cls.sections.includes(r.section.trim()))
      errors.section = `Section ${r.section.trim()} does not exist for ${r.className.trim()}.`;
  }

  // Parent Name and Parent Phone are optional — no validation beyond presence.
  return errors;
}

export function hasErrors(e: RecordErrors): boolean {
  return Object.values(e).some(Boolean);
}
