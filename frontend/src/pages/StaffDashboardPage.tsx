import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Megaphone,
  Play,
  Power,
  RefreshCw,
  Search,
  SkipForward,
  UserPlus,
  UserX,
  Volume2,
  XCircle,
  LayoutDashboard,
} from 'lucide-react';
import { AppLayout, type NavItem } from '../layouts/AppLayout';
import { useToast } from '../context/ToastContext';
import { api, getErrorMessage, unwrap } from '../services/api';
import { useLiveRoom } from '../hooks/useLiveRoom';
import type { AnalyticsOverview, CounterItem, TokenRecord } from '../types';
import { Button, Card, ConfirmDialog, EmptyState, Modal, Spinner, StatusBadge, inputClass, labelClass } from '../components/ui';
import { formatTime, formatWaitDuration } from '../utils/format';

export function StaffDashboardPage() {
  const { toast } = useToast();

  const [counters, setCounters] = useState<CounterItem[]>([]);
  const [selectedCounterId, setSelectedCounterId] = useState<string>('');
  const [tokens, setTokens] = useState<TokenRecord[]>([]);
  const [overview, setOverview] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [tab, setTab] = useState<'active' | 'skipped' | 'today'>('active');
  const [search, setSearch] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Walk-in modal
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInQueueId, setWalkInQueueId] = useState('');
  const [guestName, setGuestName] = useState('');
  const [guestPhone, setGuestPhone] = useState('');

  // Cancel confirmation
  const [cancelTarget, setCancelTarget] = useState<TokenRecord | null>(null);

  const activeCounter = useMemo(
    () => counters.find((c) => c.id === selectedCounterId) ?? counters[0] ?? null,
    [counters, selectedCounterId],
  );

  // Refresh waiting durations every 30 seconds
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);

  const loadCounters = useCallback(async () => {
    const list = await unwrap<CounterItem[]>(api.get('/counters/mine'));
    setCounters(list);
    setSelectedCounterId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0]?.id ?? ''));
    return list;
  }, []);

  const loadQueueData = useCallback(async (counter: CounterItem | null) => {
    if (!counter) {
      setTokens([]);
      return;
    }
    const queueIds = counter.queues.map((q) => q.id);
    const [tokenLists, ov] = await Promise.all([
      Promise.all(queueIds.map((qid) => unwrap<TokenRecord[]>(api.get(`/queues/${qid}/tokens`, { params: { scope: 'today' } })))),
      unwrap<AnalyticsOverview>(api.get('/analytics/overview', { params: { organisationId: counter.organisation.id, days: 7 } })).catch(() => null),
    ]);
    const merged = tokenLists.flat().sort((a, b) => new Date(a.joinedAt).getTime() - new Date(b.joinedAt).getTime());
    setTokens(merged);
    if (ov) setOverview(ov);
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const list = await loadCounters();
      const chosen = list.find((c) => c.id === selectedCounterId) ?? list[0] ?? null;
      await loadQueueData(chosen);
    } catch (err) {
      toast('error', 'Failed to refresh desk', getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [loadCounters, loadQueueData, selectedCounterId, toast]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    if (activeCounter) {
      void loadQueueData(activeCounter);
      if (activeCounter.queues.length > 0) setWalkInQueueId((prev) => prev || activeCounter.queues[0].id);
    }
  }, [activeCounter, loadQueueData]);

  useLiveRoom({
    room: activeCounter ? { type: 'organisation', id: activeCounter.organisation.id } : null,
    events: ['org:updated', 'queue:updated'],
    onEvent: () => void refreshAll(),
    onReconnect: refreshAll,
  });

  const runAction = async (fn: () => Promise<unknown>, successTitle?: string) => {
    setBusy(true);
    try {
      await fn();
      if (successTitle) toast('success', successTitle);
      await refreshAll();
    } catch (err) {
      toast('error', 'Action could not be completed', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleCounterStatus = () => {
    if (!activeCounter) return;
    const opening = activeCounter.status !== 'OPEN';
    void runAction(
      () => api.post(`/counters/${activeCounter.id}/${opening ? 'open' : 'close'}`),
      opening ? `${activeCounter.name} is now open` : `${activeCounter.name} closed`,
    );
  };

  const handleCallNext = () => {
    if (!activeCounter) return;
    void runAction(async () => {
      const t = await unwrap<TokenRecord>(api.post(`/counters/${activeCounter.id}/call-next`));
      toast('success', `Called token ${t.tokenNumber}`, t.customerName ? `Customer: ${t.customerName}` : undefined);
    });
  };

  const tokenAction = (token: TokenRecord, action: 'recall' | 'start' | 'complete' | 'skip' | 'no-show', label: string) => {
    void runAction(() => api.post(`/tokens/${token.id}/${action}`), `${token.tokenNumber} — ${label}`);
  };

  const callSpecific = (token: TokenRecord) => {
    if (!activeCounter) return;
    void runAction(
      () => api.post(`/tokens/${token.id}/call`, { counterId: activeCounter.id }),
      `Called ${token.tokenNumber} to ${activeCounter.name}`,
    );
  };

  const handleWalkIn = async (e: FormEvent) => {
    e.preventDefault();
    const qid = walkInQueueId || activeCounter?.queues[0]?.id;
    if (!qid) return;
    setBusy(true);
    try {
      const token = await unwrap<TokenRecord>(api.post(`/queues/${qid}/walk-in`, { guestName, guestPhone: guestPhone || undefined }));
      toast('success', `Walk-in token ${token.tokenNumber} created`, `Added ${guestName} to queue.`);
      setGuestName('');
      setGuestPhone('');
      setWalkInOpen(false);
      await refreshAll();
    } catch (err) {
      toast('error', 'Could not add walk-in', getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = () => {
    if (!cancelTarget) return;
    void runAction(async () => {
      await api.post(`/tokens/${cancelTarget.id}/cancel`, { reason: 'Cancelled by staff' });
      setCancelTarget(null);
    }, `Cancelled token ${cancelTarget.tokenNumber}`);
  };

  const waitingTokens = useMemo(() => tokens.filter((t) => t.status === 'WAITING'), [tokens]);
  const skippedTokens = useMemo(() => tokens.filter((t) => t.status === 'SKIPPED'), [tokens]);
  const current = activeCounter?.currentToken ?? null;

  const filteredTable = useMemo(() => {
    const source =
      tab === 'active'
        ? tokens.filter((t) => ['WAITING', 'CALLED', 'SERVING'].includes(t.status))
        : tab === 'skipped'
          ? skippedTokens
          : tokens;
    if (!search.trim()) return source;
    const q = search.trim().toLowerCase();
    return source.filter(
      (t) =>
        t.tokenNumber.toLowerCase().includes(q) ||
        (t.customerName ?? '').toLowerCase().includes(q) ||
        (t.serviceName ?? '').toLowerCase().includes(q),
    );
  }, [tokens, skippedTokens, tab, search]);

  const nav: NavItem[] = [{ to: '/staff', label: 'Operator Desk', icon: <LayoutDashboard className="h-4 w-4" />, end: true }];

  return (
    <AppLayout nav={nav} title="Staff Desk" orgSlug={activeCounter?.organisation.slug}>
      {loading ? (
        <Spinner label="Loading your assigned counters…" />
      ) : !activeCounter ? (
        <EmptyState
          title="No counters assigned yet"
          description="Ask your organisation administrator to assign you to at least one service counter."
        />
      ) : (
        <div className="space-y-6">
          {/* Header & Counter Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-sky-400">
                {activeCounter.organisation.name}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{activeCounter.name}</h1>
                <StatusBadge status={activeCounter.status} />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {counters.length > 1 && (
                <select
                  aria-label="Select counter"
                  value={activeCounter.id}
                  onChange={(e) => setSelectedCounterId(e.target.value)}
                  className={`${inputClass} !w-auto`}
                >
                  {counters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.status})
                    </option>
                  ))}
                </select>
              )}
              <Button variant={activeCounter.status === 'OPEN' ? 'secondary' : 'teal'} onClick={toggleCounterStatus} disabled={busy}>
                <Power className="h-4 w-4" /> {activeCounter.status === 'OPEN' ? 'Close Counter' : 'Open Counter'}
              </Button>
              <Button variant="secondary" onClick={() => setWalkInOpen(true)}>
                <UserPlus className="h-4 w-4" /> Add Walk-in
              </Button>
              <Button variant="ghost" size="sm" onClick={() => void refreshAll()} title="Refresh">
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </div>

          {/* KPI Overview */}
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
            <Card className="p-4">
              <p className="text-xs text-slate-500">Current Token</p>
              <p className="mt-1 font-mono text-2xl font-bold text-blue-600 dark:text-sky-400 tabular">
                {current ? current.tokenNumber : 'Idle'}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Waiting in Queues</p>
              <p className="mt-1 text-2xl font-bold tabular">{waitingTokens.length}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Served Today (Counter)</p>
              <p className="mt-1 text-2xl font-bold text-emerald-600 dark:text-emerald-400 tabular">{activeCounter.servedToday}</p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Avg Wait (7d)</p>
              <p className="mt-1 text-2xl font-bold tabular">
                {overview?.period.avgWaitMinutes != null ? `${overview.period.avgWaitMinutes}m` : '—'}
              </p>
            </Card>
            <Card className="p-4">
              <p className="text-xs text-slate-500">Linked Queues</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {activeCounter.queues.map((q) => (
                  <span key={q.id} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                    {q.tokenPrefix} · {q.status}
                  </span>
                ))}
              </div>
            </Card>
          </div>

          {/* Primary Operator Control Panel */}
          <Card className="overflow-hidden">
            <div className="grid gap-6 p-6 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-5">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">Active Token at {activeCounter.name}</p>
                {current ? (
                  <div className="mt-2 flex items-center gap-4">
                    <div className="flex h-20 min-w-28 items-center justify-center rounded-2xl bg-[#0F2544] px-4 font-mono text-4xl font-extrabold text-white tabular">
                      {current.tokenNumber}
                    </div>
                    <div>
                      <StatusBadge status={current.status} />
                      <p className="mt-1.5 text-lg font-bold text-slate-900 dark:text-white">{current.customerName}</p>
                      <p className="text-xs text-slate-500">
                        {current.serviceName ?? current.queueName} · Joined {formatTime(current.joinedAt)}
                        {current.recallCount > 0 && ` · Recalled ${current.recallCount}×`}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="mt-3">
                    <p className="text-lg font-semibold text-slate-700 dark:text-slate-300">No token at this counter</p>
                    <p className="text-sm text-slate-500">
                      {waitingTokens.length > 0
                        ? `Next up: ${waitingTokens[0].tokenNumber} (${waitingTokens[0].customerName})`
                        : 'Queue is currently empty.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Action buttons */}
              <div className="lg:col-span-7 flex flex-wrap gap-2.5 lg:justify-end">
                {!current ? (
                  <Button
                    id="staff-call-next"
                    size="lg"
                    className="px-6 py-3 text-base"
                    disabled={busy || activeCounter.status !== 'OPEN' || waitingTokens.length === 0}
                    onClick={handleCallNext}
                  >
                    <Megaphone className="h-5 w-5" /> Call Next Customer
                  </Button>
                ) : (
                  <>
                    {current.status === 'CALLED' && (
                      <>
                        <Button
                          id="staff-start-serving"
                          variant="teal"
                          size="lg"
                          disabled={busy}
                          onClick={() => tokenAction(current, 'start', 'Service started')}
                        >
                          <Play className="h-4 w-4" /> Start Serving
                        </Button>
                        <Button
                          id="staff-recall"
                          variant="secondary"
                          size="lg"
                          disabled={busy}
                          onClick={() => tokenAction(current, 'recall', 'Recalled')}
                        >
                          <Volume2 className="h-4 w-4" /> Recall
                        </Button>
                        <Button
                          id="staff-skip"
                          variant="secondary"
                          size="lg"
                          disabled={busy}
                          onClick={() => tokenAction(current, 'skip', 'Skipped')}
                        >
                          <SkipForward className="h-4 w-4" /> Skip
                        </Button>
                        <Button
                          variant="secondary"
                          size="lg"
                          disabled={busy}
                          onClick={() => tokenAction(current, 'no-show', 'Marked no-show')}
                        >
                          <UserX className="h-4 w-4" /> No-Show
                        </Button>
                      </>
                    )}
                    {current.status === 'SERVING' && (
                      <Button
                        id="staff-mark-served"
                        variant="teal"
                        size="lg"
                        className="px-6 py-3 text-base"
                        disabled={busy}
                        onClick={() => tokenAction(current, 'complete', 'Completed')}
                      >
                        <CheckCircle2 className="h-5 w-5" /> Mark as Served
                      </Button>
                    )}
                    {current.status === 'CALLED' && (
                      <Button variant="danger" size="lg" disabled={busy} onClick={() => setCancelTarget(current)}>
                        <XCircle className="h-4 w-4" /> Cancel
                      </Button>
                    )}
                  </>
                )}
              </div>
            </div>
          </Card>

          {/* Active Queue Table */}
          <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                {[
                  { key: 'active', label: `Active (${tokens.filter((t) => ['WAITING', 'CALLED', 'SERVING'].includes(t.status)).length})` },
                  { key: 'skipped', label: `Skipped (${skippedTokens.length})` },
                  { key: 'today', label: `All Today (${tokens.length})` },
                ].map((t) => (
                  <button
                    key={t.key}
                    onClick={() => setTab(t.key as typeof tab)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      tab === t.key
                        ? 'bg-[#0F2544] text-white dark:bg-blue-600'
                        : 'text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search token or customer…"
                  className={`${inputClass} pl-9 !py-1.5`}
                />
              </div>
            </div>

            {filteredTable.length === 0 ? (
              <p className="py-12 text-center text-sm text-slate-500">No tokens match the current view.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                    <tr>
                      <th className="px-5 py-3">Token</th>
                      <th className="px-5 py-3">Customer</th>
                      <th className="px-5 py-3">Service</th>
                      <th className="px-5 py-3">Joined</th>
                      <th className="px-5 py-3">Waiting</th>
                      <th className="px-5 py-3">Status</th>
                      <th className="px-5 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {filteredTable.map((t) => (
                      <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-5 py-3.5 font-mono font-bold text-slate-900 dark:text-white">{t.tokenNumber}</td>
                        <td className="px-5 py-3.5">
                          <p className="font-medium text-slate-900 dark:text-white">{t.customerName}</p>
                          <p className="text-[11px] text-slate-400">
                            {t.joiningType === 'WALK_IN' ? 'Walk-in' : 'Remote'}
                            {t.customerPhone ? ` · ${t.customerPhone}` : ''}
                          </p>
                        </td>
                        <td className="px-5 py-3.5 text-xs text-slate-600 dark:text-slate-400">{t.serviceName ?? t.queueName}</td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 tabular">{formatTime(t.joinedAt)}</td>
                        <td className="px-5 py-3.5 text-xs text-slate-500 tabular">{formatWaitDuration(t.joinedAt, nowMs)}</td>
                        <td className="px-5 py-3.5">
                          <StatusBadge status={t.status} />
                          {t.counterName && <span className="ml-1.5 text-[11px] text-slate-400">{t.counterName}</span>}
                        </td>
                        <td className="px-5 py-3.5 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {(t.status === 'WAITING' || t.status === 'SKIPPED') && !current && activeCounter.status === 'OPEN' && (
                              <Button size="sm" variant="primary" disabled={busy} onClick={() => callSpecific(t)}>
                                Call
                              </Button>
                            )}
                            {t.status === 'WAITING' && (
                              <Button size="sm" variant="ghost" disabled={busy} onClick={() => tokenAction(t, 'skip', 'Skipped')}>
                                Skip
                              </Button>
                            )}
                            {['WAITING', 'CALLED', 'SKIPPED'].includes(t.status) && (
                              <Button size="sm" variant="ghost" className="!text-rose-600" disabled={busy} onClick={() => setCancelTarget(t)}>
                                Cancel
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Add Walk-in Customer Modal */}
          <Modal
            open={walkInOpen}
            onClose={() => setWalkInOpen(false)}
            title="Register Walk-in Customer"
            description="Issue a digital token for a visitor registering in person."
          >
            <form onSubmit={handleWalkIn} className="space-y-4">
              <div>
                <label className={labelClass}>Queue</label>
                <select value={walkInQueueId} onChange={(e) => setWalkInQueueId(e.target.value)} className={inputClass} required>
                  {activeCounter.queues.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.name} ({q.tokenPrefix}) — {q.status}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Customer name</label>
                <input required value={guestName} onChange={(e) => setGuestName(e.target.value)} className={inputClass} placeholder="e.g. Rajesh Kumar" />
              </div>
              <div>
                <label className={labelClass}>Phone number (optional)</label>
                <input value={guestPhone} onChange={(e) => setGuestPhone(e.target.value)} className={inputClass} placeholder="+91 …" />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" onClick={() => setWalkInOpen(false)}>Cancel</Button>
                <Button type="submit" loading={busy}>Issue Walk-in Token</Button>
              </div>
            </form>
          </Modal>

          <ConfirmDialog
            open={Boolean(cancelTarget)}
            onClose={() => setCancelTarget(null)}
            onConfirm={handleConfirmCancel}
            loading={busy}
            danger
            title={`Cancel token ${cancelTarget?.tokenNumber}?`}
            description="This will remove the customer from the active queue and notify them if they have an account."
            confirmLabel="Cancel token"
          />
        </div>
      )}
    </AppLayout>
  );
}
