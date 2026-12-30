import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import {
  Activity,
  BarChart3,
  Briefcase,
  Layers,
  LayoutDashboard,
  ListOrdered,
  Pause,
  Play,
  Plus,
  Settings,
  Square,
  Trash2,
  Users,
  Edit3,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AppLayout, type NavItem } from '../../layouts/AppLayout';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage, unwrap } from '../../services/api';
import { useLiveRoom } from '../../hooks/useLiveRoom';
import type { AnalyticsOverview, PublicQueueSummary, QueueAnalytics, ServiceItem, TokenRecord } from '../../types';
import { Button, Card, ConfirmDialog, EmptyState, Modal, Spinner, StatusBadge, inputClass, labelClass } from '../../components/ui';
import { formatTime } from '../../utils/format';

export const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: <LayoutDashboard className="h-4 w-4" />, end: true },
  { to: '/admin/services', label: 'Services', icon: <Briefcase className="h-4 w-4" /> },
  { to: '/admin/queues', label: 'Queues', icon: <ListOrdered className="h-4 w-4" /> },
  { to: '/admin/counters', label: 'Counters', icon: <Layers className="h-4 w-4" /> },
  { to: '/admin/staff', label: 'Staff', icon: <Users className="h-4 w-4" /> },
  { to: '/admin/analytics', label: 'Analytics', icon: <BarChart3 className="h-4 w-4" /> },
  { to: '/admin/settings', label: 'Settings', icon: <Settings className="h-4 w-4" /> },
];

export function useAdminOrg() {
  const { user } = useAuth();
  const membership = user?.memberships?.find((m) => m.role === 'ADMIN') ?? user?.memberships?.[0] ?? null;
  return membership?.organisation ?? null;
}

export function AdminShell({ children }: { children: ReactNode }) {
  const org = useAdminOrg();
  return (
    <AppLayout nav={ADMIN_NAV} title={org ? `${org.name} · Admin` : 'Admin'} orgSlug={org?.slug}>
      {!org ? (
        <EmptyState title="No organisation found" description="Create an organisation first to access the administrator console." />
      ) : (
        children
      )}
    </AppLayout>
  );
}

// ============================================================================
// Admin Overview
// ============================================================================

export function AdminOverviewPage() {
  const org = useAdminOrg();
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [qa, setQa] = useState<QueueAnalytics | null>(null);
  const [activeTokens, setActiveTokens] = useState<TokenRecord[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      const [ov, qAnalytics, tokens] = await Promise.all([
        unwrap<AnalyticsOverview>(api.get('/analytics/overview', { params: { organisationId: org.id, days: 30 } })),
        unwrap<QueueAnalytics>(api.get('/analytics/queues', { params: { organisationId: org.id, days: 14 } })),
        unwrap<TokenRecord[]>(api.get(`/organisations/${org.id}/tokens`, { params: { scope: 'active' } })),
      ]);
      setOverview(ov);
      setQa(qAnalytics);
      setActiveTokens(tokens);
    } finally {
      setLoading(false);
    }
  }, [org]);

  useEffect(() => {
    void load();
  }, [load]);

  useLiveRoom({
    room: org ? { type: 'organisation', id: org.id } : null,
    events: ['org:updated'],
    onEvent: () => void load(),
    onReconnect: load,
  });

  return (
    <AdminShell>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{org?.name} — Overview</h1>
          <p className="text-sm text-slate-500">Live operational snapshot &amp; 30-day performance from database records.</p>
        </div>
        {org && (
          <a href={`/display/${org.slug}`} target="_blank" rel="noreferrer">
            <Button variant="teal" size="sm">Launch Waiting-Room Display</Button>
          </a>
        )}
      </div>

      {loading || !overview ? (
        <Spinner label="Loading organisation metrics…" />
      ) : (
        <div className="mt-6 space-y-6">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              { label: 'Served Today', value: overview.today.served, sub: `${overview.today.totalIssued} issued today`, tone: 'text-emerald-600 dark:text-emerald-400' },
              { label: 'Currently Waiting', value: overview.today.waiting, sub: `${overview.today.inService} in service now`, tone: 'text-blue-600 dark:text-sky-400' },
              { label: 'Active Queues', value: overview.resources.activeQueues, sub: `${overview.resources.openCounters}/${overview.resources.totalCounters} counters open`, tone: 'text-slate-900 dark:text-white' },
              {
                label: 'Avg Wait / Service (30d)',
                value: `${overview.period.avgWaitMinutes ?? '—'}m / ${overview.period.avgServiceMinutes ?? '—'}m`,
                sub: `${overview.period.completed} completed · ${overview.period.cancelled} cancelled`,
                tone: 'text-teal-700 dark:text-teal-400',
              },
            ].map((k) => (
              <Card key={k.label} className="p-5">
                <p className="text-xs font-medium text-slate-500">{k.label}</p>
                <p className={`mt-1.5 text-2xl font-bold tabular ${k.tone}`}>{k.value}</p>
                <p className="mt-1 text-xs text-slate-400">{k.sub}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            {/* 14-day Daily Served Chart */}
            <Card className="p-5 lg:col-span-7">
              <h2 className="text-base font-bold text-slate-900 dark:text-white">Daily Customers Served (Last 14 Days)</h2>
              <p className="text-xs text-slate-500">Completed vs cancelled tokens per operating day</p>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={qa?.daily ?? []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="day" tickFormatter={(v: string) => v.slice(5)} fontSize={11} stroke="#94a3b8" />
                    <YAxis fontSize={11} stroke="#94a3b8" allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="served" name="Served" fill="#2563EB" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="cancelled" name="Cancelled" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            {/* Recent Activity Feed */}
            <Card className="p-5 lg:col-span-5">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-teal-600" />
                <h2 className="text-base font-bold text-slate-900 dark:text-white">Recent Activity</h2>
              </div>
              <div className="mt-4 max-h-64 space-y-2.5 overflow-y-auto pr-1">
                {overview.recentActivity.length === 0 ? (
                  <p className="text-xs text-slate-500">No events recorded yet.</p>
                ) : (
                  overview.recentActivity.map((e) => (
                    <div key={e.id} className="flex items-start justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800">
                      <div>
                        <p className="font-semibold text-slate-800 dark:text-slate-200">
                          {e.eventType.replace(/_/g, ' ')} {e.tokenNumber && <span className="font-mono text-blue-600 dark:text-sky-400">{e.tokenNumber}</span>}
                        </p>
                        <p className="text-slate-500">
                          {[e.queueName, e.counterName, e.staffName].filter(Boolean).join(' · ') || 'System'}
                        </p>
                      </div>
                      <span className="shrink-0 text-[11px] text-slate-400">{formatTime(e.createdAt)}</span>
                    </div>
                  ))
                )}
              </div>
            </Card>
          </div>

          {/* All Active Tokens Monitor */}
          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-bold">Live Active Tokens ({activeTokens.length})</h2>
            </div>
            {activeTokens.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-500">No active tokens in any queue right now.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Token</th>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">Queue</th>
                      <th className="px-5 py-3">Counter</th>
                      <th className="px-5 py-3">Joined</th>
                      <th className="px-5 py-3">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeTokens.map((t) => (
                      <tr key={t.id}>
                        <td className="px-5 py-3 font-mono font-bold">{t.tokenNumber}</td>
                        <td className="px-5 py-3">{t.customerName}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">{t.queueName}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">{t.counterName ?? '—'}</td>
                        <td className="px-5 py-3 text-xs text-slate-500">{formatTime(t.joinedAt)}</td>
                        <td className="px-5 py-3"><StatusBadge status={t.status} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}
    </AdminShell>
  );
}

// ============================================================================
// Service Management
// ============================================================================

export function AdminServicesPage() {
  const org = useAdminOrg();
  const { toast } = useToast();
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ServiceItem | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<ServiceItem | null>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [avgTime, setAvgTime] = useState(8);
  const [remote, setRemote] = useState(true);
  const [walkIn, setWalkIn] = useState(true);
  const [isActive, setIsActive] = useState(true);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      setServices(await unwrap<ServiceItem[]>(api.get(`/organisations/${org.id}/services`)));
    } finally {
      setLoading(false);
    }
  }, [org]);

  useEffect(() => {
    void load();
  }, [load]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setAvgTime(8);
    setRemote(true);
    setWalkIn(true);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (s: ServiceItem) => {
    setEditing(s);
    setName(s.name);
    setDescription(s.description ?? '');
    setAvgTime(s.averageServiceTime);
    setRemote(s.remoteJoiningEnabled);
    setWalkIn(s.walkInEnabled);
    setIsActive(s.isActive);
    setModalOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!org) return;
    setSaving(true);
    try {
      if (editing) {
        await api.put(`/services/${editing.id}`, {
          name,
          description: description || null,
          averageServiceTime: Number(avgTime),
          remoteJoiningEnabled: remote,
          walkInEnabled: walkIn,
          isActive,
        });
        toast('success', 'Service updated');
      } else {
        await api.post('/services', {
          organisationId: org.id,
          name,
          description: description || null,
          averageServiceTime: Number(avgTime),
          remoteJoiningEnabled: remote,
          walkInEnabled: walkIn,
          isActive,
        });
        toast('success', 'Service created');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast('error', 'Could not save service', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await unwrap<{ deleted: boolean; deactivated: boolean }>(api.delete(`/services/${deleteTarget.id}`));
      toast('info', res.deleted ? 'Service deleted' : 'Service deactivated', res.deactivated ? 'Existing queue history was preserved.' : undefined);
      setDeleteTarget(null);
      await load();
    } catch (err) {
      toast('error', 'Failed', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Services</h1>
          <p className="text-sm text-slate-500">Define services, average service durations, and remote joining policies.</p>
        </div>
        <Button id="admin-add-service" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add Service
        </Button>
      </div>

      {loading ? (
        <Spinner />
      ) : services.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            title="No services yet"
            description="Add your first service (e.g. General Consultation or Teller) to start creating queues."
            action={<Button onClick={openCreate}>Add Service</Button>}
          />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {services.map((s) => (
            <Card key={s.id} className="flex flex-col justify-between p-5">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <h2 className="text-base font-bold text-slate-900 dark:text-white">{s.name}</h2>
                  <StatusBadge status={s.isActive ? 'OPEN' : 'CLOSED'} />
                </div>
                {s.description && <p className="mt-1.5 text-xs text-slate-500">{s.description}</p>}
                <div className="mt-4 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  <p>Avg service time: <strong>{s.averageServiceTime} min</strong></p>
                  <p>Remote joining: <strong>{s.remoteJoiningEnabled ? 'Enabled' : 'Disabled'}</strong></p>
                  <p>Walk-in joining: <strong>{s.walkInEnabled ? 'Enabled' : 'Disabled'}</strong></p>
                  <p>Queues: <strong>{s.queues?.length ?? 0}</strong></p>
                </div>
              </div>
              <div className="mt-4 flex justify-end gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Button size="sm" variant="secondary" onClick={() => openEdit(s)}>
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </Button>
                <Button size="sm" variant="ghost" className="!text-rose-600" onClick={() => setDeleteTarget(s)}>
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Service' : 'New Service'}>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="svc-name" className={labelClass}>Service name</label>
            <input id="svc-name" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="e.g. Cardiology Check-up" />
          </div>
          <div>
            <label htmlFor="svc-desc" className={labelClass}>Description</label>
            <textarea id="svc-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label htmlFor="svc-avg" className={labelClass}>Average service time (minutes)</label>
            <input id="svc-avg" type="number" min={1} max={240} required value={avgTime} onChange={(e) => setAvgTime(Number(e.target.value))} className={inputClass} />
          </div>
          <div className="flex flex-wrap gap-5 pt-1 text-sm">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={remote} onChange={(e) => setRemote(e.target.checked)} /> Remote joining
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={walkIn} onChange={(e) => setWalkIn(e.target.checked)} /> Walk-in registration
            </label>
            {editing && (
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active
              </label>
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={saving}>{editing ? 'Save Service' : 'Create Service'}</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={confirmDelete}
        loading={saving}
        danger
        title={`Remove "${deleteTarget?.name}"?`}
        description="If queues have already used this service, it will be deactivated instead of deleted so historical records stay intact."
        confirmLabel="Confirm"
      />
    </AdminShell>
  );
}

// ============================================================================
// Queue Management
// ============================================================================

export function AdminQueuesPage() {
  const org = useAdminOrg();
  const { toast } = useToast();
  const [queues, setQueues] = useState<PublicQueueSummary[]>([]);
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<PublicQueueSummary | null>(null);
  const [serviceId, setServiceId] = useState('');
  const [name, setName] = useState('');
  const [tokenPrefix, setTokenPrefix] = useState('A');
  const [maxCapacity, setMaxCapacity] = useState<string>('100');

  const [closeTarget, setCloseTarget] = useState<PublicQueueSummary | null>(null);
  const [cancelRemaining, setCancelRemaining] = useState(false);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      const [qs, svcs] = await Promise.all([
        unwrap<PublicQueueSummary[]>(api.get('/queues', { params: { organisationId: org.id } })),
        unwrap<ServiceItem[]>(api.get(`/organisations/${org.id}/services`)),
      ]);
      setQueues(qs);
      setServices(svcs);
    } finally {
      setLoading(false);
    }
  }, [org]);

  useEffect(() => {
    void load();
  }, [load]);

  useLiveRoom({
    room: org ? { type: 'organisation', id: org.id } : null,
    events: ['org:updated'],
    onEvent: () => void load(),
    onReconnect: load,
  });

  const openCreate = () => {
    setEditing(null);
    setServiceId(services.find((s) => s.isActive)?.id ?? services[0]?.id ?? '');
    setName('');
    setTokenPrefix('');
    setMaxCapacity('100');
    setModalOpen(true);
  };

  const openEdit = (q: PublicQueueSummary) => {
    setEditing(q);
    setServiceId(q.serviceId);
    setName(q.name);
    setTokenPrefix(q.tokenPrefix);
    setMaxCapacity(q.maxCapacity != null ? String(q.maxCapacity) : '');
    setModalOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!org) return;
    setBusy(true);
    try {
      const cap = maxCapacity.trim() === '' ? null : Number(maxCapacity);
      if (editing) {
        await api.put(`/queues/${editing.id}`, { name, tokenPrefix, maxCapacity: cap });
        toast('success', 'Queue updated');
      } else {
        await api.post('/queues', { organisationId: org.id, serviceId, name, tokenPrefix, maxCapacity: cap });
        toast('success', 'Queue created', 'Remember to link it to a counter and open it when ready.');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast('error', 'Could not save queue', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const transition = async (q: PublicQueueSummary, action: 'open' | 'pause' | 'resume') => {
    setBusy(true);
    try {
      await api.post(`/queues/${q.id}/${action}`);
      toast('success', `${q.name} is now ${action === 'pause' ? 'paused' : 'open'}`);
      await load();
    } catch (err) {
      toast('error', 'Queue action failed', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const confirmClose = async () => {
    if (!closeTarget) return;
    setBusy(true);
    try {
      await api.post(`/queues/${closeTarget.id}/close`, { cancelRemaining });
      toast('info', `${closeTarget.name} closed`);
      setCloseTarget(null);
      setCancelRemaining(false);
      await load();
    } catch (err) {
      toast('error', 'Could not close queue', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Queues</h1>
          <p className="text-sm text-slate-500">Create queues, configure token prefixes &amp; capacities, and open/pause/close service.</p>
        </div>
        <Button id="admin-add-queue" onClick={openCreate} disabled={services.length === 0}>
          <Plus className="h-4 w-4" /> Create Queue
        </Button>
      </div>

      {loading ? (
        <Spinner />
      ) : queues.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="No queues yet" description="Create a queue for one of your services so customers can start joining." />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {queues.map((q) => (
            <Card key={q.id} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <span className="font-mono text-xs font-semibold text-blue-600 dark:text-sky-400">Prefix {q.tokenPrefix}</span>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">{q.name}</h2>
                  <p className="text-xs text-slate-500">Service: {q.serviceName}</p>
                </div>
                <StatusBadge status={q.status} />
              </div>

              <div className="mt-4 grid grid-cols-4 gap-2 rounded-xl bg-slate-50 p-3 text-center text-xs dark:bg-slate-800/60">
                <div>
                  <p className="text-slate-500">Waiting</p>
                  <p className="text-base font-bold tabular">{q.waitingCount}</p>
                </div>
                <div>
                  <p className="text-slate-500">Serving</p>
                  <p className="text-base font-bold tabular">{q.inServiceCount}</p>
                </div>
                <div>
                  <p className="text-slate-500">Capacity</p>
                  <p className="text-base font-bold tabular">{q.maxCapacity ?? '∞'}</p>
                </div>
                <div>
                  <p className="text-slate-500">Counters</p>
                  <p className="text-base font-bold tabular">{q.activeCounters}</p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex flex-wrap gap-1.5">
                  {q.status === 'CLOSED' && (
                    <Button size="sm" variant="teal" disabled={busy} onClick={() => void transition(q, 'open')}>
                      <Play className="h-3.5 w-3.5" /> Open
                    </Button>
                  )}
                  {q.status === 'OPEN' && (
                    <Button size="sm" variant="secondary" disabled={busy} onClick={() => void transition(q, 'pause')}>
                      <Pause className="h-3.5 w-3.5" /> Pause
                    </Button>
                  )}
                  {q.status === 'PAUSED' && (
                    <Button size="sm" variant="teal" disabled={busy} onClick={() => void transition(q, 'resume')}>
                      <Play className="h-3.5 w-3.5" /> Resume
                    </Button>
                  )}
                  {q.status !== 'CLOSED' && (
                    <Button size="sm" variant="danger" disabled={busy} onClick={() => setCloseTarget(q)}>
                      <Square className="h-3.5 w-3.5" /> Close
                    </Button>
                  )}
                </div>
                <Button size="sm" variant="ghost" onClick={() => openEdit(q)}>
                  <Edit3 className="h-3.5 w-3.5" /> Edit
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Queue' : 'Create Queue'}>
        <form onSubmit={submit} className="space-y-4">
          {!editing && (
            <div>
              <label htmlFor="q-service" className={labelClass}>Service</label>
              <select id="q-service" required value={serviceId} onChange={(e) => setServiceId(e.target.value)} className={inputClass}>
                {services.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label htmlFor="q-name" className={labelClass}>Queue name</label>
            <input id="q-name" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="e.g. Cardiology Queue" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="q-prefix" className={labelClass}>Token prefix (1–4 chars)</label>
              <input id="q-prefix" required maxLength={4} value={tokenPrefix} onChange={(e) => setTokenPrefix(e.target.value.toUpperCase())} className={`${inputClass} font-mono uppercase`} placeholder="C" />
            </div>
            <div>
              <label htmlFor="q-cap" className={labelClass}>Max capacity (blank = ∞)</label>
              <input id="q-cap" type="number" min={1} max={5000} value={maxCapacity} onChange={(e) => setMaxCapacity(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>{editing ? 'Save Changes' : 'Create Queue'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(closeTarget)} onClose={() => setCloseTarget(null)} title={`Close "${closeTarget?.name}"?`} description="No new customers will be able to join.">
        <div className="space-y-4">
          <label className="flex items-start gap-2.5 text-sm">
            <input type="checkbox" className="mt-1" checked={cancelRemaining} onChange={(e) => setCancelRemaining(e.target.checked)} />
            <span>
              <strong>Also cancel remaining waiting tokens</strong>
              <span className="block text-xs text-slate-500">Leave unchecked to finish serving everyone already in line.</span>
            </span>
          </label>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setCloseTarget(null)}>Keep open</Button>
            <Button variant="danger" loading={busy} onClick={confirmClose}>Close Queue</Button>
          </div>
        </div>
      </Modal>
    </AdminShell>
  );
}
