import {exportCsv, providerAmount} from '@/lib/csvExport';
import {useAdminAccess,canAccess} from '@/lib/adminAccess';
import { useState, useEffect, useRef, useCallback } from 'react';
import AdminLayout from '@/components/AdminLayout';
import { supabase } from '@/lib/supabase';
import { DocumentCard } from './KycPage';
import {
  Search,
  RefreshCw,
  Loader2,
  ShieldAlert,
  CheckCircle2,
  X,
  Briefcase
} from 'lucide-react';

function activeRoleKycStatus(user:any):string {
  return user?.roleMemberships?.find((membership:any)=>membership.role===(user.activeRole||user.role))?.kycStatus
    || user?.kyc_status
    || 'not_started';
}

function Info({
  label,
  value,
}: {
  label: string;
  value: string;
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

export default function UsersPage() {
  const access=useAdminAccess();
  const allowed=canAccess(access,'customers') || access?.permissions?.includes('*');
  const owner=allowed&&access?.is_owner===true; // Role recovery remains owner-only.
  const canConvertPayroll=allowed&&canAccess(access,'customers.payroll_conversion');
  const stamp=JSON.stringify([access?.id,allowed,access?.is_active,access?.permissions]);
  const current=useRef(stamp);current.current=stamp;
  const [loadedStamp,setLoadedStamp]=useState('');
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState('');
  const [exportNotice,setExportNotice]=useState('');
  const exportBusy=useRef(false);

  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [roleFilter, setRoleFilter] = useState<
    'all' | 'rider' | 'driver' | 'merchant' | 'staff' | 'payroll'
  >('all');
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [restoreRolePrompt,setRestoreRolePrompt]=useState(false);
  const [convertStaffPrompt,setConvertStaffPrompt]=useState(false);
  const [roleActionBusy,setRoleActionBusy]=useState(false);
  const [roleActionError,setRoleActionError]=useState('');
  const [roleActionNotice,setRoleActionNotice]=useState('');

  const mounted=useRef(false),readGeneration=useRef(0),hasSnapshot=useRef(false),lastSnapshotStamp=useRef('');
  const fetchUsers=useCallback(async()=>{
    if(!allowed)return;
    const generation=++readGeneration.current;
    if(typeof navigator!=='undefined'&&navigator.onLine === false){setError('Offline. Showing the last loaded customer records.');setLoading(false);return;}
    if(!hasSnapshot.current)setLoading(true);
    setError('');
    setLoadedStamp(stamp);
    try{
      // Added 'staff' so we can see users converted to staff
      const {data,error:queryError}=await supabase.from('profiles').select('id,email,full_name,first_name,last_name,phone,phone_number,role,kyc_status,created_at,is_payroll_staff,customer_onboarding_role,address,business_name,business_type,city,country,date_of_birth,driver_license_no,nationality,plate_number,residential_address,tax_id,vehicle_type').in('role',['rider','driver','merchant','staff']).order('created_at',{ascending:false});
      if(queryError)throw queryError;
      if(!Array.isArray(data))throw new Error('The customer response could not be verified.');
      const profileIds=data.map(user=>user.id).filter((id:string)=>typeof id==='string'&&id.length>0);
      let roleSummaries:Record<string,{activeRole?:string;roles?:Array<{role:string;kycStatus:string;isActive:boolean}>}>={};
      if(profileIds.length){
        const {data:summaryData,error:summaryError}=await supabase.rpc('matmove_admin_customer_role_summaries',{p_profile_ids:profileIds});
        if(summaryError)throw summaryError;
        if(summaryData&&typeof summaryData==='object'&&!Array.isArray(summaryData))roleSummaries=summaryData as typeof roleSummaries;
      }
      const enriched=data.map(user=>{
        const summary=roleSummaries[user.id];
        const memberships=Array.isArray(summary?.roles)?summary.roles:[];
        return {...user,activeRole:summary?.activeRole||user.role,roleMemberships:memberships};
      });
      if(mounted.current&&current.current===stamp&&generation===readGeneration.current){setUsers(enriched);hasSnapshot.current=true;}
    }catch(error:any){if(mounted.current&&current.current===stamp&&generation===readGeneration.current)setError(error.message||'Could not load customers.');}
    finally{if(mounted.current&&current.current===stamp&&generation===readGeneration.current)setLoading(false);}
  },[stamp,allowed]);
  useEffect(()=>{
    mounted.current=true;
    if(lastSnapshotStamp.current!==stamp){lastSnapshotStamp.current=stamp;hasSnapshot.current=false;setUsers([]);setSelectedUser(null);}
    void fetchUsers();
    const onOnline=()=>{void fetchUsers();};
    window.addEventListener?.('online',onOnline);
    return()=>{window.removeEventListener?.('online',onOnline);mounted.current=false;readGeneration.current++;};
  },[fetchUsers,stamp]);
  const filteredUsers = users.filter(user => {
    const term = search.trim().toLowerCase();
    const matchesSearch = !term || [user.full_name,user.first_name,user.last_name,user.email,user.phone,user.phone_number, user.oname_id]
      .some(value=>String(value||'').toLowerCase().includes(term));

    const matchesRole = roleFilter === 'all' ||
      (roleFilter === 'payroll'
        ? user.is_payroll_staff === true
        : user.role === roleFilter || user.roleMemberships?.some((membership:any)=>membership.role===roleFilter));

    return matchesSearch && matchesRole;
  });

  async function downloadFilteredDataset() {
    if(exportBusy.current||loading||error||!canAccess(access,'customers'))return;
    exportBusy.current=true;setExporting(true);setExportError('');setExportNotice('');
    try{
      const term=search.trim().toLowerCase();
      const selectedRole=roleFilter;
      const cutoff=new Date().toISOString();
      const pageSize=500;
      const collected:any[]=[];
      let offset=0;
      while(true){
        if(current.current!==stamp)throw new Error('Your administrator assignment changed. Refresh before exporting.');
        const {data,error:queryError}=await supabase.from('profiles')
          .select('id,email,full_name,first_name,last_name,phone,phone_number,role,kyc_status,created_at,is_payroll_staff')
          .in('role',['rider','driver','merchant','staff'])
          .lte('created_at',cutoff)
          .order('created_at',{ascending:false})
          .order('id',{ascending:false})
          .range(offset,offset+pageSize-1);
        if(queryError)throw queryError;
        if(!Array.isArray(data))throw new Error('The customer export page could not be verified.');
        collected.push(...data);
        if(data.length<pageSize)break;
        offset+=pageSize;
      }
      const roleSummaries:Record<string,{activeRole?:string;roles?:Array<{role:string;kycStatus:string;isActive:boolean}>}>={};
      for(let index=0;index<collected.length;index+=1000){
        const ids=collected.slice(index,index+1000).map(user=>user.id).filter((id:string)=>typeof id==='string'&&id.length>0);
        if(!ids.length)continue;
        const {data:summaryData,error:summaryError}=await supabase.rpc('matmove_admin_customer_role_summaries',{p_profile_ids:ids});
        if(summaryError)throw summaryError;
        if(summaryData&&typeof summaryData==='object'&&!Array.isArray(summaryData))Object.assign(roleSummaries,summaryData);
      }
      const enriched=collected.map(user=>{
        const summary=roleSummaries[user.id];
        const memberships=Array.isArray(summary?.roles)?summary.roles:[];
        return {...user,activeRole:summary?.activeRole||user.role,roleMemberships:memberships};
      });
      const filtered=enriched.filter(user=>{
        const matchesSearch=!term||[user.full_name,user.first_name,user.last_name,user.email,user.phone,user.phone_number,user.oname_id]
          .some(value=>String(value||'').toLowerCase().includes(term));
        const matchesRole=selectedRole==='all'||
          (selectedRole==='payroll'?user.is_payroll_staff===true:
            user.role===selectedRole||user.roleMemberships?.some((membership:any)=>membership.role===selectedRole));
        return matchesSearch&&matchesRole;
      });
      if(!filtered.length)throw new Error('No customer records match the current filters.');
      const count=await exportCsv({userId:access!.id,section:'customers',filename:'matmove_customers',scope:'filtered',rows:filtered,columns:[
        {label:'Customer ID',value:(row:any)=>row.id},
        {label:'Full name',value:(row:any)=>row.full_name||[row.first_name,row.last_name].filter(Boolean).join(' ')},
        {label:'Active role',value:(row:any)=>row.activeRole||row.role},
        {label:'All roles',value:(row:any)=>(row.roleMemberships||[]).map((membership:any)=>membership.role+': '+membership.kycStatus).join('; ')},
        {label:'Email',value:(row:any)=>row.email},
        {label:'Phone',value:(row:any)=>row.phone||row.phone_number},
        {label:'Active role KYC status',value:(row:any)=>activeRoleKycStatus(row)},
        {label:'Created at',value:(row:any)=>row.created_at},
      ]});
      setExportNotice(`Downloaded ${count} records matching the selected filters from ${collected.length} authorised records.`);
    }catch(error:any){setExportError(error.message||'CSV export failed.');}
    finally{exportBusy.current=false;setExporting(false);}
  }

  const handleMakeStaff = async () => {
    if (!selectedUser || !canConvertPayroll || roleActionBusy || selectedUser.is_payroll_staff===true || !['rider','driver','merchant'].includes(selectedUser.role)) return;
    setRoleActionBusy(true);setRoleActionError('');setRoleActionNotice('');
    try {
      const {data,error:updateErr}=await supabase.rpc('matmove_admin_set_staff_role',{p_user_id:selectedUser.id});
      if(updateErr)throw updateErr;
      if(data!==true)throw new Error('Staff conversion was not confirmed. Refresh the profile before retrying.');
      setConvertStaffPrompt(false);
      setRoleActionNotice('Payroll eligibility enabled. Their Rider, Driver or Merchant role and normal app access remain active.');
      setSelectedUser(null);
      await fetchUsers();
    } catch(err:any) {
      setRoleActionError(err.message||'Failed to convert this account to Payroll staff.');
    } finally { setRoleActionBusy(false); }
  };


  const handleRestoreOriginalRole = async () => {
    if (!selectedUser || !owner || selectedUser.is_payroll_staff!==true || roleActionBusy) return;
    const expectedRole=selectedUser.customer_onboarding_role;
    if (!['rider','driver','merchant'].includes(expectedRole)) {
      setRoleActionError('The original Customer role is not recorded. Manual support review is required; no role was changed.');
      return;
    }
    setRoleActionBusy(true);setRoleActionError('');setRoleActionNotice('');
    try {
      const {data,error:restoreError}=await supabase.rpc('matmove_admin_restore_customer_role',{p_user_id:selectedUser.id});
      if(restoreError)throw restoreError;
      if(data?.success!==true||data.userId!==selectedUser.id||data.role!==expectedRole) {
        throw new Error('The original Customer role could not be confirmed. Refresh the profile before retrying.');
      }
      setRoleActionNotice(`Payroll eligibility removed. The existing ${data.role} account and its wallet and financial history were preserved.`);
      setRestoreRolePrompt(false);
      setSelectedUser(null);
      await fetchUsers();
    } catch (err:any) {
      setRoleActionError(err?.message||'Original Customer role restoration failed.');
    } finally { setRoleActionBusy(false); }
  };

  if(!allowed)return <AdminLayout title="Customer Governance"><p role="alert" className="p-6">Access denied.</p></AdminLayout>;
  if(loadedStamp!==stamp)return <AdminLayout title="Customer Governance"><p className="p-6">Loading customers...</p></AdminLayout>;
  return (
    <AdminLayout
      title="Customer Governance"
      subtitle="Monitor and manage Riders, Drivers, Merchants, and Staff Wallets"
    >
      <section aria-label="CSV export" className="my-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-4">
        <div><p className="text-sm font-bold">Export filtered records</p><p className="text-xs text-slate-600">Exports every authorised customer/staff record matching the search and role filters, fetching the result in verified 500-row pages.</p></div>
        <button type="button" onClick={()=>void downloadFilteredDataset()} disabled={exporting||loading||!!error||!filteredUsers.length||!canAccess(access,'customers')} className="min-h-11 rounded-xl bg-indigo-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">{exporting?'Exporting…':'Export filtered CSV'}</button>
        {exportError&&<p role="alert" className="w-full text-sm text-red-800">{exportError}</p>}
        {exportNotice&&<p role="status" className="w-full text-sm text-emerald-800">{exportNotice}</p>}
      </section>
      <div className="mb-6 mt-6 flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex w-full max-w-xl flex-1 flex-wrap gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search customers & staff..."
              value={search}
              onChange={event => setSearch(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-4 text-sm shadow-sm outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <select
            value={roleFilter}
            onChange={event =>
              setRoleFilter(event.target.value as any)
            }
            className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm outline-none"
          >
            <option value="all">All Roles</option>
            <option value="rider">Riders</option>
            <option value="driver">Drivers</option>
            <option value="merchant">Merchants</option>
            <option value="staff">Admin Staff Accounts</option>
            <option value="payroll">Payroll Staff</option>
          </select>
        </div>

        <button
          onClick={() => void fetchUsers()}
          disabled={loading}
          className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-bold text-slate-700 shadow-sm hover:bg-slate-50"
        >
          <RefreshCw
            size={16}
            className={loading ? 'animate-spin' : ''}
          />
          Refresh
        </button>
      </div>

      {roleActionNotice&&<p role="status" className="mb-4 rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{roleActionNotice}</p>}{roleActionError&&<p role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-800">{roleActionError}</p>}
      {error && (
        <p
          role="alert"
          className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700"
        >
          {error}
        </p>
      )}

      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="p-12 text-center text-slate-500">
            <Loader2
              className="mx-auto mb-2 animate-spin text-indigo-600"
              size={24}
            />
            Loading customers...
          </div>
        ) : error ? (
          <p role="alert" className="p-6 text-red-800">Customer records could not be loaded.<button type="button" onClick={()=>void fetchUsers()} className="ml-2 min-h-11 font-bold underline">Retry customers</button></p>
        ) : !filteredUsers.length ? <p className="p-6 text-slate-600">No customers match the selected filters.</p> : (
          <div className="max-h-[600px] overflow-auto">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-6 py-4">Customer</th>
                  <th className="px-6 py-4">Role</th>
                  <th className="px-6 py-4">Contact</th>
                  <th className="px-6 py-4">KYC Status</th>
                  <th className="px-6 py-4 text-right">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {filteredUsers.map(user => (
                  <tr key={user.id} className="hover:bg-slate-50">
                    <td className="px-6 py-4">
                      <div className="text-base font-bold text-slate-900">
                        {user.full_name ||
                          `${user.first_name || ''} ${user.last_name || ''}`.trim() ||
                          user.email || user.phone || user.phone_number || user.id}
                      </div>
                      <div className="mt-0.5 font-mono text-xs text-slate-400">
                        {user.id.slice(0, 12)}...
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="flex flex-col items-start gap-1.5">
                          <span className={`rounded-lg border px-2.5 py-1 text-[10px] font-bold uppercase ${user.role === 'staff' ? 'bg-emerald-50 border-emerald-100 text-emerald-700' : 'bg-indigo-50 border-indigo-100 text-indigo-700'}`}>
                            Active: {user.activeRole||user.role}
                          </span>
                          <div className="flex flex-wrap gap-1">
                            {(user.roleMemberships||[]).map((membership:any)=><span key={membership.role} title={membership.role+' — '+membership.kycStatus} className={`rounded-md border px-2 py-0.5 text-[9px] font-semibold uppercase ${membership.kycStatus==='approved'?'border-emerald-200 bg-emerald-50 text-emerald-700':'border-slate-200 bg-slate-50 text-slate-600'}`}>{membership.role} · {membership.kycStatus.replaceAll('_',' ')}</span>)}
                          </div>
                        </div>
                        {user.is_payroll_staff===true&&<span className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 text-[10px] font-bold uppercase text-amber-800">Payroll</span>}
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      <div className="font-bold text-slate-700">
                        {user.email || 'No Email'}
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {user.phone || user.phone_number || 'No Phone'}
                      </div>
                    </td>

                    <td className="px-6 py-4">
                      {activeRoleKycStatus(user) === 'approved' ? (
                        <span className="flex items-center gap-1 text-xs font-bold text-emerald-600">
                          <CheckCircle2 size={16} />
                          Approved
                        </span>
                      ) : (
                        <span
                          className={`flex items-center gap-1 text-xs font-bold ${
                            activeRoleKycStatus(user) === 'rejected' ? 'text-red-600' : 'text-amber-600'
                          }`}
                        >
                          <ShieldAlert size={16} />
                          {activeRoleKycStatus(user) === 'rejected'
                            ? 'Rejected'
                            : ['not_started','draft'].includes(activeRoleKycStatus(user))
                              ? 'KYC not submitted'
                              : activeRoleKycStatus(user) === 'resubmission_required'
                                ? 'Resubmission required'
                                : ['pending','submitted','under_review'].includes(activeRoleKycStatus(user)) ? 'Pending review' : 'KYC status unavailable'}
                        </span>
                      )}
                    </td>

                    <td className="px-6 py-4 text-right">
                      <button
                        onClick={() => setSelectedUser(user)}
                        className="rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                      >
                        View Profile
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedUser && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-3xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 flex items-start justify-between border-b border-slate-200 bg-white px-8 py-6">
              <div>
                <h2 className="text-2xl font-bold text-slate-900">
                  Customer Profile & Documents
                </h2>
                <p className="mt-1 text-sm text-slate-500">
                  {selectedUser.full_name || `${selectedUser.first_name || ''} ${selectedUser.last_name || ''}`.trim() || selectedUser.email || selectedUser.phone || selectedUser.phone_number || selectedUser.id} ·{' '}
                  <span className="font-bold uppercase text-indigo-600">
                    Active: {selectedUser.activeRole||selectedUser.role}
                  </span>
                </p>
              </div>
              
              <div className="flex items-center gap-3">
                {canConvertPayroll && ['rider','driver','merchant'].includes(selectedUser.role) && selectedUser.is_payroll_staff!==true && (
                  <button type="button" onClick={()=>{setRoleActionError('');setConvertStaffPrompt(true);}} className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 font-bold text-xs border border-emerald-200 transition">
                    <Briefcase size={16} /> Convert to Payroll Staff
                  </button>
                )}
                {selectedUser.is_payroll_staff===true&&owner&&['rider','driver','merchant'].includes(selectedUser.customer_onboarding_role||selectedUser.role)&&(
                  <button type="button" onClick={()=>{setRoleActionError('');setRestoreRolePrompt(true);}} className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2 text-xs font-bold text-amber-900">
                    Restore original {selectedUser.customer_onboarding_role} account
                  </button>
                )}
                <button
                  onClick={() => setSelectedUser(null)}
                  aria-label="Close customer profile"
                  className="rounded-full bg-slate-100 p-2 text-slate-400 hover:text-slate-700"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {convertStaffPrompt&&canConvertPayroll&&selectedUser.is_payroll_staff!==true&&['rider','driver','merchant'].includes(selectedUser.role)&&(
              <section role="group" aria-label="Confirm conversion to Payroll staff" className="mx-8 mt-6 space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-4">
                <h3 className="font-bold text-emerald-950">Convert this account to Payroll staff?</h3>
                <p className="text-sm text-emerald-900">The person will keep the same Auth login, wallet, KYC documents and financial history. Payroll eligibility is added separately; their current Rider, Driver or Merchant role does not change, and they can continue using the Customer Portal while receiving staff payroll.</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" disabled={roleActionBusy} onClick={()=>void handleMakeStaff()} className="min-h-11 rounded-lg bg-emerald-800 px-4 py-2 font-bold text-white disabled:opacity-50">{roleActionBusy?'Saving…':'Confirm Payroll staff conversion'}</button>
                  <button type="button" disabled={roleActionBusy} onClick={()=>setConvertStaffPrompt(false)} className="min-h-11 rounded-lg border bg-white px-4 py-2 font-bold">Cancel</button>
                </div>
              </section>
            )}
            {restoreRolePrompt&&selectedUser.is_payroll_staff===true&&owner&&(
              <section role="group" aria-label="Confirm original Customer role restoration" className="mx-8 mt-6 space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
                <h3 className="font-bold text-amber-950">Restore original {selectedUser.customer_onboarding_role} account?</h3>
                <p className="text-sm text-amber-900">This removes payroll eligibility only. The account remains a normal Customer account with the same login, wallet, KYC documents and financial history.</p>
                <div className="flex flex-wrap gap-3">
                  <button type="button" disabled={roleActionBusy} onClick={()=>void handleRestoreOriginalRole()} className="min-h-11 rounded-lg bg-amber-800 px-4 py-2 font-bold text-white disabled:opacity-50">{roleActionBusy?'Restoring…':'Confirm restore Customer role'}</button>
                  <button type="button" disabled={roleActionBusy} onClick={()=>setRestoreRolePrompt(false)} className="min-h-11 rounded-lg border bg-white px-4 py-2 font-bold">Cancel</button>
                </div>
              </section>
            )}
            <div className="space-y-8 p-8">
              <section>
                <h3 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-400">
                  Customer Information
                </h3>

                <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-6 md:grid-cols-3">
                  <Info
                    label="Full name"
                    value={
                      selectedUser.full_name ||
                      `${selectedUser.first_name || ''} ${selectedUser.last_name || ''}`.trim() ||
                      '—'
                    }
                  />
                  <Info
                    label="Phone"
                    value={selectedUser.phone || selectedUser.phone_number || '—'}
                  />
                  <Info label="Oname ID" value={selectedUser.oname_id || '—'} />
              <Info label="Email" value={selectedUser.email || '—'} />
                  <Info label="Date of birth" value={selectedUser.date_of_birth || '—'} />
                  <Info label="Nationality" value={selectedUser.nationality || '—'} />
                  <Info label="Country" value={selectedUser.country || '—'} />
                  <Info label="City" value={selectedUser.city || '—'} />
                  <Info
                    label="Address"
                    value={selectedUser.residential_address || selectedUser.address || '—'}
                  />
                  <Info label="KYC status" value={activeRoleKycStatus(selectedUser) || '—'} />
                </div>
              </section>

              <section>
                <h3 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-400">Role Access</h3>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-6">
                  <p className="mb-3 text-xs text-slate-500">One MatMove identity can hold several roles. The active role selects the current dashboard; each role's services remain subject to its own KYC approval.</p>
                  <div className="flex flex-wrap gap-2">
                    {(selectedUser.roleMemberships||[]).map((membership:any)=><div key={membership.role} className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                      <p className="text-xs font-bold uppercase text-slate-900">{membership.role}{membership.isActive?' · Active':''}</p>
                      <p className={`mt-1 text-[10px] font-semibold ${membership.kycStatus==='approved'?'text-emerald-700':'text-amber-700'}`}>{membership.kycStatus.replaceAll('_',' ')}</p>
                    </div>)}
                    {!(selectedUser.roleMemberships||[]).length&&<p className="text-sm text-slate-500">No customer role memberships recorded.</p>}
                  </div>
                </div>
              </section>

              {selectedUser.role === 'driver' && (
                <section>
                  <h3 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-400">
                    Driver Information
                  </h3>
                  <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-6 md:grid-cols-3">
                    <Info label="Vehicle type" value={selectedUser.vehicle_type || '—'} />
                    <Info label="Plate number" value={selectedUser.plate_number || '—'} />
                    <Info label="Driver license" value={selectedUser.driver_license_no || '—'} />
                  </div>
                </section>
              )}

              {selectedUser.role === 'merchant' && (
                <section>
                  <h3 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-400">
                    Business Information
                  </h3>
                  <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-slate-50 p-6 md:grid-cols-3">
                    <Info label="Business name" value={selectedUser.business_name || '—'} />
                    <Info label="Business type" value={selectedUser.business_type || '—'} />
                    <Info label="Tax ID" value={selectedUser.tax_id || '—'} />
                  </div>
                </section>
              )}

              <section>
                <h3 className="mb-4 text-sm font-bold uppercase tracking-wide text-slate-400">
                  Submitted Documents
                </h3>

                <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                  <DocumentCard
                    key={`${selectedUser.id}:front`}
                    title="ID Card — Front"
                    documentType="id_card_url"
                    userId={selectedUser.id}
                  />
                  <DocumentCard
                    key={`${selectedUser.id}:back`}
                    title="ID Card — Back"
                    documentType="id_card_back_url"
                    userId={selectedUser.id}
                  />
                  <DocumentCard
                    title="Selfie"
                    documentType="selfie_url"
                    userId={selectedUser.id}
                  />

                  {selectedUser.role === 'driver' && (
                    <DocumentCard
                      title="Driver License"
                      documentType="license_doc_url"
                      userId={selectedUser.id}
                    />
                  )}

                  {selectedUser.role === 'merchant' && (
                    <DocumentCard
                      title="Business Document"
                      documentType="business_doc_url"
                      userId={selectedUser.id}
                    />
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  );
}