import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { Megaphone, Wifi, WifiOff } from 'lucide-react';
import { api, unwrap } from '../services/api';
import { useLiveRoom } from '../hooks/useLiveRoom';
import type { DisplayPayload } from '../types';
import { Logo, Spinner } from '../components/ui';

/**
 * Public waiting-room TV / monitor screen (`/display/:slug`).
 *
 * Security & privacy:
 *   • No authentication required and no admin/staff controls exposed.
 *   • Zero personal information (only token numbers, counter names, queue names).
 *   • Auto-updates in real time over Socket.IO and highlights freshly called tokens.
 */
export function DisplayScreenPage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<DisplayPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [clock, setClock] = useState(() => new Date());
  const [flashCall, setFlashCall] = useState<{ tokenNumber: string; counterName: string; recall?: boolean } | null>(null);

  const load = useCallback(async () => {
    if (!slug) return;
    try {
      setData(await unwrap<DisplayPayload>(api.get(`/display/${slug}`)));
      setNotFound(false);
    } catch {
      setNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const { connected } = useLiveRoom({
    room: slug ? { type: 'display', id: slug } : null,
    events: ['display:updated', 'display:call'],
    onEvent: (ev, payload) => {
      if (ev === 'display:call') {
        const call = payload as { tokenNumber: string; counterName: string; recall?: boolean };
        setFlashCall(call);
        setTimeout(() => setFlashCall(null), 7000);
      }
      void load();
    },
    onReconnect: load,
  });

  if (loading) {
    return (
      <div className="min-h-screen bg-[#081529] text-white flex items-center justify-center">
        <Spinner label="Connecting display…" />
      </div>
    );
  }

  if (notFound || !data) {
    return (
      <div className="min-h-screen bg-[#081529] text-white flex flex-col items-center justify-center p-8 text-center">
        <Logo inverted />
        <h1 className="mt-6 text-2xl font-bold">Display screen unavailable</h1>
        <p className="mt-2 text-slate-400">Check the organisation URL and try again.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#081529] text-white flex flex-col">
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 bg-[#0F2544] px-6 py-5 sm:px-10">
        <div className="flex items-center gap-4">
          <Logo compact inverted />
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">{data.organisation.name}</h1>
            <p className="text-xs font-medium uppercase tracking-widest text-sky-300">Now Serving · QueueLess Live Display</p>
          </div>
        </div>
        <div className="flex items-center gap-5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
              connected ? 'bg-teal-500/20 text-teal-300' : 'bg-amber-500/20 text-amber-300'
            }`}
          >
            {connected ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {connected ? 'Live' : 'Reconnecting…'}
          </span>
          <div className="text-right">
            <p className="font-mono text-2xl font-bold tabular sm:text-3xl">
              {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </p>
            <p className="text-xs text-slate-300">
              {clock.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
            </p>
          </div>
        </div>
      </header>

      {/* Flash Banner when a new token is called */}
      {flashCall && (
        <div
          data-testid="display-call-banner"
          className="flex items-center justify-center gap-4 bg-gradient-to-r from-blue-600 to-teal-500 px-6 py-4 text-center shadow-lg"
        >
          <Megaphone className="h-7 w-7 shrink-0 animate-bounce" />
          <p className="text-xl font-extrabold tracking-tight sm:text-3xl">
            {flashCall.recall ? 'Reminder: ' : 'Now Calling '}
            <span className="font-mono underline decoration-2 underline-offset-4">{flashCall.tokenNumber}</span>
            {' → '}
            {flashCall.counterName}
          </p>
        </div>
      )}

      {/* Main Content */}
      <main className="mx-auto grid w-full max-w-[1600px] flex-1 gap-6 p-6 sm:p-10 lg:grid-cols-12">
        {/* Counters Grid */}
        <section className="lg:col-span-8 flex flex-col gap-5">
          <h2 className="text-sm font-bold uppercase tracking-widest text-sky-300">Active Service Counters</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            {data.counters.map((c) => {
              const isCalling = c.serving?.status === 'CALLED';
              return (
                <div
                  key={c.id}
                  data-testid={`display-counter-${c.name}`}
                  className={`flex flex-col justify-between rounded-3xl border p-7 transition ${
                    isCalling
                      ? 'border-teal-400 bg-[#14335C] shadow-xl shadow-teal-500/10'
                      : 'border-white/10 bg-[#0F2544]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-lg font-bold text-slate-200">{c.name}</span>
                    <span
                      className={`rounded-full px-3 py-0.5 text-xs font-bold uppercase tracking-wider ${
                        c.status === 'OPEN' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-700 text-slate-400'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <div className="my-6 text-center">
                    {c.serving ? (
                      <>
                        <p className="text-xs font-semibold uppercase tracking-widest text-teal-300">
                          {c.serving.status === 'CALLED' ? 'Please Proceed Now' : 'Now Serving'}
                        </p>
                        <p className="mt-2 font-mono text-6xl font-extrabold tracking-tight text-white tabular sm:text-7xl">
                          {c.serving.tokenNumber}
                        </p>
                        <p className="mt-2 text-sm text-slate-300">{c.serving.queueName}</p>
                      </>
                    ) : (
                      <p className="py-6 font-mono text-3xl font-bold text-slate-600">
                        {c.status === 'OPEN' ? 'Ready' : 'Closed'}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Side Column: Up Next + Recently Called */}
        <aside className="lg:col-span-4 flex flex-col gap-6">
          <div className="rounded-3xl border border-white/10 bg-[#0F2544] p-6">
            <h2 className="text-sm font-bold uppercase tracking-widest text-sky-300">Up Next by Queue</h2>
            <div className="mt-4 space-y-4">
              {data.queues.map((q) => (
                <div key={q.id} className="border-b border-white/10 pb-3.5 last:border-0 last:pb-0">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-bold text-white">{q.name}</span>
                    <span className="text-xs text-slate-400">
                      {q.status === 'OPEN' ? `${q.waitingCount} waiting` : q.status}
                    </span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {q.nextTokens.length === 0 ? (
                      <span className="text-xs text-slate-500">No waiting tokens</span>
                    ) : (
                      q.nextTokens.map((tok, idx) => (
                        <span
                          key={tok}
                          className={`rounded-lg px-3 py-1 font-mono text-base font-bold tabular ${
                            idx === 0 ? 'bg-blue-600 text-white' : 'bg-white/10 text-slate-200'
                          }`}
                        >
                          {tok}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl border border-white/10 bg-[#0F2544] p-6">
            <h2 className="text-sm font-bold uppercase tracking-widest text-teal-300">Recently Called</h2>
            <div className="mt-4 space-y-2.5">
              {data.recentlyCalled.length === 0 ? (
                <p className="text-sm text-slate-500">No tokens called yet today.</p>
              ) : (
                data.recentlyCalled.slice(0, 6).map((t) => (
                  <div key={`${t.tokenNumber}-${t.calledAt}`} className="flex items-center justify-between rounded-xl bg-white/5 px-4 py-2.5">
                    <span className="font-mono text-xl font-bold tabular text-white">{t.tokenNumber}</span>
                    <span className="text-sm font-medium text-sky-300">{t.counterName ?? t.queueName}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </aside>
      </main>

      {/* Bottom Announcement Ticker */}
      {data.organisation.announcement && (
        <footer className="border-t border-white/10 bg-[#0F2544] px-6 py-4 text-center text-base font-medium text-sky-100">
          {data.organisation.announcement}
        </footer>
      )}
    </div>
  );
}
