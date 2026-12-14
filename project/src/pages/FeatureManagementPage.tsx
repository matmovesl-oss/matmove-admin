import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, LockKeyhole, Power, RefreshCw, ShieldCheck } from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import { useAdminAccess } from '@/lib/adminAccess';
import { adminFetch } from '@/lib/adminFetch';

type FeatureState = {
  feature: 'spin_win';
  enabled: boolean;
  storedEnabled: boolean;
  backendReady: boolean;
  canEnable: boolean;
  blocked: boolean;
  updatedAt: string | null;
};

async function readResponse(response: Response) {
  const body = await response.json().catch(() => null);
  if (!response.ok || !body) throw new Error(body?.error || 'Feature settings could not be confirmed.');
  return body;
}

export default function FeatureManagementPage() {
  const access = useAdminAccess();
  const owner = access?.is_active === true && access?.is_owner === true;
  const [state, setState] = useState<FeatureState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [pendingValue, setPendingValue] = useState<boolean | null>(null);

  const refresh = useCallback(async () => {
    if (!owner) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await adminFetch('/api/admin-staff?view=feature-management', {method: 'GET'});
      setState(await readResponse(response));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Owner feature settings could not be loaded.');
      setState(null);
    } finally {
      setLoading(false);
    }
  }, [owner]);

  useEffect(() => { void refresh(); }, [refresh]);

  async function savePendingChange() {
    if (pendingValue === null || busy || !owner) return;
    if (pendingValue && !state?.canEnable) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const response = await adminFetch('/api/admin-staff?view=feature-management', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({enabled: pendingValue}),
      });
      const result = await readResponse(response);
      setState(result);
      setNotice(result.message || (pendingValue ? 'Spin & Win enabled.' : 'Spin & Win disabled.'));
      setPendingValue(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The feature change could not be confirmed.');
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (!owner) {
    return (
      <AdminLayout title="Owner Controls" subtitle="Private Main Owner feature management">
        <section role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm font-semibold text-amber-900">
          <LockKeyhole className="mb-2" size={22}/>
          This workspace is reserved for the active, verified Main Owner account.
        </section>
      </AdminLayout>
    );
  }

  const switchStoredOn = state?.storedEnabled === true;
  const statusLabel = state?.enabled ? 'ACTIVE' : state?.blocked ? 'BLOCKED · STORED ON' : 'OFF';

  return (
    <AdminLayout title="Owner Controls" subtitle="Private Main Owner feature management">
      <div className="mx-auto max-w-4xl space-y-5">
        <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-[#092c27] via-[#0d5347] to-[#1554a0] p-5 text-white shadow-lg sm:p-7">
          <div className="flex items-start gap-4">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/10">
              <ShieldCheck size={25}/>
            </span>
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[.18em] text-emerald-200">Verified Main Owner only</p>
              <h2 className="mt-1 text-xl font-black sm:text-2xl">Feature Management</h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-white/80">
                Control customer feature availability. Every change is re-authorized by the server and recorded in the Owner activation audit.
              </p>
            </div>
          </div>
          <div className="mt-5 flex flex-wrap gap-2">
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold">Server verified</span>
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold">Audit recorded</span>
            <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold">Default OFF</span>
          </div>
        </section>

        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
        {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm font-semibold text-emerald-900"><CheckCircle2 className="mr-2 inline" size={16}/>{notice}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-black uppercase tracking-[.14em] text-slate-500">Customer feature</p>
              <h3 className="mt-1 text-lg font-black text-slate-950">Spin &amp; Win</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600">Controls new Spin &amp; Win entries only. Existing receipts and pending-game reconciliation are preserved.</p>
            </div>
            <button type="button" onClick={() => void refresh()} disabled={loading || busy} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 text-sm font-bold text-slate-700 disabled:opacity-50">
              <RefreshCw size={15} className={loading ? 'animate-spin' : ''}/> Refresh
            </button>
          </div>

          {loading ? (
            <p role="status" className="mt-5 text-sm text-slate-500">Verifying Owner feature state and backend readiness…</p>
          ) : !state ? (
            <p className="mt-5 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">The saved feature state could not be confirmed. The customer feature remains unavailable.</p>
          ) : (
            <>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
                <div className="flex items-center gap-3">
                  <span className={`grid h-11 w-11 place-items-center rounded-xl ${state.enabled ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>
                    <Power size={20}/>
                  </span>
                  <div>
                    <p className="text-sm font-black text-slate-900">Spin &amp; Win availability</p>
                    <p className="mt-0.5 text-xs font-bold tracking-wide text-slate-600">{statusLabel}</p>
                  </div>
                </div>
                <button
                  type="button"
                  aria-pressed={switchStoredOn}
                  disabled={busy || (!switchStoredOn && !state.canEnable)}
                  onClick={() => {setError('');setNotice('');setPendingValue(!switchStoredOn);}}
                  className={`inline-flex min-h-11 min-w-36 items-center justify-center rounded-xl px-4 text-sm font-black transition disabled:cursor-not-allowed disabled:opacity-40 ${switchStoredOn ? 'bg-emerald-700 text-white hover:bg-emerald-800' : 'bg-slate-900 text-white hover:bg-slate-800'}`}
                >
                  {switchStoredOn ? 'Switch OFF' : 'Switch ON'}
                </button>
              </div>

              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    {state.backendReady ? <CheckCircle2 className="text-emerald-700" size={17}/> : <AlertTriangle className="text-amber-600" size={17}/>}
                    Backend readiness
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    {state.backendReady
                      ? 'The required server gate, Monime account configuration and published wheel settings are present.'
                      : 'Activation is locked. Server readiness has not been explicitly verified, and the required provider/configuration checks are not all satisfied.'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <LockKeyhole className="text-sky-700" size={17}/> Access protection
                  </div>
                  <p className="mt-2 text-sm leading-6 text-slate-600">
                    Ordinary Admin staff cannot view or change this control. The server and database independently check the active Main Owner grant.
                  </p>
                </div>
              </div>
              {state.blocked && (
                <p role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                  The saved value is ON, but backend readiness is no longer satisfied. Server-side checks keep customer entries blocked. Switch the saved value OFF before any later activation attempt.
                </p>
              )}
              {state.updatedAt && <p className="mt-4 text-xs text-slate-500">Last saved: {new Date(state.updatedAt).toLocaleString()}</p>}
            </>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 text-sm leading-6 text-slate-600 shadow-sm sm:p-6">
          <h3 className="font-black text-slate-900">Activation safety</h3>
          <p className="mt-2">Spin &amp; Win starts OFF. It can only be switched ON after the backend readiness gate is explicitly confirmed, the Spin Account is configured separately from customer and platform accounts, and the published wheel configuration is active. The existing payment endpoint continues to enforce its own server-side checks.</p>
          <p className="mt-2">Switching OFF blocks new entries. It does not delete player balances, game history, receipts or configuration, and it does not interrupt reconciliation of previously submitted payments.</p>
        </section>

        {pendingValue !== null && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-950/65 p-4">
            <section role="dialog" aria-modal="true" aria-labelledby="feature-confirm-title" className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid h-10 w-10 place-items-center rounded-xl bg-sky-50 text-sky-800"><ShieldCheck size={20}/></span>
                <h3 id="feature-confirm-title" className="text-lg font-black text-slate-950">Confirm feature change</h3>
              </div>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                {pendingValue
                  ? 'Enable Spin & Win for customers? The server will perform the final readiness check before saving this change.'
                  : 'Switch Spin & Win OFF for new customer entries? Existing receipts, balances and pending payment reconciliation will remain intact.'}
              </p>
              <div className="mt-5 flex flex-wrap justify-end gap-2">
                <button type="button" disabled={busy} onClick={() => setPendingValue(null)} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-bold text-slate-700 disabled:opacity-50">Cancel</button>
                <button type="button" disabled={busy || (pendingValue && !state?.canEnable)} onClick={() => void savePendingChange()} className="min-h-11 rounded-xl bg-emerald-700 px-4 text-sm font-black text-white disabled:opacity-50">{busy ? 'Saving…' : pendingValue ? 'Confirm activation' : 'Confirm OFF'}</button>
              </div>
            </section>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
