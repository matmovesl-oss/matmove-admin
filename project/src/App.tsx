




import {loadAdminSession} from './lib/adminSession';
import { lazy, Suspense, useState, useEffect, useRef } from 'react';
const ConciergePage = lazy(() => import('./pages/ConciergePage'));
const HomepagePostsPage = lazy(() => import('./pages/HomepagePostsPage'));
const SpecialOperationsPage = lazy(() => import('./pages/SpecialOperationsPage').then(m => ({default: m.SpecialOperationsPage})));
const AdministrativePayrollPage = lazy(() => import('./pages/AdministrativePayrollPage').then(m => ({default: m.AdministrativePayrollPage})));
const CivitasAdministrativePage = lazy(() => import('./pages/CivitasAdministrativePage').then(m => ({default: m.CivitasAdministrativePage})));
const AdminTravelPage = lazy(() => import('./pages/AdminTravelPage').then(m => ({default: m.AdminTravelPage})));
const AdminEventsPage = lazy(() => import('./pages/AdminEventsPage').then(m => ({default: m.AdminEventsPage})));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage'));
const CustomerSupportPage = lazy(() => import('./pages/CustomerSupportPage'));
const EmergencyOperationsPage = lazy(() => import('./pages/EmergencyOperationsPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const GamesPage = lazy(() => import('./pages/GamesPage').then(m => ({default: m.GamesPage})));
const SportsPage = lazy(() => import('./pages/SportsPage').then(m => ({default: m.SportsPage})));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const OrdersPage = lazy(() => import('./pages/OrdersPage'));
const MarketplacePage = lazy(() => import('./pages/MarketplacePage'));
const KycPage = lazy(() => import('./pages/KycPage').then(m => ({default: m.KycPage})));
const AccountDeletionPage = lazy(() => import('./pages/AccountDeletionPage').then(m => ({default: m.AccountDeletionPage})));
const FinancialsPage = lazy(() => import('./pages/FinancialsPage').then(m => ({default: m.FinancialsPage})));
const LoadingBonanzaPage = lazy(() => import('./pages/LoadingBonanzaPage'));
const PayoutsPage = lazy(() => import('./pages/PayoutsPage').then(m => ({default: m.PayoutsPage})));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const StaffGovernancePage = lazy(() => import('./pages/StaffGovernancePage').then(m => ({default: m.StaffGovernancePage})));
const CareersPage = lazy(() => import('./pages/CareersPage'));
const LogsPage = lazy(() => import('./pages/LogsPage').then(m => ({default: m.LogsPage})));
const AuditPage = lazy(() => import('./pages/AuditPage'));
const DispatchRadarPage = lazy(() => import('./pages/DispatchRadarPage'));
const PricingPage = lazy(() => import('./pages/PricingPage').then(m => ({default: m.PricingPage})));
const TransactionsPage = lazy(() => import('./pages/TransactionsPage').then(m => ({default: m.TransactionsPage})));
const CashPaymentsPage = lazy(() => import('./pages/CashPaymentsPage'));
const StaffPasswordPage = lazy(() => import('./pages/StaffPasswordPage'));
const AppReleasePage = lazy(() => import('./pages/AppReleasePage'));
const FeatureManagementPage = lazy(() => import('./pages/FeatureManagementPage'));
const AdminSecurityPage = lazy(() => import('./pages/AdminSecurityPage'));
const FleetManagementPage = lazy(() => import('./pages/FleetManagementPage'));
const FleetManagerConsole = lazy(() => import('./pages/FleetManagerConsole'));
const FleetDesignPreviewPage = lazy(() => import('./pages/FleetDesignPreviewPage'));
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { supabase } from './lib/supabase';
import LoginPage from './pages/LoginPage';


import {AdminAccessContext,canAccess,homeFor,sections,type AdminAccess} from './lib/adminAccess';
import AdminLayout from './components/AdminLayout';

function AdminSyncScreen({label='Preparing your secure workspace…'}:{label?:string}) {
 return (
  <main role="status" aria-live="polite" aria-label="Syncing MatMove Admin" className="relative grid min-h-screen place-items-center overflow-hidden bg-[linear-gradient(145deg,#f4fafb_0%,#edf6fb_55%,#f8fbfd_100%)] px-5 py-10">
   <div aria-hidden="true" className="pointer-events-none absolute -left-24 -top-28 h-80 w-80 rounded-full bg-emerald-200/60 blur-3xl"/>
   <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -right-20 h-96 w-96 rounded-full bg-sky-200/60 blur-3xl"/>
   <section className="relative w-full max-w-md overflow-hidden rounded-[2rem] border border-white/90 bg-white/70 p-8 text-center shadow-[0_24px_80px_rgba(12,47,71,.13)] backdrop-blur-2xl sm:p-10">
    <div className="mx-auto grid h-16 w-16 place-items-center rounded-[1.35rem] border border-white bg-gradient-to-br from-emerald-50 to-sky-100 shadow-[0_10px_28px_rgba(12,75,91,.12)]">
     <span className="h-8 w-8 motion-safe:animate-spin rounded-full border-[3px] border-emerald-700/20 border-t-emerald-700 border-r-sky-600"/>
    </div>
    <p className="mt-6 text-[10px] font-black uppercase tracking-[.22em] text-emerald-800">MatMove · Operations</p>
    <h1 className="mt-2 text-2xl font-black tracking-tight text-[#132f48]">Syncing your workspace</h1>
    <p className="mx-auto mt-3 max-w-xs text-sm leading-6 text-slate-600">{label}</p>
    <div className="mt-7 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full w-1/3 motion-safe:animate-pulse rounded-full bg-gradient-to-r from-emerald-600 to-sky-500"/></div>
    <p className="mt-4 text-[10px] font-semibold tracking-wide text-slate-400">SECURE · VERIFIED · READY</p>
   </section>
  </main>
 );
}

function Denied({message='Access denied. This section has not been assigned to your staff account.',retry}:{message?:string;retry?:()=>void}){return <AdminLayout title="Access denied"><p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-5 text-red-700">{message}</p>{retry&&<button type="button" onClick={retry} className="mt-4 rounded-xl border bg-white px-5 py-3 font-bold">Retry permission check</button>}</AdminLayout>;}
function Gate({access,section,children}:{access:AdminAccess;section:string;children:React.ReactNode}){return canAccess(access,section)?<>{children}</>:<Denied/>;}
function GameGate({access}:{access:AdminAccess}){const loc=useLocation();const tab=new URLSearchParams(loc.search).get('tab');if(!tab){const first=['overview','players','entries','winnings','settings','recovery'].find(t=>canAccess(access,`games.${t}`));return first?<Navigate to={`/games?tab=${first}`} replace/>:<Denied/>;}if(!['overview','players','entries','winnings','settings','recovery'].includes(tab))return <Denied/>;return <Gate access={access} section={`games.${tab}`}><GamesPage/></Gate>;}
function Console({session,recovery,onRecoveryDone}:{session:any;recovery:boolean;onRecoveryDone:()=>void}){
 const [reload,setReload]=useState(0);const [access,setAccess]=useState<AdminAccess|null>(null);const [loading,setLoading]=useState(true);const [error,setError]=useState('');const loc=useLocation();
 useEffect(()=>{
  let live=true,inFlight=false;
  const refresh=async()=>{
   if(inFlight)return;
   if(typeof navigator!=='undefined'&&!navigator.onLine){
    if(live){setAccess(null);setError('Connect to the internet to verify your MatMove Admin session. The workspace is locked while offline.');setLoading(false);}
    return;
   }
   inFlight=true;
   try{
    const valid=await supabase.rpc('matmove_admin_session_valid');
    if(valid.error||valid.data!==true){
     if(live){setAccess(null);setError('Your Admin session has expired or been revoked. Sign in again.');}
     void supabase.auth.signOut({scope:'local'});
     return;
    }
    const row=await loadAdminSession(supabase,session);
    if(live){setAccess(row);setError('');}
   }catch(e){
    if(live){setAccess(null);setError(e instanceof Error?e.message:'Unable to verify Admin session. Access remains locked.');}
   }finally{inFlight=false;if(live)setLoading(false);}
  };
  setLoading(true);
  void refresh();
  const timer=setInterval(()=>void refresh(),15000);
  window.addEventListener('online',refresh);
  return()=>{live=false;clearInterval(timer);window.removeEventListener('online',refresh);};
 },[session.user.id,session.access_token,reload]);
 async function finished(){const row=await loadAdminSession(supabase,session);if(!row?.is_active)throw new Error('Your current staff access could not be confirmed. Contact the owner.');setAccess(row);onRecoveryDone();window.history.replaceState(null,'','/');window.location.assign('/');}

 if(loading)return <AdminSyncScreen label="Verifying your Admin session and staff permissions…"/>;
 return <AdminAccessContext.Provider value={access}>{error&&access?.is_active&&<div role="status" className="fixed bottom-4 left-1/2 z-[100] w-[min(92vw,620px)] -translate-x-1/2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-medium text-amber-900 shadow-lg">{error}</div>}{!access?.is_active?<Denied message={error||'Access denied. An active Admin staff assignment is required.'} retry={()=>setReload(n=>n+1)}/>:<Suspense fallback={<AdminSyncScreen label="Preparing the selected Admin section…"/>}>{recovery||access.requires_password_setup||loc.pathname==='/accept-invite'?<StaffPasswordPage key={session.user.id} userId={session.user.id} mode={recovery?'recovery':'invite'} onComplete={finished}/>:<Routes>
 <Route path="/" element={<Navigate to={homeFor(access)} replace/>}/>
 <Route path="/support" element={<Gate access={access} section="support"><CustomerSupportPage/></Gate>}/>
 <Route path="/emergency" element={<Gate access={access} section="support"><EmergencyOperationsPage/></Gate>}/>
 <Route path="/notifications" element={<Gate access={access} section="notifications"><NotificationsPage/></Gate>}/>
 <Route path="/homepage-posts" element={<Gate access={access} section="notifications"><HomepagePostsPage/></Gate>}/>
 <Route path="/concierge" element={<Gate access={access} section="concierge"><ConciergePage/></Gate>}/>
 <Route path="/dashboard" element={<Gate access={access} section="dashboard"><DashboardPage/></Gate>}/>
 <Route path="/orders" element={<Gate access={access} section="orders"><OrdersPage/></Gate>}/>
 <Route path="/marketplace" element={<Gate access={access} section="marketplace"><MarketplacePage/></Gate>}/>
 <Route path="/reports" element={sections.some(([key])=>canAccess(access,key))?<ReportsPage key={access.id}/>:<Denied/>}/>
 <Route path="/dispatch" element={<Gate access={access} section="dispatch"><DispatchRadarPage/></Gate>}/>
 <Route path="/pricing" element={<Gate access={access} section="pricing"><PricingPage/></Gate>}/>
 <Route path="/games" element={<GameGate access={access}/>}/>
 <Route path="/sports" element={<Gate access={access} section="sports"><SportsPage/></Gate>}/>
 <Route path="/kyc" element={<Gate access={access} section="kyc"><KycPage/></Gate>}/>
 <Route path="/account-deletions" element={<Gate access={access} section="account-deletions"><AccountDeletionPage/></Gate>}/>
 <Route path="/civitas" element={<Gate access={access} section="financials"><CivitasAdministrativePage/></Gate>}/>
 <Route path="/special" element={<Gate access={access} section="special"><SpecialOperationsPage/></Gate>}/>
 <Route path="/payroll" element={<Gate access={access} section="special"><AdministrativePayrollPage/></Gate>}/>
 <Route path="/travel" element={<Gate access={access} section="travel"><AdminTravelPage/></Gate>}/>
 <Route path="/events" element={<Gate access={access} section="events"><AdminEventsPage/></Gate>}/>
 <Route path="/financials" element={<Gate access={access} section="financials"><FinancialsPage/></Gate>}/>
 <Route path="/loading-bonanza" element={<Gate access={access} section="financials"><LoadingBonanzaPage/></Gate>}/>
 <Route path="/cash-payments" element={<Gate access={access} section="financials"><CashPaymentsPage/></Gate>}/>
 <Route path="/transactions" element={<Gate access={access} section="transactions"><TransactionsPage/></Gate>}/>
 <Route path="/payouts" element={<Gate access={access} section="payouts"><PayoutsPage/></Gate>}/>
 <Route path="/customers" element={<Gate access={access} section="customers"><UsersPage/></Gate>}/>
 <Route path="/staff" element={<Gate access={access} section="staff"><StaffGovernancePage/></Gate>}/>
 <Route path="/careers" element={<Gate access={access} section="careers"><CareersPage/></Gate>}/>
 <Route path="/security" element={<AdminSecurityPage/>}/>
 <Route path="/fleet" element={access.is_owner?<FleetManagementPage/>:<Denied message="Fleet organisation administration is reserved for the Main Owner."/>}/>
 <Route path="/fleet-preview" element={access.is_owner?<FleetDesignPreviewPage/>:<Denied message="Fleet design previews are reserved for the Main Owner."/>}/>
  <Route path="/feature-management" element={access.is_active === true && access.is_owner === true ? <FeatureManagementPage/> : <Denied message="Owner Controls are reserved for the active, verified Main Owner."/>}/>
  <Route path="/app-releases" element={<Gate access={access} section="staff"><AppReleasePage/></Gate>}/>
 <Route path="/logs" element={<Gate access={access} section="logs"><LogsPage/></Gate>}/>
 <Route path="/audit" element={<Gate access={access} section="logs"><AuditPage/></Gate>}/>
 <Route path="/wallets" element={<Navigate to="/financials" replace/>}/><Route path="/withdrawals" element={<Navigate to="/payouts" replace/>}/><Route path="/users" element={<Navigate to="/customers" replace/>}/>
 <Route path="*" element={<Denied/>}/>
 </Routes>}</Suspense>}</AdminAccessContext.Provider>;
}
const recoveryKey='matmove_admin_recovery';
export function validRecoveryMarker(raw:string|null,userId:string,now=Date.now()){
 try{const v=JSON.parse(raw||'null');return v?.id===userId&&Number.isFinite(v.until)&&v.until>now&&v.until<=now+3600000;}catch{return false;}
}
export function hasRecoveryLinkError(search:string,hash:string){const a=new URLSearchParams(search),b=new URLSearchParams(hash.replace(/^#/,''));return ['error','error_code','error_description'].some(k=>a.has(k)||b.has(k));}
function adminDeviceLabel(){
 const ua=typeof navigator!=='undefined'?navigator.userAgent:'';
 const browser=/Edg\//.test(ua)?'Edge':/Chrome\//.test(ua)?'Chrome':/Firefox\//.test(ua)?'Firefox':/Safari\//.test(ua)?'Safari':'Browser';
 const platform=/Windows/i.test(ua)?'Windows':/Macintosh|Mac OS/i.test(ua)?'Mac':/Android/i.test(ua)?'Android':/iPhone|iPad/i.test(ua)?'iOS':'Device';
 return browser+' on '+platform;
}
function AdminSessionGuard({children}:{children:React.ReactNode}){
 const [warning,setWarning]=useState(false);
 const [checking,setChecking]=useState(false);
 const lastActivityRef=useRef(Date.now());
 const lastTouchRef=useRef(Date.now());
 useEffect(()=>{
  let inFlight=false,expired=false;
  const idleWarningMs=13*60*1000,idleExpiryMs=15*60*1000;
  const expire=async()=>{
   if(expired)return;
   expired=true;
   await supabase.auth.signOut({scope:'local'});
  };
  const touch=async(force=false)=>{
   const now=Date.now();
   if(inFlight||(!force&&now-lastTouchRef.current<45000)||expired)return;
   inFlight=true;
   try{
    const result=await supabase.rpc('matmove_admin_session_touch',{
     p_device_label:adminDeviceLabel(),
     p_user_agent:typeof navigator!=='undefined'?navigator.userAgent:'',
    });
    if(result.error){await expire();return;}
    lastTouchRef.current=Date.now();
   }catch{await expire();}
   finally{inFlight=false;}
  };
  const activity=()=>{
   if(expired)return;
   const now=Date.now();
   if(now-lastActivityRef.current>=idleExpiryMs){void expire();return;}
   lastActivityRef.current=now;
   setWarning(false);
   void touch();
  };
  const validate=async()=>{
   if(expired||inFlight)return;
   setChecking(true);
   try{
    const result=await supabase.rpc('matmove_admin_session_valid');
    if(result.error||result.data!==true){await expire();return;}
   }catch{await expire();}
   finally{setChecking(false);}
  };
  const onVisibility=()=>{if(document.visibilityState==='visible')void validate();};
  window.addEventListener('pointerdown',activity,{passive:true});
  window.addEventListener('keydown',activity);
  window.addEventListener('touchstart',activity,{passive:true});
  window.addEventListener('wheel',activity,{passive:true});
  document.addEventListener('visibilitychange',onVisibility);
  const idleTimer=window.setInterval(()=>{
   const idle=Date.now()-lastActivityRef.current;
   if(idle>=idleExpiryMs){void expire();return;}
   setWarning(idle>=idleWarningMs);
  },1000);
  const validateTimer=window.setInterval(()=>void validate(),5000);
  return()=>{
   window.removeEventListener('pointerdown',activity);
   window.removeEventListener('keydown',activity);
   window.removeEventListener('touchstart',activity);
   window.removeEventListener('wheel',activity);
   document.removeEventListener('visibilitychange',onVisibility);
   window.clearInterval(idleTimer);window.clearInterval(validateTimer);
  };
 },[]);
 async function continueSession(){
  setChecking(true);
  try{
   const result=await supabase.rpc('matmove_admin_session_touch',{
    p_device_label:adminDeviceLabel(),
    p_user_agent:typeof navigator!=='undefined'?navigator.userAgent:'',
   });
   if(result.error){await supabase.auth.signOut({scope:'local'});return;}
   const now=Date.now();
   lastActivityRef.current=now;
   lastTouchRef.current=now;
   setWarning(false);
  }catch{
   await supabase.auth.signOut({scope:'local'});
  }finally{setChecking(false);}
 }
 return <>{children}{warning&&<div className="fixed inset-0 z-[250] flex items-center justify-center bg-slate-950/70 p-4"><section role="dialog" aria-modal="true" aria-labelledby="admin-idle-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"><h2 id="admin-idle-title" className="text-lg font-bold text-slate-900">Your Admin session is about to expire</h2><p className="mt-2 text-sm leading-6 text-slate-600">You have been inactive for 13 minutes. MatMove Admin will sign you out after 15 minutes of inactivity.</p><div className="mt-5 flex flex-wrap gap-3"><button type="button" disabled={checking} onClick={()=>void continueSession()} className="min-h-11 rounded-xl bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50">{checking?'Checking…':'Continue working'}</button><button type="button" disabled={checking} onClick={()=>void supabase.auth.signOut({scope:'local'})} className="min-h-11 rounded-xl border px-4 py-2 font-semibold">Sign out</button></div></section></div>}</>;
}


function AuthenticatedWorkspace({session,recovery,onRecoveryDone}:{session:any;recovery:boolean;onRecoveryDone:()=>void}) {
 const [workspace,setWorkspace]=useState<'checking'|'admin'|'fleet'|'denied'>('checking');
 const [message,setMessage]=useState('');
 const [retry,setRetry]=useState(0);
 const [adminSessionReady,setAdminSessionReady]=useState(false);
 const [fleetSessionReady,setFleetSessionReady]=useState(false);

 useEffect(()=>{
  let live=true;
  setWorkspace('checking');setMessage('');
  void (async()=>{
   const admin=await supabase.rpc('matmove_admin_me');
   if(admin.error)throw new Error('Admin access could not be verified. Connect to the internet and retry.');
   if(admin.data?.id===session.user.id&&admin.data?.is_active===true){
    if(live)setWorkspace('admin');
    return;
   }
   const fleet=await supabase.rpc('matmove_fleet_manager_me');
   if(fleet.error)throw new Error('Fleet Manager access could not be verified. The fleet security setup may not yet be available.');
   if(fleet.data?.id===session.user.id&&fleet.data?.isActive===true&&Array.isArray(fleet.data?.memberships)&&fleet.data.memberships.length>0){
    if(live)setWorkspace('fleet');
    return;
   }
   if(live){
    setMessage('This account has no active MatMove Admin or Fleet Manager assignment.');
    setWorkspace('denied');
   }
  })().catch(error=>{
   if(live){
    setMessage(error instanceof Error?error.message:'Workspace access could not be verified.');
    setWorkspace('denied');
   }
  });
  return()=>{live=false;};
 },[session.user.id,retry]);
 useEffect(()=>{if(workspace!=='admin')return;let live=true;void (async()=>{const result=await supabase.rpc('matmove_admin_session_touch',{p_device_label:adminDeviceLabel(),p_user_agent:typeof navigator!=='undefined'?navigator.userAgent:''});if(!live)return;if(result.error){setMessage(result.error.message||'Admin session could not be registered. Access remains blocked.');setWorkspace('denied');return;}setAdminSessionReady(true);})();return()=>{live=false;};},[workspace,session.user.id]);
 async function startFleetSession(){
   const membership=await supabase.rpc('matmove_fleet_manager_me');
   if(membership.error)throw new Error('Fleet Manager membership could not be checked.');
   // New invitees set their own password before their first Fleet session.
   if(membership.data?.requiresPasswordSetup===true)return;
   const result=await supabase.rpc('matmove_fleet_session_touch',{
    p_device_label:adminDeviceLabel(),
    p_user_agent:typeof navigator!=='undefined'?navigator.userAgent:'',
   });
   if(result.error)throw new Error(result.error.message||'Fleet Manager session could not be registered. Access remains blocked.');
  }
  useEffect(()=>{
   if(workspace!=='fleet'){setFleetSessionReady(false);return;}
   let live=true;
   void startFleetSession().then(()=>{
    if(live)setFleetSessionReady(true);
   }).catch(error=>{
    if(live){
     setMessage(error instanceof Error?error.message:'Fleet Manager session could not be registered.');
     setWorkspace('denied');
    }
   });
   return()=>{live=false;};
  },[workspace,session.user.id]);

 if(workspace==='checking')return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Checking your MatMove workspace…</div>;
 if(workspace==='denied')return <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4"><section className="w-full max-w-lg rounded-2xl border bg-white p-6 shadow-xl"><h1 className="text-xl font-bold text-slate-950">Workspace access unavailable</h1><p role="alert" className="mt-3 rounded-xl bg-amber-50 p-3 text-sm leading-6 text-amber-900">{message}</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={()=>setRetry(value=>value+1)} className="min-h-11 rounded-xl bg-emerald-700 px-4 font-bold text-white">Retry access check</button><button type="button" onClick={()=>void supabase.auth.signOut({scope:'local'})} className="min-h-11 rounded-xl border px-4 font-semibold">Sign out</button></div></section></div>;

 if(workspace==='admin')return adminSessionReady?<AdminSessionGuard><Console key={session.user.id} session={session} recovery={recovery} onRecoveryDone={onRecoveryDone}/></AdminSessionGuard>:<AdminSyncScreen label="Registering your Admin session…"/>;

 return fleetSessionReady
   ? <Suspense fallback={<AdminSyncScreen label="Preparing your Fleet Manager workspace…"/>}><FleetManagerConsole recovery={recovery} onRecoveryDone={onRecoveryDone}/></Suspense>
   : <AdminSyncScreen label="Registering your Fleet Manager session…"/>;
}

export default function App(){
 const [session,setSession]=useState<any>(null),[loading,setLoading]=useState(true),[recoveryUser,setRecoveryUser]=useState<string|null>(null);
 const [linkError]=useState(()=>window.location.pathname==='/reset-password'&&hasRecoveryLinkError(window.location.search,window.location.hash));
 useEffect(()=>{
  let live=true,sequence=0;
  const remember=(id:string)=>{try{sessionStorage.setItem(recoveryKey,JSON.stringify({id,until:Date.now()+3600000}));}catch{/* Current tab can finish without optional storage. */}};
  const forget=()=>{try{sessionStorage.removeItem(recoveryKey);}catch{/* Optional storage. */}};
  const apply=(next:any,event?:string)=>{
   if(!live)return;setSession(next);setLoading(false);
   if(event==='PASSWORD_RECOVERY'&&next?.user?.id&&!linkError){setRecoveryUser(next.user.id);remember(next.user.id);}
   else if(!next){setRecoveryUser(null);forget();}
   else if(window.location.pathname==='/reset-password'&&!linkError){try{if(validRecoveryMarker(sessionStorage.getItem(recoveryKey),next.user.id))setRecoveryUser(next.user.id);}catch{/* No restored recovery without its marker. */}}
  };
  // Subscribe first: PASSWORD_RECOVERY must not be missed while getSession initializes.
  const {data:{subscription}}=supabase.auth.onAuthStateChange((event,next)=>{sequence++;apply(next,event);});
  const started=sequence;void supabase.auth.getSession().then(({data,error})=>{if(live&&sequence===started)apply(error?null:data.session);}).catch(()=>{if(live&&sequence===started)apply(null);});
  return()=>{live=false;subscription.unsubscribe();};
 },[linkError]);
 function recovered(){try{sessionStorage.removeItem(recoveryKey);}catch{/* Optional storage. */}setRecoveryUser(null);}
 if(loading)return <AdminSyncScreen label="Checking your secure sign-in…"/>;
 const resetPath=window.location.pathname==='/reset-password',recovery=!!session&&recoveryUser===session.user.id;
 const invalid=resetPath&&(linkError||!recovery);
 return <BrowserRouter>{invalid?<LoginPage recoveryError="This password reset link is expired, incomplete or already used. Request a new link below."/>:session?<AuthenticatedWorkspace session={session} recovery={recovery} onRecoveryDone={recovered}/>:<LoginPage/>}</BrowserRouter>;
}
