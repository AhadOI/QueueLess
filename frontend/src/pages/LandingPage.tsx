import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  BellRing,
  Building2,
  CheckCircle2,
  Clock,
  GraduationCap,
  HeartPulse,
  Landmark,
  LayoutDashboard,
  Layers,
  Monitor,
  Moon,
  Radio,
  Search,
  Sun,
  Ticket,
  Wrench,
} from 'lucide-react';
import { useAuth, homeRouteFor } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api, unwrap } from '../services/api';
import type { OrganisationCard } from '../types';
import { Button, Logo, StatusBadge } from '../components/ui';
import { formatEta, ORG_TYPE_LABELS } from '../utils/format';

export function LandingPage() {
  const { user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const [orgs, setOrgs] = useState<OrganisationCard[]>([]);

  useEffect(() => {
    unwrap<OrganisationCard[]>(api.get('/organisations'))
      .then((list) => setOrgs(list.slice(0, 4)))
      .catch(() => {});
  }, []);

  return (
    <div id="home" className="min-h-screen bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/90 backdrop-blur-md dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <Link to="/">
            <Logo />
          </Link>
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#home" className="hover:text-slate-900 dark:hover:text-white">Home</a>
            <a href="#how-it-works" className="hover:text-slate-900 dark:hover:text-white">How It Works</a>
            <a href="#features" className="hover:text-slate-900 dark:hover:text-white">Features</a>
            <a href="#for-businesses" className="hover:text-slate-900 dark:hover:text-white">For Businesses</a>
          </nav>
          <div className="flex items-center gap-2.5">
            <button
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            {user ? (
              <Link to={homeRouteFor(user)}>
                <Button size="md">Go to Dashboard</Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button variant="ghost" size="md">Login</Button>
                </Link>
                <Link to="/register">
                  <Button size="md">Sign Up</Button>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden bg-gradient-to-b from-slate-50 via-white to-white dark:from-[#081529] dark:via-slate-950 dark:to-slate-950">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-24">
          <div className="lg:col-span-6">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-700 dark:text-teal-400">
              Skip the waiting. Not your turn.
            </p>
            <h1 className="mt-3 text-4xl font-extrabold tracking-tight text-[#0F2544] sm:text-5xl lg:text-[3.25rem] lg:leading-[1.1] dark:text-white">
              Your Time Matters. Stop Waiting in Lines.
            </h1>
            <p className="mt-5 max-w-xl text-lg leading-relaxed text-slate-600 dark:text-slate-300">
              Join queues digitally, track your position in real time, and get notified when it&apos;s your turn. Experience a smarter way to wait.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link to={user ? homeRouteFor(user) : '/register'}>
                <Button size="lg" className="px-6 py-3 text-base">
                  Join a Queue <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <a href="#live-demo">
                <Button variant="secondary" size="lg" className="px-6 py-3 text-base">
                  Explore QueueLess
                </Button>
              </a>
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-600" /> Live WebSocket updates</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-600" /> Multi-counter ready</span>
              <span className="inline-flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-teal-600" /> Waiting-room TV mode</span>
            </div>
          </div>

          {/* Interactive visual representation of digital queue management */}
          <div className="lg:col-span-6">
            <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-xl shadow-slate-900/5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 dark:border-slate-800">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">CityCare Clinic · General Consultation</p>
                  <p className="mt-0.5 text-sm font-semibold text-slate-900 dark:text-white">Live Queue Tracker</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700 dark:bg-teal-950/60 dark:text-teal-300">
                  <span className="h-2 w-2 rounded-full bg-teal-500 animate-soft-pulse" />
                  Live
                </span>
              </div>

              <div className="mt-5 grid grid-cols-2 gap-4">
                <div className="rounded-2xl bg-[#0F2544] p-5 text-white">
                  <p className="text-xs font-medium text-sky-300">Your Digital Token</p>
                  <p className="mt-1 font-mono text-4xl font-bold tracking-tight tabular">A024</p>
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-300">
                    <Clock className="h-3.5 w-3.5 text-teal-400" /> Est. wait: ~16 min
                  </p>
                </div>
                <div className="flex flex-col justify-between rounded-2xl bg-slate-50 p-5 dark:bg-slate-800/70">
                  <div>
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Now Serving</p>
                    <p className="mt-1 font-mono text-3xl font-bold text-slate-900 dark:text-white tabular">A019</p>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">People ahead</span>
                    <span className="font-bold text-blue-600 dark:text-sky-400 tabular">4 ahead</span>
                  </div>
                </div>
              </div>

              {/* Queue progress visual */}
              <div className="mt-5">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-2">
                  <span>Queue progress</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-200">2 active counters</span>
                </div>
                <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full w-3/4 rounded-full bg-gradient-to-r from-blue-600 to-teal-500" />
                </div>
                <div className="mt-4 grid grid-cols-3 gap-2 text-center text-xs">
                  <div className="rounded-xl border border-slate-200/80 px-2.5 py-2 dark:border-slate-800">
                    <p className="text-[11px] text-slate-400">Room 1</p>
                    <p className="font-mono font-bold text-teal-700 dark:text-teal-400">A019</p>
                  </div>
                  <div className="rounded-xl border border-slate-200/80 px-2.5 py-2 dark:border-slate-800">
                    <p className="text-[11px] text-slate-400">Room 2</p>
                    <p className="font-mono font-bold text-teal-700 dark:text-teal-400">A020</p>
                  </div>
                  <div className="rounded-xl border border-blue-200 bg-blue-50/70 px-2.5 py-2 dark:border-blue-900 dark:bg-blue-950/40">
                    <p className="text-[11px] text-blue-600 dark:text-sky-400">Up next</p>
                    <p className="font-mono font-bold text-blue-700 dark:text-sky-300">A021</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section id="how-it-works" className="border-t border-slate-200/70 py-20 dark:border-slate-800/80">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-sky-400">How It Works</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0F2544] dark:text-white">
              Three steps from joining to being served.
            </h2>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {[
              {
                step: '01',
                icon: Search,
                title: 'Find a Service',
                body: 'Search for a nearby clinic, bank, college office, or service centre and see real-time waiting times before you even leave.',
              },
              {
                step: '02',
                icon: Ticket,
                title: 'Get Your Token',
                body: 'Join the queue remotely or register as a walk-in to receive your unique digital token number immediately.',
              },
              {
                step: '03',
                icon: Radio,
                title: 'Track Your Turn',
                body: 'Monitor your live position and receive automatic notifications as your turn approaches and when your counter calls you.',
              },
            ].map((s) => (
              <div
                key={s.step}
                className="rounded-2xl border border-slate-200/80 bg-white p-7 shadow-xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-sky-400">
                    <s.icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-sm font-bold text-slate-300 dark:text-slate-700">{s.step}</span>
                </div>
                <h3 className="mt-5 text-lg font-bold text-slate-900 dark:text-white">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features */}
      <section id="features" className="border-t border-slate-200/70 bg-slate-50/70 py-20 dark:border-slate-800/80 dark:bg-slate-900/40">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-700 dark:text-teal-400">Capabilities</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0F2544] dark:text-white">
              Built for real waiting rooms, not toy demos.
            </h2>
            <p className="mt-3 text-slate-600 dark:text-slate-400">
              Transactional token generation, multi-counter coordination, and instant updates keep every customer and operator in sync.
            </p>
          </div>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { icon: Ticket, title: 'Digital Token Generation', desc: 'Unique, prefix-configured tokens per queue and operating day with database-enforced concurrency safety.' },
              { icon: Radio, title: 'Real-Time Queue Tracking', desc: 'Automatic Socket.IO updates keep customers, staff desks, and lobby screens synchronized with zero manual refreshes.' },
              { icon: Clock, title: 'Estimated Waiting Time', desc: 'Multi-counter wait estimates factoring in active desks, current service progress, and recent observed durations.' },
              { icon: BellRing, title: 'Smart Notifications', desc: 'In-app alerts on confirmation, approaching turn, counter call, skip, or queue pause—structured for future SMS/email.' },
              { icon: Layers, title: 'Multiple Counters', desc: 'Assign staff and services across parallel counters. Atomic locking guarantees two desks never call the same token.' },
              { icon: LayoutDashboard, title: 'Organisation Dashboard', desc: 'Manage services, operating hours, capacities, staff roles, and live queues with strict tenant isolation.' },
              { icon: BarChart3, title: 'Queue Analytics', desc: 'Daily & weekly throughput, peak hours, cancellation rates, and counter performance calculated from real records.' },
              { icon: Monitor, title: 'Waiting-Room Display Mode', desc: 'Privacy-safe TV view displaying currently serving tokens, counters, and announcements—no personal data exposed.' },
              { icon: Building2, title: 'Remote & Walk-In Hybrid', desc: 'Let visitors join from their phone while reception registers walk-ins seamlessly into the exact same queue.' },
            ].map((f) => (
              <div key={f.title} className="rounded-2xl border border-slate-200/80 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
                <f.icon className="h-5 w-5 text-blue-600 dark:text-sky-400" />
                <h3 className="mt-4 text-base font-bold text-slate-900 dark:text-white">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Demo Directory Preview */}
      {orgs.length > 0 && (
        <section id="live-demo" className="border-t border-slate-200/70 py-20 dark:border-slate-800/80">
          <div className="mx-auto max-w-7xl px-4 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-widest text-blue-600 dark:text-sky-400">Live Organisations</p>
                <h2 className="mt-2 text-3xl font-bold tracking-tight text-[#0F2544] dark:text-white">
                  Explore active queues right now.
                </h2>
              </div>
              <Link to={user ? '/dashboard' : '/login'} className="text-sm font-semibold text-blue-600 hover:underline dark:text-sky-400">
                Sign in to join any queue →
              </Link>
            </div>
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {orgs.map((o) => (
                <div
                  key={o.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                        {ORG_TYPE_LABELS[o.organisationType]}
                      </span>
                      <StatusBadge status={o.queueStatus} />
                    </div>
                    <h3 className="mt-2.5 text-base font-bold text-slate-900 dark:text-white">{o.name}</h3>
                    {o.city && <p className="text-xs text-slate-500">{o.city}</p>}
                    <div className="mt-4 flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 pt-3 dark:border-slate-800">
                      <span>{o.totalWaiting} waiting</span>
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {o.shortestWaitMinutes != null ? formatEta(o.shortestWaitMinutes) : 'Closed'}
                      </span>
                    </div>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Link to={`/organisations/${o.slug}`} className="flex-1">
                      <Button variant="secondary" size="sm" className="w-full">View queues</Button>
                    </Link>
                    <Link to={`/display/${o.slug}`} title="Open TV Display">
                      <Button variant="ghost" size="sm" aria-label={`Display for ${o.name}`}>
                        <Monitor className="h-4 w-4 text-teal-600" />
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* For Businesses */}
      <section id="for-businesses" className="bg-[#0F2544] py-20 text-white">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 sm:px-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-400">For Organisations</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Bring calm, measurable flow to every service desk.
            </h2>
            <p className="mt-4 max-w-2xl text-slate-300 leading-relaxed">
              Whether you run an outpatient clinic, a retail bank branch, a university registrar, or a repair centre, QueueLess sets up in minutes with separate operator desks, live lobby TV screens, and real analytics.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/register-organisation">
                <Button variant="teal" size="lg" className="px-6 py-3 text-base">
                  Register Your Organisation <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/login">
                <Button variant="secondary" size="lg" className="px-6 py-3 text-base !bg-white/10 !text-white !border-white/20 hover:!bg-white/15">
                  Try Admin Demo
                </Button>
              </Link>
            </div>
          </div>
          <div className="lg:col-span-5 grid grid-cols-2 gap-3.5">
            {[
              { icon: HeartPulse, name: 'Hospitals & Clinics', detail: 'OPD, dental, lab & pharmacy queues' },
              { icon: Landmark, name: 'Banks & Finance', detail: 'Teller, KYC & relationship desks' },
              { icon: GraduationCap, name: 'Colleges & Campuses', detail: 'Admissions, registrar & fees' },
              { icon: Wrench, name: 'Service Centres', detail: 'Diagnostics, repairs & pickups' },
            ].map((b) => (
              <div key={b.name} className="rounded-2xl border border-white/10 bg-white/5 p-5">
                <b.icon className="h-5 w-5 text-sky-400" />
                <p className="mt-3 text-sm font-bold">{b.name}</p>
                <p className="mt-1 text-xs text-slate-300">{b.detail}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-white py-12 text-sm text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 md:grid-cols-4">
          <div>
            <Logo />
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              Skip the waiting. Not your turn. Modern digital queue management for organisations that respect people&apos;s time.
            </p>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">Product</p>
            <ul className="mt-3 space-y-2 text-xs">
              <li><a href="#how-it-works" className="hover:text-blue-600">How It Works</a></li>
              <li><a href="#features" className="hover:text-blue-600">Features</a></li>
              <li><a href="#for-businesses" className="hover:text-blue-600">For Businesses</a></li>
              <li><Link to="/display/citycare-clinic" className="hover:text-blue-600">Live Display Example</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">Company &amp; Support</p>
            <ul className="mt-3 space-y-2 text-xs">
              <li><a href="#home" className="hover:text-blue-600">About QueueLess</a></li>
              <li><a href="mailto:support@queueless.app" className="hover:text-blue-600">Contact</a></li>
              <li><a href="#how-it-works" className="hover:text-blue-600">Help and Support</a></li>
              <li><Link to="/register-organisation" className="hover:text-blue-600">Partner Onboarding</Link></li>
            </ul>
          </div>
          <div>
            <p className="font-semibold text-slate-900 dark:text-white">Legal &amp; Social</p>
            <ul className="mt-3 space-y-2 text-xs">
              <li><a href="#home" className="hover:text-blue-600">Privacy Policy</a></li>
              <li><a href="#home" className="hover:text-blue-600">Terms and Conditions</a></li>
              <li><a href="https://github.com" target="_blank" rel="noreferrer" className="hover:text-blue-600">GitHub</a></li>
              <li><a href="https://linkedin.com" target="_blank" rel="noreferrer" className="hover:text-blue-600">LinkedIn</a></li>
            </ul>
          </div>
        </div>
        <div className="mx-auto mt-10 max-w-7xl border-t border-slate-100 px-4 pt-6 text-xs text-slate-400 sm:px-6 dark:border-slate-900">
          © {new Date().getFullYear()} QueueLess. All rights reserved.
        </div>
      </footer>
    </div>
  );
}
