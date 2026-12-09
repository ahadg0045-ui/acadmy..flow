import { useMemo, useState } from 'react';
import { PhoneCall, PhoneOutgoing, CheckCircle2, PhoneMissed, Search, ChevronRight, Users, CircleCheck, CircleDashed } from 'lucide-react';
import { Button, Card, EmptyState, Input, Select, TableWrap, Td, Th } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { useApp } from '../store/AppContext';
import type { CallStatus } from '../types';

function CallStatusBadge({ status }: { status: CallStatus }) {
  const map = {
    pending: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20',
    calling: 'bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/20',
    completed: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    'no-answer': 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20',
    cancelled: 'bg-slate-100 text-slate-500 ring-1 ring-inset ring-slate-400/30',
  } as const;
  const label = { pending: 'Pending', calling: 'Calling', completed: 'Completed', 'no-answer': 'No Answer', cancelled: 'Cancelled' } as const;
  return <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${map[status]}`}>{label[status]}</span>;
}

interface ClassSummary {
  name: string;
  totalStudents: number;
  pending: number;
  inProgress: number;
  completed: number;
  noAnswer: number;
  jobs: number;
}

export function ParentCallsPage() {
  const { callJobs, students, classes, setCallJobStatus, addNote } = useApp();
  const [classFilter, setClassFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});

  const classOptions = useMemo(() => [
    { value: 'all', label: 'All Classes' },
    ...classes.map((c) => ({ value: c.name, label: c.name })),
  ], [classes]);

  // Per-class overview computed from real students + call jobs.
  const classSummaries = useMemo<ClassSummary[]>(() =>
    classes.map((c) => {
      const jobs = callJobs.filter((j) => j.className === c.name);
      return {
        name: c.name,
        totalStudents: students.filter((s) => s.className === c.name && s.status === 'active').length,
        pending: jobs.filter((j) => j.status === 'pending').length,
        inProgress: jobs.filter((j) => j.status === 'calling').length,
        completed: jobs.filter((j) => j.status === 'completed').length,
        noAnswer: jobs.filter((j) => j.status === 'no-answer').length,
        jobs: jobs.length,
      };
    }),
  [callJobs, students, classes]);

  const selectedSummary = classFilter === 'all' ? null : classSummaries.find((c) => c.name === classFilter) ?? null;

  // Jobs within the selected class, still respecting search + status filters.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return callJobs.filter((j) => {
      if (classFilter !== 'all' && j.className !== classFilter) return false;
      if (q && !`${j.studentName} ${j.parentName} ${j.parentPhone}`.toLowerCase().includes(q)) return false;
      if (statusFilter !== 'all' && j.status !== statusFilter) return false;
      return true;
    });
  }, [callJobs, classFilter, search, statusFilter]);

  // Group the filtered jobs by class, then section.
  const grouped = useMemo(() => {
    const byClass = new Map<string, Map<string, typeof filtered>>();
    for (const j of filtered) {
      if (!byClass.has(j.className)) byClass.set(j.className, new Map());
      const sections = byClass.get(j.className)!;
      if (!sections.has(j.section)) sections.set(j.section, []);
      sections.get(j.section)!.push(j);
    }
    return [...byClass.entries()].map(([className, sections]) => ({
      className,
      sections: [...sections.entries()].map(([section, jobs]) => ({ section, jobs })),
    }));
  }, [filtered]);

  const scopedStats = useMemo((() => {
    const source = classFilter === 'all' ? callJobs : callJobs.filter((j) => j.className === classFilter);
    return {
      pending: source.filter((j) => j.status === 'pending').length,
      inProgress: source.filter((j) => j.status === 'calling').length,
      completed: source.filter((j) => j.status === 'completed').length,
      noAnswer: source.filter((j) => j.status === 'no-answer').length,
    };
  }), [callJobs, classFilter]);

  // Operator flow: jump to the next class that still has open (pending/calling) calls.
  const nextClassWithWork = useMemo(() => {
    const order = classes.map((c) => c.name);
    const startIdx = classFilter === 'all' ? -1 : order.indexOf(classFilter);
    for (let step = 1; step <= order.length; step++) {
      const name = order[(startIdx + step) % order.length];
      const s = classSummaries.find((c) => c.name === name)!;
      if (s.pending > 0 || s.inProgress > 0) return name;
    }
    return null;
  }, [classFilter, classSummaries, classes]);

  const isClassComplete = (s: ClassSummary) => s.jobs > 0 && s.pending === 0 && s.inProgress === 0;

  return (
    <div className="space-y-6">
      <PageHeader title="Parent Calls" subtitle="Call-centre queue for verified absences, worked class by class. This is a demo — no real calls are placed." />

      {/* Class filter + search + status */}
      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-200 px-5 py-4 lg:flex-row lg:items-center">
          <div className="w-full lg:w-56">
            <Select
              value={classFilter}
              onChange={setClassFilter}
              options={classOptions}
            />
          </div>
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, parent, or phone..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div className="w-full lg:w-52">
            <Select
              value={statusFilter}
              onChange={setStatusFilter}
              options={[
                { value: 'all', label: 'All Statuses' },
                { value: 'pending', label: 'Pending' },
                { value: 'calling', label: 'Calling' },
                { value: 'completed', label: 'Completed' },
                { value: 'no-answer', label: 'No Answer' },
                { value: 'cancelled', label: 'Cancelled' },
              ]}
            />
          </div>
        </div>

        {/* Status counts for the selected class only */}
        <div className="grid grid-cols-2 gap-4 px-5 py-4 xl:grid-cols-4">
          <div className="flex items-center gap-3 rounded-lg bg-slate-50 px-4 py-3">
            <PhoneCall className="h-5 w-5 text-slate-600" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pending</p>
              <p className="text-xl font-bold text-slate-900">{scopedStats.pending}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-lg bg-blue-50 px-4 py-3">
            <PhoneOutgoing className="h-5 w-5 text-blue-600" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">In Progress</p>
              <p className="text-xl font-bold text-slate-900">{scopedStats.inProgress}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-lg bg-emerald-50 px-4 py-3">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Completed</p>
              <p className="text-xl font-bold text-slate-900">{scopedStats.completed}</p>
            </div>
          </div>
          <div className="flex items-center gap-3 rounded-lg bg-amber-50 px-4 py-3">
            <PhoneMissed className="h-5 w-5 text-amber-600" />
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">No Answer</p>
              <p className="text-xl font-bold text-slate-900">{scopedStats.noAnswer}</p>
            </div>
          </div>
        </div>
      </Card>

      {/* Class overview (only when no specific class is selected) */}
      {classFilter === 'all' && (
        <Card>
          <div className="border-b border-slate-200 px-5 py-4">
            <h3 className="text-sm font-semibold text-slate-900">Classes</h3>
            <p className="mt-0.5 text-xs text-slate-500">Select a class to work its call queue. Completion counts include every call job on record.</p>
          </div>
          <div className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-2 xl:grid-cols-3">
            {classSummaries.map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => setClassFilter(s.name)}
                className="flex items-center justify-between rounded-lg border border-slate-200 bg-white px-4 py-3 text-left transition-colors hover:border-blue-300 hover:bg-blue-50/40"
              >
                <div>
                  <p className="text-sm font-semibold text-slate-900">{s.name}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-slate-500">
                    <Users className="h-3 w-3" /> {s.totalStudents} students
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{s.pending} pending</span>
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">{s.completed} completed</span>
                    {isClassComplete(s) && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-emerald-700">
                        <CircleCheck className="h-3 w-3" /> Done
                      </span>
                    )}
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </button>
            ))}
          </div>
        </Card>
      )}

      {/* Selected class working panel */}
      {selectedSummary && (
        <Card className={`border ${isClassComplete(selectedSummary) ? 'border-emerald-200 bg-emerald-50/40' : ''}`}>
          <div className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-slate-900">{selectedSummary.name}</h3>
                {isClassComplete(selectedSummary) ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-600/20">
                    <CircleCheck className="h-3.5 w-3.5" /> All calls completed
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-700 ring-1 ring-inset ring-amber-600/20">
                    <CircleDashed className="h-3.5 w-3.5" /> {selectedSummary.pending + selectedSummary.inProgress} calls remaining
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {selectedSummary.totalStudents} students · {selectedSummary.pending} pending · {selectedSummary.completed} completed
                {selectedSummary.noAnswer > 0 && ` · ${selectedSummary.noAnswer} no answer`}
              </p>
            </div>
            <Button
              variant="secondary"
              disabled={!nextClassWithWork}
              onClick={() => nextClassWithWork && setClassFilter(nextClassWithWork)}
            >
              Move to next class <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        </Card>
      )}

      {/* Call jobs grouped by class and section */}
      {grouped.length === 0 ? (
        <Card>
          <EmptyState title="No call jobs found" description="Verified absences will appear here as call jobs in production." />
        </Card>
      ) : (
        grouped.map(({ className, sections }) => (
          <div key={className} className="space-y-4">
            {classFilter === 'all' && (
              <div className="flex items-center gap-3">
                <h3 className="text-sm font-bold uppercase tracking-wide text-slate-500">{className}</h3>
                <div className="h-px flex-1 bg-slate-200" />
              </div>
            )}
            {sections.map(({ section, jobs }) => (
              <Card key={`${className}-${section}`}>
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
                  <p className="text-sm font-semibold text-slate-900">
                    {classFilter === 'all' ? className : ''} {classFilter === 'all' && '·'} Section {section}
                  </p>
                  <p className="text-xs text-slate-500">{jobs.length} {jobs.length === 1 ? 'call' : 'calls'}</p>
                </div>
                <TableWrap>
                  <thead className="bg-slate-50">
                    <tr>
                      <Th>Student</Th>
                      <Th>Parent Phone</Th>
                      <Th>Status</Th>
                      <Th>Attempts</Th>
                      <Th>Last Call</Th>
                      <Th className="text-right">Actions</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {jobs.map((j) => (
                      <tr key={j.id} className="align-top hover:bg-slate-50">
                        <Td>
                          <p className="font-medium text-slate-900">{j.studentName}</p>
                          <p className="text-xs text-slate-500">{j.className} · {j.section} · {j.parentName}</p>
                        </Td>
                        <Td className="font-mono text-xs">{j.parentPhone}</Td>
                        <Td><CallStatusBadge status={j.status} /></Td>
                        <Td>{j.attempts}</Td>
                        <Td>{j.lastCallTime ?? '—'}</Td>
                        <Td>
                          <div className="flex flex-col items-end gap-2">
                            <div className="flex flex-wrap justify-end gap-2">
                              <Button size="sm" variant="primary" onClick={() => setCallJobStatus(j.id, 'calling')} disabled={j.status === 'calling'}>
                                <PhoneOutgoing className="h-3.5 w-3.5" /> Start Call
                              </Button>
                              <Button size="sm" variant="success" onClick={() => setCallJobStatus(j.id, 'completed')} disabled={j.status !== 'calling' && j.status !== 'no-answer'}>
                                <CheckCircle2 className="h-3.5 w-3.5" /> Done
                              </Button>
                              <Button size="sm" variant="secondary" onClick={() => setCallJobStatus(j.id, 'no-answer')}>
                                No Answer
                              </Button>
                            </div>
                            <div className="flex w-full max-w-xs gap-2">
                              <Input
                                value={noteDrafts[j.id] ?? j.note}
                                onChange={(v) => setNoteDrafts((p) => ({ ...p, [j.id]: v }))}
                                placeholder="Add call note..."
                                className="py-1.5 text-xs"
                              />
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => addNote(j.id, noteDrafts[j.id] ?? j.note)}
                              >
                                Save
                              </Button>
                            </div>
                            {j.note && <p className="max-w-xs text-right text-xs italic text-slate-500">“{j.note}”</p>}
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              </Card>
            ))}
          </div>
        ))
      )}
    </div>
  );
}
