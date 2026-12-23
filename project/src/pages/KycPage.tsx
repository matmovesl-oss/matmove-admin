


import {adminFetch} from '@/lib/adminFetch';
import {exportCsv} from '@/lib/csvExport';
import { useEffect, useState, useRef, useCallback } from 'react';
import {useAdminAccess,canAccess} from '@/lib/adminAccess';
import { supabase } from '../lib/supabase';
import AdminLayout from '@/components/AdminLayout';
import { ExternalLink, Loader2 } from 'lucide-react';

type KycDecision =
  | 'approved'
  | 'rejected'
  | 'resubmission_required';

type KycStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'resubmission_required';

type TargetRole = 'rider' | 'driver' | 'merchant';

type Profile = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  full_name: string | null;
  phone: string | null;
  phone_number: string | null;
  email: string | null;
  date_of_birth: string | null;
  nationality: string | null;
  country: string | null;
  residential_address: string | null;
  city: string | null;
  address: string | null;
  kyc_status: string | null;
  kyc_review_version: number;
  kyc_rejection_reason: string | null;
  role: string | null;
  vehicle_type: string | null;
  plate_number: string | null;
  driver_license_no: string | null;
  business_name: string | null;
  business_type: string | null;
  tax_id: string | null;
  id_card_url: string | null;
  id_card_back_url: string | null;
  selfie_url: string | null;
  license_doc_url: string | null;
  business_doc_url: string | null;
  created_at: string | null;
  updated_at: string | null;
};

type KycSubmission = {
  id: string;
  submission_id: string | null;
  profile_id: string | null;
  target_role: TargetRole | null;
  status: KycStatus | null;
  rejection_reason: string | null;
  submitted_at: string | null;
  created_at: string | null;
  review_version: number;
  details: Record<string, unknown> | null;
  national_id_verified?: boolean;
  masked_national_id?: string | null;
  profile: Profile | null;
};

const statusLabel = (status: KycStatus | null) => {
  switch (status) {
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    case 'resubmission_required':
      return 'Resubmission Required';
    default:
      return 'Pending';
  }
};

const roleLabel = (role: TargetRole | null) => {
  switch (role) {
    case 'driver':
      return 'Driver';
    case 'merchant':
      return 'Merchant';
    case 'rider':
      return 'Rider';
    default:
      return 'Customer';
  }
};

const statusClass = (status: KycStatus | null) => {
  switch (status) {
    case 'approved':
      return 'bg-green-100 text-green-700 border-green-200';
    case 'rejected':
      return 'bg-red-100 text-red-700 border-red-200';
    case 'resubmission_required':
      return 'bg-yellow-100 text-yellow-700 border-yellow-200';
    default:
      return 'bg-blue-100 text-blue-700 border-blue-200';
  }
};

const formatDate = (value: string | null) => {
  if (!value) return '—';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return '—';

  return date.toLocaleString();
};

const getCustomerName = (profile: Profile | null) => {
  if (!profile) return 'Customer record unavailable';

  const fullName =
    profile.full_name?.trim() ||
    `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim();

  return fullName || profile.email || profile.phone || profile.phone_number || profile.id;
};

export function KycPage() {
  const access=useAdminAccess(), allowed=canAccess(access,'kyc');
  const stamp=JSON.stringify([access?.id,allowed,access?.is_active,access?.permissions]);
  const current=useRef(stamp);current.current=stamp;
  const mounted=useRef(false),generation=useRef(0),writeLock=useRef(false);
  const [loadedStamp,setLoadedStamp]=useState(''),[loadError,setLoadError]=useState('');
  const [exporting,setExporting]=useState(false),[exportError,setExportError]=useState(''),[exportNotice,setExportNotice]=useState('');
  const exportBusy=useRef(false);
  const [submissions, setSubmissions] = useState<KycSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | KycStatus>('pending');
  const [totalCount,setTotalCount] = useState(0);
  const [statusCounts,setStatusCounts] = useState<Record<string,number>>({});
  const [hasMore,setHasMore] = useState(false);
  const [loadingMore,setLoadingMore] = useState(false);
  const [debouncedSearch,setDebouncedSearch] = useState(search);
  const [roleFilter, setRoleFilter] = useState<'all' | TargetRole>('all');
  const [selected, setSelected] = useState<KycSubmission | null>(null);
  const [decision, setDecision] = useState<KycDecision>('approved');
  const [reason, setReason] = useState('');
  const [nationalId, setNationalId] = useState('');

  useEffect(()=>{
    const timer=window.setTimeout(()=>setDebouncedSearch(search),300);
    return()=>window.clearTimeout(timer);
  },[search]);

  const loadSubmissions = useCallback(async (silent = false, offset = 0, append = false) => {
    if(!allowed)return;
    const token=++generation.current;
    const valid=()=>mounted.current&&current.current===stamp&&token===generation.current;
    if (!silent) setLoading(true);
    else if (append) setLoadingMore(true);
    setLoadError('');setLoadedStamp(stamp);

    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const {data,error:queryError}=await supabase.rpc('matmove_admin_kyc_queue_page',{
        p_status:statusFilter,
        p_role:roleFilter,
        p_search:debouncedSearch.trim(),
        p_limit:25,
        p_offset:offset
      });
      if(queryError)throw queryError;
      if(!Array.isArray(data?.rows))throw new Error('KYC queue response is invalid.');
      const normalized=data.rows as KycSubmission[];
      if(valid()){
        setSubmissions(previous=>append?[...previous,...normalized]:normalized);
        setTotalCount(Number(data.total_count)||0);
        setStatusCounts(data.status_counts&&typeof data.status_counts==='object'?data.status_counts:{});
        setHasMore(data.has_more===true);
      }
    }catch(err){
      const message=err instanceof Error?err.message:(
        typeof err==='object'&&err!==null&&'message' in err&&typeof err.message==='string'
          ? err.message
          : 'Unable to load KYC submissions.'
      );
      if(valid())setLoadError(message);
    }finally{
      if(valid()){setLoading(false);setLoadingMore(false);}
    }
  },[stamp,allowed,statusFilter,roleFilter,debouncedSearch]);

  useEffect(()=>{
    mounted.current=true;
    setSubmissions([]);
    setSelected(null);
    setError(null);
    setActionLoading(false);
    setTotalCount(0);
    setStatusCounts({});
    setHasMore(false);
    setLoadingMore(false);
    void loadSubmissions();
    return()=>{mounted.current=false;generation.current++;};
  },[loadSubmissions]);

  const filteredSubmissions=submissions;
  const visibleSubmissions=submissions;

  async function downloadFilteredKyc() {
    if(exportBusy.current||!allowed||!access?.id||loading||!!loadError||current.current!==stamp)return;
    exportBusy.current=true;setExporting(true);setExportError('');setExportNotice('');
    const exportStamp=stamp;
    try {
      if(!supabase)throw new Error('Supabase is not configured.');
      const collected:KycSubmission[]=[];
      const seen=new Set<string>();
      let total:number|null=null;
      let offset=0;
      const pageSize=100;
      while(total===null||offset<total) {
        if(current.current!==exportStamp||!mounted.current)throw new Error('Your administrator assignment changed. Refresh KYC before exporting.');
        const {data,error:queryError}=await supabase.rpc('matmove_admin_kyc_queue_page',{
          p_status:statusFilter,
          p_role:roleFilter,
          p_search:debouncedSearch.trim(),
          p_limit:pageSize,
          p_offset:offset
        });
        if(queryError)throw queryError;
        if(!data||!Array.isArray(data.rows)||!Number.isInteger(data.total_count)||data.total_count<0||typeof data.has_more!=='boolean') {
          throw new Error('The KYC export page could not be verified. No CSV was created.');
        }
        const expectedTotal: number = total === null ? Number(data.total_count) : (total as number);
        if(total===null) {
          total=expectedTotal;
          if(expectedTotal>100000)throw new Error('This KYC export exceeds the verified 100,000-record limit. No partial CSV was created.');
        } else if(data.total_count!==expectedTotal) {
          throw new Error('The KYC queue changed while exporting. Refresh and retry; no partial CSV was created.');
        }
        const rows=data.rows as KycSubmission[];
        if(rows.length>pageSize||(rows.length===0&&offset<expectedTotal)) {
          throw new Error('The KYC export returned an incomplete page. No partial CSV was created.');
        }
        for(const row of rows) {
          const id=typeof row?.profile_id==='string'?row.profile_id:'';
          if(!id||seen.has(id))throw new Error('The KYC export contained a duplicate or invalid profile. No partial CSV was created.');
          seen.add(id);collected.push(row);
        }
        const nextOffset=offset+rows.length;
        const expectedHasMore=nextOffset<expectedTotal;
        if(data.has_more!==expectedHasMore)throw new Error('The KYC export page count did not match the authorised result. No partial CSV was created.');
        offset=nextOffset;
        if(!expectedHasMore)break;
      }
      if(current.current!==exportStamp||!mounted.current)throw new Error('Your administrator assignment changed. Refresh KYC before exporting.');
      if(!total||collected.length!==total)throw new Error('The KYC export was incomplete. No partial CSV was created.');

      const count=await exportCsv({
        userId:access.id,
        section:'kyc',
        filename:'matmove_kyc_submissions',
        scope:'filtered',
        rows:collected,
        columns:[
          {label:'Submission ID',value:(row:KycSubmission)=>row.submission_id},
          {label:'Profile ID',value:(row:KycSubmission)=>row.profile_id},
          {label:'Full name',value:(row:KycSubmission)=>row.profile?.full_name||[row.profile?.first_name,row.profile?.last_name].filter(Boolean).join(' ')},
          {label:'Email',value:(row:KycSubmission)=>row.profile?.email},
          {label:'Phone',value:(row:KycSubmission)=>row.profile?.phone||row.profile?.phone_number},
          {label:'Account type',value:(row:KycSubmission)=>row.target_role},
          {label:'Business format',value:(row:KycSubmission)=>row.target_role==='merchant'?String(row.details?.businessType||''):''},
          {label:'Business category',value:(row:KycSubmission)=>row.target_role==='merchant'?String(row.details?.businessCategory||''):''},
          {label:'Business subcategory',value:(row:KycSubmission)=>row.target_role==='merchant'?String(row.details?.businessSubcategory==='Other'?row.details?.businessSubcategoryOther||'Other':row.details?.businessSubcategory||''):''},
          {label:'KYC status',value:(row:KycSubmission)=>row.status},
          {label:'Submitted at',value:(row:KycSubmission)=>row.submitted_at},
          {label:'Account created at',value:(row:KycSubmission)=>row.created_at}
        ]
      });
      setExportNotice('Downloaded '+count.toLocaleString()+' KYC records matching the selected status, role and search filters. Private identity documents and sensitive identity fields were excluded.');
    } catch(err) {
      const message=err instanceof Error?err.message:(
        typeof err==='object'&&err!==null&&'message' in err&&typeof err.message==='string'
          ?err.message:'KYC export failed.'
      );
      setExportError(message);
    } finally {
      exportBusy.current=false;setExporting(false);
    }
  }


  const openReview = (
    submission: KycSubmission,
    selectedDecision: KycDecision = 'approved'
  ) => {
    setSelected(submission);
    setDecision(selectedDecision);

    setReason(
      selectedDecision === 'approved'
        ? ''
        : submission.rejection_reason || ''
    );
    setNationalId('');
  };

  const closeReview = () => {
    if (actionLoading) return;

    setSelected(null);
    setReason('');
    setNationalId('');
    setDecision('approved');
  };

  // Decision, exact reason, review version and audit receipt are committed atomically.
  const submitDecision = async () => {
    if (!selected || actionLoading || writeLock.current || !allowed || current.current!==loadedStamp || !selected.profile) return;
    if (!selected.submission_id) { setError('This customer has not submitted verification.'); return; }

    if (
      (decision === 'rejected' || decision === 'resubmission_required') &&
      !reason.trim()
    ) {
      setError('A reason is required.');
      return;
    }

    writeLock.current=true;const actionStamp=stamp;
    const valid=()=>mounted.current&&current.current===actionStamp;
    setActionLoading(true);
    setError(null);

    try {
      if (!supabase) {
        throw new Error('Supabase is not configured.');
      }

      const {data:session,error:sessionError}=await supabase.auth.getSession();
      if(sessionError)throw sessionError;
      if(!valid()||session.session?.user.id!==access?.id)throw new Error('Session changed. Sign in again before reviewing.');
      if (decision === 'approved') {
        if (nationalId.trim().length < 5) throw new Error('Enter the National ID exactly as shown on the submitted card before approving.');
        const {data: identityReceipt, error: identityError} = await supabase.rpc('matmove_admin_record_verified_identity', {
          p_profile: selected.profile_id,
          p_submission: selected.submission_id,
          p_national_id: nationalId.trim()
        });
        if (identityError) throw identityError;
        if (identityReceipt?.success !== true || identityReceipt?.verified !== true) {
          throw new Error('The National ID verification record was not confirmed.');
        }
      }
      const {data, error: updateError} = await supabase.rpc('matmove_review_customer_kyc', {
        p_profile: selected.profile_id,
        p_submission: selected.submission_id,
        p_expected_version: selected.review_version ?? 0,
        p_decision: decision,
        p_reason: decision === 'approved' ? '' : reason.trim()
      });
      if (updateError) throw updateError;
      if (data?.success !== true) throw new Error('KYC review was not confirmed. Refresh before retrying.');
      if(!valid())return;
      setSelected(null); setReason(''); setNationalId(''); setDecision('approved');
      await loadSubmissions(true);
    } catch (err: any) {
      if(valid())setError(err?.message || 'Unable to complete the KYC review.');
    } finally {
      writeLock.current=false;if(valid())setActionLoading(false);
    }
  };

  const profile = selected?.profile ?? null;
  const applicationDetails = selected?.details ?? {};

  if(!allowed)return <AdminLayout title="KYC Review"><p role="alert" className="p-6">Access denied.</p></AdminLayout>;

  return (
    <AdminLayout
      title="KYC Review"
      subtitle="Review customer identity documents and make secure KYC decisions."
    >
      <div className="space-y-6 mt-6">
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 flex items-center justify-between">
            <span>{error}</span>

            <button
              onClick={() => setError(null)}
              className="font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <input
              type="text"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search name, phone..."
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            />

            <select
              value={statusFilter}
              onChange={event =>
                setStatusFilter(event.target.value as KycStatus | 'all')
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="pending">Pending</option>
              <option value="all">All statuses</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="resubmission_required">Resubmission</option>
            </select>

            <select
              value={roleFilter}
              onChange={event =>
                setRoleFilter(event.target.value as TargetRole | 'all')
              }
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm outline-none focus:border-indigo-500"
            >
              <option value="all">All account types</option>
              <option value="rider">Rider</option>
              <option value="driver">Driver</option>
              <option value="merchant">Merchant</option>
            </select>

            <button
              onClick={() => void loadSubmissions(false)}
              disabled={loading}
              className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
            >
              {loading ? 'Refreshing...' : 'Refresh'}
            </button>
          </div>
        </div>

        <section aria-label="KYC CSV export" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="min-w-0">
            <p className="text-sm font-bold text-slate-900">Export filtered KYC records</p>
            <p className="mt-1 text-xs text-slate-500">Exports every authorised match across verified pages, using the current status, account type and search filters. Private ID-document links, dates of birth, licence numbers and tax IDs are excluded.</p>
          </div>
          <button type="button" onClick={()=>void downloadFilteredKyc()} disabled={exporting||loading||!!loadError||totalCount===0||!allowed} className="min-h-11 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
            {exporting?'Exporting all matches…':'Export filtered CSV'}
          </button>
          {exportError&&<p role="alert" className="w-full text-sm text-red-800">{exportError}</p>}
          {exportNotice&&<p role="status" className="w-full text-sm text-emerald-800">{exportNotice}</p>}
        </section>

        <div className="grid gap-3 sm:grid-cols-4">
          {([
            ['New submissions',statusCounts.pending||0],
            ['Approved',statusCounts.approved||0],
            ['Rejected',statusCounts.rejected||0],
            ['Needs resubmission',statusCounts.resubmission_required||0]
          ] as const).map(([label,value])=><div key={label} className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-black tabular-nums text-slate-900">{value}</p></div>)}
        </div>
        <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 px-4 py-3 text-sm text-indigo-950">Review the latest submitted application. Open the ID front and back separately in their own private tabs, check the selfie, then record the decision. Private document links expire after five minutes.</div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase font-bold text-slate-500">
                <tr>
                  <th className="px-6 py-4">Customer</th>
                  <th className="px-6 py-4">Account</th>
                  <th className="px-6 py-4">Submitted</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-right">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 bg-white">
                {loading || loadedStamp!==stamp ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-12 text-center text-sm text-slate-500"
                    >
                      Loading KYC submissions...
                    </td>
                  </tr>
                ) : loadError ? (
                  <tr><td colSpan={5} className="p-6"><p role="alert">{loadError}</p><button type="button" onClick={()=>void loadSubmissions()} className="mt-3 min-h-11 font-bold underline">Retry KYC submissions</button></td></tr>
                ) : totalCount === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-6 py-12 text-center text-sm text-slate-500"
                    >
                      No KYC submissions found.
                    </td>
                  </tr>
                ) : (
                  visibleSubmissions.map(submission => {
                    const itemProfile = submission.profile;
                    const customerName = getCustomerName(itemProfile);
                    const phone =
                      itemProfile?.phone || itemProfile?.phone_number || '—';

                    return (
                      <tr key={submission.id} className="hover:bg-slate-50">
                        <td className="whitespace-nowrap px-6 py-4">
                          <div className="font-bold text-slate-900">
                            {customerName}
                          </div>
                          <div className="text-xs text-slate-500 mt-0.5">
                            {phone}
                          </div>
                        </td>

                        <td className="whitespace-nowrap px-6 py-4">
                          <span className="text-[10px] font-bold uppercase bg-slate-100 text-slate-700 px-2 py-1 rounded">
                            {roleLabel(submission.target_role)}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-6 py-4 text-slate-500">
                          {formatDate(submission.submitted_at)}
                        </td>

                        <td className="whitespace-nowrap px-6 py-4">
                          <span
                            className={`inline-flex border rounded-full px-2.5 py-1 text-[10px] uppercase font-bold ${statusClass(
                              submission.status
                            )}`}
                          >
                            {statusLabel(submission.status)}
                          </span>
                        </td>

                        <td className="whitespace-nowrap px-6 py-4 text-right">
                          <button
                            onClick={() => openReview(submission)}
                            disabled={!submission.submission_id || !submission.profile || actionLoading}
                            title={!submission.submission_id ? 'This user has not submitted verification yet.' : 'Review submitted verification'}
                            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800 transition"
                          >
                            Review
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-xl border bg-white px-4 py-3"><p className="text-xs text-slate-500">Showing {visibleSubmissions.length} of {totalCount} matching submissions.</p>{hasMore&&<button type="button" disabled={loading||loadingMore} onClick={()=>void loadSubmissions(true,submissions.length,true)} className="min-h-10 rounded-lg border px-4 py-2 text-xs font-bold text-slate-700 disabled:opacity-50">{loadingMore?'Loading…':'Load 25 more'}</button>}</div>

        {selected && loadedStamp===stamp && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
              <div className="flex items-start justify-between border-b border-gray-200 px-6 py-5 sticky top-0 bg-white z-10">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">
                    KYC Review — {selected.submission_id?.slice(0,8) || 'Submission'}
                  </h2>
                  <p className="mt-1 text-sm text-slate-500">
                    {getCustomerName(profile)} ·{' '}
                    {roleLabel(selected.target_role)}
                  </p>
                </div>

                <button
                  onClick={closeReview}
                  className="text-2xl leading-none text-gray-400 hover:text-gray-700"
                >
                  ×
                </button>
              </div>

              <div className="space-y-6 p-6">
                <section>
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-gray-700">
                    Customer Information
                  </h3>

                  <div className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 p-4 md:grid-cols-3 bg-slate-50">
                    <Info label="Full name" value={profile?.full_name?.trim() || `${profile?.first_name || ''} ${profile?.last_name || ''}`.trim() || 'Not supplied'} />
                    <Info
                      label="Phone"
                      value={profile?.phone || profile?.phone_number || '—'}
                    />
                    <Info label="Email" value={profile?.email || '—'} />
                    <Info
                      label="Date of birth"
                      value={profile?.date_of_birth || '—'}
                    />
                    <Info
                      label="Nationality"
                      value={profile?.nationality || '—'}
                    />
                    <Info label="Country" value={profile?.country || '—'} />
                    <Info label="City" value={profile?.city || '—'} />
                    <Info
                      label="Address"
                      value={
                        profile?.residential_address ||
                        profile?.address ||
                        '—'
                      }
                    />
                    <Info
                      label="Current KYC status"
                      value={profile?.kyc_status || '—'}
                    />
                    <Info label="Identity document type" value={String(applicationDetails.idType || 'National ID')} />
                    <Info label="ID issuing country" value={String(applicationDetails.idIssuingCountry || 'Sierra Leone')} />
                    <Info label="ID expiry date" value={String(applicationDetails.idExpiryDate || '—')} />
                  </div>
                </section>

                {selected.target_role === 'driver' && (
                  <section>
                    <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-gray-700">
                      Driver Information
                    </h3>
                    <div className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 p-4 md:grid-cols-3 bg-slate-50">
                      <Info
                        label="Vehicle type"
                        value={String(applicationDetails.vehicleType || profile?.vehicle_type || '—')}
                      />
                      <Info
                        label="Plate number"
                        value={String(applicationDetails.plateNumber || profile?.plate_number || '—')}
                      />
                      <Info
                        label="Driver license"
                        value={String(applicationDetails.driverLicenseNumber || profile?.driver_license_no || '—')}
                      />
                    </div>
                  </section>
                )}

                {selected.target_role === 'merchant' && (
                  <section>
                    <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-gray-700">
                      Business Information
                    </h3>
                    <div className="grid grid-cols-1 gap-4 rounded-xl border border-gray-200 p-4 md:grid-cols-3 bg-slate-50">
                      <Info
                        label="Business name"
                        value={String(applicationDetails.businessName || profile?.business_name || '—')}
                      />
                      <Info
                        label="Business format"
                        value={String(applicationDetails.businessType || profile?.business_type || '—')}
                      />
                      <Info
                        label="Business category"
                        value={String(applicationDetails.businessCategory || '—')}
                      />
                      <Info
                        label="Business subcategory"
                        value={String(applicationDetails.businessSubcategory === 'Other' ? applicationDetails.businessSubcategoryOther || 'Other' : applicationDetails.businessSubcategory || '—')}
                      />
                      <Info label="Business registration number" value={String(applicationDetails.businessRegNumber || profile?.tax_id || '—')} />
                      <Info label="Business address" value={String(applicationDetails.businessAddress || '—')} />
                      <Info label="Authorised representative" value={String(applicationDetails.authRepName || '—')} />
                    </div>
                  </section>
                )}

                {applicationDetails.requiresDocumentReupload === true && (
                  <div role="alert" className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950">
                    <strong className="block">Legacy KYC — documents must be re-uploaded</strong>
                    <span>{String(applicationDetails.legacyReviewNotice || 'The older document references could not be verified in private storage. Request new National ID front and back, a selfie, and the required role documents before approval.')}</span>
                  </div>
                )}

                <section>
                  <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-gray-700">
                    Submitted Documents
                  </h3>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                    <DocumentCard
                      title="ID Card — Front"
                      documentType="id_card_url"
                      userId={profile?.id}
                      submissionId={selected.submission_id}
                    />
                    <DocumentCard
                      title="ID Card — Back"
                      documentType="id_card_back_url"
                      userId={profile?.id}
                      submissionId={selected.submission_id}
                    />
                    <DocumentCard
                      title="Selfie"
                      documentType="selfie_url"
                      userId={profile?.id}
                      submissionId={selected.submission_id}
                    />

                    {selected.target_role === 'driver' && (
                      <DocumentCard
                        title="Driver License"
                        documentType="license_doc_url"
                        userId={profile?.id}
                        submissionId={selected.submission_id}
                      />
                    )}

                    {selected.target_role === 'merchant' && (
                      <DocumentCard
                        title="Business Document"
                        documentType="business_doc_url"
                        userId={profile?.id}
                        submissionId={selected.submission_id}
                      />
                    )}
                  </div>
                </section>

                <section className="rounded-xl border border-slate-200 bg-slate-50 p-5">
                  <h3 className="text-sm font-bold uppercase tracking-wide text-slate-700">
                    Admin Decision
                  </h3>

                  <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="matmove-verified-national-id" className="text-sm font-bold text-slate-800">National ID number verified against the uploaded card</label>
                      {selected.national_id_verified && selected.masked_national_id && <span className="text-xs font-semibold text-emerald-700">Previously recorded: {selected.masked_national_id}</span>}
                    </div>
                    <input id="matmove-verified-national-id" type="text" inputMode="text" autoComplete="off" spellCheck={false}
                      value={nationalId} onChange={event => setNationalId(event.target.value)}
                      placeholder="Enter National ID as printed on the card"
                      className="mt-2 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500" />
                    <p className="mt-2 text-xs text-slate-500">Required for approval. The value is encrypted in the restricted identity store and is not added to the customer profile or ordinary KYC response.</p>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-3">
                    <DecisionButton
                      active={decision === 'approved'}
                      onClick={() => setDecision('approved')}
                      title="Approve KYC"
                      description="Customer passes KYC review."
                    />
                    <DecisionButton
                      active={decision === 'rejected'}
                      onClick={() => setDecision('rejected')}
                      title="Reject"
                      description="Reject and explain the changes required."
                    />
                    <DecisionButton
                      active={decision === 'resubmission_required'}
                      onClick={() => setDecision('resubmission_required')}
                      title="Request Resubmission"
                      description="Customer must submit corrected info."
                    />
                  </div>

                  {decision !== 'approved' && (
                    <div className="mt-4">
                      <label className="mb-2 block text-sm font-bold text-slate-700">
                        Reason shown to this customer <span className="text-red-600">*</span>
                      </label>
                      <textarea
                        value={reason}
                        onChange={event => setReason(event.target.value)}
                        maxLength={2000}
                        rows={3}
                        className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm outline-none focus:border-indigo-500"
                      />
                    </div>
                  )}
                </section>
              </div>

              <div className="flex justify-end gap-3 border-t border-gray-200 px-6 py-4">
                <button
                  onClick={closeReview}
                  className="rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-bold hover:bg-slate-50"
                >
                  Cancel
                </button>

                <button
                  onClick={() => void submitDecision()}
                  disabled={
                    actionLoading ||
                    (decision !== 'approved' && !reason.trim()) ||
                    (decision === 'approved' && nationalId.trim().length < 5)
                  }
                  className="rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {actionLoading ? 'Processing...' : 'Submit Decision'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

function Info({
  label,
  value,
}: {
  label: string;
  value: string | null | undefined;
}) {
  return (
    <div>
      <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
        {label}
      </p>
      <p className="mt-1 break-words text-sm font-bold text-slate-900">
        {value || '—'}
      </p>
    </div>
  );
}

type DocumentField =
  | 'id_card_url'
  | 'id_card_back_url'
  | 'selfie_url'
  | 'license_doc_url'
  | 'business_doc_url';

export function DocumentCard({
  title,
  documentType,
  userId,
  submissionId,
}: {
  title: string;
  documentType: DocumentField;
  userId?: string | null;
  submissionId?: string | null;
}) {
  const [url,setUrl]=useState<string|null>(null);
  const [format,setFormat]=useState<'image'|'pdf'>('image');
  const [loading,setLoading]=useState(false);
  const [error,setError]=useState<string|null>(null);
  const [legacy,setLegacy]=useState(false);
  const [reload,setReload]=useState(0);
  const [viewerOpen,setViewerOpen]=useState(false);

  useEffect(()=>{
    if(!userId)return;
    const controller=new AbortController();
    let expiryTimer:ReturnType<typeof setTimeout>|undefined;
    setUrl(null);setError(null);setLegacy(false);setViewerOpen(false);setLoading(true);
    const openDocument=async()=>{
      try{
        if(!supabase)throw new Error('Supabase is not configured.');
        const {data,error:sessionError}=await supabase.auth.getSession();
        if(sessionError||!data.session)throw new Error('Please sign in to the admin portal.');
        const response=await adminFetch('/api/admin-kyc-document',{
          method:'POST',
          headers:{'Content-Type':'application/json',Authorization:`Bearer ${data.session.access_token}`},
          body:JSON.stringify({userId,documentType,...(submissionId?{submissionId}:{})}),
          signal:controller.signal
        });
        const result=await response.json();
        if(!response.ok)throw new Error(result.error||'Unable to open document.');
        if(!result.signedUrl)throw new Error('Document service did not return a viewing link.');
        if(controller.signal.aborted)return;
        setUrl(result.signedUrl);setFormat(result.format);setLegacy(Boolean(result.resolvedLegacyReference));
        expiryTimer=setTimeout(()=>{setUrl(null);setViewerOpen(false);setError('Viewing link expired. Click Reload to open a fresh private link.');},Math.max(30,Number(result.expiresIn)||300)*1000);
      }catch(err){if(!controller.signal.aborted)setError(err instanceof Error?err.message:'Unable to open document.');}
      finally{if(!controller.signal.aborted)setLoading(false);}
    };
    void openDocument();
    return()=>{controller.abort();if(expiryTimer)clearTimeout(expiryTimer);};
  },[userId,documentType,submissionId,reload]);

  useEffect(()=>{
    if(!viewerOpen)return;
    const closeOnEscape=(event:KeyboardEvent)=>{if(event.key==='Escape')setViewerOpen(false);};
    window.addEventListener('keydown',closeOnEscape);
    return()=>window.removeEventListener('keydown',closeOnEscape);
  },[viewerOpen]);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div><h4 className="font-bold text-slate-900">{title}</h4><p className="text-[10px] text-slate-500">{submissionId?'This submission':'Customer document'}</p></div>
        <button type="button" disabled={loading} onClick={()=>setReload(value=>value+1)} className="text-xs font-semibold text-indigo-700 disabled:opacity-50">Reload</button>
      </div>
      {loading&&<div className="flex items-center gap-2 text-sm text-slate-500"><Loader2 size={16} className="animate-spin"/>Opening private document…</div>}
      {error&&<p role="status" className="text-sm text-red-700">{error}</p>}
      {url&&<>
        {format==='pdf'?<iframe title={title} src={url} className="h-64 w-full rounded-lg border border-slate-200 bg-slate-50"/>:
          <button type="button" onClick={()=>setViewerOpen(true)} aria-label={`Preview ${title} full screen`} className="block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
            <img src={url} alt={title} className="h-64 w-full object-contain" onError={()=>{setUrl(null);setError('Preview failed. Reload the document or check its stored file.');}}/>
          </button>}
        <div className="flex flex-wrap gap-2">
          {format==='image'&&<button type="button" onClick={()=>setViewerOpen(true)} className="min-h-10 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-800">View image full screen</button>}
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white"><ExternalLink size={14}/>Open document in new tab</a>
        </div>
        {legacy&&<p className="text-xs text-amber-700">An older upload was resolved from this customer's folder. Its saved reference still needs reconciliation.</p>}
      </>}
      {viewerOpen&&url&&format==='image'&&<div className="fixed inset-0 z-[80] flex flex-col bg-slate-950/95 p-3 sm:p-5" role="dialog" aria-modal="true" aria-label={title}>
        <div className="flex items-center justify-between gap-3 border-b border-white/15 pb-3 text-white">
          <div><p className="font-bold">{title}</p><p className="text-xs text-slate-300">Private ID preview · link expires automatically</p></div>
          <div className="flex items-center gap-2"><a href={url} target="_blank" rel="noopener noreferrer" className="rounded-lg bg-white px-3 py-2 text-xs font-bold text-slate-900">Open in new tab</a><button type="button" autoFocus onClick={()=>setViewerOpen(false)} aria-label="Close document preview" className="grid h-10 w-10 place-items-center rounded-lg border border-white/30 text-xl text-white">×</button></div>
        </div>
        <div className="grid min-h-0 flex-1 place-items-center py-3"><img src={url} alt={title} className="max-h-full max-w-full object-contain"/></div>
      </div>}
    </div>
  );
}

function DecisionButton({
  active,
  onClick,
  title,
  description,
}: {
  active: boolean;
  onClick: () => void;
  title: string;
  description: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border p-4 text-left transition ${
        active
          ? 'border-indigo-600 bg-indigo-50 shadow-sm'
          : 'border-slate-200 bg-white hover:border-slate-300'
      }`}
    >
      <div className="flex items-center gap-2">
        <span
          className={`h-4 w-4 rounded-full border-2 flex items-center justify-center ${
            active ? 'border-indigo-600' : 'border-slate-300'
          }`}
        >
          {active && (
            <span className="h-2 w-2 rounded-full bg-indigo-600" />
          )}
        </span>

        <span className="text-sm font-bold text-slate-900">
          {title}
        </span>
      </div>

      <p className="mt-2 text-xs leading-5 text-slate-500">
        {description}
      </p>
    </button>
  );
}
