import type { OrganisationType, QueueStatus, TokenStatus } from '../types';

export const ORG_TYPE_LABELS: Record<OrganisationType, string> = {
  HOSPITAL: 'Hospital & Clinic',
  BANK: 'Bank',
  EDUCATION: 'Educational Institution',
  GOVERNMENT: 'Government Service',
  SALON: 'Salon & Wellness',
  LABORATORY: 'Diagnostic Lab',
  SERVICE_CENTRE: 'Service Centre',
  OTHER: 'Other Service',
};

export function formatTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatWaitDuration(joinedIso: string, nowMs = Date.now()): string {
  const mins = Math.max(0, Math.floor((nowMs - new Date(joinedIso).getTime()) / 60000));
  if (mins < 1) return '<1 min';
  if (mins < 60) return `${mins} min`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export function formatEta(minutes: number | null | undefined): string {
  if (minutes == null) return '—';
  if (minutes <= 0) return 'Now';
  if (minutes === 1) return '~1 min';
  if (minutes < 60) return `~${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m ? `~${h}h ${m}m` : `~${h}h`;
}

export function statusBadgeStyle(status: TokenStatus | QueueStatus | 'OPEN' | 'CLOSED'): string {
  switch (status) {
    case 'OPEN':
    case 'COMPLETED':
      return 'bg-emerald-50 text-emerald-700 ring-emerald-600/20 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-500/30';
    case 'SERVING':
      return 'bg-teal-50 text-teal-700 ring-teal-600/25 dark:bg-teal-950/60 dark:text-teal-300 dark:ring-teal-500/30';
    case 'CALLED':
      return 'bg-blue-50 text-blue-700 ring-blue-600/25 dark:bg-blue-950/60 dark:text-blue-300 dark:ring-blue-500/30';
    case 'WAITING':
    case 'PAUSED':
    case 'SKIPPED':
      return 'bg-amber-50 text-amber-700 ring-amber-600/25 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-500/30';
    case 'CANCELLED':
    case 'NO_SHOW':
    case 'CLOSED':
      return 'bg-rose-50 text-rose-700 ring-rose-600/20 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-500/30';
    default:
      return 'bg-slate-100 text-slate-700 ring-slate-600/20 dark:bg-slate-800 dark:text-slate-300';
  }
}

export function humanStatus(status: string): string {
  return status
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/^\w/, (c) => c.toUpperCase());
}
