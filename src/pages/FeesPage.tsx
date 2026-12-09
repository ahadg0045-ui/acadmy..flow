import { useMemo, useState } from 'react';
import {
  CreditCard, CheckCircle2, Clock, Search, CalendarPlus, ShieldCheck, Info,
} from 'lucide-react';
import { Button, Card, CardHeader, EmptyState, Input, Select, TableWrap, Td, Th } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { useApp } from '../store/AppContext';
import { useAuth } from '../auth/AuthContext';
import { canManageFees } from '../auth/permissions';
import type { FeeStatus } from '../types';

function localMonth(d: Date = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function money(cents: number): string {
  return `$${(cents / 100).toFixed(2)}`;
}

function FeeBadge({ status }: { status: FeeStatus }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${
      status === 'paid'
        ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20'
        : 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20'}`}
    >
      {status === 'paid' ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
      {status === 'paid' ? 'Paid' : 'Not Paid'}
    </span>
  );
}

function VerifyModal({ feeId, feeMonth, studentName, onClose }: { feeId: string; feeMonth: string; studentName: string; onClose: (verified: boolean) => void }) {
  const { verifyFee } = useApp();
  const [slip, setSlip] = useState('');
  const [error, setError] = useState('');

  const confirm = async () => {
    setError('');
    try {
      await verifyFee(feeId, slip.trim() || undefined);
      onClose(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not verify payment');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-slate-900/50" onClick={() => onClose(false)} />
      <div className="relative w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
        <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
          <ShieldCheck className="h-5 w-5 text-emerald-600" /> Verify Payment
        </h2>
        <p className="mt-1 text-sm text-slate-500">{studentName} · {feeMonth}</p>
        <div className="mt-4">
          <label className="mb-1 block text-xs font-semibold text-slate-600">Payment slip reference (optional)</label>
          <Input value={slip} onChange={setSlip} placeholder="e.g. RCPT-2026-0042" />
        </div>
        {error && <p className="mt-2 text-xs text-red-600">{error}</p>}
        <p className="mt-3 text-xs text-slate-500">
          Marking as paid records your name and the time as the verification. History is preserved and cannot be silently altered.
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <Button variant="secondary" onClick={() => onClose(false)}>Cancel</Button>
          <Button variant="success" onClick={() => void confirm()}>Mark as Paid</Button>
        </div>
      </div>
    </div>
  );
}

export function FeesPage() {
  const { fees, classes, generateFees, loading, error, offline, refresh } = useApp();
  const { user } = useAuth();
  const canManage = canManageFees(user?.role ?? 'Attendance Tracker');

  const [monthFilter, setMonthFilter] = useState(localMonth());
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [genMonth, setGenMonth] = useState(localMonth());
  const [genAmount, setGenAmount] = useState('5000');
  const [genDue, setGenDue] = useState(`${localMonth()}-10`);
  const [genClass, setGenClass] = useState('all');
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState('');
  const [verifyTarget, setVerifyTarget] = useState<{ id: string; name: string; month: string } | null>(null);

  const months = useMemo(() => [...new Set(fees.map((f) => f.feeMonth))].sort().reverse(), [fees]);
  const monthOptions = useMemo(() => {
    const opts = months.map((m) => ({ value: m, label: m }));
    return opts.some((o) => o.value === monthFilter) ? opts : [{ value: monthFilter, label: monthFilter }, ...opts];
  }, [months, monthFilter]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return fees.filter((f) => {
      if (monthFilter !== 'all' && f.feeMonth !== monthFilter) return false;
      if (statusFilter !== 'all' && f.status !== statusFilter) return false;
      if (q && !`${f.studentName} ${f.rollNumber} ${f.className}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [fees, monthFilter, statusFilter, search]);

  const stats = useMemo(() => ({
    total: filtered.length,
    paid: filtered.filter((f) => f.status === 'paid').length,
    unpaid: filtered.filter((f) => f.status === 'not_paid').length,
    overdue: filtered.filter((f) => f.status === 'not_paid' && f.dueDate < new Date().toISOString().slice(0, 10)).length,
  }), [filtered]);

  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 4000); };

  const runGenerate = async () => {
    const amount = Number(genAmount);
    if (!Number.isInteger(amount) || amount <= 0) { showToast('Enter a valid amount in cents.'); return; }
    setBusy(true);
    try {
      const scope = genClass === 'all' ? undefined : { classId: genClass };
      const created = await generateFees(genMonth, amount, genDue, scope);
      showToast(`Created ${created} unpaid fee record${created === 1 ? '' : 's'} for ${genMonth}. Existing records are untouched.`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Could not generate fees.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Monthly Fees"
        subtitle="Per-student monthly fee records with paid / not-paid tracking and verification."
      />

      {!canManage && (
        <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>You have read-only access to fee status. Payment verification is performed by an Administrator.</p>
        </div>
      )}

      {canManage && (
        <Card>
          <CardHeader title="Generate Monthly Fees" subtitle="Creates an unpaid record per active student for the month. Existing records for that month are never duplicated or overwritten." />
          <div className="grid grid-cols-1 gap-3 px-5 py-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Month</label>
              <input type="month" value={genMonth} onChange={(e) => setGenMonth(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Amount (cents)</label>
              <Input value={genAmount} onChange={setGenAmount} placeholder="e.g. 5000 = $50.00" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Due date</label>
              <input type="date" value={genDue} onChange={(e) => setGenDue(e.target.value)}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Scope</label>
              <Select value={genClass} onChange={setGenClass}
                options={[{ value: 'all', label: 'All Classes' }, ...classes.map((c) => ({ value: c.id, label: c.name }))]} />
            </div>
            <div className="flex items-end">
              <Button className="w-full" disabled={busy} onClick={() => void runGenerate()}>
                <CalendarPlus className="h-4 w-4" /> {busy ? 'Generating…' : 'Generate Fees'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: 'Records', value: stats.total, cls: 'text-slate-900' },
          { label: 'Paid', value: stats.paid, cls: 'text-emerald-600' },
          { label: 'Not Paid', value: stats.unpaid, cls: 'text-amber-600' },
          { label: 'Overdue', value: stats.overdue, cls: 'text-red-600' },
        ].map((s) => (
          <Card key={s.label} className="p-4 text-center">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{s.label}</p>
            <p className={`mt-1 text-2xl font-bold ${s.cls}`}>{s.value}</p>
          </Card>
        ))}
      </div>

      <Card className="p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search student, roll number, or class..."
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500" />
          </div>
          <div className="grid grid-cols-2 gap-3 lg:w-96">
            <Select value={monthFilter} onChange={setMonthFilter} options={[{ value: 'all', label: 'All Months' }, ...monthOptions]} />
            <Select value={statusFilter} onChange={setStatusFilter} options={[{ value: 'all', label: 'All Statuses' }, { value: 'not_paid', label: 'Not Paid' }, { value: 'paid', label: 'Paid' }]} />
          </div>
        </div>
      </Card>

      <Card>
        <CardHeader title="Fee Records" subtitle={`${filtered.length} record${filtered.length === 1 ? '' : 's'} shown`} />
        {loading && fees.length === 0 ? (
          <EmptyState title="Loading fee records…" description="Fetching the latest data." />
        ) : error ? (
          <EmptyState title="Could not load fees" description={offline ? 'You appear to be offline. Reconnect and retry.' : error} />
        ) : filtered.length === 0 ? (
          <EmptyState title="No fee records" description={canManage ? 'Generate monthly fees above to create records for active students.' : 'No fee records exist yet for this filter.'} />
        ) : (
          <TableWrap>
            <thead className="bg-slate-50">
              <tr>
                <Th>Student</Th>
                <Th>Class</Th>
                <Th>Month</Th>
                <Th>Amount</Th>
                <Th>Due</Th>
                <Th>Status</Th>
                <Th>Verified By</Th>
                {canManage && <Th className="text-right">Action</Th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((f) => (
                <tr key={f.id} className="hover:bg-slate-50">
                  <Td>
                    <p className="font-medium text-slate-900">{f.studentName}</p>
                    <p className="font-mono text-xs text-slate-500">Roll {f.rollNumber}</p>
                  </Td>
                  <Td>{f.className} · {f.section}</Td>
                  <Td>{f.feeMonth}</Td>
                  <Td className="font-medium">{money(f.amountCents)}</Td>
                  <Td>{f.dueDate}</Td>
                  <Td><FeeBadge status={f.status} /></Td>
                  <Td>
                    {f.status === 'paid'
                      ? <span className="text-xs text-slate-600">{f.paidByName ?? '—'}{f.paidAt ? ` · ${f.paidAt.slice(0, 10)}` : ''}</span>
                      : <span className="text-xs text-slate-400">—</span>}
                  </Td>
                  {canManage && (
                    <Td className="text-right">
                      {f.status === 'not_paid' ? (
                        <Button
                          size="sm"
                          variant="success"
                          onClick={() => setVerifyTarget({ id: f.id, name: f.studentName, month: f.feeMonth })}
                        >
                          <CreditCard className="h-3.5 w-3.5" /> Verify Payment
                        </Button>
                      ) : (
                        <span className="text-xs text-slate-400">{f.slipReference ?? ''}</span>
                      )}
                    </Td>
                  )}
                </tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </Card>

      {verifyTarget && (
        <VerifyModal
          feeId={verifyTarget.id}
          feeMonth={verifyTarget.month}
          studentName={verifyTarget.name}
          onClose={(verified) => {
            setVerifyTarget(null);
            if (verified) showToast(`Payment verified for ${verifyTarget.name} (${verifyTarget.month}).`);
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
