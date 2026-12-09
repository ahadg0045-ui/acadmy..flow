import { useMemo, useState } from 'react';
import { School, Users, DoorOpen, Archive } from 'lucide-react';
import { Card, CardHeader, Button } from '../components/ui';
import { PageHeader } from '../components/Sidebar';
import { useApp } from '../store/AppContext';
import { useAuth } from '../auth/AuthContext';
import { canManageSettings } from '../auth/permissions';
import { api } from '../lib/api';

export function ClassesPage() {
  const { students, attendance, classes, today, refresh } = useApp();
  const { user } = useAuth();
  const canArchive = canManageSettings(user?.role ?? 'Attendance Tracker');
  const [busyId, setBusyId] = useState<string | null>(null);

  const toggleArchive = async (classId: string, archived: boolean) => {
    setBusyId(classId);
    try {
      await api.setClassArchived(classId, archived);
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const rows = useMemo(() =>
    classes.flatMap((c) =>
      c.sections.map((sec) => {
        const sectionStudents = students.filter((s) => s.className === c.name && s.section === sec && s.status === 'active');
        const present = sectionStudents.filter((s) => attendance[`${today}|${s.id}`] === 'present').length;
        return {
          id: `${c.id}-${sec}`,
          name: c.name,
          section: sec,
          classTeacher: c.classTeacher,
          room: c.room,
          count: sectionStudents.length,
          present,
        };
      })
    ), [students, attendance, classes, today]);

  const totalStudents = rows.reduce((a, r) => a + r.count, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Classes & Sections" subtitle="Structure of grades, sections, and their homeroom teachers." />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50 text-blue-600"><School className="h-5 w-5" /></div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Grades</p>
            <p className="text-2xl font-bold text-slate-900">{classes.length}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600"><DoorOpen className="h-5 w-5" /></div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Sections</p>
            <p className="text-2xl font-bold text-slate-900">{rows.length}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-4 p-5">
          <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-50 text-amber-600"><Users className="h-5 w-5" /></div>
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Active Students</p>
            <p className="text-2xl font-bold text-slate-900">{totalStudents}</p>
          </div>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-3">
        {classes.map((c) => (
          <Card key={c.id}>
            <CardHeader title={c.name} subtitle={`Homeroom: ${c.classTeacher}`} />
            <div className="space-y-3 px-5 py-4">
              <div className="flex items-center justify-between text-sm text-slate-600">
                <span>Room</span>
                <span className="font-medium text-slate-900">{c.room}</span>
              </div>
              <div className="flex items-center justify-between text-sm text-slate-600">
                <span>Total students</span>
                <span className="font-medium text-slate-900">{students.filter((s) => s.className === c.name && s.status === 'active').length}</span>
              </div>
              {canArchive && (
                <div className="pt-1">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={busyId === c.id}
                    onClick={() => void toggleArchive(c.id, true)}
                  >
                    <Archive className="h-3.5 w-3.5" /> Archive Class
                  </Button>
                </div>
              )}
              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Sections</p>
                <div className="flex flex-wrap gap-2">
                  {c.sections.map((sec) => {
                    const r = rows.find((x) => x.name === c.name && x.section === sec)!;
                    return (
                      <span key={sec} className="inline-flex items-center gap-2 rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                        Section {sec}
                        <span className="rounded-full bg-white px-2 py-0.5 text-[11px] text-slate-500">{r.count} students</span>
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
