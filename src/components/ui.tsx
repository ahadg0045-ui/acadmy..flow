import type { ReactNode } from 'react';
import type { AttendanceMark, StudentStatus, VerificationStatus } from '../types';

const badgeBase = 'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap';

export function StatusBadge({ status }: { status: 'present' | 'absent' | 'unmarked' }) {
  const map = {
    present: 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
    absent: 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20',
    unmarked: 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20',
  } as const;
  const dot = {
    present: 'bg-emerald-500',
    absent: 'bg-red-500',
    unmarked: 'bg-slate-400',
  } as const;
  return (
    <span className={`${badgeBase} ${map[status]}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${dot[status]}`} />
      {status.charAt(0).toUpperCase() + status.slice(1)}
    </span>
  );
}

export function StudentStatusBadge({ status }: { status: StudentStatus }) {
  return (
    <span className={`${badgeBase} ${status === 'active' ? 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20' : 'bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/20'}`}>
      {status === 'active' ? 'Active' : 'Inactive'}
    </span>
  );
}

export function VerificationBadge({ status }: { status: VerificationStatus }) {
  const map = {
    pending: 'bg-amber-50 text-amber-700 ring-1 ring-inset ring-amber-600/20',
    'verified-absent': 'bg-red-50 text-red-700 ring-1 ring-inset ring-red-600/20',
    'verified-present': 'bg-emerald-50 text-emerald-700 ring-1 ring-inset ring-emerald-600/20',
  } as const;
  const label = {
    pending: 'Awaiting Verification',
    'verified-absent': 'Verified Absent',
    'verified-present': 'Verified Present',
  } as const;
  return <span className={`${badgeBase} ${map[status]}`}>{label[status]}</span>;
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}>
      {children}
    </div>
  );
}

export function CardHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        {subtitle && <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  onClick,
  type = 'button',
  disabled,
  className = '',
}: {
  children: ReactNode;
  variant?: 'primary' | 'secondary' | 'danger' | 'ghost' | 'success';
  size?: 'sm' | 'md';
  onClick?: () => void;
  type?: 'button' | 'submit';
  disabled?: boolean;
  className?: string;
}) {
  const variants = {
    primary: 'bg-blue-600 text-white hover:bg-blue-700 focus-visible:outline-blue-600 disabled:bg-blue-300',
    secondary: 'bg-white text-slate-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 disabled:text-slate-400',
    danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300',
    success: 'bg-emerald-600 text-white hover:bg-emerald-700 disabled:bg-emerald-300',
    ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
  } as const;
  const sizes = { sm: 'px-2.5 py-1.5 text-xs', md: 'px-4 py-2 text-sm' } as const;
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed ${variants[variant]} ${sizes[size]} ${className}`}
    >
      {children}
    </button>
  );
}

export function Input({ value, onChange, placeholder, type = 'text', className = '' }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
  className?: string;
}) {
  return (
    <input
      type={type}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder-slate-400 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ${className}`}
    />
  );
}

export function Select({ value, onChange, options, className = '' }: {
  value: string;
  onChange: (v: string) => void;
  options: { value: string; label: string }[];
  className?: string;
}) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500 ${className}`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-slate-200 text-sm">{children}</table>
    </div>
  );
}

export function Th({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <th className={`px-5 py-3 text-left text-xs font-semibold uppercase tracking-wider text-slate-500 ${className}`}>
      {children}
    </th>
  );
}

export function Td({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <td className={`px-5 py-3.5 text-slate-700 ${className}`}>{children}</td>;
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <p className="text-sm font-medium text-slate-900">{title}</p>
      {description && <p className="mt-1 max-w-sm text-sm text-slate-500">{description}</p>}
    </div>
  );
}

export function AttendanceToggle({ value, onChange, disabled = false }: { value: AttendanceMark | undefined; onChange: (m: AttendanceMark | null) => void; disabled?: boolean }) {
  return (
    <div className={`inline-flex overflow-hidden rounded-lg ring-1 ring-inset ring-slate-300 ${disabled ? 'opacity-50' : ''}`}>
      <button
        type="button"
        onClick={() => onChange(value === 'present' ? null : 'present')}
        disabled={disabled}
        className={`px-3 py-1.5 text-xs font-semibold transition-colors ${value === 'present' ? 'bg-emerald-600 text-white' : 'bg-white text-slate-600 hover:bg-emerald-50'} disabled:cursor-not-allowed disabled:hover:bg-white`}
      >
        Present
      </button>
      <button
        type="button"
        onClick={() => onChange(value === 'absent' ? null : 'absent')}
        disabled={disabled}
        className={`px-3 py-1.5 text-xs font-semibold transition-colors ${value === 'absent' ? 'bg-red-600 text-white' : 'bg-white text-slate-600 hover:bg-red-50'} disabled:cursor-not-allowed disabled:hover:bg-white`}
      >
        Absent
      </button>
    </div>
  );
}
