import { useState } from 'react';
import { Clock, PhoneCall, Save, Info } from 'lucide-react';
import { Button, Card, CardHeader, Input, Select } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { useApp } from '../store/AppContext';

export function SettingsPage() {
  const { settings, updateSettings } = useApp();
  const [saved, setSaved] = useState(false);
  const [deadline, setDeadline] = useState(settings.attendanceDeadline);
  const [deadlineGrace, setDeadlineGrace] = useState(settings.deadlineGraceMinutes);
  const [callHours, setCallHours] = useState({ start: settings.callHoursStart, end: settings.callHoursEnd });
  const [maxAttempts, setMaxAttempts] = useState(settings.maxCallAttempts);

  const save = () => {
    updateSettings({
      attendanceDeadline: deadline,
      deadlineGraceMinutes: deadlineGrace,
      callHoursStart: callHours.start,
      callHoursEnd: callHours.end,
      maxCallAttempts: maxAttempts,
    });
    setSaved(true);
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Settings" subtitle="Workflow rules for the attendance pipeline." />

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <Card>
          <CardHeader title="Attendance Deadline" subtitle="Unmarked students become absence-verification candidates after this time" />
          <div className="space-y-4 px-5 py-5">
            <div>
              <label className="mb-1 flex items-center gap-2 text-xs font-semibold text-slate-600">
                <Clock className="h-3.5 w-3.5" /> Daily marking deadline
              </label>
              <input
                type="time"
                value={deadline}
                onChange={(e) => { setDeadline(e.target.value); setSaved(false); }}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Grace period (minutes)</label>
              <Input value={deadlineGrace} onChange={(v) => { setDeadlineGrace(v.replace(/\D/g, '')); setSaved(false); }} />
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              After {deadline} + {deadlineGrace} min, any student without a mark enters the Absence Verification queue.
            </div>
          </div>
        </Card>

        <Card>
          <CardHeader title="Parent Call Policy" subtitle="Rules the call centre follows for verified absences" />
          <div className="space-y-4 px-5 py-5">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 flex items-center gap-2 text-xs font-semibold text-slate-600">
                  <PhoneCall className="h-3.5 w-3.5" /> Calling hours start
                </label>
                <input
                  type="time"
                  value={callHours.start}
                  onChange={(e) => { setCallHours({ ...callHours, start: e.target.value }); setSaved(false); }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">Calling hours end</label>
                <input
                  type="time"
                  value={callHours.end}
                  onChange={(e) => { setCallHours({ ...callHours, end: e.target.value }); setSaved(false); }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Maximum call attempts</label>
              <Select
                value={maxAttempts}
                onChange={(v) => { setMaxAttempts(v); setSaved(false); }}
                options={['1', '2', '3', '4', '5'].map((n) => ({ value: n, label: n }))}
              />
            </div>
            <div className="flex items-start gap-2 rounded-lg bg-slate-50 px-3 py-2.5 text-xs text-slate-500">
              <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Jobs that hit the maximum attempts are flagged for the administrator to review.
            </div>
          </div>
        </Card>
      </div>

      <div className="flex items-center gap-3">
        <Button onClick={save}><Save className="h-4 w-4" /> Save Settings</Button>
        {saved && <span className="text-sm font-medium text-emerald-600">Settings saved.</span>}
      </div>
    </div>
  );
}
