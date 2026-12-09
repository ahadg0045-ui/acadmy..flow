import { useMemo } from 'react';
import { Users, UserCheck, UserX, Percent, TrendingUp, TrendingDown, Info } from 'lucide-react';
import { Card, CardHeader, StatusBadge, TableWrap, Th, Td } from '../components/ui';
import { useApp } from '../store/AppContext';
import { PageHeader } from '../components/Sidebar';

function StatCard({ label, value, sub, icon: Icon, tone, trend }: {
  label: string;
  value: string;
  sub?: string;
  icon: typeof Users;
  tone: 'blue' | 'emerald' | 'red' | 'amber';
  trend?: 'up' | 'down';
}) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    emerald: 'bg-emerald-50 text-emerald-600',
    red: 'bg-red-50 text-red-600',
    amber: 'bg-amber-50 text-amber-600',
  } as const;
  return (
    <Card className="min-w-0 p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
          {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
        </div>
        <div className={`flex h-11 w-11 items-center justify-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
      {trend && (
        <div className={`mt-3 flex items-center gap-1 text-xs font-medium ${trend === 'up' ? 'text-emerald-600' : 'text-red-600'}`}>
          {trend === 'up' ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
          <span>{trend === 'up' ? '+2.1% vs last week' : '-1.4% vs last week'}</span>
        </div>
      )}
    </Card>
  );
}

export function DashboardPage() {
  const { students, attendance, callJobs, today } = useApp();

  const stats = useMemo(() => {
    const active = students.filter((s) => s.status === 'active');
    const todayMarks = active.map((s) => attendance[`${today}|${s.id}`]);
    const present = todayMarks.filter((m) => m === 'present').length;
    const absent = todayMarks.filter((m) => m === 'absent').length;
    const pct = active.length ? Math.round(((present) / active.length) * 100) : 0;
    return { total: active.length, present, absent, pct };
  }, [students, attendance]);

  const recentActivity = useMemo(() => {
    const rows = students
      .filter((s) => attendance[`${today}|${s.id}`] === 'absent')
      .slice(0, 8)
      .map((s) => ({
        id: s.id,
        name: s.name,
        className: s.className,
        section: s.section,
        mark: attendance[`${today}|${s.id}`] as 'absent',
        time: 'Recorded today',
      }));
    return rows;
  }, [students, attendance]);

  const pendingCalls = callJobs.filter((j) => j.status === 'pending' || j.status === 'calling').length;

  const overviewBars = useMemo(() => {
    const groups = new Map<string, { total: number; present: number }>();
    for (const s of students.filter((x) => x.status === 'active')) {
      const gk = s.className;
      const g = groups.get(gk) ?? { total: 0, present: 0 };
      g.total++;
      if (attendance[`${today}|${s.id}`] === 'present') g.present++;
      groups.set(gk, g);
    }
    return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }));
  }, [students, attendance]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        subtitle="Attendance overview for today across all grades and sections."
      />

      <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Live data from the academy database. Attendance marks and call updates are saved in real time.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {/* min-w-0 on cards prevents table/badge content from forcing horizontal overflow */}
        <StatCard label="Total Students" value={String(stats.total)} sub="Across 5 grades, 11 sections" icon={Users} tone="blue" />
        <StatCard label="Present Today" value={String(stats.present)} sub="Marked by attendance staff" icon={UserCheck} tone="emerald" trend="up" />
        <StatCard label="Absent Today" value={String(stats.absent)} sub={`${pendingCalls} parent call jobs open`} icon={UserX} tone="red" />
        <StatCard label="Attendance %" value={`${stats.pct}%`} sub="Target: 92%" icon={Percent} tone="amber" trend="down" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
        <Card className="min-w-0 xl:col-span-3">
          <CardHeader title="Today's Attendance Overview" subtitle="Presence by grade, today" />
          <div className="space-y-4 px-5 py-5">
            {overviewBars.map(([grade, g]) => {
              const pct = g.total ? Math.round((g.present / g.total) * 100) : 0;
              return (
                <div key={grade}>
                  <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 text-sm">
                    <span className="font-medium text-slate-700">{grade}</span>
                    <span className="text-slate-500">{g.present}/{g.total} present · {pct}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full transition-all ${pct >= 90 ? 'bg-emerald-500' : pct >= 75 ? 'bg-amber-500' : 'bg-red-500'}`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="min-w-0 xl:col-span-2">
          <CardHeader title="Recent Attendance Activity" subtitle="Latest marks recorded today" />
          <div className="max-h-[420px] overflow-y-auto">
            <TableWrap>
              <thead className="bg-slate-50">
                <tr>
                  <Th>Student</Th>
                  <Th>Class</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {recentActivity.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <Td>
                      <p className="font-medium text-slate-900">{r.name}</p>
                      <p className="text-xs text-slate-500">{r.time}</p>
                    </Td>
                    <Td>{r.className} · {r.section}</Td>
                    <Td><StatusBadge status={r.mark} /></Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          </div>
        </Card>
      </div>
    </div>
  );
}
