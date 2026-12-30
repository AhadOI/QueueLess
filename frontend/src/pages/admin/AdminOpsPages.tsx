import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Activity, Edit3, Plus, Power, Save, UserPlus } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AdminShell, useAdminOrg } from './AdminShell';
import { useToast } from '../../context/ToastContext';
import { api, getErrorMessage, unwrap } from '../../services/api';
import type {
  AnalyticsOverview,
  CounterItem,
  CounterPerformance,
  MemberRole,
  OperatingHours,
  OrganisationDetail,
  PublicQueueSummary,
  QueueAnalytics,
  StaffMember,
} from '../../types';
import { Button, Card, EmptyState, Modal, Spinner, StatusBadge, inputClass, labelClass } from '../../components/ui';
import { formatDateTime } from '../../utils/format';

// ============================================================================
// Counter Management
// ============================================================================

export function AdminCountersPage() {
  const org = useAdminOrg();
  const { toast } = useToast();
  const [counters, setCounters] = useState<CounterItem[]>([]);
  const [queues, setQueues] = useState<PublicQueueSummary[]>([]);
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CounterItem | null>(null);
  const [name, setName] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [queueIds, setQueueIds] = useState<string[]>([]);
  const [staffUserIds, setStaffUserIds] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      const [cs, qs, st] = await Promise.all([
        unwrap<CounterItem[]>(api.get('/counters', { params: { organisationId: org.id } })),
        unwrap<PublicQueueSummary[]>(api.get('/queues', { params: { organisationId: org.id } })),
        unwrap<StaffMember[]>(api.get('/staff', { params: { organisationId: org.id } })),
      ]);
      setCounters(cs);
      setQueues(qs);
      setStaff(st);
    } finally {
      setLoading(false);
    }
  }, [org]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggleId = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setIsActive(true);
    setQueueIds(queues[0] ? [queues[0].id] : []);
    setStaffUserIds([]);
    setModalOpen(true);
  };

  const openEdit = (c: CounterItem) => {
    setEditing(c);
    setName(c.name);
    setIsActive(c.isActive);
    setQueueIds(c.queues.map((q) => q.id));
    setStaffUserIds(c.staff.map((s) => s.id));
    setModalOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!org) return;
    setBusy(true);
    try {
      if (editing) {
        await api.put(`/counters/${editing.id}`, { name, isActive, queueIds, staffUserIds });
        toast('success', 'Counter updated');
      } else {
        await api.post('/counters', { organisationId: org.id, name, isActive, queueIds, staffUserIds });
        toast('success', 'Counter created');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast('error', 'Could not save counter', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleOpen = async (c: CounterItem) => {
    setBusy(true);
    try {
      await api.post(`/counters/${c.id}/${c.status === 'OPEN' ? 'close' : 'open'}`);
      await load();
    } catch (err) {
      toast('error', 'Action failed', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AdminShell>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Service Counters</h1>
          <p className="text-sm text-slate-500">Create desks or consultation rooms, link queues, and assign operators.</p>
        </div>
        <Button id="admin-add-counter" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Add Counter
        </Button>
      </div>

      {loading ? (
        <Spinner />
      ) : counters.length === 0 ? (
        <div className="mt-6">
          <EmptyState title="No counters yet" description="Add a service counter and assign queues and staff to begin serving." action={<Button onClick={openCreate}>Add Counter</Button>} />
        </div>
      ) : (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          {counters.map((c) => (
            <Card key={c.id} className="p-5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-white">{c.name}</h2>
                  <p className="text-xs text-slate-500">
                    Served today: <strong className="tabular">{c.servedToday}</strong>
                    {c.currentToken && <> · Now: <strong className="font-mono text-blue-600 dark:text-sky-400">{c.currentToken.tokenNumber}</strong></>}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  {!c.isActive && <StatusBadge status="CLOSED" />}
                  {c.isActive && <StatusBadge status={c.status} />}
                </div>
              </div>

              <div className="mt-4 space-y-2 text-xs">
                <div>
                  <span className="font-semibold text-slate-500">Queues: </span>
                  {c.queues.length ? c.queues.map((q) => `${q.name} (${q.tokenPrefix})`).join(', ') : <span className="text-amber-600">None assigned</span>}
                </div>
                <div>
                  <span className="font-semibold text-slate-500">Staff: </span>
                  {c.staff.length ? c.staff.map((s) => s.name).join(', ') : <span className="text-slate-400">Unassigned</span>}
                </div>
              </div>

              <div className="mt-4 flex justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                <Button size="sm" variant={c.status === 'OPEN' ? 'secondary' : 'teal'} disabled={busy || !c.isActive} onClick={() => void toggleOpen(c)}>
                  <Power className="h-3.5 w-3.5" /> {c.status === 'OPEN' ? 'Close' : 'Open'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => openEdit(c)}>
                  <Edit3 className="h-3.5 w-3.5" /> Edit &amp; Assign
                </Button>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Counter' : 'New Counter'}>
        <form onSubmit={submit} className="space-y-4">
          <div>
            <label htmlFor="ctr-name" className={labelClass}>Counter name</label>
            <input id="ctr-name" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="e.g. Room 3 — Cardiology" />
          </div>
          <div>
            <p className={labelClass}>Queues served</p>
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2.5 text-sm dark:border-slate-800">
              {queues.length === 0 ? (
                <p className="text-xs text-slate-400">Create a queue first.</p>
              ) : (
                queues.map((q) => (
                  <label key={q.id} className="flex items-center gap-2">
                    <input type="checkbox" checked={queueIds.includes(q.id)} onChange={() => setQueueIds((p) => toggleId(p, q.id))} />
                    <span>{q.name} <span className="font-mono text-xs text-slate-400">({q.tokenPrefix})</span></span>
                  </label>
                ))
              )}
            </div>
          </div>
          <div>
            <p className={labelClass}>Assigned staff members</p>
            <div className="max-h-36 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2.5 text-sm dark:border-slate-800">
              {staff.filter((s) => s.isActive).map((s) => (
                <label key={s.userId} className="flex items-center gap-2">
                  <input type="checkbox" checked={staffUserIds.includes(s.userId)} onChange={() => setStaffUserIds((p) => toggleId(p, s.userId))} />
                  <span>{s.name} <span className="text-xs text-slate-400">({s.role})</span></span>
                </label>
              ))}
            </div>
          </div>
          {editing && (
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Counter active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>{editing ? 'Save Counter' : 'Create Counter'}</Button>
          </div>
        </form>
      </Modal>
    </AdminShell>
  );
}

// ============================================================================
// Staff Management
// ============================================================================

export function AdminStaffPage() {
  const org = useAdminOrg();
  const { toast } = useToast();
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [counters, setCounters] = useState<CounterItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<StaffMember | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<MemberRole>('STAFF');
  const [isActive, setIsActive] = useState(true);
  const [counterIds, setCounterIds] = useState<string[]>([]);

  const [activityMember, setActivityMember] = useState<StaffMember | null>(null);
  const [events, setEvents] = useState<{ id: string; eventType: string; createdAt: string; queue?: { name: string }; counter?: { name: string }; token?: { tokenNumber: string } }[]>([]);

  const load = useCallback(async () => {
    if (!org) return;
    try {
      const [st, cs] = await Promise.all([
        unwrap<StaffMember[]>(api.get('/staff', { params: { organisationId: org.id } })),
        unwrap<CounterItem[]>(api.get('/counters', { params: { organisationId: org.id } })),
      ]);
      setStaff(st);
      setCounters(cs);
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
    setEmail('');
    setPhone('');
    setPassword('');
    setRole('STAFF');
    setIsActive(true);
    setCounterIds([]);
    setModalOpen(true);
  };

  const openEdit = (m: StaffMember) => {
    setEditing(m);
    setName(m.name);
    setEmail(m.email);
    setPhone(m.phone ?? '');
    setPassword('');
    setRole(m.role);
    setIsActive(m.isActive);
    setCounterIds(m.counters.map((c) => c.id));
    setModalOpen(true);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!org) return;
    setBusy(true);
    try {
      if (editing) {
        await api.put(`/staff/${editing.id}`, {
          name,
          phone: phone || null,
          role,
          isActive,
          counterIds,
          ...(password ? { password } : {}),
        });
        toast('success', 'Staff member updated');
      } else {
        await api.post('/staff', { organisationId: org.id, name, email, phone: phone || null, password, role, counterIds });
        toast('success', 'Staff account created');
      }
      setModalOpen(false);
      await load();
    } catch (err) {
      toast('error', 'Could not save staff account', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const viewActivity = async (m: StaffMember) => {
    setActivityMember(m);
    const list = await unwrap<typeof events>(api.get(`/staff/${m.id}/activity`));
    setEvents(list);
  };

  return (
    <AdminShell>
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Staff &amp; Operators</h1>
          <p className="text-sm text-slate-500">Create operator accounts, assign counters, and monitor staff activity.</p>
        </div>
        <Button id="admin-add-staff" onClick={openCreate}>
          <UserPlus className="h-4 w-4" /> Add Staff Member
        </Button>
      </div>

      {loading ? (
        <Spinner />
      ) : (
        <Card className="mt-6 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                <tr>
                  <th className="px-5 py-3">Member</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Assigned Counters</th>
                  <th className="px-5 py-3">Served Today</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {staff.map((m) => (
                  <tr key={m.id}>
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900 dark:text-white">{m.name}</p>
                      <p className="text-xs text-slate-500">{m.email}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs font-semibold">{m.role}</td>
                    <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                      {m.counters.length ? m.counters.map((c) => c.name).join(', ') : '—'}
                    </td>
                    <td className="px-5 py-3.5 font-semibold tabular">{m.servedToday}</td>
                    <td className="px-5 py-3.5"><StatusBadge status={m.isActive ? 'OPEN' : 'CLOSED'} /></td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex gap-1.5">
                        <Button size="sm" variant="ghost" onClick={() => void viewActivity(m)} title="View activity">
                          <Activity className="h-3.5 w-3.5" />
                        </Button>
                        <Button size="sm" variant="secondary" onClick={() => openEdit(m)}>Edit</Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editing ? 'Edit Staff Member' : 'Create Staff Account'}>
        <form onSubmit={submit} className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="st-name" className={labelClass}>Name</label>
              <input id="st-name" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label htmlFor="st-phone" className={labelClass}>Phone</label>
              <input id="st-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} />
            </div>
          </div>
          {!editing && (
            <div>
              <label htmlFor="st-email" className={labelClass}>Email</label>
              <input id="st-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} />
            </div>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="st-role" className={labelClass}>Role</label>
              <select id="st-role" value={role} onChange={(e) => setRole(e.target.value as MemberRole)} className={inputClass}>
                <option value="STAFF">Staff / Operator</option>
                <option value="ADMIN">Organisation Admin</option>
              </select>
            </div>
            <div>
              <label htmlFor="st-pass" className={labelClass}>{editing ? 'Reset password (optional)' : 'Initial password'}</label>
              <input id="st-pass" type="password" required={!editing} minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div>
            <p className={labelClass}>Assign Counters</p>
            <div className="max-h-32 space-y-1.5 overflow-y-auto rounded-lg border border-slate-200 p-2.5 text-sm dark:border-slate-800">
              {counters.map((c) => (
                <label key={c.id} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={counterIds.includes(c.id)}
                    onChange={() => setCounterIds((p) => (p.includes(c.id) ? p.filter((x) => x !== c.id) : [...p, c.id]))}
                  />
                  <span>{c.name}</span>
                </label>
              ))}
            </div>
          </div>
          {editing && (
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Account active
            </label>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setModalOpen(false)}>Cancel</Button>
            <Button type="submit" loading={busy}>{editing ? 'Save Changes' : 'Create Account'}</Button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(activityMember)} onClose={() => setActivityMember(null)} title={`Activity — ${activityMember?.name}`}>
        <div className="max-h-80 space-y-2 overflow-y-auto">
          {events.length === 0 ? (
            <p className="py-6 text-center text-sm text-slate-500">No recorded actions yet.</p>
          ) : (
            events.map((e) => (
              <div key={e.id} className="flex items-center justify-between rounded-lg border border-slate-100 px-3 py-2 text-xs dark:border-slate-800">
                <div>
                  <span className="font-semibold">{e.eventType.replace(/_/g, ' ')}</span>
                  {e.token?.tokenNumber && <span className="ml-1.5 font-mono text-blue-600">{e.token.tokenNumber}</span>}
                  {e.counter?.name && <span className="ml-1.5 text-slate-400">· {e.counter.name}</span>}
                </div>
                <span className="text-slate-400">{formatDateTime(e.createdAt)}</span>
              </div>
            ))
          )}
        </div>
      </Modal>
    </AdminShell>
  );
}

// ============================================================================
// Analytics (100% database-driven Recharts visualisations)
// ============================================================================

export function AdminAnalyticsPage() {
  const org = useAdminOrg();
  const [days, setDays] = useState(30);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [queues, setQueues] = useState<QueueAnalytics | null>(null);
  const [counters, setCounters] = useState<CounterPerformance[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!org) return;
    setLoading(true);
    Promise.all([
      unwrap<AnalyticsOverview>(api.get('/analytics/overview', { params: { organisationId: org.id, days } })),
      unwrap<QueueAnalytics>(api.get('/analytics/queues', { params: { organisationId: org.id, days } })),
      unwrap<CounterPerformance[]>(api.get('/analytics/counters', { params: { organisationId: org.id, days } })),
    ])
      .then(([ov, qa, cp]) => {
        setOverview(ov);
        setQueues(qa);
        setCounters(cp);
      })
      .finally(() => setLoading(false));
  }, [org, days]);

  return (
    <AdminShell>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Queue Analytics</h1>
          <p className="text-sm text-slate-500">Live throughput, waiting times, peak hours, cancellations, and counter performance.</p>
        </div>
        <div className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                days === d ? 'bg-[#0F2544] text-white dark:bg-blue-600' : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              Last {d}d
            </button>
          ))}
        </div>
      </div>

      {loading || !overview || !queues ? (
        <Spinner label="Crunching queue records…" />
      ) : (
        <div className="mt-6 space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            {[
              { label: `Served (${days}d)`, val: overview.period.completed },
              { label: 'Served This Week', val: overview.period.servedThisWeek },
              { label: 'Avg Waiting Time', val: overview.period.avgWaitMinutes != null ? `${overview.period.avgWaitMinutes} min` : '—' },
              { label: 'Avg Service Time', val: overview.period.avgServiceMinutes != null ? `${overview.period.avgServiceMinutes} min` : '—' },
              { label: 'Cancellation Rate', val: `${overview.period.cancellationRate}%` },
            ].map((k) => (
              <Card key={k.label} className="p-4">
                <p className="text-xs text-slate-500">{k.label}</p>
                <p className="mt-1 text-2xl font-bold tabular">{k.val}</p>
              </Card>
            ))}
          </div>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card className="p-5">
              <h2 className="text-base font-bold">Daily Customers Served</h2>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={queues.daily}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="day" tickFormatter={(v: string) => v.slice(5)} fontSize={11} stroke="#94a3b8" />
                    <YAxis fontSize={11} stroke="#94a3b8" allowDecimals={false} />
                    <Tooltip />
                    <Area type="monotone" dataKey="served" name="Served" stroke="#2563EB" fill="#2563EB" fillOpacity={0.18} />
                    <Area type="monotone" dataKey="cancelled" name="Cancelled" stroke="#F43F5E" fill="#F43F5E" fillOpacity={0.12} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-bold">Peak Queue Hours</h2>
              <div className="mt-4 h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={queues.peakHours.filter((h) => h.hour >= 7 && h.hour <= 20)}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="label" fontSize={11} stroke="#94a3b8" />
                    <YAxis fontSize={11} stroke="#94a3b8" allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="count" name="Tokens Joined" fill="#0D9488" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-bold">Weekly Throughput</h2>
              <div className="mt-4 h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={queues.weekly}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis dataKey="week" tickFormatter={(v: string) => v.slice(5)} fontSize={11} stroke="#94a3b8" />
                    <YAxis fontSize={11} stroke="#94a3b8" allowDecimals={false} />
                    <Tooltip />
                    <Bar dataKey="served" name="Served" fill="#0F2544" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>

            <Card className="p-5">
              <h2 className="text-base font-bold">Counter Performance</h2>
              <div className="mt-4 h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={counters} layout="vertical" margin={{ left: 20 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
                    <XAxis type="number" fontSize={11} stroke="#94a3b8" allowDecimals={false} />
                    <YAxis dataKey="name" type="category" width={120} fontSize={11} stroke="#94a3b8" />
                    <Tooltip />
                    <Bar dataKey="served" name="Tokens Served" fill="#2563EB" radius={[0, 4, 4, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>

          <Card className="overflow-hidden">
            <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <h2 className="text-base font-bold">Per-Queue Breakdown</h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                  <tr>
                    <th className="px-5 py-3">Queue</th>
                    <th className="px-5 py-3">Total</th>
                    <th className="px-5 py-3">Served</th>
                    <th className="px-5 py-3">Cancelled</th>
                    <th className="px-5 py-3">Cancel Rate</th>
                    <th className="px-5 py-3">Avg Wait</th>
                    <th className="px-5 py-3">Avg Service</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {queues.byQueue.map((q) => (
                    <tr key={q.queueId}>
                      <td className="px-5 py-3 font-semibold">{q.name}</td>
                      <td className="px-5 py-3 tabular">{q.total}</td>
                      <td className="px-5 py-3 tabular text-emerald-600 font-semibold">{q.served}</td>
                      <td className="px-5 py-3 tabular text-rose-600">{q.cancelled}</td>
                      <td className="px-5 py-3 tabular">{q.cancellationRate}%</td>
                      <td className="px-5 py-3 tabular">{q.avgWaitMinutes != null ? `${q.avgWaitMinutes}m` : '—'}</td>
                      <td className="px-5 py-3 tabular">{q.avgServiceMinutes != null ? `${q.avgServiceMinutes}m` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      )}
    </AdminShell>
  );
}

// ============================================================================
// Organisation Settings
// ============================================================================

const DAYS: { key: keyof OperatingHours; label: string }[] = [
  { key: 'mon', label: 'Monday' },
  { key: 'tue', label: 'Tuesday' },
  { key: 'wed', label: 'Wednesday' },
  { key: 'thu', label: 'Thursday' },
  { key: 'fri', label: 'Friday' },
  { key: 'sat', label: 'Saturday' },
  { key: 'sun', label: 'Sunday' },
];

export function AdminSettingsPage() {
  const orgRef = useAdminOrg();
  const { toast } = useToast();
  const [detail, setDetail] = useState<OrganisationDetail | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!orgRef) return;
    unwrap<OrganisationDetail>(api.get(`/organisations/${orgRef.id}`)).then(setDetail);
  }, [orgRef]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setSaving(true);
    try {
      await api.put(`/organisations/${detail.id}`, {
        name: detail.name,
        description: detail.description,
        address: detail.address,
        city: detail.city,
        contactEmail: detail.contactEmail,
        contactPhone: detail.contactPhone,
        timezone: detail.timezone,
        operatingHours: detail.operatingHours,
        enforceOperatingHours: detail.enforceOperatingHours,
        allowCustomerCancel: detail.allowCustomerCancel,
        staffCanCancel: detail.staffCanCancel,
        approachingThreshold: Number(detail.approachingThreshold),
        displayAnnouncement: detail.displayAnnouncement,
      });
      toast('success', 'Organisation settings saved');
    } catch (err) {
      toast('error', 'Could not save settings', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminShell>
      <h1 className="text-2xl font-bold">Organisation Settings</h1>
      <p className="text-sm text-slate-500">Configure profile details, operating hours, queue policies, and waiting-room TV announcements.</p>

      {!detail ? (
        <Spinner />
      ) : (
        <form onSubmit={submit} className="mt-6 space-y-6 max-w-4xl">
          <Card className="p-6 space-y-4">
            <h2 className="text-base font-bold">Profile &amp; Contact</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Organisation name</label>
                <input required value={detail.name} onChange={(e) => setDetail({ ...detail, name: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Timezone (IANA)</label>
                <input required value={detail.timezone} onChange={(e) => setDetail({ ...detail, timezone: e.target.value })} className={inputClass} placeholder="Asia/Kolkata" />
              </div>
              <div>
                <label className={labelClass}>City</label>
                <input value={detail.city ?? ''} onChange={(e) => setDetail({ ...detail, city: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Address</label>
                <input value={detail.address ?? ''} onChange={(e) => setDetail({ ...detail, address: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Contact email</label>
                <input type="email" value={detail.contactEmail ?? ''} onChange={(e) => setDetail({ ...detail, contactEmail: e.target.value })} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Contact phone</label>
                <input value={detail.contactPhone ?? ''} onChange={(e) => setDetail({ ...detail, contactPhone: e.target.value })} className={inputClass} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Description</label>
                <textarea rows={2} value={detail.description ?? ''} onChange={(e) => setDetail({ ...detail, description: e.target.value })} className={inputClass} />
              </div>
              <div className="sm:col-span-2">
                <label className={labelClass}>Waiting-room TV announcement</label>
                <input value={detail.displayAnnouncement ?? ''} onChange={(e) => setDetail({ ...detail, displayAnnouncement: e.target.value })} className={inputClass} placeholder="Shown on /display/your-slug" />
              </div>
            </div>
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-base font-bold">Queue Policies</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className={labelClass}>Approaching-turn notification threshold</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={detail.approachingThreshold}
                  onChange={(e) => setDetail({ ...detail, approachingThreshold: Number(e.target.value) })}
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-slate-400">Notify customers when this many people (or fewer) are ahead.</p>
              </div>
            </div>
            <div className="flex flex-col gap-2.5 text-sm">
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={detail.allowCustomerCancel} onChange={(e) => setDetail({ ...detail, allowCustomerCancel: e.target.checked })} />
                Allow customers to cancel their own tokens
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={detail.staffCanCancel} onChange={(e) => setDetail({ ...detail, staffCanCancel: e.target.checked })} />
                Allow staff operators to cancel tokens
              </label>
              <label className="inline-flex items-center gap-2">
                <input type="checkbox" checked={detail.enforceOperatingHours} onChange={(e) => setDetail({ ...detail, enforceOperatingHours: e.target.checked })} />
                Enforce operating hours (block joins outside configured hours)
              </label>
            </div>
          </Card>

          <Card className="p-6 space-y-3">
            <h2 className="text-base font-bold">Operating Hours</h2>
            {DAYS.map(({ key, label }) => {
              const cur = detail.operatingHours?.[key] ?? { open: '09:00', close: '17:00', closed: false };
              const updateDay = (patch: Partial<typeof cur>) =>
                setDetail({ ...detail, operatingHours: { ...(detail.operatingHours ?? {}), [key]: { ...cur, ...patch } } });
              return (
                <div key={key} className="grid grid-cols-12 items-center gap-2 text-sm">
                  <span className="col-span-3 font-medium">{label}</span>
                  <label className="col-span-3 inline-flex items-center gap-1.5 text-xs text-slate-500">
                    <input type="checkbox" checked={Boolean(cur.closed)} onChange={(e) => updateDay({ closed: e.target.checked })} />
                    Closed
                  </label>
                  <input type="time" disabled={cur.closed} value={cur.open} onChange={(e) => updateDay({ open: e.target.value })} className={`${inputClass} col-span-3 !py-1.5`} />
                  <input type="time" disabled={cur.closed} value={cur.close} onChange={(e) => updateDay({ close: e.target.value })} className={`${inputClass} col-span-3 !py-1.5`} />
                </div>
              );
            })}
          </Card>

          <div className="flex justify-end">
            <Button type="submit" size="lg" loading={saving}>
              <Save className="h-4 w-4" /> Save All Settings
            </Button>
          </div>
        </form>
      )}
    </AdminShell>
  );
}
