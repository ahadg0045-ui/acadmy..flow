import { useMemo, useState } from 'react';
import { ShieldCheck, UserCheck, UserX, Info, Clock, History } from 'lucide-react';
import { Button, Card, EmptyState, Select, StatusBadge, TableWrap, Td, Th, VerificationBadge } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { useApp } from '../store/AppContext';
import { deadlineHasPassed } from '../utils/attendance';
import type { VerificationStatus } from '../types';

export function VerificationPage() {
  const { students, attendance, verifications, setVerification, settings, today } = useApp();
  const [className, setClassName] = useState('all');

  // Candidates: students marked 'absent' (Absent Candidates) by attendance staff.
  // After the configured deadline they await classroom verification.
  const allCandidates = useMemo(
    () =>
      students
        .filter((s) => attendance[`${today}|${s.id}`] === 'absent' && s.status === 'active')
        .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber)),
    [students, attendance]
  );

  const deadlinePassed = deadlineHasPassed(today, settings);

  const candidates = useMemo(
    () => allCandidates.filter((s) => className === 'all' || s.className === className),
    [allCandidates, className]
  );

  const classOptions = useMemo(
    () => ['all', ...[...new Set(students.map((s) => s.className))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))],
    [students]
  );

  const stats = useMemo(() => {
    const pending = candidates.filter((c) => (verifications[`${today}|${c.id}`] ?? 'pending') === 'pending').length;
    const confirmedAbsent = candidates.filter((c) => verifications[`${today}|${c.id}`] === 'verified-absent').length;
    const actuallyPresent = candidates.filter((c) => verifications[`${today}|${c.id}`] === 'verified-present').length;
    return { pending, confirmedAbsent, actuallyPresent };
  }, [candidates, verifications]);

  const setV = (id: string, v: VerificationStatus) => setVerification(today, id, v);

  return (
    <div className="space-y-6">
      <PageHeader title="Absence Verification" subtitle="Classroom verifiers confirm each absence candidate before any parent call is made." />

      <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Attendance staff mark students as <span className="font-semibold">Absent Candidates</span> — this is never treated as a
          final absence. {deadlinePassed
            ? <>The attendance deadline ({settings.attendanceDeadline} + {settings.deadlineGraceMinutes} min grace) has passed for today, so all candidates are now in the queue.</>
            : <>The queue activates after today's deadline of {settings.attendanceDeadline} + {settings.deadlineGraceMinutes} min grace.</>}
          {' '}Only <span className="font-semibold">Verified Absent</span> students become parent call jobs.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-50 text-amber-600"><ShieldCheck className="h-5 w-5" /></div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Awaiting Verification</p>
            <p className="text-2xl font-bold text-slate-900">{stats.pending}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-red-50 text-red-600"><UserX className="h-5 w-5" /></div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Verified Absent</p>
            <p className="text-2xl font-bold text-slate-900">{stats.confirmedAbsent}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600"><UserCheck className="h-5 w-5" /></div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Verified Present</p>
            <p className="text-2xl font-bold text-slate-900">{stats.actuallyPresent}</p>
          </div>
        </Card>
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
            Verification Queue
            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${deadlinePassed ? 'bg-emerald-50 text-emerald-700 ring-emerald-600/20' : 'bg-slate-100 text-slate-600 ring-slate-500/20'}`}>
              <Clock className="h-3 w-3" /> {deadlinePassed ? 'Deadline passed — queue active' : 'Before deadline — queue pending'}
            </span>
          </h3>
          <div className="w-48">
            <Select
              value={className}
              onChange={setClassName}
              options={classOptions.map((c) => ({ value: c, label: c === 'all' ? 'All Classes' : c }))}
            />
          </div>
        </div>

        {candidates.length === 0 ? (
          <EmptyState title="No absence candidates" description="There are no students marked absent for today." />
        ) : (
          <TableWrap>
            <thead className="bg-slate-50">
              <tr>
                <Th>Roll No.</Th>
                <Th>Student</Th>
                <Th>Class</Th>
                <Th>Marked By Staff</Th>
                <Th>Verification</Th>
                <Th className="text-right">Verifier Actions</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {candidates.map((s) => {
                const v = verifications[`${today}|${s.id}`] ?? 'pending';
                return (
                  <tr key={s.id} className="hover:bg-slate-50">
                    <Td className="font-mono text-xs">{s.rollNumber}</Td>
                    <Td className="font-medium text-slate-900">{s.name}</Td>
                    <Td>{s.className} · {s.section}</Td>
                    <Td><StatusBadge status="absent" /></Td>
                    <Td><VerificationBadge status={v} /></Td>
                    <Td>
                      <div className="flex justify-end gap-2">
                        <Button
                          size="sm"
                          variant={v === 'verified-present' ? 'success' : 'secondary'}
                          onClick={() => setV(s.id, v === 'verified-present' ? 'pending' : 'verified-present')}
                        >
                          <UserCheck className="h-3.5 w-3.5" /> Verify Present
                        </Button>
                        <Button
                          size="sm"
                          variant={v === 'verified-absent' ? 'danger' : 'secondary'}
                          onClick={() => setV(s.id, v === 'verified-absent' ? 'pending' : 'verified-absent')}
                        >
                          <UserX className="h-3.5 w-3.5" /> Verify Absent
                        </Button>
                      </div>
                    </Td>
                  </tr>
                );
              })}
            </tbody>
          </TableWrap>
        )}
        <div className="flex items-start gap-2 border-t border-slate-200 bg-slate-50 px-5 py-3 text-xs text-slate-500">
          <History className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <p>Every "Verify Absent" creates a pending parent-call job automatically. "Verify Present" closes the case with no call. Verifications can be toggled back to pending if confirmed in error.</p>
        </div>
      </Card>
    </div>
  );
}
