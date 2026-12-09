import { useMemo, useState } from 'react';
import { Search, Plus, Upload, Pencil, Eye, Power } from 'lucide-react';
import { Button, Card, EmptyState, Select, StudentStatusBadge, TableWrap, Td, Th } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { AddStudentModal, EditStudentModal, ImportStudentsModal, ViewStudentModal } from '../components/StudentModals';
import { useApp } from '../store/AppContext';
import { downloadCsvTemplate } from '../utils/csv';
import { useAuth } from '../auth/AuthContext';
import { canManageStudents } from '../auth/permissions';
import type { Student } from '../types';

type ModalState =
  | { kind: 'add' }
  | { kind: 'import' }
  | { kind: 'view'; student: Student }
  | { kind: 'edit'; student: Student }
  | null;

export function StudentsPage() {
  const { students, setStudentStatus } = useApp();
  const { user } = useAuth();
  const canManage = canManageStudents(user?.role ?? 'Attendance Tracker');
  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [modal, setModal] = useState<ModalState>(null);
  const [toast, setToast] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 12;

  const classOptions = useMemo(() => [...new Set(students.map((s) => s.className))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [students]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      if (q && !`${s.rollNumber} ${s.name}`.toLowerCase().includes(q)) return false;
      if (classFilter !== 'all' && s.className !== classFilter) return false;
      if (sectionFilter !== 'all' && s.section !== sectionFilter) return false;
      if (statusFilter !== 'all' && s.status !== statusFilter) return false;
      return true;
    });
  }, [students, search, classFilter, sectionFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = filtered.slice((page - 1) * pageSize, page * pageSize);

  const resetPage = (fn: () => void) => { fn(); setPage(1); };

  const sectionOptions = useMemo(() => {
    const base = [...new Set(students.filter((s) => classFilter === 'all' || s.className === classFilter).map((s) => s.section))];
    return base.sort();
  }, [students, classFilter]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 3500);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Students"
        subtitle={`${students.length} enrolled · ${students.filter((s) => s.status === 'active').length} active`}
        action={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={downloadCsvTemplate}>
                <Upload className="h-4 w-4 rotate-180" /> Sample Template
              </Button>
              <Button variant="secondary" onClick={() => setModal({ kind: 'import' })}>
                <Upload className="h-4 w-4" /> Import Students
              </Button>
              <Button onClick={() => setModal({ kind: 'add' })}>
                <Plus className="h-4 w-4" /> Add New Student
              </Button>
            </div>
          ) : undefined
        }
      />

      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => resetPage(() => setSearch(e.target.value))}
              placeholder="Search by roll number or student name..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:w-[480px]">
            <Select value={classFilter} onChange={(v) => resetPage(() => { setClassFilter(v); setSectionFilter('all'); })} options={[{ value: 'all', label: 'All Classes' }, ...classOptions.map((c) => ({ value: c, label: c }))]} />
            <Select value={sectionFilter} onChange={(v) => resetPage(() => setSectionFilter(v))} options={[{ value: 'all', label: 'All Sections' }, ...sectionOptions.map((s) => ({ value: s, label: `Section ${s}` }))]} />
            <Select value={statusFilter} onChange={(v) => resetPage(() => setStatusFilter(v))} options={[{ value: 'all', label: 'All Statuses' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
          </div>
        </div>
      </Card>

      <Card>
        {current.length === 0 ? (
          <EmptyState title="No students found" description="Try adjusting your search or filters, or add a new student." />
        ) : (
          <TableWrap>
            <thead className="bg-slate-50">
              <tr>
                <Th>Roll No.</Th>
                <Th>Student Name</Th>
                <Th>Class</Th>
                <Th>Section</Th>
                <Th>Parent Name</Th>
                <Th>Parent Phone</Th>
                <Th>Status</Th>
                <Th className="text-right">Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {current.map((s: Student) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <Td className="font-mono text-xs">{s.rollNumber}</Td>
                  <Td className="font-medium text-slate-900">{s.name}</Td>
                  <Td>{s.className}</Td>
                  <Td>{s.section}</Td>
                  <Td>{s.parentName || <span className="italic text-slate-400">Not provided</span>}</Td>
                  <Td className="font-mono text-xs">{s.parentPhone || <span className="italic text-slate-400">—</span>}</Td>
                  <Td><StudentStatusBadge status={s.status} /></Td>
                  <Td>
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" variant="ghost" onClick={() => setModal({ kind: 'view', student: s })} aria-label={`View ${s.name}`}>
                        <Eye className="h-4 w-4" />
                      </Button>
                      {canManage && (
                        <Button size="sm" variant="ghost" onClick={() => setModal({ kind: 'edit', student: s })} aria-label={`Edit ${s.name}`}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                      )}
                      {canManage && (
                        <Button
                          size="sm"
                          variant={s.status === 'active' ? 'secondary' : 'success'}
                          onClick={() => {
                            setStudentStatus(s.id, s.status === 'active' ? 'inactive' : 'active');
                            showToast(s.status === 'active'
                              ? `${s.name} deactivated — excluded from new attendance and fee records. History preserved.`
                              : `${s.name} reactivated.`);
                          }}
                          aria-label={s.status === 'active' ? `Deactivate ${s.name}` : `Reactivate ${s.name}`}
                        >
                          <Power className="h-3.5 w-3.5" /> {s.status === 'active' ? 'Deactivate' : 'Reactivate'}
                        </Button>
                      )}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
        {filtered.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-5 py-3 text-sm text-slate-500">
            <span>Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of {filtered.length}</span>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="secondary" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}>Previous</Button>
              <span className="text-xs">Page {page} of {totalPages}</span>
              <Button size="sm" variant="secondary" onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page === totalPages}>Next</Button>
            </div>
          </div>
        )}
      </Card>

      {modal?.kind === 'add' && (
        <AddStudentModal
          onClose={(saved) => {
            setModal(null);
            if (saved) showToast('Student admitted successfully and added to the roster.');
          }}
        />
      )}
      {modal?.kind === 'import' && (
        <ImportStudentsModal
          onClose={() => {
            setModal(null);
          }}
        />
      )}
      {modal?.kind === 'view' && (
        <ViewStudentModal
          studentId={modal.student.id}
          onEdit={() => setModal({ kind: 'edit', student: modal.student })}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.kind === 'edit' && (
        <EditStudentModal
          student={modal.student}
          onClose={(saved) => {
            setModal(null);
            if (saved) showToast('Student details updated.');
          }}
        />
      )}

      {toast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-3 text-sm font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
