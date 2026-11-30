import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { useAdminAccess, canAccess } from '@/lib/adminAccess';
import { supabase } from '@/lib/supabase';
import { AlertTriangle, ClipboardList, RefreshCw, ShieldCheck } from 'lucide-react';

type DeletionStatus = 'requested' | 'under_review' | 'rejected';
type DeletionRequest = {
  id: string;
  user_id: string;
  reason: string;
  status: DeletionStatus;
  requested_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  review_note: string | null;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  role: string | null;
};

const label = (status: DeletionStatus) => status.replaceAll('_', ' ');
const dateLabel = (value: string | null) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
};

export function AccountDeletionPage() {
  const access = useAdminAccess();
  const allowed = canAccess(access, 'account-deletions');
  const stamp = JSON.stringify([access?.id, allowed, access?.is_active, access?.permissions]);
  const current = useRef(stamp);
  current.current = stamp;
  const [rows, setRows] = useState<DeletionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'open' | 'all' | DeletionStatus>('open');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loadedStamp, setLoadedStamp] = useState('');

  const refresh = useCallback(async () => {
    if (!allowed || !supabase) return;
    const requestStamp = stamp;
    setLoading(true);
    setError('');
    try {
      const { data, error: rpcError } = await supabase.rpc('matmove_admin_account_deletion_requests', {
        p_action: 'list',
        p_user_id: null,
        p_note: null
      });
      if (rpcError) throw rpcError;
      if (!Array.isArray(data?.rows)) throw new Error('Account deletion queue response was invalid.');
      if (current.current === requestStamp) {
        setRows(data.rows as DeletionRequest[]);
        setLoadedStamp(requestStamp);
      }
    } catch (err) {
      if (current.current === requestStamp) setError(err instanceof Error ? err.message : 'Could not load deletion requests.');
    } finally {
      if (current.current === requestStamp) setLoading(false);
    }
  }, [allowed, stamp]);

  useEffect(() => {
    setRows([]);
    setLoadedStamp('');
    void refresh();
  }, [refresh]);

  const openCount = rows.filter(row => row.status === 'requested').length;
  const reviewCount = rows.filter(row => row.status === 'under_review').length;
  const closedCount = rows.filter(row => row.status === 'rejected').length;
  const filteredRows = useMemo(() => {
    const term = search.trim().toLowerCase();
    return rows.filter(row => {
      const text = [row.full_name, row.email, row.phone, row.role, row.reason, row.review_note].join(' ').toLowerCase();
      const matchesSearch = !term || text.includes(term);
      const matchesStatus = statusFilter === 'all'
        || (statusFilter === 'open' ? row.status === 'requested' || row.status === 'under_review' : row.status === statusFilter);
      return matchesSearch && matchesStatus;
    });
  }, [rows, search, statusFilter]);

  async function review(row: DeletionRequest, action: 'under_review' | 'reject') {
    const note = (notes[row.id] || '').trim();
    if (!allowed || !supabase || busyId || note.length < 3) {
      setError('Enter a review note of at least 3 characters.');
      return;
    }
    setBusyId(row.id);
    setError('');
    setNotice('');
    try {
      const { data, error: rpcError } = await supabase.rpc('matmove_admin_account_deletion_requests', {
        p_action: action,
        p_user_id: row.user_id,
        p_note: note
      });
      if (rpcError) throw rpcError;
      if (data?.success !== true || data.userId !== row.user_id || data.requestId !== row.id) {
        throw new Error('The deletion request review was not confirmed. Refresh before trying again.');
      }
      setRows(current => current.map(item => item.id === row.id
        ? { ...item, status: data.status as DeletionStatus, reviewed_at: new Date().toISOString(), review_note: note }
        : item));
      setNotes(current => ({ ...current, [row.id]: '' }));
      setNotice(action === 'under_review'
        ? 'Request moved to Under review. The account has not been deleted.'
        : 'Request rejected. The deletion-request flag has been cleared; no account data was deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the deletion request.');
    } finally {
      setBusyId('');
    }
  }

  if (!allowed) return <AdminLayout title="Account Deletion Requests"><p role="alert" className="p-6">Access denied.</p></AdminLayout>;

  return (
    <AdminLayout title="Account Deletion Requests" subtitle="Review customer account-closure requests separately from Customer Governance.">
      <div className="mt-5 space-y-5">
        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="mt-0.5 shrink-0 text-amber-800" size={22}/>
            <div>
              <h2 className="font-black text-amber-950">Review queue — not a permanent-delete control</h2>
              <p className="mt-1 text-sm leading-6 text-amber-950">Starting a review or rejecting a request does not erase the login, customer profile, wallet, trip records, payment history or identity documents. Do not promise account erasure from this screen. A final closure must follow financial reconciliation and the required record-retention period.</p>
            </div>
          </div>
        </section>

        {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">{notice}</p>}

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">New requests</p><p className="mt-1 text-2xl font-black tabular-nums">{openCount}</p></div>
          <div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">Under review</p><p className="mt-1 text-2xl font-black tabular-nums">{reviewCount}</p></div>
          <div className="rounded-xl border bg-white p-4"><p className="text-xs text-slate-500">Rejected requests</p><p className="mt-1 text-2xl font-black tabular-nums">{closedCount}</p></div>
        </div>

        <div className="flex flex-wrap gap-3 rounded-xl border bg-white p-3">
          <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search name, email, phone or reason" className="min-w-[220px] flex-1 rounded-lg border px-3 py-2 text-sm"/>
          <select value={statusFilter} onChange={event => setStatusFilter(event.target.value as typeof statusFilter)} className="rounded-lg border bg-white px-3 py-2 text-sm">
            <option value="open">Open requests</option>
            <option value="requested">New only</option>
            <option value="under_review">Under review</option>
            <option value="rejected">Rejected</option>
            <option value="all">All statuses</option>
          </select>
          <button type="button" onClick={() => void refresh()} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-bold disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/>Refresh</button>
        </div>

        {loading || loadedStamp !== stamp ? <div className="rounded-xl border bg-white p-8 text-center text-sm text-slate-500">Loading deletion requests…</div>
        : filteredRows.length === 0 ? <div className="rounded-xl border bg-white p-10 text-center"><ClipboardList className="mx-auto text-slate-400" size={28}/><p className="mt-3 font-bold text-slate-800">No matching requests</p><p className="mt-1 text-sm text-slate-500">New customer requests will appear here.</p></div>
        : <div className="space-y-3">{filteredRows.map(row => (
          <article key={row.id} className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="font-black text-slate-900">{row.full_name || row.email || row.user_id}</h3>
                <p className="mt-1 text-xs text-slate-600">{row.email || 'No email'} · {row.phone || 'No phone'} · {row.role || 'Customer'}</p>
                <p className="mt-1 text-xs text-slate-500">Requested {dateLabel(row.requested_at)}</p>
              </div>
              <span className={'rounded-full px-3 py-1 text-xs font-bold capitalize ' + (row.status === 'rejected' ? 'bg-slate-100 text-slate-700' : row.status === 'under_review' ? 'bg-amber-100 text-amber-900' : 'bg-blue-100 text-blue-800')}>{label(row.status)}</span>
            </div>
            <div className="mt-4 rounded-xl bg-slate-50 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Customer's reason</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">{row.reason || 'No reason supplied.'}</p>
            </div>
            {row.review_note && <p className="mt-3 text-sm text-slate-600"><b>Last review note:</b> {row.review_note} · {dateLabel(row.reviewed_at)}</p>}
            {row.status === 'requested' && <div className="mt-4 space-y-3 border-t pt-4">
              <label className="block text-sm font-bold text-slate-800">Review note <span className="font-normal text-slate-500">(required)</span>
                <textarea rows={2} maxLength={500} value={notes[row.id] || ''} onChange={event => setNotes(current => ({ ...current, [row.id]: event.target.value }))} placeholder="Record the checks completed or why the request is rejected." className="mt-1 w-full rounded-lg border p-3 text-sm"/>
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={!!busyId || (notes[row.id] || '').trim().length < 3} onClick={() => void review(row, 'under_review')} className="min-h-10 rounded-lg bg-indigo-700 px-4 py-2 text-xs font-bold text-white disabled:opacity-50"><ShieldCheck size={14} className="mr-1 inline"/>Start review</button>
                <button type="button" disabled={!!busyId || (notes[row.id] || '').trim().length < 3} onClick={() => void review(row, 'reject')} className="min-h-10 rounded-lg border border-red-200 px-4 py-2 text-xs font-bold text-red-700 disabled:opacity-50">Reject request</button>
                {busyId === row.id && <span className="self-center text-xs text-slate-500">Saving review…</span>}
              </div>
            </div>}
          </article>
        ))}</div>}
      </div>
    </AdminLayout>
  );
}
