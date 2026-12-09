import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { useWallets, useWithdrawals } from '../lib/hooks';
import AdminLayout from '../components/AdminLayout'; 
import { AdminRowsSkeleton, SkeletonBlock } from '../components/Skeleton';
import { CheckCircle2, XCircle, Search, RefreshCw, FileText, Truck, Store, User, ShieldCheck, Download, X, Clock3, Users, AlertTriangle, Activity, MapPin, Phone, Mail, CalendarDays, BadgeCheck, Ban, Wallet, LockKeyhole, UnlockKeyhole, ArrowDownToLine, ArrowUpFromLine, CircleDollarSign, Loader2 } from 'lucide-react';

type CustomerRole = 'rider' | 'driver' | 'merchant';
type AccountRole = CustomerRole | 'admin' | 'corporate' | string;
type ProfileKycStatus = 'not_started' | 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'resubmission_required' | string;
type OperationalKycStatus = 'pending' | 'approved' | 'rejected';
type KycDecision = 'approved' | 'rejected' | 'resubmission_required';

interface UserProfile { id: string; email?: string; full_name?: string; phone_number?: string; phone?: string; role?: AccountRole; kyc_status?: ProfileKycStatus; created_at: string; updated_at?: string; address?: string; residential_address?: string; city?: string; vehicle_type?: string; plate_number?: string; driver_license_no?: string; business_name?: string; business_type?: string; tax_id?: string; [key: string]: unknown; }
interface KycSubmission { id: string; profile_id: string; target_role: CustomerRole | string; status?: ProfileKycStatus; rejection_reason?: string; submitted_at?: string; created_at?: string; review_version: number; }
interface KycDocument { id: string; submission_id: string; document_type: string; file_name?: string; storage_path: string; file_size_bytes?: number; created_at?: string; }
type Filter = 'pending' | 'approved' | 'rejected' | 'all';

const ADMIN_DASHBOARD_PROFILE_COLUMNS = 'id,email,full_name,phone_number,phone,role,kyc_status,created_at,business_name,plate_number,driver_license_no';

function normalizeRole(role?: string): AccountRole { if (!role) return 'rider'; if (role === 'vendor') return 'merchant'; if (role === 'client') return 'rider'; return role; }
function roleLabel(role?: string) { const normalized = normalizeRole(role); switch (normalized) { case 'rider': return 'Rider'; case 'driver': return 'Driver'; case 'merchant': return 'Merchant'; case 'admin': return 'Admin'; case 'corporate': return 'Corporate'; default: return normalized.charAt(0).toUpperCase() + normalized.slice(1); } }
function isCustomerRole(role?: string): role is CustomerRole { const normalized = normalizeRole(role); return normalized === 'rider' || normalized === 'driver' || normalized === 'merchant'; }
function operationalStatus(status?: string): OperationalKycStatus { if (status === 'approved') return 'approved'; if (status === 'rejected') return 'rejected'; return 'pending'; }
function statusLabel(status?: string) { switch (operationalStatus(status)) { case 'approved': return 'Approved'; case 'rejected': return 'Declined'; default: return 'Pending'; } }
function statusClasses(status?: string) { switch (operationalStatus(status)) { case 'approved': return 'bg-emerald-100 text-emerald-700 border-emerald-200'; case 'rejected': return 'bg-red-100 text-red-700 border-red-200'; default: return 'bg-amber-100 text-amber-700 border-amber-200'; } }
function formatDate(value?: string) { if (!value) return '—'; const date = new Date(value); if (Number.isNaN(date.getTime())) return '—'; return date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }); }
function formatDateTime(value?: string) { if (!value) return '—'; const date = new Date(value); if (Number.isNaN(date.getTime())) return '—'; return date.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
function getLatestSubmission(submissions: KycSubmission[], userId: string) { return submissions.filter((submission) => submission.profile_id === userId).sort((a, b) => { const aDate = new Date(a.submitted_at || a.created_at || 0).getTime(); const bDate = new Date(b.submitted_at || b.created_at || 0).getTime(); return bDate - aDate; })[0] || null; }
function getEffectiveKycStatus(profile?: UserProfile | null, submission?: KycSubmission | null) { return operationalStatus(submission?.status || profile?.kyc_status); }
function humanizeDocumentType(value: string) { const normalized = value.replace(/_/g, ' '); return normalized.replace(/\b\w/g, (letter) => letter.toUpperCase()); }
function formatSleAmount(value: number) { return `SLE ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0))}`; }
function formatUsdAmount(value: number) { return `USD ${new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value || 0))}`; }

const downloadSecureFile = async (url: string, filename: string): Promise<string | null> => {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Document download failed (HTTP ${response.status}). Please retry.`);
    }
    const blob = await response.blob();
    const blobUrl = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = filename || 'admin_kyc_document';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(blobUrl);
    return null;
  } catch (error) {
    return error instanceof Error && error.message
      ? error.message
      : 'Failed to download document. Check your connection and try again.';
  }
};

export default function AdminDashboard() {
  const { wallets, loading: walletsLoading, error: walletsError, refetch: refetchWallets } = useWallets();
  const { items: withdrawals, loading: withdrawalsLoading, error: withdrawalsError, refetch: refetchWithdrawals } = useWithdrawals();

  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [submissions, setSubmissions] = useState<KycSubmission[]>([]);
  const [documents, setDocuments] = useState<KycDocument[]>([]);
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  
  // Transaction stats state (Revenue vs Refunds)
  const [transactionStats, setTransactionStats] = useState({ revenueSle: 0, refundsSle: 0 });
  const [transactionLoading, setTransactionLoading] = useState(false);

  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [filter, setFilter] = useState<Filter>('pending');
  const [searchTerm, setSearchTerm] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [showRejectDialog, setShowRejectDialog] = useState(false);
  const [documentUrls, setDocumentUrls] = useState<Record<string, string>>({});
  const [financialRefreshing, setFinancialRefreshing] = useState(false);

  const fetchTransactionStats = useCallback(async () => {
    setTransactionLoading(true);
    try {
      const { data, error } = await supabase.from('transactions').select('amount, type, status, currency');
      if (error) throw error;
      
      let rev = 0; let ref = 0;
      data?.forEach((tx) => {
        const amt = Number(tx.amount || 0);
        // Ensure accurate filtering based on your schema identifiers for refunds vs completed revenue
        if (tx.status === 'refunded' || tx.type === 'refund') {
          ref += amt;
        } else if (tx.status === 'completed' || tx.status === 'success') {
          rev += amt;
        }
      });
      setTransactionStats({ revenueSle: rev, refundsSle: ref });
    } catch (err) {
      console.error('Failed to load transaction stats:', err);
    } finally {
      setTransactionLoading(false);
    }
  }, []);

  const hasProfileSnapshot = useRef(false);
  const fetchProfiles = useCallback(async () => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      setErrorMessage('Offline. Showing the last verified customer and KYC records.');
      setLoading(false);
      return;
    }
    if (!hasProfileSnapshot.current) setLoading(true);
    setErrorMessage('');
    try {
      const [profileResponse, submissionResponse, documentResponse] = await Promise.all([
        supabase.from('profiles').select(ADMIN_DASHBOARD_PROFILE_COLUMNS).order('created_at', { ascending: false }),
        supabase.from('kyc_submissions').select('id, profile_id, target_role, status, rejection_reason, submitted_at, created_at, review_version').order('created_at', { ascending: false }),
        supabase.from('kyc_documents').select(`id, submission_id, document_type, file_name, storage_path, file_size_bytes, created_at`).order('created_at', { ascending: false }),
      ]);
      if (profileResponse.error) throw new Error(`Unable to load customer profiles: ${profileResponse.error.message}`);
      if (submissionResponse.error) throw new Error(`Unable to load KYC submissions: ${submissionResponse.error.message}`);
      if (documentResponse.error) throw new Error(`Unable to load KYC documents: ${documentResponse.error.message}`);

      const normalizedProfiles = ((profileResponse.data || []) as UserProfile[]).map((profile) => ({ ...profile, role: normalizeRole(profile.role) })).filter((profile) => isCustomerRole(profile.role));
      const normalizedSubmissions = (submissionResponse.data || []) as KycSubmission[];
      const normalizedDocuments = (documentResponse.data || []) as KycDocument[];

      setProfiles(normalizedProfiles);
      setSubmissions(normalizedSubmissions);
      setDocuments(normalizedDocuments);
      hasProfileSnapshot.current = true;

      setSelectedUser((current) => {
        if (current) {
          const refreshed = normalizedProfiles.find((profile) => profile.id === current.id);
          if (refreshed) return refreshed;
        }
        return normalizedProfiles[0] || null;
      });
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : 'Unable to refresh MatMove verification records.');
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { 
    fetchProfiles(); 
    fetchTransactionStats();
  }, [fetchProfiles, fetchTransactionStats]);

  useEffect(() => {
    const onOnline = () => { void fetchProfiles(); };
    window.addEventListener?.('online', onOnline);
    const channel = supabase.channel('admin-kyc-live-data')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'profiles' }, () => { void fetchProfiles(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyc_submissions' }, () => { void fetchProfiles(); })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'kyc_documents' }, () => { void fetchProfiles(); })
      .subscribe();
    return () => { window.removeEventListener?.('online', onOnline); void supabase.removeChannel(channel); };
  }, [fetchProfiles]);

  const handleFinancialRefresh = async () => {
    setFinancialRefreshing(true);
    try { await Promise.all([refetchWallets(), refetchWithdrawals(), fetchTransactionStats()]); } 
    finally { setFinancialRefreshing(false); }
  };

  const financialSummary = useMemo(() => {
    const result = { sleBalance: 0, sleReserved: 0, sleAvailable: 0, usdBalance: 0, usdReserved: 0, usdAvailable: 0, activeWallets: 0, frozenWallets: 0, pendingWithdrawals: 0, pendingWithdrawalSle: 0, pendingWithdrawalUsd: 0, processingWithdrawals: 0, processingWithdrawalSle: 0, processingWithdrawalUsd: 0, completedWithdrawals: 0, failedWithdrawals: 0 };
    wallets.forEach((wallet) => {
      const balance = Number(wallet.balance || 0);
      const reserved = Number(wallet.reserved_balance || 0);
      const available = Math.max(0, Number(wallet.available_balance ?? balance - reserved));
      if (wallet.currency === 'SLE') { result.sleBalance += balance; result.sleReserved += reserved; result.sleAvailable += available; }
      if (wallet.currency === 'USD') { result.usdBalance += balance; result.usdReserved += reserved; result.usdAvailable += available; }
      if (wallet.is_active) { result.activeWallets += 1; } else { result.frozenWallets += 1; }
    });
    withdrawals.forEach((withdrawal) => {
      const status = String(withdrawal.status);
      const amount = Number(withdrawal.amount || 0);
      const currency = (withdrawal as { currency?: string }).currency || 'SLE';
      if (status === 'pending') { result.pendingWithdrawals += 1; if (currency === 'USD') { result.pendingWithdrawalUsd += amount; } else { result.pendingWithdrawalSle += amount; } }
      if (status === 'processing') { result.processingWithdrawals += 1; if (currency === 'USD') { result.processingWithdrawalUsd += amount; } else { result.processingWithdrawalSle += amount; } }
      if (status === 'completed') { result.completedWithdrawals += 1; }
      if (status === 'failed') { result.failedWithdrawals += 1; }
    });
    return result;
  }, [wallets, withdrawals]);

  const getSubmissionForUser = useCallback((userId: string) => getLatestSubmission(submissions, userId), [submissions]);
  const getDocumentsForUser = useCallback((userId: string) => {
    const submission = getLatestSubmission(submissions, userId);
    if (!submission) return [];
    return documents.filter((document) => document.submission_id === submission.id);
  }, [documents, submissions]);

  const createDocumentUrls = useCallback(async (customerDocuments: KycDocument[]) => {
    if (customerDocuments.length === 0) { setDocumentUrls({}); return; }
    const entries = await Promise.all(customerDocuments.map(async (document) => {
      const { data, error } = await supabase.storage.from('kyc-documents').createSignedUrl(document.storage_path, 3600);
      if (error) { console.warn(`Unable to create document preview URL for ${document.storage_path}:`, error.message); return null; }
      return [document.id, data.signedUrl] as const;
    }));
    const nextUrls: Record<string, string> = {};
    entries.forEach((entry) => { if (entry) { nextUrls[entry[0]] = entry[1]; } });
    setDocumentUrls(nextUrls);
  }, []);

  useEffect(() => {
    if (!selectedUser) { setDocumentUrls({}); return; }
    void createDocumentUrls(getDocumentsForUser(selectedUser.id));
  }, [selectedUser, getDocumentsForUser, createDocumentUrls]);

  const performKycReview = async (userId: string, decision: KycDecision, reason?: string) => {
    const submission = getSubmissionForUser(userId);
    if (!submission) { setErrorMessage('No KYC submission exists for this customer. The review cannot be completed.'); return; }
    if (decision !== 'approved' && (!reason?.trim() || reason.trim().length < 3 || reason.trim().length > 2000)) { setErrorMessage('Enter a review reason between 3 and 2000 characters.'); return; }
    setActionLoading(true); setErrorMessage('');
    try {
      const { error } = await supabase.rpc('matmove_review_customer_kyc', { p_profile: userId, p_submission: submission.id, p_expected_version: submission.review_version, p_decision: decision, p_reason: reason?.trim() || '' });
      if (error) throw new Error(error.message);
      const result = Array.isArray(data) ? (data[0] as KycReviewResult | undefined) : (data as KycReviewResult | null);
      await fetchProfiles();
      if (result) { setSelectedUser((current) => current?.id === userId ? profiles.find((profile) => profile.id === userId) || current : current); }
      setShowRejectDialog(false); setRejectionReason('');
    } catch (error) { setErrorMessage(error instanceof Error ? error.message : 'The verification action could not be completed.'); } 
    finally { setActionLoading(false); }
  };

  const handleApprove = async () => { if (!selectedUser) return; await performKycReview(selectedUser.id, 'approved'); };
  const handleReject = async () => { if (!selectedUser) return; if (!rejectionReason.trim()) { setErrorMessage('Please provide a reason before declining this application.'); return; } await performKycReview(selectedUser.id, 'rejected', rejectionReason); };

  const statistics = useMemo(() => {
    const counts = { total: profiles.length, pending: 0, approved: 0, rejected: 0, riders: 0, drivers: 0, merchants: 0 };
    profiles.forEach((profile) => {
      const status = getEffectiveKycStatus(profile, getLatestSubmission(submissions, profile.id));
      const role = normalizeRole(profile.role);
      if (status === 'pending') counts.pending += 1;
      if (status === 'approved') counts.approved += 1;
      if (status === 'rejected') counts.rejected += 1;
      if (role === 'rider') counts.riders += 1;
      if (role === 'driver') counts.drivers += 1;
      if (role === 'merchant') counts.merchants += 1;
    });
    return counts;
  }, [profiles, submissions]);

  const filteredProfiles = useMemo(() => {
    const search = searchTerm.trim().toLowerCase();
    return profiles.filter((profile) => {
      const submission = getLatestSubmission(submissions, profile.id);
      const status = getEffectiveKycStatus(profile, submission);
      if (filter !== 'all' && status !== filter) return false;
      if (!search) return true;
      const phone = profile.phone || profile.phone_number || '';
      return [profile.full_name, profile.email, phone, profile.business_name, profile.plate_number, profile.driver_license_no].filter(Boolean).some((value) => String(value).toLowerCase().includes(search));
    });
  }, [profiles, submissions, filter, searchTerm]);

  const selectedSubmission = selectedUser ? getSubmissionForUser(selectedUser.id) : null;
  const selectedDocuments = selectedUser ? getDocumentsForUser(selectedUser.id) : [];
  const selectedKycStatus = getEffectiveKycStatus(selectedUser, selectedSubmission);
  const selectedRole = selectedUser ? normalizeRole(selectedSubmission?.target_role || selectedUser.role) : null;
  const selectedPhone = selectedUser?.phone || selectedUser?.phone_number || '';
  const selectStatus = (nextFilter: Filter) => { setFilter(nextFilter); setSelectedUser(null); };
  const financialError = walletsError || withdrawalsError;

  return (
    <div className="flex-1 bg-slate-50 flex flex-col font-sans h-full overflow-hidden">
      <header className="bg-white border-b border-slate-200 px-8 py-5 flex justify-between items-start gap-6 sticky top-0 z-20">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <ShieldCheck size={21} />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-slate-900">MatMove Admin Control Center</h1>
              <p className="text-sm text-slate-500 mt-1">Live operational, wallet and customer verification controls.</p>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
            <input type="text" placeholder="Search users..." value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} className="pl-10 pr-4 py-2.5 bg-slate-100 border border-transparent rounded-xl text-sm focus:ring-2 focus:ring-indigo-600 focus:bg-white outline-none w-64 transition" />
          </div>
          <button onClick={() => { void Promise.all([fetchProfiles(), handleFinancialRefresh()]); }} disabled={loading || financialRefreshing} className="flex items-center gap-2 px-4 py-2.5 bg-slate-100 hover:bg-slate-200 disabled:opacity-60 text-slate-700 text-sm font-semibold rounded-xl transition">
            <RefreshCw size={16} className={loading || financialRefreshing ? 'animate-spin' : ''} /> Refresh
          </button>
        </div>
      </header>

      <div className="px-8 pt-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <div className="flex items-center gap-2">
              <Wallet size={18} className="text-indigo-600" />
              <h2 className="text-lg font-bold text-slate-900">Financial Control Center</h2>
              <span className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-emerald-600 bg-emerald-50 px-2 py-1 rounded-full">
                <Activity size={11} /> Live
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">Customer wallet positions, total platform revenue, and processed refunds.</p>
          </div>
          <button type="button" onClick={() => void handleFinancialRefresh()} disabled={financialRefreshing} className="inline-flex items-center gap-2 text-xs font-semibold text-indigo-600 hover:text-indigo-800 disabled:opacity-50">
            {financialRefreshing ? <Loader2 size={14} className="animate-spin" /> : <RefreshCw size={14} />} Refresh financials
          </button>
        </div>

        {financialError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-3">
            <AlertTriangle size={17} className="text-red-600 mt-0.5 shrink-0" />
            <div>
              <p className="text-xs font-bold text-red-800">Live financial data requires attention</p>
              <p className="text-xs text-red-700 mt-1">{financialError}</p>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mb-4">
          <FinancialCard label="Total Revenue (SLE)" value={formatSleAmount(transactionStats.revenueSle)} secondary="Total successful inbound payments" icon={<ArrowUpFromLine size={19} />} tone="indigo" loading={transactionLoading || financialRefreshing} />
          <FinancialCard label="Total Refunds (SLE)" value={formatSleAmount(transactionStats.refundsSle)} secondary="Total processed customer refunds" icon={<ArrowDownToLine size={19} />} tone="amber" loading={transactionLoading || financialRefreshing} />
          <FinancialCard label="SLE Wallet Balance" value={formatSleAmount(financialSummary.sleBalance)} secondary={`Available ${formatSleAmount(financialSummary.sleAvailable)}`} icon={<CircleDollarSign size={19} />} loading={walletsLoading} />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3 mt-4">
          <MiniFinancialCard label="Active Wallets" value={financialSummary.activeWallets} icon={<UnlockKeyhole size={15} />} loading={walletsLoading} />
          <MiniFinancialCard label="Frozen Wallets" value={financialSummary.frozenWallets} icon={<LockKeyhole size={15} />} tone="red" loading={walletsLoading} />
          <MiniFinancialCard label="Pending Payouts" value={financialSummary.pendingWithdrawals} icon={<Clock3 size={15} />} tone="amber" loading={withdrawalsLoading} />
          <MiniFinancialCard label="Pending SLE" value={formatSleAmount(financialSummary.pendingWithdrawalSle)} icon={<ArrowUpFromLine size={15} />} tone="amber" loading={withdrawalsLoading} />
          <MiniFinancialCard label="Pending USD" value={formatUsdAmount(financialSummary.pendingWithdrawalUsd)} icon={<ArrowUpFromLine size={15} />} tone="amber" loading={withdrawalsLoading} />
          <MiniFinancialCard label="Processing" value={financialSummary.processingWithdrawals} icon={<Loader2 size={15} />} tone="blue" loading={withdrawalsLoading} />
          <MiniFinancialCard label="Completed" value={financialSummary.completedWithdrawals} icon={<CheckCircle2 size={15} />} tone="green" loading={withdrawalsLoading} />
          <MiniFinancialCard label="Failed" value={financialSummary.failedWithdrawals} icon={<XCircle size={15} />} tone="red" loading={withdrawalsLoading} />
        </div>
      </div>

      <div className="px-8 pt-6">
        <div className="flex items-center gap-2 mb-4">
          <ShieldCheck size={18} className="text-indigo-600" />
          <h2 className="text-lg font-bold text-slate-900">KYC & Customer Verification</h2>
        </div>
        <div className="grid grid-cols-6 gap-4">
          <SummaryCard label="Total Customers" value={statistics.total} icon={<Users size={18} />} onClick={() => selectStatus('all')} active={filter === 'all'} />
          <SummaryCard label="Pending KYC" value={statistics.pending} icon={<Clock3 size={18} />} highlight={statistics.pending > 0} onClick={() => selectStatus('pending')} active={filter === 'pending'} />
          <SummaryCard label="Approved" value={statistics.approved} icon={<CheckCircle2 size={18} />} onClick={() => selectStatus('approved')} active={filter === 'approved'} />
          <SummaryCard label="Declined" value={statistics.rejected} icon={<XCircle size={18} />} onClick={() => selectStatus('rejected')} active={filter === 'rejected'} />
          <SummaryCard label="Drivers" value={statistics.drivers} icon={<Truck size={18} />} onClick={() => { setFilter('all'); setSearchTerm(''); }} />
          <SummaryCard label="Merchants" value={statistics.merchants} icon={<Store size={18} />} onClick={() => { setFilter('all'); setSearchTerm(''); }} />
        </div>
      </div>

      {errorMessage && (
        <div className="mx-8 mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-3 text-red-700">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" />
          <div className="flex-1"><p className="text-sm font-semibold">Admin action requires attention</p><p className="text-xs mt-1">{errorMessage}</p></div>
          <button onClick={() => setErrorMessage('')} className="text-red-400 hover:text-red-600"><X size={17} /></button>
        </div>
      )}

      <div className="flex-1 p-8 grid grid-cols-12 gap-6 overflow-hidden">
        <div className="col-span-4 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
          <div className="p-4 border-b border-slate-100 bg-slate-50">
            <div className="flex items-center justify-between mb-3">
              <div><h2 className="font-bold text-slate-900">Verification Queue</h2></div>
            </div>
            <div className="flex gap-1 overflow-x-auto pb-1">
              {(['pending', 'approved', 'rejected', 'all'] as const).map((tab) => (
                <button key={tab} onClick={() => selectStatus(tab)} className={`px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition ${filter === tab ? 'bg-indigo-600 text-white' : 'text-slate-500 hover:bg-slate-200'}`}>
                  {tab}
                </button>
              ))}
            </div>
          </div>
          <div className="divide-y divide-slate-100 overflow-y-auto flex-1">
            {loading ? (
              <div className="p-4"><AdminRowsSkeleton rows={6} columns={1} /></div>
            ) : filteredProfiles.length === 0 ? (
              <div className="p-8 text-center"><ShieldCheck size={38} className="mx-auto mb-3 text-slate-200" /><p className="font-semibold text-slate-600 text-sm">No applications found</p></div>
            ) : (
              filteredProfiles.map((user) => {
                const submission = getSubmissionForUser(user.id);
                const role = normalizeRole(submission?.target_role || user.role);
                const status = getEffectiveKycStatus(user, submission);
                const phone = user.phone || user.phone_number || 'No phone';
                return (
                  <button key={user.id} onClick={() => setSelectedUser(user)} className={`w-full text-left p-4 cursor-pointer transition flex items-center justify-between ${selectedUser?.id === user.id ? 'bg-indigo-50/70 border-l-4 border-indigo-600' : 'hover:bg-slate-50 border-l-4 border-transparent'}`}>
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 shrink-0 rounded-full bg-slate-100 flex items-center justify-center font-bold text-slate-700 text-sm">
                        {(user.full_name || user.email || 'U').charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{user.full_name || 'Incomplete Profile'}</div>
                        <div className="text-xs text-slate-400 truncate mt-0.5">{phone}</div>
                      </div>
                    </div>
                    <div className="text-right shrink-0 ml-3">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 uppercase block mb-1">{roleLabel(role)}</span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase border ${statusClasses(status)}`}>{statusLabel(status)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="col-span-8 bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col overflow-y-auto">
          {selectedUser ? (
            <div className="p-6 space-y-6">
              <div className="flex justify-between items-start border-b border-slate-100 pb-5 gap-6">
                <div className="flex items-start gap-4">
                  <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                    {selectedRole === 'driver' ? <Truck size={26} /> : selectedRole === 'merchant' ? <Store size={26} /> : <User size={26} />}
                  </div>
                  <div>
                    <div className="flex items-center gap-3 flex-wrap">
                      <h2 className="text-2xl font-bold text-slate-900">{selectedUser.full_name || 'No Name Provided'}</h2>
                      <span className="bg-indigo-100 text-indigo-700 text-xs font-bold px-3 py-1 rounded-full uppercase">{roleLabel(selectedRole || undefined)}</span>
                      <span className={`text-xs font-bold px-3 py-1 rounded-full border ${statusClasses(selectedKycStatus)}`}>{statusLabel(selectedKycStatus)}</span>
                    </div>
                    <p className="text-sm text-slate-500 mt-2 flex items-center gap-2 flex-wrap">
                      <span>{selectedUser.email || 'No email'}</span><span className="text-slate-300">•</span><span>{selectedPhone || 'No phone'}</span>
                    </p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <button disabled={actionLoading || selectedKycStatus === 'rejected'} onClick={() => setShowRejectDialog(true)} className="flex items-center gap-2 bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 px-4 py-2.5 rounded-xl text-sm font-bold transition">
                    <XCircle size={16} /> Decline
                  </button>
                  <button disabled={actionLoading || selectedKycStatus === 'approved'} onClick={handleApprove} className="flex items-center gap-2 bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 px-5 py-2.5 rounded-xl text-sm font-bold shadow-md transition">
                    {actionLoading ? <RefreshCw size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                    {selectedKycStatus === 'approved' ? 'Approved' : 'Approve'}
                  </button>
                </div>
              </div>

              <Section title="Personal & Contact Information">
                <div className="grid grid-cols-3 gap-4">
                  <InfoCard icon={<User size={16} />} label="Full Name" value={selectedUser.full_name} />
                  <InfoCard icon={<Mail size={16} />} label="Email" value={selectedUser.email} />
                  <InfoCard icon={<Phone size={16} />} label="Phone Number" value={selectedPhone} />
                </div>
              </Section>

              {selectedSubmission && (
                <Section title="KYC Review Record">
                  <div className="grid grid-cols-3 gap-4">
                    <InfoCard label="Operational Status" value={statusLabel(selectedSubmission.status)} />
                    <InfoCard label="Submitted" value={formatDateTime(selectedSubmission.submitted_at || selectedSubmission.created_at)} />
                  </div>
                  {selectedSubmission.rejection_reason && (
                    <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
                      <p className="text-xs font-bold uppercase tracking-wide text-red-500">Review Reason</p>
                      <p className="text-sm text-red-800 mt-2 leading-5">{selectedSubmission.rejection_reason}</p>
                    </div>
                  )}
                </Section>
              )}

              <Section title={`Uploaded KYC Documents (${selectedDocuments.length})`}>
                {selectedDocuments.length === 0 ? (
                  <div className="rounded-xl border border-amber-200 bg-amber-50 p-5">
                    <div className="flex items-start gap-3">
                      <AlertTriangle size={20} className="text-amber-600 mt-0.5 shrink-0" />
                      <div><p className="text-sm font-bold text-amber-800">No KYC document records found</p></div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-4">
                    {selectedDocuments.map((document) => {
                      const url = documentUrls[document.id];
                      return (
                        <DocumentCard key={document.id} document={document} signedUrl={url} onDownloadError={setErrorMessage} />
                      );
                    })}
                  </div>
                )}
              </Section>
            </div>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-8">
              <ShieldCheck size={52} className="mb-3 text-slate-200" />
              <p className="font-semibold text-slate-600 text-sm">Select a customer application</p>
            </div>
          )}
        </div>
      </div>

      {showRejectDialog && selectedUser && (
        <div className="fixed inset-0 bg-slate-950/60 backdrop-blur-sm z-50 flex items-center justify-center p-6">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Decline KYC Application</h3>
                <p className="text-sm text-slate-500 mt-1">Provide a clear reason. The reason will be recorded by the MatMove verification workflow.</p>
              </div>
              <button onClick={() => { setShowRejectDialog(false); setRejectionReason(''); }} className="p-2 rounded-lg hover:bg-slate-100 text-slate-500"><X size={18} /></button>
            </div>
            <textarea value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} placeholder="Enter the reason for declining this KYC application..." rows={5} className="w-full mt-5 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:ring-2 focus:ring-indigo-600 focus:bg-white resize-none" />
            <div className="flex justify-end gap-3 mt-5">
              <button onClick={() => { setShowRejectDialog(false); setRejectionReason(''); }} disabled={actionLoading} className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-bold">Cancel</button>
              <button onClick={handleReject} disabled={actionLoading || !rejectionReason.trim()} className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-sm font-bold">
                {actionLoading && <RefreshCw size={16} className="animate-spin" />} Confirm Decline
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function FinancialCard({ label, value, secondary, icon, tone = 'indigo', loading }: { label: string; value: string; secondary: string; icon: React.ReactNode; tone?: 'indigo' | 'amber'; loading: boolean; }) {
  return (
    <div className={`bg-white border rounded-2xl p-5 shadow-sm ${tone === 'amber' ? 'border-amber-200' : 'border-slate-200'}`}>
      <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-wide text-slate-400">{label}</span><div className={`w-9 h-9 rounded-xl flex items-center justify-center ${tone === 'amber' ? 'bg-amber-50 text-amber-600' : 'bg-indigo-50 text-indigo-600'}`}>{icon}</div></div>
      {loading ? <SkeletonBlock className="mt-4 h-7 w-24" rounded="rounded-md" /> : <><div className="text-xl font-bold text-slate-900 mt-4 break-words">{value}</div><div className="text-[11px] text-slate-400 mt-1">{secondary}</div></>}
    </div>
  );
}

function MiniFinancialCard({ label, value, icon, tone = 'indigo', loading }: { label: string; value: string | number; icon: React.ReactNode; tone?: 'indigo' | 'amber' | 'red' | 'blue' | 'green'; loading: boolean; }) {
  const toneClasses = { indigo: 'bg-indigo-50 text-indigo-600', amber: 'bg-amber-50 text-amber-600', red: 'bg-red-50 text-red-600', blue: 'bg-blue-50 text-blue-600', green: 'bg-emerald-50 text-emerald-600' };
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm">
      <div className="flex items-center justify-between gap-2"><span className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</span><div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${toneClasses[tone]}`}>{icon}</div></div>
      {loading ? <SkeletonBlock className="mt-3 h-4 w-20" rounded="rounded-md" /> : <div className="text-sm font-bold text-slate-900 mt-3 break-words">{value}</div>}
    </div>
  );
}

function SummaryCard({ label, value, icon, highlight = false, onClick, active = false }: { label: string; value: number; icon: React.ReactNode; highlight?: boolean; onClick: () => void; active?: boolean; }) {
  return (
    <button type="button" onClick={onClick} className={`text-left bg-white border rounded-2xl p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-indigo-600 ${active ? 'border-indigo-400 ring-1 ring-indigo-200' : highlight ? 'border-amber-200' : 'border-slate-200'}`}>
      <div className="flex items-center justify-between"><span className="text-xs font-bold uppercase tracking-wide text-slate-400">{label}</span><div className={`w-8 h-8 rounded-lg flex items-center justify-center ${highlight ? 'bg-amber-50 text-amber-600' : 'bg-indigo-50 text-indigo-600'}`}>{icon}</div></div>
      <div className="text-2xl font-bold text-slate-900 mt-3">{value}</div>
    </button>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode; }) {
  return (<section><h3 className="text-sm font-bold text-slate-400 uppercase tracking-wider mb-3">{title}</h3>{children}</section>);
}

function InfoCard({ label, value, icon }: { label: string; value?: string; icon?: React.ReactNode; }) {
  return (<div className="bg-slate-50 border border-slate-100 rounded-xl p-4"><div className="flex items-center gap-2 text-xs text-slate-400 font-medium">{icon}<span>{label}</span></div><div className="text-sm font-bold text-slate-800 mt-2 break-words">{value || '—'}</div></div>);
}

function DocumentCard({ document, signedUrl, onDownloadError }: { document: KycDocument; signedUrl?: string; onDownloadError: (message: string) => void; }) {
  return (
    <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 flex flex-col justify-between h-full">
      <div>
        <div className="flex items-start gap-2 min-w-0 mb-2">
          <FileText size={16} className="text-indigo-600 mt-0.5 shrink-0" />
          <div className="min-w-0">
            <span className="text-sm font-bold text-slate-900 block">{humanizeDocumentType(document.document_type)}</span>
            <span className="text-[10px] text-slate-500 block mt-0.5 truncate">{document.file_name || 'Uploaded document'}</span>
          </div>
        </div>
      </div>
      <div className="mt-4 pt-4 border-t border-slate-200">
        {signedUrl ? (
          <button type="button" onClick={() => { void downloadSecureFile(signedUrl, document.file_name || 'document').then(message => { if (message) onDownloadError(message); }); }} className="w-full flex items-center justify-center gap-2 bg-indigo-600 text-white hover:bg-indigo-700 py-2.5 rounded-lg text-xs font-bold transition shadow-sm">
            <Download size={14} /> Download to Device
          </button>
        ) : (
          <div className="w-full flex items-center justify-center gap-2 bg-slate-200 text-slate-400 py-2.5 rounded-lg text-xs font-bold"><RefreshCw size={14} className="animate-spin" /> Securing file...</div>
        )}
      </div>
    </div>
  );
}