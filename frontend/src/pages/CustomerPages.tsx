import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  Compass,
  History,
  MapPin,
  Radio,
  Search,
  Ticket,
  User,
  Users,
  WifiOff,
  XCircle,
} from 'lucide-react';
import { AppLayout, type NavItem } from '../layouts/AppLayout';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { api, getErrorMessage, unwrap } from '../services/api';
import { useLiveRoom } from '../hooks/useLiveRoom';
import type { JoiningType, OrganisationCard, OrganisationDetail, OrganisationType, PublicQueueSummary, TokenRecord } from '../types';
import { Button, Card, ConfirmDialog, EmptyState, Modal, Spinner, StatusBadge, inputClass, labelClass } from '../components/ui';
import { formatDateTime, formatEta, formatTime, ORG_TYPE_LABELS } from '../utils/format';

const CUSTOMER_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Discover', icon: <Compass className="h-4 w-4" />, end: true },
  { to: '/profile', label: 'Profile & History', icon: <User className="h-4 w-4" /> },
];

export function CustomerShell({ children }: { children: ReactNode }) {
  return (
    <AppLayout nav={CUSTOMER_NAV} title="Customer">
      {children}
    </AppLayout>
  );
}

const FILTER_OPTIONS: { label: string; value: OrganisationType | 'ALL' }[] = [
  { label: 'All', value: 'ALL' },
  { label: 'Hospitals & Clinics', value: 'HOSPITAL' },
  { label: 'Banks', value: 'BANK' },
  { label: 'Educational', value: 'EDUCATION' },
  { label: 'Government', value: 'GOVERNMENT' },
  { label: 'Service Centres', value: 'SERVICE_CENTRE' },
  { label: 'Labs', value: 'LABORATORY' },
  { label: 'Salons', value: 'SALON' },
];

// ============================================================================
// Customer Dashboard — Overview + Organisation Discovery
// ============================================================================

export function CustomerDashboardPage() {
  const { user } = useAuth();
  const [activeTokens, setActiveTokens] = useState<TokenRecord[]>([]);
  const [orgs, setOrgs] = useState<OrganisationCard[]>([]);
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<OrganisationType | 'ALL'>('ALL');
  const [loading, setLoading] = useState(true);

  const loadTokens = useCallback(async () => {
    try {
      const data = await unwrap<{ active: TokenRecord[]; history: TokenRecord[] }>(api.get('/tokens/mine'));
      setActiveTokens(data.active);
    } catch {
      /* handled */
    }
  }, []);

  const loadOrgs = useCallback(async () => {
    try {
      const params: Record<string, string> = {};
      if (search.trim()) params.search = search.trim();
      if (typeFilter !== 'ALL') params.type = typeFilter;
      const list = await unwrap<OrganisationCard[]>(api.get('/organisations', { params }));
      setOrgs(list);
    } finally {
      setLoading(false);
    }
  }, [search, typeFilter]);

  useEffect(() => {
    void loadTokens();
  }, [loadTokens]);

  useEffect(() => {
    const t = setTimeout(() => void loadOrgs(), 180);
    return () => clearTimeout(t);
  }, [loadOrgs]);

  useLiveRoom({
    room: activeTokens[0] ? { type: 'queue', id: activeTokens[0].queueId } : null,
    events: ['token:updated', 'queue:updated'],
    onEvent: () => {
      void loadTokens();
      void loadOrgs();
    },
    onReconnect: () => {
      void loadTokens();
      void loadOrgs();
    },
  });

  return (
    <CustomerShell>
      {/* Welcome header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Welcome back, {user?.name.split(' ')[0]}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Find an organisation, check live waiting times, and join a queue digitally.
          </p>
        </div>
        <Link to="/profile">
          <Button variant="secondary" size="sm">
            <History className="h-4 w-4" /> Visit History
          </Button>
        </Link>
      </div>

      {/* Active Token Banner(s) */}
      {activeTokens.length > 0 && (
        <section className="mt-6 space-y-3" aria-label="Active tokens">
          {activeTokens.map((t) => {
            const isCalled = t.status === 'CALLED' || t.status === 'SERVING';
            return (
              <Card
                key={t.id}
                className={`overflow-hidden p-5 sm:p-6 ${
                  isCalled
                    ? 'border-teal-500/60 bg-gradient-to-r from-[#0F2544] to-[#17345E] text-white'
                    : 'bg-white dark:bg-slate-900'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div
                      className={`flex h-16 min-w-24 flex-col items-center justify-center rounded-2xl px-4 font-mono ${
                        isCalled ? 'bg-teal-500 text-white' : 'bg-[#0F2544] text-white dark:bg-blue-600'
                      }`}
                    >
                      <span className="text-[10px] uppercase tracking-wider opacity-80">Token</span>
                      <span className="text-2xl font-bold tabular">{t.tokenNumber}</span>
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusBadge status={t.status} />
                        {t.counterName && (
                          <span className={`text-xs font-semibold ${isCalled ? 'text-teal-300' : 'text-blue-600 dark:text-sky-400'}`}>
                            → {t.counterName}
                          </span>
                        )}
                      </div>
                      <h2 className={`mt-1 text-lg font-bold ${isCalled ? 'text-white' : 'text-slate-900 dark:text-white'}`}>
                        {t.organisation?.name} · {t.serviceName ?? t.queueName}
                      </h2>
                      <div className={`mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs ${isCalled ? 'text-slate-200' : 'text-slate-600 dark:text-slate-400'}`}>
                        {t.status === 'WAITING' ? (
                          <>
                            <span>Position: <strong className="tabular">#{t.position ?? '—'}</strong></span>
                            <span>People ahead: <strong className="tabular">{t.peopleAhead ?? '—'}</strong></span>
                            <span>Est. wait: <strong className="tabular">{formatEta(t.estimatedWaitMinutes)}</strong></span>
                          </>
                        ) : t.status === 'CALLED' ? (
                          <span className="font-semibold text-teal-200">Your token has been called — please proceed to {t.counterName}!</span>
                        ) : t.status === 'SERVING' ? (
                          <span className="font-semibold text-teal-200">Currently being served at {t.counterName}.</span>
                        ) : (
                          <span>Your token was skipped. Contact the desk to be recalled.</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <Link to={`/tokens/${t.id}`}>
                    <Button variant={isCalled ? 'teal' : 'primary'}>
                      <Radio className="h-4 w-4" /> Track Live <ArrowRight className="h-4 w-4" />
                    </Button>
                  </Link>
                </div>
              </Card>
            );
          })}
        </section>
      )}

      {/* Search & Filters */}
      <section className="mt-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-lg font-bold text-slate-900 dark:text-white">Browse Organisations</h2>
          <div className="relative w-full sm:w-80">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              id="org-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search clinic, bank, service, or city…"
              className={`${inputClass} pl-9`}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {FILTER_OPTIONS.map((f) => {
            const active = typeFilter === f.value;
            return (
              <button
                key={f.value}
                onClick={() => setTypeFilter(f.value)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-[#0F2544] text-white dark:bg-blue-600'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {loading ? (
          <Spinner label="Loading organisations…" />
        ) : orgs.length === 0 ? (
          <div className="mt-6">
            <EmptyState
              icon={<Building2 className="h-6 w-6" />}
              title="No matching organisations"
              description="Try clearing your search or selecting a different category."
              action={
                <Button variant="secondary" onClick={() => { setSearch(''); setTypeFilter('ALL'); }}>
                  Reset filters
                </Button>
              }
            />
          </div>
        ) : (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {orgs.map((o) => (
              <Card key={o.id} className="flex flex-col justify-between p-5 transition hover:border-blue-300 dark:hover:border-sky-800">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-600 dark:text-sky-400">
                      {ORG_TYPE_LABELS[o.organisationType]}
                    </span>
                    <StatusBadge status={o.queueStatus} />
                  </div>
                  <h3 className="mt-2 text-lg font-bold text-slate-900 dark:text-white">{o.name}</h3>
                  {(o.address || o.city) && (
                    <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                      <MapPin className="h-3.5 w-3.5 shrink-0" />
                      {[o.address, o.city].filter(Boolean).join(', ')}
                    </p>
                  )}
                  {o.description && (
                    <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                      {o.description}
                    </p>
                  )}
                  {o.services.length > 0 && (
                    <div className="mt-3.5 flex flex-wrap gap-1.5">
                      {o.services.slice(0, 4).map((s) => (
                        <span
                          key={s.id}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                        >
                          {s.name}
                        </span>
                      ))}
                      {o.services.length > 4 && (
                        <span className="text-[11px] text-slate-400">+{o.services.length - 4} more</span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span className="inline-flex items-center gap-1">
                      <Users className="h-3.5 w-3.5" /> {o.totalWaiting} waiting
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-slate-900 dark:text-white">
                      <Clock className="h-3.5 w-3.5 text-teal-600" />
                      {o.shortestWaitMinutes != null ? `${formatEta(o.shortestWaitMinutes)} est.` : 'Closed'}
                    </span>
                  </div>
                  <div className="mt-3 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-500">
                      {o.remoteJoiningAvailable ? 'Remote joining available' : 'In-person / closed'}
                    </span>
                    <Link to={`/organisations/${o.slug}`}>
                      <Button size="sm">
                        Select <ArrowRight className="h-3.5 w-3.5" />
                      </Button>
                    </Link>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>
    </CustomerShell>
  );
}

// ============================================================================
// Organisation Detail + Queue Joining + Confirmation Screen
// ============================================================================

export function OrganisationDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const { user } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [org, setOrg] = useState<OrganisationDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [joinTarget, setJoinTarget] = useState<PublicQueueSummary | null>(null);
  const [joiningType, setJoiningType] = useState<JoiningType>('REMOTE');
  const [joining, setJoining] = useState(false);
  const [confirmedToken, setConfirmedToken] = useState<TokenRecord | null>(null);

  const load = useCallback(async () => {
    if (!slug) return;
    try {
      setOrg(await unwrap<OrganisationDetail>(api.get(`/organisations/${slug}`)));
    } catch (err) {
      toast('error', 'Could not load organisation', getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [slug, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  useLiveRoom({
    room: org ? { type: 'display', id: org.slug } : null,
    events: ['display:updated'],
    onEvent: () => void load(),
    onReconnect: load,
  });

  const openJoinModal = (q: PublicQueueSummary) => {
    if (!user) {
      navigate('/login', { state: { from: `/organisations/${slug}` } });
      return;
    }
    setJoiningType(q.remoteJoiningEnabled ? 'REMOTE' : 'WALK_IN');
    setJoinTarget(q);
  };

  const confirmJoin = async () => {
    if (!joinTarget) return;
    setJoining(true);
    try {
      const token = await unwrap<TokenRecord>(api.post(`/queues/${joinTarget.id}/join`, { joiningType }));
      setJoinTarget(null);
      setConfirmedToken(token);
      toast('success', `Token ${token.tokenNumber} issued`, 'Your live queue position is ready.');
      void load();
    } catch (err) {
      toast('error', 'Could not join queue', getErrorMessage(err));
    } finally {
      setJoining(false);
    }
  };

  const content = loading ? (
    <Spinner label="Loading organisation details…" />
  ) : !org ? (
    <EmptyState
      title="Organisation not found"
      description="This organisation may have been moved or deactivated."
      action={<Link to="/dashboard"><Button>Back to discovery</Button></Link>}
    />
  ) : confirmedToken ? (
    /* ---- Token Confirmation Screen ---- */
    <div className="mx-auto max-w-xl">
      <Card className="overflow-hidden">
        <div className="bg-[#0F2544] px-6 py-8 text-center text-white">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-teal-500/20 text-teal-400">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-400">Token Confirmed</p>
          <p className="mt-2 font-mono text-6xl font-extrabold tracking-tight tabular">{confirmedToken.tokenNumber}</p>
          <p className="mt-2 text-sm text-slate-300">
            {confirmedToken.organisation?.name} · {confirmedToken.serviceName ?? confirmedToken.queueName}
          </p>
        </div>
        <div className="p-6">
          <dl className="grid grid-cols-2 gap-4 text-sm">
            <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
              <dt className="text-xs text-slate-500">Queue Position</dt>
              <dd className="mt-0.5 text-xl font-bold tabular">#{confirmedToken.position ?? 1}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
              <dt className="text-xs text-slate-500">People Ahead</dt>
              <dd className="mt-0.5 text-xl font-bold tabular">{confirmedToken.peopleAhead ?? 0}</dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
              <dt className="text-xs text-slate-500">Estimated Wait*</dt>
              <dd className="mt-0.5 text-xl font-bold text-blue-600 dark:text-sky-400 tabular">
                {formatEta(confirmedToken.estimatedWaitMinutes)}
              </dd>
            </div>
            <div className="rounded-xl bg-slate-50 p-3.5 dark:bg-slate-800/60">
              <dt className="text-xs text-slate-500">Currently Serving</dt>
              <dd className="mt-0.5 font-mono text-xl font-bold tabular">
                {confirmedToken.nowServing?.[0]?.tokenNumber ?? 'Starting'}
              </dd>
            </div>
          </dl>
          <div className="mt-4 flex items-center justify-between text-xs text-slate-500 border-t border-slate-100 pt-3 dark:border-slate-800">
            <span>Joined: {formatDateTime(confirmedToken.joinedAt)}</span>
            <StatusBadge status={confirmedToken.queueStatus ?? 'OPEN'} />
          </div>
          <p className="mt-2 text-[11px] text-slate-400">
            * Waiting time is an estimate based on active counters and average service duration, not a guarantee.
          </p>
          <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
            <Link to={`/tokens/${confirmedToken.id}`} className="flex-1">
              <Button className="w-full py-2.5">
                <Radio className="h-4 w-4" /> Track Live Position
              </Button>
            </Link>
            <Link to="/dashboard" className="flex-1">
              <Button variant="secondary" className="w-full py-2.5">Return to Dashboard</Button>
            </Link>
          </div>
        </div>
      </Card>
    </div>
  ) : (
    <div>
      <Link to={user ? '/dashboard' : '/'} className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" /> Back to organisations
      </Link>

      <Card className="mt-4 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-blue-600 dark:text-sky-400">
                {ORG_TYPE_LABELS[org.organisationType]}
              </span>
              <StatusBadge status={org.queueStatus} />
            </div>
            <h1 className="mt-1.5 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{org.name}</h1>
            {org.description && <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-slate-400">{org.description}</p>}
            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
              {(org.address || org.city) && (
                <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {[org.address, org.city].filter(Boolean).join(', ')}</span>
              )}
              {org.contactPhone && <span>{org.contactPhone}</span>}
              <span>{org.totalWaiting} currently waiting</span>
            </div>
          </div>
          <a href={`/display/${org.slug}`} target="_blank" rel="noreferrer">
            <Button variant="secondary" size="sm">Open Waiting-Room Display</Button>
          </a>
        </div>
      </Card>

      <h2 className="mt-8 text-lg font-bold text-slate-900 dark:text-white">Available Services &amp; Queues</h2>
      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {org.services.map((svc) =>
          svc.queues.length === 0 ? (
            <Card key={svc.id} className="p-5 opacity-75">
              <h3 className="font-bold text-slate-900 dark:text-white">{svc.name}</h3>
              {svc.description && <p className="mt-1 text-xs text-slate-500">{svc.description}</p>}
              <p className="mt-4 text-xs text-slate-400">No active queue configured for this service yet.</p>
            </Card>
          ) : (
            svc.queues.map((q) => {
              const canJoin = q.status === 'OPEN' && !q.isFull && (q.remoteJoiningEnabled || q.walkInEnabled);
              return (
                <Card key={q.id} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-mono text-xs font-semibold text-slate-400">Prefix {q.tokenPrefix}</span>
                        <h3 className="text-lg font-bold text-slate-900 dark:text-white">{q.name}</h3>
                      </div>
                      <StatusBadge status={q.status} />
                    </div>
                    {svc.description && <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">{svc.description}</p>}

                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-center dark:bg-slate-800/60">
                      <div>
                        <p className="text-[11px] text-slate-500">Waiting</p>
                        <p className="text-base font-bold tabular">{q.waitingCount}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">Est. wait*</p>
                        <p className="text-base font-bold text-blue-600 dark:text-sky-400 tabular">
                          {q.status === 'OPEN' ? formatEta(q.estimatedWaitMinutes) : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-slate-500">Now serving</p>
                        <p className="font-mono text-base font-bold tabular">{q.nowServing[0]?.tokenNumber ?? '—'}</p>
                      </div>
                    </div>

                    {q.noCountersOpen && q.status === 'OPEN' && (
                      <p className="mt-2.5 text-xs text-amber-700 dark:text-amber-400">
                        No counter is currently open; service will begin as soon as staff opens a desk.
                      </p>
                    )}
                    {q.isFull && (
                      <p className="mt-2.5 text-xs text-rose-600 dark:text-rose-400">This queue has reached capacity.</p>
                    )}
                  </div>

                  <div className="mt-5 flex items-center justify-between gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                    <div className="flex flex-wrap gap-1.5 text-[11px] text-slate-500">
                      {q.remoteJoiningEnabled && <span className="rounded bg-teal-50 px-2 py-0.5 font-medium text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">Remote OK</span>}
                      {q.walkInEnabled && <span className="rounded bg-slate-100 px-2 py-0.5 font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">Walk-in OK</span>}
                    </div>
                    <Button disabled={!canJoin} onClick={() => openJoinModal(q)}>
                      <Ticket className="h-4 w-4" /> {q.isFull ? 'Queue Full' : q.status !== 'OPEN' ? `Queue ${q.status.toLowerCase()}` : 'Join Queue'}
                    </Button>
                  </div>
                </Card>
              );
            })
          ),
        )}
      </div>

      {/* Join confirmation modal */}
      <Modal
        open={Boolean(joinTarget)}
        onClose={() => setJoinTarget(null)}
        title={`Join ${joinTarget?.name ?? ''}`}
        description={`${org.name} · Estimated wait ${formatEta(joinTarget?.estimatedWaitMinutes)} (estimate only)`}
      >
        {joinTarget && (
          <div className="space-y-4">
            {joinTarget.remoteJoiningEnabled && joinTarget.walkInEnabled ? (
              <div>
                <p className={labelClass}>How are you joining?</p>
                <div className="grid grid-cols-2 gap-3">
                  {(['REMOTE', 'WALK_IN'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setJoiningType(opt)}
                      className={`rounded-xl border p-3.5 text-left transition ${
                        joiningType === opt
                          ? 'border-blue-600 bg-blue-50/70 dark:border-sky-500 dark:bg-blue-950/40'
                          : 'border-slate-200 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {opt === 'REMOTE' ? 'Join Remotely' : 'Walk-in Registration'}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {opt === 'REMOTE' ? 'On your way or waiting nearby' : 'Already at the venue'}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Joining as <strong>{joinTarget.remoteJoiningEnabled ? 'Remote' : 'Walk-in'}</strong> customer.
              </p>
            )}

            <div className="flex justify-end gap-2.5 pt-2">
              <Button variant="secondary" onClick={() => setJoinTarget(null)}>Cancel</Button>
              <Button loading={joining} onClick={confirmJoin}>Confirm &amp; Get Token</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );

  return user ? (
    <CustomerShell>{content}</CustomerShell>
  ) : (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">{content}</div>
    </div>
  );
}

// ============================================================================
// Live Queue Tracker Screen (/tokens/:id)
// ============================================================================

export function TokenTrackerPage() {
  const { id } = useParams<{ id: string }>();
  const { toast } = useToast();
  const [token, setToken] = useState<TokenRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      setToken(await unwrap<TokenRecord>(api.get(`/tokens/${id}`)));
    } catch (err) {
      toast('error', 'Could not load token', getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  const { connected } = useLiveRoom({
    room: token ? { type: 'queue', id: token.queueId } : null,
    events: ['queue:updated', 'token:updated'],
    onEvent: () => void load(),
    onReconnect: load,
  });

  const handleCancel = async () => {
    if (!token) return;
    setCancelling(true);
    try {
      const updated = await unwrap<TokenRecord>(api.post(`/tokens/${token.id}/cancel`, { reason: 'Cancelled by customer' }));
      setToken(updated);
      setCancelOpen(false);
      toast('info', `Token ${token.tokenNumber} cancelled`);
    } catch (err) {
      toast('error', 'Could not cancel token', getErrorMessage(err));
    } finally {
      setCancelling(false);
    }
  };

  // Visual progress percentage (100% when called/serving/completed)
  const progressPct = (() => {
    if (!token) return 0;
    if (['CALLED', 'SERVING', 'COMPLETED'].includes(token.status)) return 100;
    if (token.status !== 'WAITING') return 0;
    const total = Math.max((token.totalWaiting ?? 1), (token.position ?? 1));
    const ahead = token.peopleAhead ?? 0;
    return Math.max(12, Math.min(95, Math.round(((total - ahead) / total) * 100)));
  })();

  return (
    <CustomerShell>
      <div className="mx-auto max-w-2xl">
        <div className="flex items-center justify-between">
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to dashboard
          </Link>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
              connected
                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
            }`}
          >
            {connected ? <span className="h-2 w-2 rounded-full bg-emerald-500 animate-soft-pulse" /> : <WifiOff className="h-3.5 w-3.5" />}
            {connected ? 'Live updates active' : 'Reconnecting…'}
          </span>
        </div>

        {loading ? (
          <Spinner label="Loading your live token…" />
        ) : !token ? (
          <EmptyState title="Token not found" description="We couldn't find that token." />
        ) : (
          <Card className="mt-4 overflow-hidden">
            {/* Hero Token Header */}
            <div
              className={`px-6 py-8 text-center text-white ${
                token.status === 'CALLED'
                  ? 'bg-gradient-to-br from-blue-600 to-teal-600'
                  : token.status === 'SERVING'
                    ? 'bg-gradient-to-br from-teal-600 to-emerald-700'
                    : 'bg-[#0F2544]'
              }`}
            >
              <p className="text-xs font-semibold uppercase tracking-widest text-sky-200">
                {token.organisation?.name} · {token.serviceName ?? token.queueName}
              </p>
              <p data-testid="tracker-token-number" className="mt-2 font-mono text-6xl font-extrabold tracking-tight tabular">
                {token.tokenNumber}
              </p>
              <div className="mt-3 flex justify-center">
                <StatusBadge status={token.status} className="!bg-white/15 !text-white !ring-white/30" />
              </div>
              {token.status === 'CALLED' && (
                <p className="mt-4 rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold">
                  It&apos;s your turn! Please proceed to <span className="underline">{token.counterName}</span> now.
                </p>
              )}
              {token.status === 'SERVING' && (
                <p className="mt-4 rounded-xl bg-white/15 px-4 py-2.5 text-sm font-semibold">
                  Now being served at {token.counterName}.
                </p>
              )}
              {token.queueStatus === 'PAUSED' && token.status === 'WAITING' && (
                <p className="mt-4 rounded-xl bg-amber-500/20 px-4 py-2.5 text-xs font-medium text-amber-100">
                  This queue is temporarily paused. You keep your place — updates will resume automatically.
                </p>
              )}
            </div>

            <div className="p-6 space-y-6">
              {/* Key live metrics */}
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
                  <p className="text-xs text-slate-500">People ahead</p>
                  <p data-testid="tracker-people-ahead" className="mt-1 text-2xl font-bold tabular text-slate-900 dark:text-white">
                    {token.status === 'WAITING' ? token.peopleAhead ?? '—' : 0}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
                  <p className="text-xs text-slate-500">Est. wait*</p>
                  <p data-testid="tracker-eta" className="mt-1 text-2xl font-bold tabular text-blue-600 dark:text-sky-400">
                    {token.status === 'WAITING' ? formatEta(token.estimatedWaitMinutes) : token.status === 'CALLED' || token.status === 'SERVING' ? 'Now' : '—'}
                  </p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800/60">
                  <p className="text-xs text-slate-500">Now serving</p>
                  <p data-testid="tracker-now-serving" className="mt-1 font-mono text-2xl font-bold tabular text-teal-700 dark:text-teal-400">
                    {token.nowServing?.[0]?.tokenNumber ?? '—'}
                  </p>
                </div>
              </div>

              {/* Visual queue progress indicator */}
              {['WAITING', 'CALLED', 'SERVING', 'COMPLETED'].includes(token.status) && (
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
                    <span>Queue progress</span>
                    <span className="font-semibold text-slate-700 dark:text-slate-300">
                      {token.status === 'WAITING'
                        ? `Position #${token.position ?? '—'} of ${token.totalWaiting ?? '—'} waiting`
                        : token.status === 'COMPLETED'
                          ? 'Visit completed'
                          : 'At counter'}
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-blue-600 to-teal-500 transition-all duration-500"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <div className="mt-2 flex justify-between text-[11px] text-slate-400">
                    <span>Joined {formatTime(token.joinedAt)}</span>
                    <span>{token.activeCounters ?? 0} active counter(s)</span>
                  </div>
                </div>
              )}

              {/* Active Counters serving */}
              {token.nowServing && token.nowServing.length > 0 && (
                <div>
                  <p className={labelClass}>Currently at counters</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {token.nowServing.map((s) => (
                      <div key={s.tokenNumber} className="flex items-center justify-between rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm dark:border-slate-800">
                        <span className="text-xs text-slate-500">{s.counterName ?? 'Counter'}</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white">{s.tokenNumber}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {token.status === 'SKIPPED' && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-300">
                  Your token was skipped because you weren&apos;t at the desk when called. Speak to staff to be recalled, or cancel below.
                </div>
              )}
              {token.status === 'CANCELLED' && (
                <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-300">
                  This token was cancelled{token.cancelReason ? ` (${token.cancelReason})` : ''}.
                </div>
              )}

              <p className="text-[11px] text-slate-400">
                * Waiting times are dynamic estimates, not guarantees. This page refreshes automatically whenever the queue moves.
              </p>

              {token.canCancel && (
                <div className="border-t border-slate-100 pt-4 dark:border-slate-800 flex justify-end">
                  <Button variant="danger" size="sm" onClick={() => setCancelOpen(true)}>
                    <XCircle className="h-4 w-4" /> Leave Queue &amp; Cancel Token
                  </Button>
                </div>
              )}
            </div>
          </Card>
        )}

        <ConfirmDialog
          open={cancelOpen}
          onClose={() => setCancelOpen(false)}
          onConfirm={handleCancel}
          loading={cancelling}
          danger
          title={`Cancel token ${token?.tokenNumber}?`}
          description="You will lose your place in line and will need to join again for a new token."
          confirmLabel="Cancel my token"
        />
      </div>
    </CustomerShell>
  );
}

// ============================================================================
// Customer Profile & Queue History
// ============================================================================

export function CustomerProfilePage() {
  const { user, refresh, logout } = useAuth();
  const { toast } = useToast();
  const navigate = useNavigate();

  const [name, setName] = useState(user?.name ?? '');
  const [phone, setPhone] = useState(user?.phone ?? '');
  const [saving, setSaving] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [changingPw, setChangingPw] = useState(false);

  const [history, setHistory] = useState<TokenRecord[]>([]);
  const [loadingHist, setLoadingHist] = useState(true);

  useEffect(() => {
    setName(user?.name ?? '');
    setPhone(user?.phone ?? '');
  }, [user]);

  useEffect(() => {
    unwrap<{ active: TokenRecord[]; history: TokenRecord[] }>(api.get('/tokens/mine'))
      .then((d) => setHistory([...d.active, ...d.history]))
      .finally(() => setLoadingHist(false));
  }, []);

  const saveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.put('/auth/me', { name, phone: phone || null });
      await refresh();
      toast('success', 'Profile updated');
    } catch (err) {
      toast('error', 'Update failed', getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const submitPassword = async (e: FormEvent) => {
    e.preventDefault();
    setChangingPw(true);
    try {
      await api.post('/auth/change-password', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      toast('success', 'Password changed', 'Other sessions have been signed out.');
    } catch (err) {
      toast('error', 'Could not change password', getErrorMessage(err));
    } finally {
      setChangingPw(false);
    }
  };

  return (
    <CustomerShell>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Your Profile &amp; Queue History</h1>
          <p className="text-sm text-slate-500">Member since {user ? new Date(user.createdAt).toLocaleDateString() : '—'}</p>
        </div>
        <Button variant="secondary" size="sm" onClick={async () => { await logout(); navigate('/login'); }}>
          Sign out
        </Button>
      </div>

      {/* Visit Stats */}
      <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        {[
          { label: 'Total Visits', val: user?.stats?.totalVisits ?? 0 },
          { label: 'Completed', val: user?.stats?.completed ?? 0 },
          { label: 'Cancelled', val: user?.stats?.cancelled ?? 0 },
          { label: 'No-shows', val: user?.stats?.noShow ?? 0 },
        ].map((s) => (
          <Card key={s.label} className="p-4">
            <p className="text-xs text-slate-500">{s.label}</p>
            <p className="mt-1 text-2xl font-bold tabular">{s.val}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card className="p-6">
          <h2 className="text-base font-bold">Account Details</h2>
          <form onSubmit={saveProfile} className="mt-4 space-y-4">
            <div>
              <label className={labelClass}>Full name</label>
              <input value={name} onChange={(e) => setName(e.target.value)} required className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Email</label>
              <input value={user?.email ?? ''} disabled className={`${inputClass} opacity-60`} />
            </div>
            <div>
              <label className={labelClass}>Phone number</label>
              <input value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} placeholder="+91 …" />
            </div>
            <Button type="submit" loading={saving}>Save changes</Button>
          </form>
        </Card>

        <Card className="p-6">
          <h2 className="text-base font-bold">Change Password</h2>
          <form onSubmit={submitPassword} className="mt-4 space-y-4">
            <div>
              <label className={labelClass}>Current password</label>
              <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>New password (min 8 chars)</label>
              <input type="password" required minLength={8} value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={inputClass} />
            </div>
            <Button type="submit" variant="secondary" loading={changingPw}>Update password</Button>
          </form>
        </Card>
      </div>

      {/* Queue History Table */}
      <Card className="mt-6 overflow-hidden">
        <div className="border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <h2 className="text-base font-bold">Queue Visits</h2>
        </div>
        {loadingHist ? (
          <Spinner label="Loading visit history…" />
        ) : history.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">You haven&apos;t joined any queues yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500 dark:border-slate-800 dark:bg-slate-900/60">
                <tr>
                  <th className="px-6 py-3">Token</th>
                  <th className="px-6 py-3">Organisation &amp; Service</th>
                  <th className="px-6 py-3">Type</th>
                  <th className="px-6 py-3">Joined</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3 text-right">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {history.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="px-6 py-3.5 font-mono font-bold">{t.tokenNumber}</td>
                    <td className="px-6 py-3.5">
                      <p className="font-semibold text-slate-900 dark:text-white">{t.organisation?.name}</p>
                      <p className="text-xs text-slate-500">{t.serviceName ?? t.queueName}</p>
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-500">{t.joiningType === 'REMOTE' ? 'Remote' : 'Walk-in'}</td>
                    <td className="px-6 py-3.5 text-xs text-slate-500">{formatDateTime(t.joinedAt)}</td>
                    <td className="px-6 py-3.5"><StatusBadge status={t.status} /></td>
                    <td className="px-6 py-3.5 text-right">
                      <Link to={`/tokens/${t.id}`} className="text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400">
                        View →
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </CustomerShell>
  );
}
