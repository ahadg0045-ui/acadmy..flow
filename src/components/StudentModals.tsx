import { useMemo, useState } from 'react';
import { X, AlertCircle, CheckCircle2, FileUp, Download, FileText } from 'lucide-react';
import { Button, Input, Select } from './ui';
import { useApp } from '../store/AppContext';
import { useAuth } from '../auth/AuthContext';
import { canManageStudents } from '../auth/permissions';
import type { ClassInfo } from '../types';
import { validateStudentRecord, hasErrors, type StudentRecordInput, type RecordErrors } from '../utils/studentValidation';
import { parseCsv, CSV_TEMPLATE_HEADERS, downloadCsvTemplate } from '../utils/csv';

function ModalShell({ title, onClose, children, wide }: { title: string; onClose: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
      <div className={`relative flex max-h-[90vh] w-full flex-col overflow-hidden rounded-xl bg-white shadow-xl ${wide ? 'max-w-3xl' : 'max-w-lg'}`}>
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-bold text-slate-900">{title}</h2>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100" aria-label="Close">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-5">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, required, error, children }: { label: string; required?: boolean; error?: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="mb-1 block text-xs font-semibold text-slate-600">
        {label} {required ? <span className="text-red-500">*</span> : <span className="font-normal text-slate-400">(optional)</span>}
      </label>
      {children}
      {error && (
        <p className="mt-1 flex items-center gap-1 text-xs text-red-600">
          <AlertCircle className="h-3 w-3" /> {error}
        </p>
      )}
    </div>
  );
}

function StudentFormFields({ form, setForm, errors, classes }: {
  form: StudentRecordInput;
  setForm: (f: StudentRecordInput) => void;
  errors: RecordErrors;
  classes: ClassInfo[];
}) {
  const sections = useMemo(() => {
    const cls = classes.find((c) => c.name === form.className);
    return cls ? cls.sections : [];
  }, [form.className, classes]);
  const classOptions = useMemo(() => classes.map((c) => ({ value: c.name, label: c.name })), [classes]);

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Field label="Roll Number" required error={errors.rollNumber}>
        <Input value={form.rollNumber} onChange={(v) => setForm({ ...form, rollNumber: v })} placeholder="e.g. 201" />
      </Field>
      <Field label="Student Name" required error={errors.name}>
        <Input value={form.name} onChange={(v) => setForm({ ...form, name: v })} placeholder="e.g. Maya Sharma" />
      </Field>
      <Field label="Class" required error={errors.className}>
        <Select
          value={form.className}
          onChange={(v) => setForm({ ...form, className: v, section: '' })}
          options={[{ value: '', label: 'Select class...' }, ...classOptions]}
        />
      </Field>
      <Field label="Section" required error={errors.section}>
        <Select
          value={form.section}
          onChange={(v) => setForm({ ...form, section: v })}
          options={[{ value: '', label: 'Select section...' }, ...sections.map((s) => ({ value: s, label: `Section ${s}` }))]}
        />
      </Field>
      <Field label="Parent Name" error={errors.parentName}>
        <Input value={form.parentName} onChange={(v) => setForm({ ...form, parentName: v })} placeholder="e.g. Mr. Rajesh Sharma" />
      </Field>
      <Field label="Parent Phone" error={errors.parentPhone}>
        <Input value={form.parentPhone} onChange={(v) => setForm({ ...form, parentPhone: v })} placeholder="+1 (555) 000-0000" />
      </Field>
    </div>
  );
}

const EMPTY_FORM: StudentRecordInput = { rollNumber: '', name: '', className: '', section: '', parentName: '', parentPhone: '' };

export function AddStudentModal({ onClose }: { onClose: (saved: boolean) => void }) {
  const { students, addStudent, classes } = useApp();
  const [form, setForm] = useState<StudentRecordInput>(EMPTY_FORM);
  const [errors, setErrors] = useState<RecordErrors>({});

  const submit = () => {
    const rolls = new Set(students.map((s) => s.rollNumber));
    const e = validateStudentRecord(form, rolls, classes);
    setErrors(e);
    if (hasErrors(e)) return;
    addStudent({ ...form, rollNumber: form.rollNumber.trim(), name: form.name.trim() });
    onClose(true);
  };

  return (
    <ModalShell title="New Student Admission" onClose={() => onClose(false)}>
      <StudentFormFields form={form} setForm={setForm} errors={errors} classes={classes} />
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={() => onClose(false)}>Cancel</Button>
        <Button onClick={submit}>Save Student</Button>
      </div>
    </ModalShell>
  );
}

export function EditStudentModal({ student, onClose }: { student: { id: string } & Partial<StudentRecordInput>; onClose: (saved: boolean) => void }) {
  const { students, updateStudent, classes } = useApp();
  const [form, setForm] = useState<StudentRecordInput>({
    rollNumber: student.rollNumber ?? '',
    name: student.name ?? '',
    className: student.className ?? '',
    section: student.section ?? '',
    parentName: student.parentName ?? '',
    parentPhone: student.parentPhone ?? '',
  });
  const [errors, setErrors] = useState<RecordErrors>({});

  const submit = () => {
    const rolls = new Set(students.filter((s) => s.id !== student.id).map((s) => s.rollNumber));
    const e = validateStudentRecord(form, rolls, classes);
    setErrors(e);
    if (hasErrors(e)) return;
    updateStudent(student.id, { ...form, rollNumber: form.rollNumber.trim(), name: form.name.trim() });
    onClose(true);
  };

  return (
    <ModalShell title={`Edit Student — ${student.name ?? ''}`} onClose={() => onClose(false)}>
      <StudentFormFields form={form} setForm={setForm} errors={errors} classes={classes} />
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={() => onClose(false)}>Cancel</Button>
        <Button onClick={submit}>Save Changes</Button>
      </div>
    </ModalShell>
  );
}

export function ViewStudentModal({ studentId, onEdit, onClose }: { studentId: string; onEdit: () => void; onClose: () => void }) {
  const { students, callJobs } = useApp();
  const { user } = useAuth();
  const canManage = canManageStudents(user?.role ?? 'Attendance Tracker');
  const s = students.find((x) => x.id === studentId);
  if (!s) return null;

  const callJob = callJobs.find((j) => j.studentId === s.id);

  return (
    <ModalShell title="Student Details" onClose={onClose}>
      <div className="mb-6 flex items-center gap-4">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-blue-100 text-lg font-bold text-blue-700">
          {s.name.split(' ').map((p) => p[0]).slice(0, 2).join('')}
        </div>
        <div>
          <p className="text-base font-bold text-slate-900">{s.name}</p>
          <p className="text-sm text-slate-500">{s.className} · Section {s.section} · Roll {s.rollNumber}</p>
        </div>
      </div>
      <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {[
          ['Parent Name', s.parentName || '—'],
          ['Parent Phone', s.parentPhone || '—'],
          ['Status', s.status === 'active' ? 'Active' : 'Inactive'],
          ['Open parent-call job', callJob ? `${callJob.status} (${callJob.attempts} attempts)` : 'None'],
        ].map(([k, v]) => (
          <div key={k} className="rounded-lg bg-slate-50 px-4 py-3">
            <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">{k}</dt>
            <dd className="mt-0.5 text-sm font-medium text-slate-900">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>Close</Button>
        {canManage && <Button onClick={onEdit}>Edit</Button>}
      </div>
    </ModalShell>
  );
}

interface ImportRow extends StudentRecordInput {
  line: number;
  errors: RecordErrors;
}

export function ImportStudentsModal({ onClose }: { onClose: () => void }) {
  const { students, importStudents, classes } = useApp();
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fileError, setFileError] = useState('');
  const [confirming, setConfirming] = useState(false);

  const handleFile = (file: File) => {
    setFileError('');
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const matrix = parseCsv(String(reader.result));
        if (matrix.length === 0) { setFileError('The file appears to be empty.'); return; }
        const header = matrix[0].map((h) => h.toLowerCase());
        const idx = (name: string) => header.findIndex((h) => h.includes(name));
        const iRoll = idx('roll'), iName = idx('name'), iClass = idx('class'), iSection = idx('section'), iParent = idx('parent name'), iPhone = idx('phone');
        if (iRoll === -1 || iName === -1 || iClass === -1 || iSection === -1) {
          setFileError('CSV must include columns: Roll Number, Student Name, Class, Section (Parent Name and Parent Phone are optional).');
          return;
        }
        const rollsSoFar = new Set(students.map((s) => s.rollNumber));
        const parsed: ImportRow[] = matrix.slice(1).map((cells, li) => {
          const rec: StudentRecordInput = {
            rollNumber: (cells[iRoll] ?? '').trim(),
            name: (cells[iName] ?? '').trim(),
            className: (cells[iClass] ?? '').trim(),
            section: (cells[iSection] ?? '').trim(),
            parentName: iParent >= 0 ? (cells[iParent] ?? '').trim() : '',
            parentPhone: iPhone >= 0 ? (cells[iPhone] ?? '').trim() : '',
          };
          const errs = validateStudentRecord(rec, rollsSoFar, classes);
          // A valid row reserves its roll for subsequent rows (in-file duplicates caught too).
          if (!hasErrors(errs)) rollsSoFar.add(rec.rollNumber);
          return { ...rec, line: li + 2, errors: errs };
        });
        setRows(parsed);
      } catch {
        setFileError('Could not read the file. Please upload a valid CSV.');
      }
    };
    reader.readAsText(file);
  };

  const valid = rows?.filter((r) => !hasErrors(r.errors)) ?? [];
  const invalid = (rows?.length ?? 0) - valid.length;

  const confirmImport = () => {
    importStudents(valid.map(({ line: _l, errors: _e, ...r }) => r));
    setConfirming(true);
    setTimeout(onClose, 900);
  };

  return (
    <ModalShell title="Import Students from CSV" onClose={onClose} wide>
      {confirming ? (
        <div className="flex flex-col items-center gap-3 py-10 text-center">
          <CheckCircle2 className="h-12 w-12 text-emerald-500" />
          <p className="text-base font-semibold text-slate-900">Import successful</p>
          <p className="text-sm text-slate-500">{valid.length} student{valid.length === 1 ? '' : 's'} added to the roster.</p>
        </div>
      ) : rows === null ? (
        <div className="space-y-5">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300 px-6 py-10 text-center hover:border-blue-400 hover:bg-blue-50/40">
            <FileUp className="h-8 w-8 text-slate-400" />
            <div>
              <p className="text-sm font-semibold text-slate-700">Click to choose a CSV file</p>
              <p className="mt-1 text-xs text-slate-500">Columns: {CSV_TEMPLATE_HEADERS.join(', ')}</p>
            </div>
            <input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }} />
          </label>
          {fileError && (
            <p className="flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {fileError}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="flex items-center gap-1.5 text-xs text-slate-500">
              <FileText className="h-3.5 w-3.5" /> Parent Name and Parent Phone are optional in every row.
            </p>
            <Button variant="secondary" onClick={downloadCsvTemplate}>
              <Download className="h-4 w-4" /> Download Template
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
              {valid.length} valid
            </span>
            <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-600/20">
              {invalid} invalid
            </span>
            <p className="text-xs text-slate-500">Duplicate roll numbers (existing or within this file) are marked invalid. Existing students are never overwritten or deleted.</p>
          </div>

          <div className="max-h-72 overflow-y-auto rounded-lg border border-slate-200">
            <table className="min-w-full divide-y divide-slate-200 text-sm">
              <thead className="sticky top-0 bg-slate-50">
                <tr>
                  {['Line', ...CSV_TEMPLATE_HEADERS, 'Status'].map((h) => (
                    <th key={h} className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((r) => {
                  const bad = hasErrors(r.errors);
                  return (
                    <tr key={r.line} className={bad ? 'bg-red-50/60' : ''}>
                      <td className="px-3 py-2 text-xs text-slate-500">{r.line}</td>
                      <td className="px-3 py-2 font-mono text-xs">{r.rollNumber || '—'}</td>
                      <td className="px-3 py-2">{r.name || '—'}</td>
                      <td className="px-3 py-2">{r.className || '—'}</td>
                      <td className="px-3 py-2">{r.section || '—'}</td>
                      <td className="px-3 py-2 text-slate-500">{r.parentName || '—'}</td>
                      <td className="px-3 py-2 font-mono text-xs text-slate-500">{r.parentPhone || '—'}</td>
                      <td className="px-3 py-2">
                        {bad ? (
                          <span className="text-xs font-medium text-red-700">{Object.values(r.errors).join(' ')}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700"><CheckCircle2 className="h-3.5 w-3.5" /> Ready</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap justify-end gap-3">
            <Button variant="secondary" onClick={() => setRows(null)}>Choose Another File</Button>
            <Button onClick={confirmImport} disabled={valid.length === 0}>
              Import {valid.length} Student{valid.length === 1 ? '' : 's'}
            </Button>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
