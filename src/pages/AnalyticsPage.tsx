import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Users, UserCheck, UserX, Percent, PhoneCall, CheckCircle2, PhoneMissed,
  Download, RefreshCw, TrendingUp, TrendingDown, Minus, BarChart3, AlertCircle,
} from 'lucide-react';
import { Card, CardHeader, Button, Select, TableWrap, Th, Td, EmptyState } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { useApp } from '../store/AppContext';
import { api, ApiError, type AnalyticsResponse } from '../lib/api';

type RangeKey = 'daily' | 'weekly' | 'monthly';

const RANGE_DAYS: Record<RangeKey, number> = { daily: 7, weekly: 28, monthly: 90 };

function shiftDate(base: Date, days: number): string {
  const d = new Date(base);
  d.setDate(d.getDate() - days);
  return localDate(d);
}

function localDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function pct(present: number, absent: number): number {
  const total = present + absent;
  return total ? Math.round((present / total) * 100) : 0;
}

function fmtShort(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

/** SVG line chart of attendance % over the window. */
function TrendChart({ points }: { points: { label: string; value: number }[] }) {
  if (points.length === 0) {
    return <p className="px-5 py-8 text-center text-sm text-slate-500">No attendance records in this window.</p>;
  }
  const W = 720; const H = 200; const PAD_L = 34; const PAD_B = 24; const PAD_T = 10;
  const innerW = W - PAD_L - 10;
  const innerH = H - PAD_B - PAD_T;
  const x = (i: number) => PAD_L + (points.length === 1 ? innerW / 2 : (i / (points.length - 1)) * innerW);
  const y = (v: number) => PAD_T + innerH - (v / 100) * innerH;
  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = `${line} L${x(points.length - 1).toFixed(1)},${PAD_T + innerH} L${x(0).toFixed(1)},${PAD_T + innerH} Z`;
  const labelEvery = Math.max(1, Math.ceil(points.length / 8));

  return (
    <div className="w-full overflow-x-auto px-5 py-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[420px]" role="img" aria-label="Attendance percentage trend">
        {[0, 25, 50, 75, 100].map((v) => (
          <g key={v}>
            <line x1={PAD_L} x2={W - 10} y1={y(v)} y2={y(v)} stroke="#e2e8f0" strokeWidth="1" />
            <text x={PAD_L - 6} y={y(v) + 3} textAnchor="end" fontSize="9" fill="#94a3b8">{v}%</text>
          </g>
        ))}
        <path d={area} fill="rgba(37,99,235,0.08)" />
        <path d={line} fill="none" stroke="#2563eb" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={p.label + i}>
            <circle cx={x(i)} cy={y(p.value)} r="2.5" fill="#2563eb" />
            <title>{`${p.label}: ${p.value}%`}</title>
          </g>
        ))}
        {points.map((p, i) => (i % labelEvery === 0 ? (
          <text key={`t-${p.label}-${i}`} x={x(i)} y={H - 6} textAnchor="middle" fontSize="9" fill="#64748b">{p.label}</text>
        ) : null))}
      </svg>
    </div>
  );
}

/** Horizontal class comparison bars. */
function ClassBars({ rows }: { rows: { name: string; pct: number; present: number; absent: number }[] }) {
  if (rows.length === 0) {
    return <p className="px-5 py-8 text-center text-sm text-slate-500">No attendance records in this window.</p>;
  }
  return (
    <div className="space-y-4 px-5 py-5">
      {rows.map((r) => (
        <div key={r.name}>
          <div className="mb-1.5 flex flex-wrap items-center justify-between gap-x-3 text-sm">
            <span className="font-medium text-slate-700">{r.name}</span>
            <span className="text-slate-500">{r.present}/{r.present + r.absent} present · {r.pct}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className={`h-full rounded-full transition-all ${r.pct >= 90 ? 'bg-emerald-500' : r.pct >= 75 ? 'bg-amber-500' : 'bg-red-500'}`}
              style={{ width: `${r.pct}%` }}
            />
          </div>
        </div>
      ))}
    </div>
  );
}

function StatCard({ label, value, sub, icon: Icon, tone }: {
  label: string; value: string; sub?: React.ReactNode; icon: typeof Users; tone: 'blue' | 'emerald' | 'red' | 'amber';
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
          {sub && <p className="mt-1 truncate text-xs text-slate-500">{sub}</p>}
        </div>
        <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </Card>
  );
}

function downloadCsv(filename: string, headers: string[], rows: (string | number)[][]) {
  const esc = (v: string | number) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [headers, ...rows].map((r) => r.map(esc).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function AnalyticsPage() {
  const { classes, students } = useApp();
  const [range, setRange] = useState<RangeKey>('weekly');
  const [classId, setClassId] = useState('all');
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const to = localDate(new Date());
      const from = shiftDate(new Date(), RANGE_DAYS[range] - 1);
      const res = await api.getAnalytics(from, to, classId === 'all' ? undefined : classId);
      setData(res);
      setOffline(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Failed to load analytics');
      setOffline(e instanceof ApiError && e.kind === 'network');
    } finally {
      setLoading(false);
    }
  }, [range, classId]);

  useEffect(() => {
    void load();
  }, [load]);

  const trendPoints = useMemo(() => {
    const map = new Map<string, { present: number; absent: number }>();
    for (const d of data?.daily ?? []) map.set(d.date, { present: d.present, absent: d.absent });
    const days: { label: string; value: number }[] = [];
    const to = new Date();
    for (let i = RANGE_DAYS[range] - 1; i >= 0; i--) {
      const dt = new Date(to);
      dt.setDate(dt.getDate() - i);
      const key = localDate(dt);
      const hit = map.get(key);
      days.push({ label: fmtShort(key), value: hit ? pct(hit.present, hit.absent) : 0 });
    }
    // Drop leading/trailing zero-activity days for a tighter chart, keep interior gaps.
    const first = days.findIndex((d) => d.value > 0);
    const last = days.length - 1 - [...days].reverse().findIndex((d) => d.value > 0);
    return first === -1 ? [] : days.slice(first, last + 1);
  }, [data, range]);

  const classRows = useMemo(() =>
    (data?.byClass ?? []).map((c) => ({
      name: c.class_name,
      pct: pct(c.present, c.absent),
      present: c.present,
      absent: c.absent,
    })), [data]);

  const totals = data?.totals ?? { present: 0, absent: 0 };
  const attendancePct = pct(totals.present, totals.absent);
  const calls = data?.calls ?? { pending: 0, calling: 0, completed: 0, no_answer: 0, cancelled: 0 };
  const openCalls = calls.pending + calls.calling;
  const totalMarks = totals.present + totals.absent;

  // Period-over-period comparison for the headline percentage.
  const half = Math.floor(trendPoints.length / 2);
  const firstHalf = trendPoints.slice(0, half);
  const secondHalf = trendPoints.slice(half);
  const avg = (arr: { value: number }[]) => (arr.length ? arr.reduce((s, p) => s + p.value, 0) / arr.length : 0);
  const delta = trendPoints.length >= 2 ? Math.round(avg(secondHalf) - avg(firstHalf)) : 0;

  const activeStudents = students.filter((s) => s.status === 'active').length;

  const exportTrend = () => {
    downloadCsv(
      `academyflow-attendance-trend-${range}.csv`,
      ['Date', 'Present', 'Absent', 'Attendance %'],
      (data?.daily ?? []).map((d) => [d.date, d.present, d.absent, pct(d.present, d.absent)])
    );
  };

  const exportByClass = () => {
    downloadCsv(
      'academyflow-attendance-by-class.csv',
      ['Class', 'Roster', 'Present Marks', 'Absent Marks', 'Attendance %'],
      (data?.byClass ?? []).map((c) => [c.class_name, c.roster, c.present, c.absent, pct(c.present, c.absent)])
    );
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Analytics"
        subtitle="Attendance and parent-call statistics across the academy."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-40">
              <Select
                value={range}
                onChange={(v) => setRange(v as RangeKey)}
                options={[
                  { value: 'daily', label: 'Last 7 days' },
                  { value: 'weekly', label: 'Last 28 days' },
                  { value: 'monthly', label: 'Last 90 days' },
                ]}
              />
            </div>
            <div className="w-44">
              <Select
                value={classId}
                onChange={setClassId}
                options={[
                  { value: 'all', label: 'All Classes' },
                  ...classes.map((c) => ({ value: c.id, label: c.name })),
                ]}
              />
            </div>
            <Button variant="secondary" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} /> Refresh
            </Button>
          </div>
        }
      />

      {error && (
        <div className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${offline ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex-1">
            <p>{error}</p>
            <Button size="sm" variant="secondary" className="mt-2" onClick={() => void load()}>Retry</Button>
          </div>
        </div>
      )}

      {loading && !data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200/70" />)}
          </div>
          <div className="h-72 animate-pulse rounded-xl bg-slate-200/70" />
        </div>
      ) : (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Active Students" value={String(activeStudents)} sub={`${classes.length} classes tracked`} icon={Users} tone="blue" />
            <StatCard label="Present (window)" value={String(totals.present)} sub={`${totalMarks} marks recorded`} icon={UserCheck} tone="emerald" />
            <StatCard label="Absent (window)" value={String(totals.absent)} sub={`${openCalls} open call jobs`} icon={UserX} tone="red" />
            <StatCard
              label="Attendance %"
              value={`${attendancePct}%`}
              icon={Percent}
              tone="amber"
              sub={trendPoints.length >= 2 ? (
                <span className={`inline-flex items-center gap-1 ${delta > 0 ? 'text-emerald-600' : delta < 0 ? 'text-red-600' : 'text-slate-500'}`}>
                  {delta > 0 ? <TrendingUp className="h-3.5 w-3.5" /> : delta < 0 ? <TrendingDown className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
                  {delta > 0 ? `+${delta}` : delta} pts vs earlier half
                </span>
              ) : undefined}
            />
          </div>

          {/* Trends */}
          <Card className="min-w-0">
            <CardHeader
              title={`Attendance Trend — ${range === 'daily' ? 'Daily (7 days)' : range === 'weekly' ? 'Weekly (28 days)' : 'Monthly (90 days)'}`}
              subtitle="Percentage of present marks per day"
              action={<Button size="sm" variant="secondary" onClick={exportTrend}><Download className="h-4 w-4" /> Export CSV</Button>}
            />
            <TrendChart points={trendPoints} />
          </Card>

          {/* Class comparison + call stats */}
          <div className="grid grid-cols-1 gap-6 xl:grid-cols-5">
            <Card className="min-w-0 xl:col-span-3">
              <CardHeader
                title="Class-wise Attendance Comparison"
                subtitle="Presence rate per class in the selected window"
                action={<Button size="sm" variant="secondary" onClick={exportByClass}><Download className="h-4 w-4" /> Export CSV</Button>}
              />
              <ClassBars rows={classRows} />
            </Card>

            <Card className="min-w-0 xl:col-span-2">
              <CardHeader title="Parent Call Statistics" subtitle={`Call jobs dated in the selected window`} />
              <div className="space-y-3 px-5 py-5">
                {[
                  { label: 'Pending', value: calls.pending, icon: PhoneCall, cls: 'bg-slate-50 text-slate-700' },
                  { label: 'In Progress', value: calls.calling, icon: PhoneCall, cls: 'bg-blue-50 text-blue-700' },
                  { label: 'Completed', value: calls.completed, icon: CheckCircle2, cls: 'bg-emerald-50 text-emerald-700' },
                  { label: 'No Answer', value: calls.no_answer, icon: PhoneMissed, cls: 'bg-amber-50 text-amber-700' },
                  { label: 'Cancelled', value: calls.cancelled, icon: PhoneMissed, cls: 'bg-slate-50 text-slate-500' },
                ].map((s) => (
                  <div key={s.label} className={`flex items-center justify-between rounded-lg px-4 py-3 ${s.cls}`}>
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <s.icon className="h-4 w-4" /> {s.label}
                    </span>
                    <span className="text-lg font-bold">{s.value}</span>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          {/* Detail table */}
          <Card className="min-w-0">
            <CardHeader title="Daily Breakdown" subtitle="Marks recorded per day in the window" />
            {(data?.daily ?? []).length === 0 ? (
              <EmptyState
                title="No attendance data"
                description="No marks were recorded in this window for the selected class. Try a wider range or another class."
              />
            ) : (
              <TableWrap>
                <thead className="bg-slate-50">
                  <tr>
                    <Th>Date</Th>
                    <Th>Present</Th>
                    <Th>Absent</Th>
                    <Th>Attendance %</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(data?.daily ?? []).slice().reverse().map((d) => (
                    <tr key={d.date} className="hover:bg-slate-50">
                      <Td className="font-medium text-slate-900">{d.date}</Td>
                      <Td>{d.present}</Td>
                      <Td>{d.absent}</Td>
                      <Td>
                        <span className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          pct(d.present, d.absent) >= 90 ? 'bg-emerald-50 text-emerald-700'
                          : pct(d.present, d.absent) >= 75 ? 'bg-amber-50 text-amber-700'
                          : 'bg-red-50 text-red-700'}`}
                        >
                          {pct(d.present, d.absent)}%
                        </span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>

          <div className="flex items-center gap-2 rounded-lg bg-slate-50 px-4 py-3 text-xs text-slate-500">
            <BarChart3 className="h-3.5 w-3.5 shrink-0" />
            Figures reflect attendance marks recorded between {data?.window.from} and {data?.window.to}
            {data?.window.class_id ? ' for the selected class' : ' across all classes'}.
          </div>
        </>
      )}
    </div>
  );
}
