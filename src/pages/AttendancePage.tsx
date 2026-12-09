import { useMemo, useRef, useState } from 'react';
import { CheckCheck, Save, History, ClipboardCheck, AlertTriangle, CheckCircle2, Lock, Zap } from 'lucide-react';
import { AttendanceToggle, Button, Card, CardHeader, EmptyState, Select, StatusBadge, TableWrap, Td, Th } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { useApp } from '../store/AppContext';
import type { AttendanceMark, Student } from '../types';

type Tab = 'mark' | 'quick' | 'history';

function SubmitConfirm({ date, className, section, counts, onCancel, onConfirm }: {
  date: string;
  className: string;
  section: string;
  counts: { present: number; absent: number; unmarked: number };
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50" onClick={onCancel} />
      <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <div className="flex items-start gap-4">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-amber-50">
            <AlertTriangle className="h-5 w-5 text-amber-600" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">Submit attendance?</h2>
            <p className="mt-1 text-sm text-slate-500">
              {className} · Section {section} · {date}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center text-sm">
              <div className="rounded-lg bg-emerald-50 py-2 font-semibold text-emerald-700">{counts.present} present</div>
              <div className="rounded-lg bg-red-50 py-2 font-semibold text-red-700">{counts.absent} absent</div>
              <div className="rounded-lg bg-slate-100 py-2 font-semibold text-slate-600">{counts.unmarked} unmarked</div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Once submitted, marks are locked for this class, section, and date. Students recorded as absent
              become absence candidates for verification after the deadline — their status is not final until verified.
            </p>
          </div>
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <Button variant="secondary" onClick={onCancel}>Keep Editing</Button>
          <Button onClick={onConfirm}><Save className="h-4 w-4" /> Confirm Submit</Button>
        </div>
      </div>
    </div>
  );
}

export function AttendancePage() {
  const { students, attendance, sessions, settings, today, fees, setMark, markAllForGroup, isSessionSubmitted, submitSession } = useApp();
  const [tab, setTab] = useState<Tab>('mark');
  const [date, setDate] = useState(today);
  const [className, setClassName] = useState('Grade 6');
  const [section, setSection] = useState('A');
  const [confirming, setConfirming] = useState(false);
  const [historyDate, setHistoryDate] = useState('all');
  const [historyClass, setHistoryClass] = useState('all');
  const [historySection, setHistorySection] = useState('all');
  const [justSubmitted, setJustSubmitted] = useState(false);
  const [quickRoll, setQuickRoll] = useState('');
  const [quickFeedback, setQuickFeedback] = useState<
    | { kind: 'success'; student: Student; mark: AttendanceMark }
    | { kind: 'error'; message: string }
    | null
  >(null);
  const quickInputRef = useRef<HTMLInputElement>(null);

  const classOptions = useMemo(() => [...new Set(students.map((s) => s.className))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })), [students]);
  const sectionOptions = useMemo(
    () => [...new Set(students.filter((s) => s.className === className).map((s) => s.section))].sort(),
    [students, className]
  );
  const activeSection = sectionOptions.includes(section) ? section : sectionOptions[0] ?? 'A';

  // Only enrolled (active) students in the selected class + section appear.
  const roster = useMemo(
    () => students
      .filter((s) => s.className === className && s.section === activeSection && s.status === 'active')
      .sort((a, b) => a.rollNumber.localeCompare(b.rollNumber)),
    [students, className, activeSection]
  );

  const counts = useMemo(() => {
    let present = 0, absent = 0, unmarked = 0;
    for (const s of roster) {
      const m = attendance[`${date}|${s.id}`];
      if (m === 'present') present++;
      else if (m === 'absent') absent++;
      else unmarked++;
    }
    return { present, absent, unmarked };
  }, [roster, attendance, date]);

  const submitted = isSessionSubmitted(date, className, activeSection);
  const rosterIds = roster.map((r) => r.id);

  // Current month's fee status per student, shown alongside marking.
  const feeMonthKey = date.slice(0, 7);
  const feeStatusByStudent = useMemo(() => {
    const map = new Map<string, 'not_paid' | 'paid'>();
    for (const f of fees) if (f.feeMonth === feeMonthKey) map.set(f.studentId, f.status);
    return map;
  }, [fees, feeMonthKey]);

  const filteredSessions = useMemo(() => {
    return sessions
      .filter((s) => (historyDate === 'all' || s.date === historyDate) &&
        (historyClass === 'all' || s.className === historyClass) &&
        (historySection === 'all' || s.section === historySection))
      .sort((a, b) => b.date.localeCompare(a.date) || b.submittedAt.localeCompare(a.submittedAt));
  }, [sessions, historyDate, historyClass, historySection]);

  const sessionDates = useMemo(() => [...new Set(sessions.map((s) => s.date))].sort().reverse(), [sessions]);

  const doSubmit = () => {
    submitSession(date, className, activeSection, roster.length);
    setConfirming(false);
    setJustSubmitted(true);
  };

  const undoLastQuickMark = () => {
    if (!quickFeedback || quickFeedback.kind !== 'success') return;
    const s = quickFeedback.student;
    // Quick entry only marks previously-unmarked students, so undo clears the mark
    // back to unmarked rather than flipping it to Absent.
    setMark(date, s.id, null);
    setQuickFeedback({
      kind: 'error',
      message: `Undone: ${s.name} (Roll ${s.rollNumber}) is no longer marked present.`,
    });
    quickInputRef.current?.focus();
  };

  const handleQuickEntry = (raw: string) => {
    const roll = raw.trim();
    if (!roll) return;
    if (submitted) {
      setQuickFeedback({ kind: 'error', message: `Attendance for ${className} · Section ${activeSection} on ${date} is already submitted and locked.` });
      setQuickRoll('');
      return;
    }
    // Roll numbers are unique across the academy, so match on the trimmed value.
    const matches = roster.filter((s) => s.rollNumber === roll);
    if (matches.length === 0) {
      const inClass = students.find((s) => s.rollNumber === roll && s.className === className && s.section !== activeSection);
      setQuickFeedback({
        kind: 'error',
        message: inClass
          ? `Roll ${roll} exists in ${className} but not in Section ${activeSection}. Switch section and try again.`
          : `No student with Roll ${roll} in ${className} · Section ${activeSection}. Check the number and try again.`,
      });
      setQuickRoll('');
      quickInputRef.current?.focus();
      return;
    }
    const student = matches[0];
    const key = `${date}|${student.id}`;
    const existing = attendance[key];
    if (existing) {
      setQuickFeedback({
        kind: 'error',
        message: `${student.name} (Roll ${student.rollNumber}) already marked ${existing === 'present' ? 'Present' : 'Absent'} for this session.`,
      });
      setQuickRoll('');
      quickInputRef.current?.focus();
      return;
    }
    setMark(date, student.id, 'present');
    setQuickFeedback({ kind: 'success', student, mark: 'present' });
    setQuickRoll('');
    quickInputRef.current?.focus();
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Attendance" subtitle="Daily attendance sessions per class, section, and date." />

      <div className="flex gap-2">
        <Button variant={tab === 'mark' ? 'primary' : 'secondary'} onClick={() => setTab('mark')}>
          <ClipboardCheck className="h-4 w-4" /> Mark Attendance
        </Button>
        <Button variant={tab === 'quick' ? 'primary' : 'secondary'} onClick={() => setTab('quick')}>
          <Zap className="h-4 w-4" /> Quick Entry
        </Button>
        <Button variant={tab === 'history' ? 'primary' : 'secondary'} onClick={() => setTab('history')}>
          <History className="h-4 w-4" /> History
        </Button>
      </div>

      {tab === 'mark' && (
        <>
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => { setDate(e.target.value); setJustSubmitted(false); }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Class</label>
                <Select value={className} onChange={(v) => setClassName(v)} options={classOptions.map((c) => ({ value: c, label: c }))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Section</label>
                <Select value={activeSection} onChange={(v) => setSection(v)} options={sectionOptions.map((s) => ({ value: s, label: `Section ${s}` }))} />
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-3 gap-4">
            <Card className="p-4 text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Present</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">{counts.present}</p>
            </Card>
            <Card className="p-4 text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Absent Candidates</p>
              <p className="mt-1 text-2xl font-bold text-red-600">{counts.absent}</p>
            </Card>
            <Card className="p-4 text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Not Marked</p>
              <p className="mt-1 text-2xl font-bold text-slate-500">{counts.unmarked}</p>
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  {className} · Section {activeSection}
                  {submitted && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 ring-1 ring-inset ring-emerald-600/20"><Lock className="h-3 w-3" /> Submitted</span>}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">{roster.length} enrolled students · {date}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="secondary"
                  onClick={() => markAllForGroup(date, rosterIds, 'present')}
                  disabled={roster.length === 0 || submitted}
                >
                  <CheckCheck className="h-4 w-4 text-emerald-600" /> Mark All Present
                </Button>
                <Button
                  onClick={() => setConfirming(true)}
                  disabled={submitted || counts.unmarked > 0}
                >
                  <Save className="h-4 w-4" /> {submitted ? 'Attendance Submitted' : 'Submit Attendance'}
                </Button>
              </div>
            </div>

            {roster.length === 0 ? (
              <EmptyState title="No students in this class/section" description="Newly admitted students appear here automatically." />
            ) : (
              <TableWrap>
                <thead className="bg-slate-50">
                  <tr>
                    <Th>Roll No.</Th>
                    <Th>Student Name</Th>
                    <Th>Fee ({feeMonthKey})</Th>
                    <Th>Current Status</Th>
                    <Th className="text-right">Mark</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {roster.map((s) => {
                    const mark = attendance[`${date}|${s.id}`];
                    return (
                      <tr key={s.id} className="hover:bg-slate-50">
                        <Td className="font-mono text-xs">{s.rollNumber}</Td>
                        <Td className="font-medium text-slate-900">{s.name}</Td>
                        <Td>
                          {feeStatusByStudent.has(s.id) ? (
                            <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${feeStatusByStudent.get(s.id) === 'paid' ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>
                              {feeStatusByStudent.get(s.id) === 'paid' ? 'Paid' : 'Not Paid'}
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">No record</span>
                          )}
                        </Td>
                        <Td><StatusBadge status={mark ?? 'unmarked'} /></Td>
                        <Td className="text-right">
                          <AttendanceToggle
                            value={mark}
                            onChange={(m) => setMark(date, s.id, m)}
                            disabled={submitted}
                          />
                        </Td>
                      </tr>
                    );
                  })}
                </tbody>
              </TableWrap>
            )}

            {submitted ? (
              <div className="flex items-start gap-2 border-t border-slate-200 bg-emerald-50 px-5 py-3 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  Attendance for {className} · Section {activeSection} on {date} is submitted and locked.
                  Students recorded as absent are now <span className="font-semibold">Absent Candidates</span> only;
                  they enter the verification queue after the configured deadline ({settings.attendanceDeadline} + {settings.deadlineGraceMinutes} min grace).
                </p>
              </div>
            ) : counts.unmarked > 0 ? (
              <div className="border-t border-slate-200 bg-amber-50 px-5 py-3 text-sm text-amber-800">
                {counts.unmarked} student{counts.unmarked > 1 ? 's' : ''} not marked. Mark everyone before submitting.
              </div>
            ) : (
              <div className="border-t border-slate-200 bg-blue-50 px-5 py-3 text-sm text-blue-800">
                All students marked. Ready to submit — a "Mark of Absent" here means <span className="font-semibold">Absent Candidate</span>, pending classroom verification.
              </div>
            )}
          </Card>
        </>
      )}

      {tab === 'quick' && (
        <>
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Date</label>
                <input
                  type="date"
                  value={date}
                  onChange={(e) => setDate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Class</label>
                <Select value={className} onChange={(v) => setClassName(v)} options={classOptions.map((c) => ({ value: c, label: c }))} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Section</label>
                <Select value={activeSection} onChange={(v) => setSection(v)} options={sectionOptions.map((s) => ({ value: s, label: `Section ${s}` }))} />
              </div>
            </div>
          </Card>

          <div className="grid grid-cols-3 gap-4">
            <Card className="p-4 text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Present</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600">{counts.present}</p>
            </Card>
            <Card className="p-4 text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Absent Candidates</p>
              <p className="mt-1 text-2xl font-bold text-red-600">{counts.absent}</p>
            </Card>
            <Card className="p-4 text-center">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Not Marked</p>
              <p className="mt-1 text-2xl font-bold text-slate-500">{counts.unmarked}</p>
            </Card>
          </div>

          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <Zap className="h-4 w-4 text-amber-500" /> Quick Roll Number Entry
                  {submitted && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-700 ring-1 ring-inset ring-emerald-600/20"><Lock className="h-3 w-3" /> Submitted</span>}
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {className} · Section {activeSection} · {date} — each Enter marks one student Present.
                </p>
              </div>
            </div>

            <div className="px-5 py-6">
              <form
                onSubmit={(e) => { e.preventDefault(); handleQuickEntry(quickRoll); }}
                className="flex flex-col gap-3 sm:flex-row sm:items-center"
              >
                <input
                  ref={quickInputRef}
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  disabled={submitted}
                  value={quickRoll}
                  onChange={(e) => setQuickRoll(e.target.value)}
                  placeholder={submitted ? 'Session submitted — entry locked' : 'Enter roll number and press Enter...'}
                  className="w-full rounded-lg border-2 border-slate-300 bg-white px-4 py-3 text-lg font-semibold tracking-wide text-slate-900 placeholder-slate-400 placeholder:text-sm placeholder:font-normal focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-slate-400"
                />
                <Button type="submit" disabled={submitted} className="sm:w-auto">
                  <CheckCircle2 className="h-4 w-4" /> Mark Present
                </Button>
              </form>

              {quickFeedback && quickFeedback.kind === 'success' && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-emerald-50 px-4 py-3">
                  <p className="flex items-center gap-2 text-sm font-medium text-emerald-800">
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                    {quickFeedback.student.name} — Roll {quickFeedback.student.rollNumber} marked Present.
                  </p>
                  <Button size="sm" variant="secondary" onClick={undoLastQuickMark}>Undo</Button>
                </div>
              )}
              {quickFeedback && quickFeedback.kind === 'error' && (
                <div className="mt-4 flex items-start gap-2 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-700">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> {quickFeedback.message}
                </div>
              )}

              {submitted && (
                <p className="mt-4 text-xs text-slate-500">
                  Attendance for this session is submitted and locked. New entries are blocked; absentees remain in the verification queue per the existing rules.
                </p>
              )}
            </div>

            <div className="border-t border-slate-200 px-5 py-4">
              <p className="text-xs text-slate-500">
                Roster: {roster.length} students · {counts.present} present · {counts.absent} absent candidates · {counts.unmarked} not marked.
                Students without an entry stay unmarked — nobody is marked Present automatically.
              </p>
            </div>
          </Card>
        </>
      )}

      {tab === 'history' && (
        <>
          <Card className="p-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Date</label>
                <Select value={historyDate} onChange={setHistoryDate} options={[{ value: 'all', label: 'All Dates' }, ...sessionDates.map((d) => ({ value: d, label: d }))]} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Class</label>
                <Select value={historyClass} onChange={(v) => setHistoryClass(v)} options={[{ value: 'all', label: 'All Classes' }, ...classOptions.map((c) => ({ value: c, label: c }))]} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Section</label>
                <Select value={historySection} onChange={setHistorySection} options={[{ value: 'all', label: 'All Sections' }, ...['A', 'B', 'C'].map((s) => ({ value: s, label: `Section ${s}` }))]} />
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Submitted Sessions" subtitle="Who submitted each attendance session, when, and its summary" />
            {filteredSessions.length === 0 ? (
              <EmptyState
                title="No submitted sessions yet"
                description={`Sessions appear here after submission. Submit a session from the Mark Attendance tab for ${today}.`}
              />
            ) : (
              <TableWrap>
                <thead className="bg-slate-50">
                  <tr>
                    <Th>Date</Th>
                    <Th>Class · Section</Th>
                    <Th>Submitted By</Th>
                    <Th>Time</Th>
                    <Th>Present</Th>
                    <Th>Absent</Th>
                    <Th>Not Marked</Th>
                    <Th>Roster</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredSessions.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50">
                      <Td className="font-medium text-slate-900">{s.date}</Td>
                      <Td>{s.className} · {s.section}</Td>
                      <Td>{s.submittedBy}</Td>
                      <Td>{s.submittedAt}</Td>
                      <Td className="font-semibold text-emerald-600">{s.totals.present}</Td>
                      <Td className="font-semibold text-red-600">{s.totals.absent}</Td>
                      <Td className="text-slate-500">{s.totals.unmarked}</Td>
                      <Td>{s.totals.roster}</Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </>
      )}

      {confirming && (
        <SubmitConfirm
          date={date}
          className={className}
          section={activeSection}
          counts={counts}
          onCancel={() => setConfirming(false)}
          onConfirm={doSubmit}
        />
      )}
    </div>
  );
}
