import { useMemo } from 'react';
import { Download, TrendingUp } from 'lucide-react';
import { Button, Card, CardHeader, TableWrap, Td, Th } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { useApp } from '../store/AppContext';

export function ReportsPage() {
  const { students, attendance, sessions, today } = useApp();

  const classReports = useMemo(() => {
    return [...new Set(students.map((s) => s.className))]
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .map((cn) => {
        const list = students.filter((s) => s.className === cn && s.status === 'active');
        const present = list.filter((s) => attendance[`${today}|${s.id}`] === 'present').length;
        const absent = list.filter((s) => attendance[`${today}|${s.id}`] === 'absent').length;
        const pct = list.length ? Math.round((present / list.length) * 100) : 0;
        return { className: cn, total: list.length, present, absent, pct };
      });
  }, [students, attendance]);

  const weeklyTrend = useMemo(() => {
    // Mon–Fri trend ending with today's real number; earlier days are history-based.
    const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
    const todayPct = (() => {
      const active = students.filter((s) => s.status === 'active');
      const present = active.filter((s) => attendance[`${today}|${s.id}`] === 'present').length;
      return active.length ? Math.round((present / active.length) * 100) : 0;
    })();
    // Build the week from the last four recorded session dates before today.
    const past = [...new Set(sessions.filter((s) => s.date < today).map((s) => s.date))].sort().slice(-4);
    const pastPcts = past.map((d) => {
      const list = students.filter((s) => s.status === 'active');
      const present = list.filter((s) => attendance[`${d}|${s.id}`] === 'present').length;
      return list.length ? Math.round((present / list.length) * 100) : 0;
    });
    const padded = [...Array(4 - pastPcts.length).fill(todayPct), ...pastPcts];
    return labels.map((l, i) => ({ label: l, pct: i < 4 ? padded[i] : todayPct }));
  }, [students, attendance, sessions, today]);

  const exportCsv = () => {
    const header = 'Class,Total,Present,Absent,Attendance %\n';
    const rows = classReports.map((r) => `${r.className},${r.total},${r.present},${r.absent},${r.pct}%`).join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'academyflow-attendance-report.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Reports"
        subtitle="Attendance summaries by grade."
        action={<Button variant="secondary" onClick={exportCsv}><Download className="h-4 w-4" /> Export CSV</Button>}
      />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Weekly Attendance Trend" subtitle="Percentage of students present, Mon–Fri" />
          <div className="flex h-56 items-end justify-around gap-3 px-5 pb-6 pt-4">
            {weeklyTrend.map((d, i) => (
              <div key={d.label} className="flex flex-1 flex-col items-center gap-2">
                <span className="text-xs font-semibold text-slate-600">{d.pct}%</span>
                <div
                  className={`w-full max-w-12 rounded-t-lg transition-all ${i === weeklyTrend.length - 1 ? 'bg-blue-600' : 'bg-blue-200'}`}
                  style={{ height: `${(d.pct / 100) * 160}px` }}
                />
                <span className="text-xs text-slate-500">{d.label}</span>
              </div>
            ))}
          </div>
          <div className="flex items-center gap-2 border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
            <TrendingUp className="h-4 w-4 text-emerald-500" />
            Overall weekly average: {Math.round(weeklyTrend.reduce((a, d) => a + d.pct, 0) / weeklyTrend.length)}%
          </div>
        </Card>

        <Card>
          <CardHeader title="Attendance by Class" subtitle="Today's marks per grade" />
          <TableWrap>
            <thead className="bg-slate-50">
              <tr>
                <Th>Class</Th>
                <Th>Total</Th>
                <Th>Present</Th>
                <Th>Absent</Th>
                <Th>Rate</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {classReports.map((r) => (
                <tr key={r.className} className="hover:bg-slate-50">
                  <Td className="font-medium text-slate-900">{r.className}</Td>
                  <Td>{r.total}</Td>
                  <Td className="text-emerald-600">{r.present}</Td>
                  <Td className="text-red-600">{r.absent}</Td>
                  <Td>
                    <span className={`font-semibold ${r.pct >= 90 ? 'text-emerald-600' : r.pct >= 75 ? 'text-amber-600' : 'text-red-600'}`}>
                      {r.pct}%
                    </span>
                  </Td>
                </tr>
              ))}
            </tbody>
          </TableWrap>
        </Card>
      </div>
    </div>
  );
}
