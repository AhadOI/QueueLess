import { useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, ShieldCheck, User, Users } from 'lucide-react';
import { useAuth, homeRouteFor } from '../context/AuthContext';
import { getErrorMessage } from '../services/api';
import { Button, Card, Logo, inputClass, labelClass } from '../components/ui';
import type { OrganisationType } from '../types';
import { ORG_TYPE_LABELS } from '../utils/format';

const DEMO_ACCOUNTS = [
  { label: 'Customer', name: 'Arjun Nair', email: 'arjun@demo.queueless.app', password: 'DemoPassword123!', icon: User },
  { label: 'Staff', name: 'Dr. Rohan Sharma (CityCare)', email: 'dr.sharma@citycare.demo', password: 'DemoPassword123!', icon: Users },
  { label: 'Admin', name: 'Dr. Kavita Iyer (CityCare)', email: 'admin@citycare.demo', password: 'DemoPassword123!', icon: ShieldCheck },
];

function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950 flex flex-col items-center justify-center">
      <div className="w-full max-w-md">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/">
            <Logo />
          </Link>
          <Link to="/" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to home
          </Link>
        </div>
        <Card className="p-7">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">{title}</h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </Card>
      </div>
    </div>
  );
}

export function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const from = (location.state as { from?: string } | null)?.from;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const profile = await login(email, password);
      const roleHome = homeRouteFor(profile);
      const allowFrom =
        from &&
        from !== '/login' &&
        ((profile.role === 'ADMIN' && from.startsWith('/admin')) ||
          (profile.role === 'STAFF' && from.startsWith('/staff')) ||
          (profile.role === 'CUSTOMER' && !from.startsWith('/admin') && !from.startsWith('/staff')));
      navigate(allowFrom ? from : roleHome, { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Sign in to QueueLess" subtitle="Track live tokens or manage your organisation's queues.">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="login-email" className={labelClass}>Email</label>
          <input id="login-email" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="you@example.com" />
        </div>
        <div>
          <label htmlFor="login-password" className={labelClass}>Password</label>
          <input id="login-password" type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} placeholder="••••••••" />
        </div>
        <Button type="submit" loading={loading} className="w-full py-2.5">Sign in</Button>
      </form>

      <div className="mt-6 border-t border-slate-200 pt-5 dark:border-slate-800">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          Development / Demo Quick-Fill
        </p>
        <div className="mt-2.5 grid grid-cols-3 gap-2">
          {DEMO_ACCOUNTS.map((d) => (
            <button
              key={d.email}
              type="button"
              onClick={() => {
                setEmail(d.email);
                setPassword(d.password);
                setError(null);
              }}
              className="flex flex-col items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-2.5 text-xs font-semibold text-slate-700 hover:border-blue-400 hover:bg-blue-50/50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300 dark:hover:border-sky-600"
            >
              <d.icon className="h-4 w-4 text-blue-600 dark:text-sky-400" />
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          New customer? <Link to="/register" className="font-semibold text-blue-600 hover:underline dark:text-sky-400">Create account</Link>
        </span>
        <Link to="/register-organisation" className="font-semibold text-teal-700 hover:underline dark:text-teal-400">
          Register organisation →
        </Link>
      </div>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await register({ name, email, phone: phone || undefined, password });
      navigate('/dashboard', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthShell title="Create your customer account" subtitle="Join queues digitally and skip physical waiting lines.">
      <form onSubmit={submit} className="space-y-4">
        {error && (
          <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
            {error}
          </div>
        )}
        <div>
          <label htmlFor="reg-name" className={labelClass}>Full name</label>
          <input id="reg-name" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Aarav Mehta" />
        </div>
        <div>
          <label htmlFor="reg-email" className={labelClass}>Email</label>
          <input id="reg-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="aarav@example.com" />
        </div>
        <div>
          <label htmlFor="reg-phone" className={labelClass}>Phone (optional)</label>
          <input id="reg-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} placeholder="+91 98200 00000" />
        </div>
        <div>
          <label htmlFor="reg-password" className={labelClass}>Password (min 8 chars)</label>
          <input id="reg-password" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} placeholder="Create a strong password" />
        </div>
        <Button type="submit" loading={loading} className="w-full py-2.5">Create account</Button>
      </form>

      <div className="mt-5 flex items-center justify-between text-xs text-slate-500">
        <span>
          Already have an account? <Link to="/login" className="font-semibold text-blue-600 hover:underline dark:text-sky-400">Sign in</Link>
        </span>
        <Link to="/register-organisation" className="font-semibold text-teal-700 hover:underline dark:text-teal-400">
          For organisations →
        </Link>
      </div>
    </AuthShell>
  );
}

export function RegisterOrganisationPage() {
  const { registerOrganisation } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [orgType, setOrgType] = useState<OrganisationType>('HOSPITAL');
  const [city, setCity] = useState('');
  const [address, setAddress] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await registerOrganisation({
        name,
        email,
        phone: phone || undefined,
        password,
        organisation: {
          name: orgName,
          organisationType: orgType,
          city: city || undefined,
          address: address || undefined,
          description: description || undefined,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        },
      });
      navigate('/admin', { replace: true });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 dark:bg-slate-950 flex flex-col items-center justify-center">
      <div className="w-full max-w-2xl">
        <div className="mb-6 flex items-center justify-between">
          <Link to="/"><Logo /></Link>
          <Link to="/login" className="text-xs font-semibold text-blue-600 hover:underline dark:text-sky-400">
            Already registered? Sign in
          </Link>
        </div>
        <Card className="p-7">
          <div className="flex items-center gap-2.5 text-teal-700 dark:text-teal-400 text-xs font-semibold uppercase tracking-wider">
            <Building2 className="h-4 w-4" /> Organisation Onboarding
          </div>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Register your organisation on QueueLess
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Create your administrator account and organisation profile. You can add services, counters, and staff right away.
          </p>

          <form onSubmit={submit} className="mt-6 space-y-6">
            {error && (
              <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-300">
                {error}
              </div>
            )}

            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-200 pb-2 dark:border-slate-800">
                1. Organisation details
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label htmlFor="org-name" className={labelClass}>Organisation name</label>
                  <input id="org-name" required value={orgName} onChange={(e) => setOrgName(e.target.value)} className={inputClass} placeholder="e.g. Sunrise Medical Clinic" />
                </div>
                <div>
                  <label htmlFor="org-type" className={labelClass}>Organisation type</label>
                  <select id="org-type" value={orgType} onChange={(e) => setOrgType(e.target.value as OrganisationType)} className={inputClass}>
                    {Object.entries(ORG_TYPE_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="org-city" className={labelClass}>City</label>
                  <input id="org-city" value={city} onChange={(e) => setCity(e.target.value)} className={inputClass} placeholder="Bengaluru" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="org-address" className={labelClass}>Address</label>
                  <input id="org-address" value={address} onChange={(e) => setAddress(e.target.value)} className={inputClass} placeholder="Street address" />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="org-desc" className={labelClass}>Short description</label>
                  <textarea id="org-desc" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} placeholder="Briefly describe the services you provide" />
                </div>
              </div>
            </div>

            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white border-b border-slate-200 pb-2 dark:border-slate-800">
                2. Administrator account
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="adm-name" className={labelClass}>Your name</label>
                  <input id="adm-name" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} placeholder="Dr. Maya Rao" />
                </div>
                <div>
                  <label htmlFor="adm-phone" className={labelClass}>Phone (optional)</label>
                  <input id="adm-phone" value={phone} onChange={(e) => setPhone(e.target.value)} className={inputClass} placeholder="+91 98000 00000" />
                </div>
                <div>
                  <label htmlFor="adm-email" className={labelClass}>Work email</label>
                  <input id="adm-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} placeholder="admin@sunriseclinic.org" />
                </div>
                <div>
                  <label htmlFor="adm-pass" className={labelClass}>Password (min 8 chars)</label>
                  <input id="adm-pass" type="password" required minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
                </div>
              </div>
            </div>

            <Button type="submit" variant="teal" loading={loading} className="w-full py-2.5">
              Create Organisation &amp; Launch Dashboard
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
