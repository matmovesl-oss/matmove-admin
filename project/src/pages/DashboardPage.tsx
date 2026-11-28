import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowRight, RefreshCw, Wallet } from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import { canAccess, sections, useAdminAccess } from '@/lib/adminAccess';
import { adminFetch } from '@/lib/adminFetch';
import { supabase } from '@/lib/supabase';

type Module = {
  id: string;
  title: string;
  permission: string;
  status: 'ok' | 'error' | 'unavailable';
  count: string | null;
  groups: { value: string; count: string }[];
  completedMoney: { currency: string; minor: string } | null;
  unverifiedCompleted: string | null;
  message: string | null;
};

type TrendPoint = {
  date: string;
  total?: string;
  completed?: string;
  cancelled?: string;
  minor?: string;
  currency?: string;
};
type DashboardTrends = {
  actor: string;
  period: 'daily' | 'weekly' | 'monthly';
  generatedAt: string;
  bookings: (TrendPoint & { total: string; completed: string; cancelled: string })[];
  registrations: (TrendPoint & { total: string })[];
  platformFees: (TrendPoint & { minor: string; currency: 'SLE' })[] | null;
};
type Overview = {
  actor: string;
  generatedAt: string;
  modules: Module[];
  recentBookings: {
    id: string;
    service_type: string | null;
    status: string | null;
    fare_amount: string | null;
    created_at: string | null;
    pickup_location: string | null;
    destination_location: string | null;
  }[];
  trends: DashboardTrends;
};

type Treasury = {
  id: string;
  label: string;
  amount: string | null;
  message: string | null;
};

const integer = (value: unknown): value is string =>
  typeof value === 'string' && /^[0-9]+$/.test(value);

function count(value: string | null) {
  return value !== null && integer(value) ? BigInt(value).toLocaleString() : 'Unavailable';
}

function money(value: string, currency: string) {
  if (!integer(value)) return 'Unavailable';
  const minor = BigInt(value);
  return `${currency} ${(minor / BigInt(100)).toLocaleString()}.${String(minor % BigInt(100)).padStart(2, '0')}`;
}

function time(value: string | null | undefined) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString() : 'Not supplied';
}

function TrendBars({ title, points, valueKey, period, moneyValues = false }: {
  title: string;
  points: TrendPoint[];
  valueKey: 'total' | 'minor';
  period: DashboardTrends['period'];
  moneyValues?: boolean;
}) {
  const values = points.map(point => BigInt(point[valueKey] || '0'));
  const maximum = values.reduce((a, b) => a > b ? a : b, 0n);
  const formatDate = (value: string) => {
    const date = new Date(value + 'T12:00:00');
    return period === 'monthly' ? date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }) :
      date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  };
  const formatValue = (value: string) => moneyValues ? money(value, 'SLE') : count(value);
  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{period} trend</p><h3 className="mt-1 text-base font-bold text-slate-900">{title}</h3></div>
        <span className="rounded-full bg-slate-50 px-2.5 py-1 text-xs font-semibold text-slate-500">{points.length} periods</span>
      </div>
      <div className="mt-5 grid h-36 items-end gap-1" style={{ gridTemplateColumns: 'repeat(' + points.length + ', minmax(0, 1fr))' }} role="img" aria-label={title + ' chart: ' + points.map(point => formatDate(point.date) + ' ' + formatValue(point[valueKey] || '0')).join('; ')}>
        {points.map((point, index) => {
          const value = values[index];
          const height = maximum > 0n ? Math.max(3, Number((value * 100n) / maximum)) : 3;
          return <div key={point.date} className="flex h-full items-end" title={formatDate(point.date) + ': ' + formatValue(point[valueKey] || '0')}><div className="w-full rounded-t-sm bg-gradient-to-t from-emerald-700 to-emerald-400 transition-all duration-300" style={{ height: height + '%' }} /></div>;
        })}
      </div>
      <div className="mt-2 flex justify-between text-[10px] font-medium text-slate-400"><span>{points[0] ? formatDate(points[0].date) : ''}</span><span>{points[Math.floor(points.length / 2)] ? formatDate(points[Math.floor(points.length / 2)].date) : ''}</span><span>{points[points.length - 1] ? formatDate(points[points.length - 1].date) : ''}</span></div>
      <p className="mt-3 text-xs text-slate-500">Latest period: <strong className="text-slate-800">{formatValue(points[points.length - 1]?.[valueKey] || '0')}</strong></p>
    </article>
  );
}

function DistributionChart({ module }: { module: Module }) {
  const total = BigInt(module.count || '0');
  const colors = ['bg-sky-500', 'bg-emerald-500', 'bg-violet-500', 'bg-amber-500', 'bg-rose-500', 'bg-cyan-500'];
  const rows = [...module.groups].sort((a, b) => BigInt(b.count) > BigInt(a.count) ? 1 : BigInt(b.count) < BigInt(a.count) ? -1 : a.value.localeCompare(b.value));
  const label = (value: string) => module.id === 'staff' ? (value === 'true' ? 'Active' : value === 'false' ? 'Inactive / removed' : value) : value.replace(/_/g, ' ');
  return (
    <article className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg">
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Live database breakdown</p><h3 className="mt-1 text-base font-bold capitalize text-slate-900">{module.title}</h3></div>
        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold tabular-nums text-slate-700">{count(module.count)}</span>
      </div>
      {rows.length ? <>
        <div className="mt-5 flex h-3 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={rows.map(row => label(row.value) + ' ' + count(row.count)).join(', ')}>
          {rows.map((row, index) => { const width = total > 0n ? Number((BigInt(row.count) * 10000n) / total) / 100 : 0; return <span key={row.value} className={colors[index % colors.length] + ' h-full'} style={{ width: width + '%' }} />; })}
        </div>
        <dl className="mt-4 space-y-3">
          {rows.slice(0, 6).map((row, index) => {
            const width = total > 0n ? Number((BigInt(row.count) * 10000n) / total) / 100 : 0;
            return <div key={row.value}><div className="mb-1 flex items-center justify-between gap-3 text-xs"><dt className="flex min-w-0 items-center gap-2 capitalize text-slate-600"><span className={'h-2.5 w-2.5 shrink-0 rounded-sm ' + colors[index % colors.length]} /><span className="truncate">{label(row.value)}</span></dt><dd className="shrink-0 font-bold tabular-nums text-slate-800">{count(row.count)} <span className="font-medium text-slate-400">({width.toFixed(1)}%)</span></dd></div><div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={'h-full rounded-full ' + colors[index % colors.length]} style={{ width: width + '%' }} /></div></div>;
          })}
        </dl>
      </> : <p className="mt-4 text-sm text-slate-500">No category breakdown has been recorded.</p>}
    </article>
  );
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : 'Monitoring is temporarily unavailable.';
}

function overviewValid(value: any, userId: string, period: DashboardTrends['period']): value is Overview {
  const trend = value?.trends;
  const dateKey = (item: any) => typeof item?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.date) && Number.isFinite(Date.parse(item.date + 'T00:00:00Z'));
  const trendPoints = (items: any, kind: 'bookings' | 'registrations' | 'fees') =>
    Array.isArray(items) && items.length === (period === 'daily' ? 30 : 12) && items.every((item: any) =>
      dateKey(item) && integer(kind === 'fees' ? item.minor : item.total) &&
      (kind !== 'fees' || item.currency === 'SLE') &&
      (kind !== 'bookings' || integer(item.completed) && integer(item.cancelled)));
  return (
    value?.actor === userId &&
    Number.isFinite(Date.parse(value.generatedAt)) &&
    trend?.actor === userId && trend.period === period && Number.isFinite(Date.parse(trend.generatedAt)) &&
    trendPoints(trend.bookings, 'bookings') && trendPoints(trend.registrations, 'registrations') &&
    (trend.platformFees === null || trendPoints(trend.platformFees, 'fees')) &&
    Array.isArray(value.modules) &&
    Array.isArray(value.recentBookings) &&
    value.modules.every(
      (m: any) =>
        m &&
        typeof m.id === 'string' &&
        typeof m.permission === 'string' &&
        ['ok', 'error', 'unavailable'].includes(m.status) &&
        (m.status !== 'ok'
          ? m.count === null
          : integer(m.count) &&
            Array.isArray(m.groups) &&
            m.groups.every((g: any) => typeof g?.value === 'string' && integer(g.count)) &&
            (m.completedMoney === null ||
              (m.completedMoney?.currency === 'SLE' &&
                integer(m.completedMoney.minor) &&
                integer(m.unverifiedCompleted))))
    )
  );
}

function treasuryRows(body: any): Treasury[] {
  if (!Array.isArray(body.accounts) || !body.platform || typeof body.platform !== 'object') {
    throw new Error('Live account response was not confirmed.');
  }

  const configured = new Map<string, string[]>();

  for (const [field, label] of [
    ['escrowAccountId', 'Escrow & Platform fees'],
    ['feeAccountId', 'Company Fee account'],
    ['spinAccountId', 'Spin Account'],
    ['mainAccountId', 'Main business account'],
    ['referralAccountId', 'Referral rewards'],
    ['travelAccountId', 'Travel bus account'],
    ['eventAccountId', 'Events account'],
    ['refundAccountId', 'Refund account']
  ]) {
    const id = body.platform[field];
    if (id === null || id === undefined || id === '') continue;
    if (typeof id !== 'string' || !/^fac-[A-Za-z0-9_-]+$/.test(id)) {
      throw new Error('Platform account configuration was not confirmed.');
    }
    configured.set(id, [...(configured.get(id) || []), label]);
  }

  const referralIds = body.platform.referralAccountIds ?? [];
  if (!Array.isArray(referralIds) || referralIds.some((id: unknown) => typeof id !== 'string' || !/^fac-[A-Za-z0-9_-]+$/.test(id))) {
    throw new Error('Referral account configuration was not confirmed.');
  }

  for (const id of referralIds) {
    const existing = configured.get(id) || [];
    if (!existing.includes('Referral rewards')) configured.set(id, [...existing, 'Referral rewards']);
  }

  const seen = new Set<string>();
  for (const a of body.accounts) {
    if (typeof a?.id !== 'string' || seen.has(a.id)) throw new Error('Duplicate or invalid live account records.');
    seen.add(a.id);
  }

  return [...configured].map(([id, labels]) => {
    const account = body.accounts.find((a: any) => a.id === id);
    const amount = account?.balance?.available;
    const valid =
      amount &&
      typeof amount.currency === 'string' &&
      amount.currency === account.currency &&
      Number.isSafeInteger(amount.value) &&
      amount.value >= 0;

    return {
      id,
      label: labels.join(' & '),
      amount: valid ? money(String(amount.value), amount.currency) : null,
      message: !account
        ? 'Configured account was not returned by Monime.'
        : !valid
        ? 'Available balance was not confirmed.'
        : null,
    };
  });
}

export default function DashboardPage() {
  const access = useAdminAccess();
  const allowed = canAccess(access, 'dashboard');
  const financial = canAccess(access, 'financials');

  const stamp = JSON.stringify([access?.id, access?.is_active, access?.is_owner, [...(access?.permissions || [])].sort()]);
  const current = useRef(stamp);
  current.current = stamp;

  const [reload, setReload] = useState(0);
  const [period, setPeriod] = useState<DashboardTrends['period']>('daily');
  const periodRef = useRef(period);
  periodRef.current = period;
  const [loadedStamp, setLoadedStamp] = useState('');
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [treasury, setTreasury] = useState<Treasury[]>([]);
  const [balanceLoading, setBalanceLoading] = useState(false);
  const [balanceError, setBalanceError] = useState('');
  const [balanceAt, setBalanceAt] = useState('');
  const snapshotStamp = useRef('');
  const hasOverviewSnapshot = useRef(false);
  const hasTreasurySnapshot = useRef(false);

  useEffect(() => {
    let live = true;
    let inFlight = false;
    let activeController: AbortController | null = null;
    const valid = () => live && current.current === stamp && periodRef.current === period;

    const identityChanged = snapshotStamp.current !== stamp;
    if (identityChanged) {
      snapshotStamp.current = stamp;
      hasOverviewSnapshot.current = false;
      hasTreasurySnapshot.current = false;
      setOverview(null);
      setTreasury([]);
      setBalanceAt('');
    }
    setLoadedStamp(stamp);
    setError('');
    setBalanceError('');
    if (identityChanged) {
      setLoading(allowed);
      setBalanceLoading(allowed && financial);
    } else {
      if (!hasOverviewSnapshot.current) setLoading(allowed);
      if (allowed && financial && !hasTreasurySnapshot.current) setBalanceLoading(true);
    }

    if (!allowed) return () => { live = false; activeController?.abort(); };

    async function refresh() {
      if (inFlight || !valid()) return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setError('Offline. Showing the last verified dashboard data.');
        if (financial) setBalanceError('Offline. Showing the last verified Monime balances.');
        setLoading(false);
        setBalanceLoading(false);
        return;
      }
      inFlight = true;
      const controller = new AbortController();
      activeController = controller;
      const timeout = window.setTimeout(() => controller.abort(), 30_000);
      if (!hasOverviewSnapshot.current) setLoading(true);
      setError('');

      const db = async () => {
        try {
          const response = await adminFetch(
            '/api/admin-staff?' + new URLSearchParams({ view: 'report-overview', actor: access!.id, period }),
            { signal: controller.signal }
          );
          const body = await response.json();
          if (!response.ok) throw new Error(body.error || 'System monitoring unavailable.');
          if (!overviewValid(body, access!.id, period)) throw new Error('System monitoring response was not confirmed.');
          if (valid()) {
            setOverview({
              ...body,
              modules: body.modules.filter((m: any) => canAccess(access, m.permission)),
              recentBookings: canAccess(access, 'dispatch') ? body.recentBookings : [],
            });
            hasOverviewSnapshot.current = true;
          }
        } catch (e) {
          if (valid()) setError(errorMessage(e));
        } finally {
          if (valid()) setLoading(false);
        }
      };

      const balances = async () => {
        if (!financial) return;
        if (!hasTreasurySnapshot.current) setBalanceLoading(true);
        setBalanceError('');
        try {
          const response = await adminFetch('/api/admin-wallet-balances', { signal: controller.signal });
          const body = await response.json();
          if (!response.ok) throw new Error(body.error || 'Live Monime balances unavailable.');
          const rows = treasuryRows(body);
          const { data, error: sessionError } = await supabase.auth.getSession();
          if (sessionError || data.session?.user.id !== access!.id) {
            throw new Error('Your account changed. Reopen the dashboard.');
          }
          if (valid()) {
            setTreasury(rows);
            setBalanceAt(new Date().toISOString());
            hasTreasurySnapshot.current = true;
          }
        } catch (e) {
          if (valid()) setBalanceError(errorMessage(e));
        } finally {
          if (valid()) setBalanceLoading(false);
        }
      };

      await Promise.allSettled([db(), balances()]);
      window.clearTimeout(timeout);
      if (activeController === controller) activeController = null;
      inFlight = false;
    }

    void refresh();
    const onOnline = () => { void refresh(); };
    const onOffline = () => {
      if (!valid()) return;
      setError('Offline. Showing the last verified dashboard data.');
      if (financial) setBalanceError('Offline. Showing the last verified Monime balances.');
      setLoading(false);
      setBalanceLoading(false);
    };
    window.addEventListener?.('online', onOnline);
    window.addEventListener?.('offline', onOffline);
    const timer = window.setInterval(() => {
      if (navigator.onLine !== false && (typeof document === 'undefined' || document.visibilityState !== 'hidden')) void refresh();
    }, 60000);

    return () => {
      live = false;
      activeController?.abort();
      window.clearInterval(timer);
      window.removeEventListener?.('online', onOnline);
      window.removeEventListener?.('offline', onOffline);
    };
  }, [stamp, allowed, financial, reload, period]);

  const ready = loadedStamp === stamp;
  const modules =
    ready && overview
      ? overview.modules.filter(
          m =>
            !(m.id === 'spin_players' && overview.modules.some(o => o.id === 'spin_overview')) &&
            !(m.id === 'arcade_players' && overview.modules.some(o => o.id === 'arcade_overview'))
        )
      : [];
  const targets = sections.filter(([key]) => key !== 'dashboard' && canAccess(access, key));

  return (
    <AdminLayout
      title="System Overview"
      subtitle="Current operational counts and recorded payment states, restricted to your assignments."
    >
      {!allowed ? (
        <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">
          Access denied. Overview has not been assigned.
        </p>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-sm text-slate-600">
              <p>Database last synced: {ready && overview ? time(overview.generatedAt) : 'Not yet synced'}</p>
              <p className="mt-1 text-xs">
                Auto-refresh every 60 seconds while this page is visible. Active requests do not overlap.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600">
                Chart period
                <select value={period} onChange={event => setPeriod(event.target.value as DashboardTrends['period'])} className="rounded-lg border-0 bg-transparent py-1 text-sm font-bold text-slate-900 outline-none focus:ring-2 focus:ring-emerald-500">
                  <option value="daily">Daily · 30 days</option>
                  <option value="weekly">Weekly · 12 weeks</option>
                  <option value="monthly">Monthly · 12 months</option>
                </select>
              </label>
              <Link to="/reports" className="rounded-xl border bg-white px-4 py-3 text-sm font-semibold">
                Reports & CSV
              </Link>
              <button
                type="button"
                disabled={loading || balanceLoading}
                onClick={() => setReload(n => n + 1)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-bold text-white transition hover:bg-indigo-500 disabled:opacity-50"
              >
                <RefreshCw size={16} />
                Refresh overview
              </button>
            </div>
          </div>

          {!ready || (!overview && loading) ? (
            /* Keep an explicit accessible loading message above the skeleton. */
            <div role="status" aria-live="polite" className="space-y-3">
              <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm font-semibold text-slate-700">
                Loading system monitoring…
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 animate-pulse">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <div key={i} className="h-44 rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="h-4 w-1/2 bg-slate-200 rounded"></div>
                  <div className="h-8 w-1/3 bg-slate-200 rounded"></div>
                  <div className="h-3 w-1/4 bg-slate-100 rounded"></div>
                  <div className="h-10 bg-slate-100 rounded-xl mt-3"></div>
                </div>
              ))}
              </div>
            </div>
          ) : error ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => setReload(n => n + 1)}
                className="mt-3 rounded-lg border bg-white px-3 py-2 font-bold"
              >
                Retry dashboard
              </button>
            </div>
          ) : (
            <>
              {loading && (
                <p role="status" className="text-xs font-semibold text-indigo-700">
                  Refreshing database monitoring snapshot…
                </p>
              )}
              {!modules.length ? (
                <p className="rounded-xl border bg-white p-5 text-sm text-slate-600">
                  No operational modules are assigned to this account. Ask the owner to assign the sections you need.
                </p>
              ) : (
                <section aria-label="Operational monitoring" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  {modules.map(module => (
                    <article key={module.id} className="min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <h2 className="text-sm font-bold text-slate-800">{module.title}</h2>
                        <Activity
                          size={17}
                          className={module.status === 'ok' ? 'shrink-0 text-indigo-500' : 'shrink-0 text-amber-600'}
                        />
                      </div>
                      {module.status !== 'ok' ? (
                        <p role="alert" className="mt-3 text-sm text-amber-800">
                          {module.message || 'This module is unavailable.'} No successful count is shown.
                        </p>
                      ) : (
                        <>
                          <p className="mt-3 text-3xl font-black text-slate-900">{count(module.count)}</p>
                          <p className="text-xs text-slate-500">Database records</p>
                          {!!module.groups.length && (
                            <dl className="mt-3 flex flex-wrap gap-x-4 gap-y-2 border-t pt-3 text-xs">
                              {module.groups.map(group => (
                                <div key={group.value} className="flex gap-1.5">
                                  <dt className="capitalize text-slate-500">
                                    {module.id === 'staff'
                                      ? group.value === 'true'
                                        ? 'Active'
                                        : group.value === 'false'
                                        ? 'Inactive / removed'
                                        : group.value
                                      : group.value.replace(/_/g, ' ')}
                                    :
                                  </dt>
                                  <dd className="font-semibold text-slate-700">{count(group.count)}</dd>
                                </div>
                              ))}
                            </dl>
                          )}
                          {module.completedMoney && (
                            <div className="mt-3 rounded-xl bg-emerald-50 p-3">
                              <p className="text-xs font-semibold text-emerald-800">
                                {module.id.endsWith('_entries') ? 'Entry receipts received' : 'Prize receipts paid'}
                              </p>
                              <p className="mt-1 text-lg font-bold text-emerald-900">
                                {money(module.completedMoney.minor, module.completedMoney.currency)}
                              </p>
                              <p className="mt-1 text-xs text-emerald-800">
                                Completed recorded transfers only. Pending amounts are excluded.
                              </p>
                              {module.unverifiedCompleted !== '0' && (
                                <p className="mt-2 text-xs text-amber-800">
                                  {count(module.unverifiedCompleted)} completed records lacked a usable receipt or amount and were excluded.
                                </p>
                              )}
                            </div>
                          )}
                          {module.id === 'wallets' && (
                            <p className="mt-3 text-xs text-slate-500">
                              This is a wallet count by currency. Cached balances are not added to live Monime balances.
                            </p>
                          )}
                        </>
                      )}
                    </article>
                  ))}
                </section>
              )}
              {overview && overview.trends && (
                <section aria-label="Live platform trends" className="space-y-3">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Performance analytics</p><h2 className="text-lg font-black tracking-tight text-slate-900">Platform trends</h2></div>
                    <p className="text-xs text-slate-500">Sierra Leone local time · Updated {time(overview.trends.generatedAt)}</p>
                  </div>
                  <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                    {canAccess(access, 'dispatch') && <TrendBars title="Ride & delivery bookings" points={overview.trends.bookings} valueKey="total" period={period} />}
                    <TrendBars title="New user registrations" points={overview.trends.registrations} valueKey="total" period={period} />
                    {canAccess(access, 'financials') && overview.trends.platformFees && <TrendBars title="Recorded platform fees" points={overview.trends.platformFees} valueKey="minor" period={period} moneyValues />}
                  </div>
                  {canAccess(access, 'financials') && <p className="text-xs text-slate-500">Platform fees include released digital ride fees, settled cash ride fees and completed merchant payment fees recorded in the database. They are not the same as live escrow balances or net profit.</p>}
                </section>
              )}
              {(() => {
                const chartModules = ['dispatch', 'customers', 'kyc', 'payouts', 'merchant_payments'].map(id => modules.find(module => module.id === id)).filter((module): module is Module => !!module && module.status === 'ok' && module.groups.length > 0);
                return chartModules.length ? (
                  <section aria-label="Live operational data visualisations" className="space-y-3">
                    <div className="flex flex-wrap items-end justify-between gap-2"><div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">Live data visualisations</p><h2 className="text-lg font-black tracking-tight text-slate-900">Operational breakdowns</h2></div><p className="text-xs text-slate-500">Calculated from the latest verified database snapshot</p></div>
                    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">{chartModules.map(module => <DistributionChart key={module.id} module={module} />)}</div>
                  </section>
                ) : null;
              })()}
              {canAccess(access, 'dispatch') && overview && modules.find(m => m.id === 'dispatch')?.status === 'ok' && (
                <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <div className="flex items-center justify-between border-b px-4 py-3">
                    <h2 className="font-bold text-slate-900">Recent platform bookings</h2>
                    <Link to="/dispatch" className="text-sm font-semibold text-indigo-600 hover:underline">
                      Open dispatch
                    </Link>
                  </div>
                  {!overview.recentBookings.length ? (
                    <p className="p-4 text-sm text-slate-600">No bookings have been recorded yet.</p>
                  ) : (
                    <div className="divide-y">
                      {overview.recentBookings.map(booking => (
                        <article key={booking.id} className="space-y-1 px-4 py-3 text-sm">
                          <div className="flex flex-wrap justify-between gap-2">
                            <p className="font-semibold capitalize text-slate-900">{booking.service_type || 'Service not supplied'}</p>
                            <p className="capitalize text-slate-600">{booking.status?.replace(/_/g, ' ') || 'Status not supplied'}</p>
                          </div>
                          <p className="break-words text-xs text-slate-500">
                            {booking.pickup_location || 'Pickup not supplied'} → {booking.destination_location || 'Destination not supplied'}
                          </p>
                          <p className="text-xs text-slate-500">
                            Quoted fare: {booking.fare_amount === null ? 'Not supplied' : `SLE ${booking.fare_amount}`} · {time(booking.created_at)}
                          </p>
                          <p className="break-all text-xs font-mono text-slate-400">{booking.id}</p>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}

          {/* Live Platform Accounts Section (Including Escrow, Spin, Referral, Travel, Events & Refund) */}
          {financial && (
            <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2">
                <Wallet size={20} className="text-emerald-600" />
                <h2 className="font-bold text-slate-900">Live platform accounts</h2>
              </div>
              <p className="text-xs text-slate-500">
                Last synced: {ready && balanceAt ? time(balanceAt) : 'Not yet synced'}. Escrow may include funds held for customers; it is not a profit figure. Shared account IDs are shown once.
              </p>

              {!ready || (!balanceAt && balanceLoading) ? (
                /* Skeleton Loading for Live Treasury Cards */
                <div role="status" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 animate-pulse">
                  {[1, 2, 3, 4, 5, 6].map(i => (
                    <div key={i} className="h-28 rounded-xl bg-slate-50 p-4 space-y-2 border border-slate-100">
                      <div className="h-4 w-1/3 bg-slate-200 rounded"></div>
                      <div className="h-6 w-1/2 bg-slate-200 rounded"></div>
                      <div className="h-3 w-3/4 bg-slate-100 rounded font-mono"></div>
                    </div>
                  ))}
                </div>
              ) : balanceError ? (
                <div role="alert" className="text-sm text-red-700 bg-red-50 p-4 rounded-xl border border-red-200">
                  <p>{balanceError}</p>
                  <button type="button" onClick={() => setReload(n => n + 1)} className="mt-2 font-semibold underline">
                    Retry live balances
                  </button>
                </div>
              ) : (
                <>
                  {balanceLoading && (
                    <p role="status" className="text-xs font-medium text-indigo-700">
                      Refreshing live balances…
                    </p>
                  )}
                  {!treasury.length ? (
                    <p className="text-sm text-amber-800">No platform account IDs were configured in the balance response.</p>
                  ) : (
                    <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                      {treasury.map(account => (
                        <article key={account.id} className="min-w-0 rounded-xl bg-slate-50 p-4 border border-slate-100">
                          <h3 className="text-sm font-semibold text-slate-800">{account.label}</h3>
                          <p className="mt-1 text-xl font-black text-slate-900">{account.amount || 'Unavailable'}</p>
                          <p className="mt-1 break-all font-mono text-xs text-slate-400">{account.id}</p>
                          {account.message && <p role="alert" className="mt-2 text-xs text-amber-800">{account.message}</p>}
                        </article>
                      ))}
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          {!!targets.length && (
            <section className="flex flex-wrap gap-2 pt-2" aria-label="Assigned sections">
              {targets.map(([key, label, path]) => (
                <Link
                  key={key}
                  to={path}
                  className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 hover:text-indigo-600"
                >
                  {label}
                  <ArrowRight size={13} />
                </Link>
              ))}
            </section>
          )}
        </div>
      )}
    </AdminLayout>
  );
}