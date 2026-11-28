import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Building2, CarFront, Users, Route, MapPin, LogOut, RefreshCw, Plus, ShieldCheck } from 'lucide-react';
import { supabase } from '@/lib/supabase';

type Membership = {
  membershipId: string; fleetId: string; fleetCode: string; fleetName: string;
  fleetKind: string; fleetStatus: string; requiresPasswordSetup?: boolean;
};
type Vehicle = {
  id: string; fleet_id: string; registration_number: string; vehicle_type: string;
  make?: string | null; model?: string | null; colour?: string | null; status: string;
};
type Driver = {
  assignmentId: string; driverId: string; name: string; phone?: string | null;
  isOnline: boolean; latitude?: number | null; longitude?: number | null;
  registrationNumber: string; vehicleType: string; activeBookingId?: string | null;
};
type Trip = {
  bookingId: string; driverName: string; registrationNumber: string; pickup: string;
  destination: string; status: string; createdAt: string; fareSle?: number | null;
  driverEarningsSle?: number | null;
};
type DriverInvite = {
  id: string; status: string; driver_phone_snapshot: string; vehicle_id: string;
  created_at: string; responded_at?: string | null;
};
const money = (value?:number|null) => value==null ? '—' : 'SLE ' + Number(value).toLocaleString('en-SL',{minimumFractionDigits:2,maximumFractionDigits:2});
const fleetTabs = [['overview','Overview'],['vehicles','Vehicles'],['drivers','Drivers'],['trips','Trips'],['reports','Reports']] as const;
function downloadFleetCsv(filename:string,headers:string[],rows:(string|number|null|undefined)[][]) {
  const escape = (value:any) => '"' + String(value ?? '').replace(/"/g,'""') + '"';
  const csv = [headers,...rows].map(row=>row.map(escape).join(',')).join('\\r\\n');
  const blob = new Blob([csv],{type:'text/csv;charset=utf-8;'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
}

export default function FleetManagerConsole({recovery=false,onRecoveryDone=()=>{}}:{recovery?:boolean;onRecoveryDone?:()=>void}) {
  const [memberships,setMemberships] = useState<Membership[]>([]);
  const [selectedFleetId,setSelectedFleetId] = useState('');
  const [managerId,setManagerId] = useState('');
  const [setupRequired,setSetupRequired] = useState(false);
  const [initialLoading,setInitialLoading] = useState(true);
  const [initialError,setInitialError] = useState('');
  const [newPassword,setNewPassword] = useState('');
  const [confirmPassword,setConfirmPassword] = useState('');
  const [passwordBusy,setPasswordBusy] = useState(false);

  const loadManager = useCallback(async () => {
    setInitialLoading(true);setInitialError('');
    try {
      const result = await supabase.rpc('matmove_fleet_manager_me');
      if(result.error)throw result.error;
      const rows = Array.isArray(result.data?.memberships) ? result.data.memberships as Membership[] : [];
      if(result.data?.id==null || rows.length===0 || result.data?.isActive!==true) {
        throw new Error('This account has no active Fleet Manager assignment. Contact the MatMove owner.');
      }
      setManagerId(result.data.id);
      setMemberships(rows);
      setSelectedFleetId(current=>current && rows.some(row=>row.fleetId===current)?current:rows[0].fleetId);
      setSetupRequired(result.data.requiresPasswordSetup===true || recovery);
    } catch(e) {
      setInitialError(e instanceof Error?e.message:'Fleet Manager access could not be verified.');
    } finally {
      setInitialLoading(false);
    }
  },[recovery]);

  useEffect(()=>{void loadManager();},[loadManager]);

  async function saveFirstPassword(event:React.FormEvent) {
    event.preventDefault();
    setInitialError('');
    if(newPassword.length<12){setInitialError('Use at least 12 characters for your new password.');return;}
    if(newPassword!==confirmPassword){setInitialError('The passwords do not match.');return;}
    setPasswordBusy(true);
    try {
      const updated=await supabase.auth.updateUser({password:newPassword});
      if(updated.error)throw updated.error;
      const completed=await supabase.rpc('matmove_fleet_complete_password_setup');
      if(completed.error)throw completed.error;
      const touch=await supabase.rpc('matmove_fleet_session_touch',{
        p_device_label:typeof navigator!=='undefined'?navigator.userAgent.slice(0,120):'Browser',
        p_user_agent:typeof navigator!=='undefined'?navigator.userAgent:''
      });
      if(touch.error)throw touch.error;
      setNewPassword('');setConfirmPassword('');setSetupRequired(false);
      onRecoveryDone();
      await loadManager();
    } catch(e) {
      setInitialError(e instanceof Error?e.message:'Your Fleet Manager password could not be updated.');
    } finally {
      setPasswordBusy(false);
    }
  }

  if(initialLoading)return <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600">Checking your Fleet Manager access…</div>;
  if(initialError && !memberships.length)return <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4"><section className="w-full max-w-lg rounded-2xl border bg-white p-6"><h1 className="text-xl font-bold">Fleet access unavailable</h1><p role="alert" className="mt-3 rounded-xl bg-red-50 p-3 text-sm text-red-800">{initialError}</p><button type="button" onClick={()=>void supabase.auth.signOut({scope:'local'})} className="mt-4 min-h-11 rounded-xl border px-4 text-sm font-bold">Sign out</button></section></div>;

  if(setupRequired) return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <section className="w-full max-w-lg rounded-2xl border bg-white p-6 shadow-xl">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><ShieldCheck size={24}/></span><div><h1 className="text-xl font-black">Set up your Fleet Manager account</h1><p className="text-sm text-slate-500">Create your own secure password before managing fleet operations.</p></div></div>
        {initialError&&<p role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{initialError}</p>}
        <form onSubmit={saveFirstPassword} className="mt-5 space-y-3">
          <label className="block text-sm font-semibold">New password<input type="password" autoComplete="new-password" minLength={12} required value={newPassword} onChange={e=>setNewPassword(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border px-3 font-normal"/></label>
          <label className="block text-sm font-semibold">Confirm password<input type="password" autoComplete="new-password" minLength={12} required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)} className="mt-1 min-h-12 w-full rounded-xl border px-3 font-normal"/></label>
          <button disabled={passwordBusy} className="min-h-11 w-full rounded-xl bg-emerald-700 px-4 font-bold text-white disabled:opacity-50">{passwordBusy?'Saving secure password…':'Save password and continue'}</button>
        </form>
        <button type="button" onClick={()=>void supabase.auth.signOut({scope:'local'})} className="mt-3 min-h-10 w-full rounded-xl border px-4 text-sm font-semibold">Sign out</button>
      </section>
    </div>
  );

  return <FleetSessionGuard><FleetManagerWorkspace
    managerId={managerId}
    memberships={memberships}
    selectedFleetId={selectedFleetId}
    onSelectFleet={setSelectedFleetId}
    onSignOut={()=>void supabase.auth.signOut({scope:'local'})}
  /></FleetSessionGuard>;
}

function FleetSessionGuard({children}:{children:ReactNode}) {
  const [warning,setWarning]=useState(false);
  const [checking,setChecking]=useState(false);
  const activityRef=useRef(Date.now());
  const touchRef=useRef(Date.now());
  useEffect(()=>{
    let inFlight=false,expired=false;
    const idleWarning=13*60*1000,idleLimit=15*60*1000;
    const signOut=async()=>{
      if(expired)return;expired=true;
      await supabase.auth.signOut({scope:'local'});
    };
    const touch=async(force=false)=>{
      if(inFlight||expired||(!force&&Date.now()-touchRef.current<45000))return;
      inFlight=true;
      try{
        const result=await supabase.rpc('matmove_fleet_session_touch',{
          p_device_label:typeof navigator!=='undefined'?navigator.userAgent.slice(0,120):'Browser',
          p_user_agent:typeof navigator!=='undefined'?navigator.userAgent:''
        });
        if(result.error){await signOut();return;}
        touchRef.current=Date.now();
      }catch{await signOut();}
      finally{inFlight=false;}
    };
    const activity=()=>{
      const now=Date.now();
      if(now-activityRef.current>=idleLimit){void signOut();return;}
      activityRef.current=now;setWarning(false);void touch();
    };
    const validate=async()=>{
      if(expired||inFlight)return;
      setChecking(true);
      try{
        const valid=await supabase.rpc('matmove_fleet_session_valid');
        if(valid.error||valid.data!==true){await signOut();return;}
      }catch{await signOut();}
      finally{setChecking(false);}
    };
    const visibility=()=>{if(document.visibilityState==='visible')void validate();};
    window.addEventListener('pointerdown',activity,{passive:true});
    window.addEventListener('keydown',activity);
    window.addEventListener('touchstart',activity,{passive:true});
    window.addEventListener('wheel',activity,{passive:true});
    document.addEventListener('visibilitychange',visibility);
    const idleTimer=window.setInterval(()=>{
      const idle=Date.now()-activityRef.current;
      if(idle>=idleLimit){void signOut();return;}
      setWarning(idle>=idleWarning);
    },1000);
    const validTimer=window.setInterval(()=>void validate(),5000);
    return ()=>{
      window.removeEventListener('pointerdown',activity);
      window.removeEventListener('keydown',activity);
      window.removeEventListener('touchstart',activity);
      window.removeEventListener('wheel',activity);
      document.removeEventListener('visibilitychange',visibility);
      window.clearInterval(idleTimer);window.clearInterval(validTimer);
    };
  },[]);
  async function continueSession(){
    setChecking(true);
    try{
      const result=await supabase.rpc('matmove_fleet_session_touch',{
        p_device_label:typeof navigator!=='undefined'?navigator.userAgent.slice(0,120):'Browser',
        p_user_agent:typeof navigator!=='undefined'?navigator.userAgent:''
      });
      if(result.error){await supabase.auth.signOut({scope:'local'});return;}
      activityRef.current=Date.now();touchRef.current=Date.now();setWarning(false);
    }catch{await supabase.auth.signOut({scope:'local'});}
    finally{setChecking(false);}
  }
  return <>{children}{warning&&<div className="fixed inset-0 z-[300] flex items-center justify-center bg-slate-950/70 p-4"><section role="dialog" aria-modal="true" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl"><h2 className="text-lg font-bold">Your Fleet Manager session is about to expire</h2><p className="mt-2 text-sm leading-6 text-slate-600">You have been inactive for 13 minutes. You will be signed out after 15 minutes of inactivity.</p><div className="mt-5 flex gap-3"><button type="button" disabled={checking} onClick={()=>void continueSession()} className="min-h-11 rounded-xl bg-emerald-700 px-4 font-bold text-white">{checking?'Checking…':'Continue working'}</button><button type="button" disabled={checking} onClick={()=>void supabase.auth.signOut({scope:'local'})} className="min-h-11 rounded-xl border px-4 font-semibold">Sign out</button></div></section></div>}</>;
}

function FleetManagerWorkspace({
  managerId,memberships,selectedFleetId,onSelectFleet,onSignOut
}:{
  managerId:string;memberships:Membership[];selectedFleetId:string;
  onSelectFleet:(id:string)=>void;onSignOut:()=>void;
}) {
  const current=memberships.find(row=>row.fleetId===selectedFleetId)||memberships[0];
  const [tab,setTab]=useState<typeof fleetTabs[number][0]>('overview');
  const [dashboard,setDashboard]=useState<any>(null);
  const [vehicles,setVehicles]=useState<Vehicle[]>([]);
  const [drivers,setDrivers]=useState<Driver[]>([]);
  const [invites,setInvites]=useState<DriverInvite[]>([]);
  const [trips,setTrips]=useState<Trip[]>([]);
  const [loading,setLoading]=useState(false);
  const [working,setWorking]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [showVehicle,setShowVehicle]=useState(false);
  const [showInvite,setShowInvite]=useState(false);
  const [registration,setRegistration]=useState('');
  const [vehicleType,setVehicleType]=useState('Keke');
  const [make,setMake]=useState('');
  const [model,setModel]=useState('');
  const [phone,setPhone]=useState('');
  const [vehicleId,setVehicleId]=useState('');

  const refresh=useCallback(async()=>{
    if(!current?.fleetId)return;
    setLoading(true);setError('');
    try{
      const [dash,vehicleRows,driverRows,tripRows,inviteRows]=await Promise.all([
        supabase.rpc('matmove_fleet_dashboard',{p_fleet_id:current.fleetId}),
        supabase.from('matmove_fleet_vehicles').select('id,fleet_id,registration_number,vehicle_type,make,model,colour,status').eq('fleet_id',current.fleetId).order('created_at',{ascending:false}),
        supabase.rpc('matmove_fleet_driver_status',{p_fleet_id:current.fleetId}),
        supabase.rpc('matmove_fleet_trips',{p_fleet_id:current.fleetId,p_limit:100}),
        supabase.from('matmove_fleet_driver_invites').select('id,status,driver_phone_snapshot,vehicle_id,created_at,responded_at').eq('fleet_id',current.fleetId).order('created_at',{ascending:false}).limit(50)
      ]);
      if(dash.error)throw dash.error;
      if(vehicleRows.error)throw vehicleRows.error;
      if(driverRows.error)throw driverRows.error;
      if(tripRows.error)throw tripRows.error;
      if(inviteRows.error)throw inviteRows.error;
      setDashboard(dash.data||null);
      setVehicles(vehicleRows.data||[]);
      setDrivers(Array.isArray(driverRows.data)?driverRows.data:[]);
      setTrips(Array.isArray(tripRows.data)?tripRows.data:[]);
      setInvites(Array.isArray(inviteRows.data)?inviteRows.data:[]);
    }catch(e){setError(e instanceof Error?e.message:'Your fleet dashboard could not be loaded.');}
    finally{setLoading(false);}
  },[current?.fleetId]);

  useEffect(()=>{void refresh();},[refresh]);

  async function addVehicle(event:React.FormEvent){
    event.preventDefault();
    setWorking(true);setError('');setNotice('');
    try{
      const auth=await supabase.auth.getUser();
      if(auth.error||!auth.data.user)throw new Error('Your Fleet Manager sign-in has expired.');
      const result=await supabase.from('matmove_fleet_vehicles').insert({
        fleet_id:current.fleetId,registration_number:registration.trim().toUpperCase(),
        vehicle_type:vehicleType,make:make.trim()||null,model:model.trim()||null,created_by:auth.data.user.id
      });
      if(result.error)throw result.error;
      setRegistration('');setMake('');setModel('');setShowVehicle(false);
      setNotice('Vehicle added to your fleet.');
      await refresh();
    }catch(e){setError(e instanceof Error?e.message:'Vehicle could not be added.');}
    finally{setWorking(false);}
  }

  async function inviteDriver(event:React.FormEvent){
    event.preventDefault();
    setWorking(true);setError('');setNotice('');
    try{
      const result=await supabase.rpc('matmove_fleet_invite_driver',{
        p_fleet_id:current.fleetId,p_vehicle_id:vehicleId,p_driver_phone:phone.trim()
      });
      if(result.error)throw result.error;
      setPhone('');setVehicleId('');setShowInvite(false);
      setNotice('Invitation sent. The Driver must accept it in the MatMove Driver app before assignment.');
      await refresh();
    }catch(e){setError(e instanceof Error?e.message:'Driver invitation could not be sent.');}
    finally{setWorking(false);}
  }

  async function endAssignment(driver:Driver){
    if(!confirm('End this Driver’s fleet assignment? This is only allowed when the Driver has no active trip.'))return;
    setWorking(true);setError('');setNotice('');
    try{
      const result=await supabase.rpc('matmove_fleet_end_driver_assignment',{
        p_assignment_id:driver.assignmentId,p_reason:'Ended by Fleet Manager'
      });
      if(result.error)throw result.error;
      setNotice('Driver assignment ended. Their MatMove Driver account remains active.');
      await refresh();
    }catch(e){setError(e instanceof Error?e.message:'Driver assignment could not be ended.');}
    finally{setWorking(false);}
  }

  return (
    <div className="min-h-screen bg-[#f4f8f7] text-slate-900">
      <header className="sticky top-0 z-20 border-b bg-white/95 px-4 py-3 backdrop-blur sm:px-7">
        <div className="mx-auto flex max-w-[1500px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-800 p-2 text-white"><Building2 size={20}/></span><div><p className="text-sm font-black tracking-wide">MATMOVE FLEET</p><p className="text-[11px] text-slate-500">Partner operations workspace</p></div></div>
          <div className="flex items-center gap-2">
            {memberships.length>1&&<select value={current?.fleetId||''} onChange={e=>{onSelectFleet(e.target.value);setTab('overview');}} className="min-h-10 max-w-[230px] rounded-xl border bg-white px-3 text-xs font-semibold">{memberships.map(row=><option key={row.fleetId} value={row.fleetId}>{row.fleetName}</option>)}</select>}
            <button type="button" onClick={()=>void refresh()} disabled={loading} className="min-h-10 rounded-lg border px-3 text-sm font-bold"><RefreshCw size={15}/></button>
            <button type="button" onClick={onSignOut} className="inline-flex min-h-10 items-center gap-2 rounded-lg border px-3 text-sm font-bold"><LogOut size={15}/>Sign out</button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1500px] px-4 py-6 sm:px-7">
        <div className="mb-5"><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">{current?.fleetKind==='internal'?'Internal fleet':'Partner fleet'} · {current?.fleetCode}</p><h1 className="mt-1 text-2xl font-black">{current?.fleetName||'My fleet'}</h1><p className="mt-1 text-sm text-slate-500">You can only access the fleet organisations assigned to your manager account.</p></div>
        {error&&<p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        {notice&&<p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Metric icon={<CarFront size={18}/>} label="Vehicles" value={dashboard?.vehicles??'—'}/>
          <Metric icon={<Users size={18}/>} label="Online drivers" value={dashboard?.onlineDrivers??'—'}/>
          <Metric icon={<Route size={18}/>} label="Active trips" value={dashboard?.activeTrips??'—'}/>
          <Metric icon={<MapPin size={18}/>} label="Trips today" value={dashboard?.tripsToday??'—'}/>
        </div>
        <nav className="mb-5 flex flex-wrap gap-2 rounded-xl border bg-white p-2">{fleetTabs.map(([key,label])=><button key={key} type="button" onClick={()=>setTab(key)} className={"min-h-10 rounded-lg px-4 text-sm font-bold " + (tab===key?'bg-emerald-800 text-white':'text-slate-600 hover:bg-slate-100')}>{label}</button>)}</nav>

        {tab==='overview'&&<div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border bg-white p-5"><h2 className="font-bold">Fleet performance today</h2><div className="mt-4 space-y-3">{[['Completed trips',dashboard?.completedToday??0],['Driver earnings',money(dashboard?.driverEarningsTodaySle)],['Registered drivers',dashboard?.drivers??0],['Vehicles in maintenance',dashboard?.maintenanceVehicles??0]].map(([label,value])=><div key={String(label)} className="flex justify-between gap-3 border-b pb-2 text-sm last:border-0"><span className="text-slate-500">{label}</span><strong>{value}</strong></div>)}</div></section>
          <section className="rounded-2xl border bg-white p-5"><h2 className="font-bold">Fleet access protection</h2><p className="mt-2 text-sm leading-6 text-slate-600">This workspace is limited to your organisation. You cannot view MatMove’s internal fleet, other partners, customer accounts or MatMove platform financial controls.</p><div className="mt-4 rounded-xl bg-emerald-50 p-3 text-xs font-semibold text-emerald-800">Main Owner visibility remains company-wide. Your access does not extend beyond this fleet.</div></section>
          <section className="rounded-2xl border bg-white p-5 lg:col-span-2"><div className="flex items-center justify-between gap-3"><h2 className="font-bold">Driver availability</h2><span className="text-xs text-slate-500">GPS is shown only while a Driver is online with a fresh location update</span></div><div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{drivers.slice(0,12).map(driver=><div key={driver.assignmentId} className="rounded-xl border p-3"><div className="flex items-center justify-between gap-2"><strong className="text-sm">{driver.name}</strong><span className={"rounded-full px-2 py-1 text-[10px] font-bold " + (driver.isOnline?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-600')}>{driver.isOnline?'Online':'Offline'}</span></div><p className="mt-1 text-xs text-slate-500">{driver.registrationNumber} · {driver.vehicleType}</p><p className="mt-2 text-xs text-slate-600">{driver.isOnline&&driver.latitude!=null&&driver.longitude!=null?Number(driver.latitude).toFixed(4)+', '+Number(driver.longitude).toFixed(4):'Location not available'}</p></div>)}{drivers.length===0&&<p className="text-sm text-slate-500">No Drivers have accepted fleet invitations yet.</p>}</div></section>
        </div>}

        {tab==='vehicles'&&<section className="rounded-2xl border bg-white p-5"><Toolbar title="My vehicles" onClick={()=>setShowVehicle(true)} action="Add vehicle"/><div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-3">Registration</th><th>Type</th><th>Make / Model</th><th>Status</th></tr></thead><tbody>{vehicles.map(v=><tr key={v.id} className="border-b last:border-0"><td className="py-3 font-bold">{v.registration_number}</td><td>{v.vehicle_type}</td><td>{[v.make,v.model].filter(Boolean).join(' ')||'—'}</td><td><Status value={v.status}/></td></tr>)}</tbody></table></div>{vehicles.length===0&&<Empty text="No vehicles registered in this fleet yet."/ >}</section>}

        {tab==='drivers'&&<section className="rounded-2xl border bg-white p-5"><Toolbar title="Assigned Drivers" onClick={()=>setShowInvite(true)} action="Invite Driver"/><div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-3">Driver</th><th>Vehicle</th><th>Status</th><th>Location</th><th>Action</th></tr></thead><tbody>{drivers.map(d=><tr key={d.assignmentId} className="border-b last:border-0"><td className="py-3"><strong>{d.name||'Driver'}</strong><p className="text-xs text-slate-500">{d.phone||'—'}</p></td><td>{d.registrationNumber}<p className="text-xs text-slate-500">{d.vehicleType}</p></td><td><Status value={d.isOnline?'online':'offline'}/></td><td className="text-xs">{d.isOnline&&d.latitude!=null&&d.longitude!=null?Number(d.latitude).toFixed(4)+', '+Number(d.longitude).toFixed(4):'Hidden while offline'}</td><td><button type="button" disabled={working||!!d.activeBookingId} onClick={()=>void endAssignment(d)} className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-bold text-red-700 disabled:opacity-40">End assignment</button></td></tr>)}</tbody></table></div>{drivers.length===0&&<Empty text="Invite an approved MatMove Driver by their registered phone number. They choose whether to accept."/ >}
          <div className="mt-6 border-t pt-4">
            <h3 className="mb-3 font-bold">Driver invitations</h3>
            <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-3">Driver phone</th><th>Vehicle</th><th>Sent</th><th>Status</th></tr></thead><tbody>{invites.map(invite=>{const vehicle=vehicles.find(row=>row.id===invite.vehicle_id);return <tr key={invite.id} className="border-b last:border-0"><td className="py-3 font-semibold">{invite.driver_phone_snapshot}</td><td>{vehicle?.registration_number||'Vehicle unavailable'}<p className="text-xs text-slate-500">{vehicle?.vehicle_type||''}</p></td><td className="text-xs">{new Date(invite.created_at).toLocaleString()}</td><td><Status value={invite.status}/></td></tr>;})}</tbody></table></div>
            {invites.length===0&&<Empty text="No driver invitations have been sent for this fleet yet."/ >}
          </div>
        </section>}

        {tab==='reports'&&<section className="rounded-2xl border bg-white p-5">
          <h2 className="font-bold">Fleet reports</h2>
          <p className="mt-1 text-sm text-slate-500">Reports include only your selected fleet’s vehicles, assigned Drivers and recorded trips.</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <ReportMetric label="Trips today" value={String(dashboard?.tripsToday??0)}/>
            <ReportMetric label="Completed today" value={String(dashboard?.completedToday??0)}/>
            <ReportMetric label="Driver earnings today" value={money(dashboard?.driverEarningsTodaySle)}/>
          </div>
          <div className="mt-5 rounded-xl border p-4">
            <h3 className="font-bold">Download fleet records</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" disabled={!trips.length} onClick={()=>downloadFleetCsv(current.fleetCode+'-trips.csv',['Booking','Date','Driver','Vehicle','Pickup','Destination','Status','Fare SLE','Driver earnings SLE'],trips.map(t=>[t.bookingId,t.createdAt,t.driverName,t.registrationNumber,t.pickup,t.destination,t.status,t.fareSle,t.driverEarningsSle]))} className="min-h-10 rounded-lg bg-emerald-800 px-4 text-sm font-bold text-white disabled:opacity-50">Export trips CSV</button>
              <button type="button" disabled={!vehicles.length} onClick={()=>downloadFleetCsv(current.fleetCode+'-vehicles.csv',['Registration','Type','Make','Model','Colour','Status'],vehicles.map(v=>[v.registration_number,v.vehicle_type,v.make,v.model,v.colour,v.status]))} className="min-h-10 rounded-lg border px-4 text-sm font-bold disabled:opacity-50">Export vehicles CSV</button>
              <button type="button" disabled={!drivers.length} onClick={()=>downloadFleetCsv(current.fleetCode+'-drivers.csv',['Driver','Phone','Vehicle','Availability','Active trip'],drivers.map(d=>[d.name,d.phone,d.registrationNumber+' · '+d.vehicleType,d.isOnline?'online':'offline',d.activeBookingId]))} className="min-h-10 rounded-lg border px-4 text-sm font-bold disabled:opacity-50">Export drivers CSV</button>
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-500">CSV downloads are limited to this fleet. Platform-wide financial reports remain restricted to MatMove Main Admin.</p>
        </section>}
\n        {tab==='trips'&&<section className="rounded-2xl border bg-white p-5"><Toolbar title="Fleet trips" onClick={()=>void refresh()} action="Refresh"/><div className="overflow-x-auto"><table className="w-full min-w-[820px] text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-3">Date</th><th>Driver / Vehicle</th><th>Route</th><th>Status</th><th>Fare</th><th>Driver earnings</th></tr></thead><tbody>{trips.map(t=><tr key={t.bookingId} className="border-b last:border-0"><td className="py-3 text-xs">{new Date(t.createdAt).toLocaleString()}</td><td><strong>{t.driverName}</strong><p className="text-xs text-slate-500">{t.registrationNumber}</p></td><td className="text-xs"><div className="max-w-[300px] truncate">{t.pickup} → {t.destination}</div></td><td><Status value={t.status}/></td><td>{money(t.fareSle)}</td><td>{money(t.driverEarningsSle)}</td></tr>)}</tbody></table></div>{trips.length===0&&<Empty text="Trips appear after a fleet-assigned Driver accepts a MatMove booking."/ >}</section>}
      </main>

      {showVehicle&&<Modal title="Add vehicle" onClose={()=>setShowVehicle(false)}><form onSubmit={addVehicle} className="space-y-3"><Field label="Registration number" value={registration} onChange={setRegistration} placeholder="e.g. AAE 123" required/><label className="block text-sm font-semibold">Vehicle category<select value={vehicleType} onChange={e=>setVehicleType(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3"><option>Keke</option><option>Car</option><option>Motorbike</option><option>SUV</option><option>Van</option><option>Mini Bus</option><option>Bus</option></select></label><div className="grid grid-cols-2 gap-3"><Field label="Make" value={make} onChange={setMake} placeholder="Toyota"/><Field label="Model" value={model} onChange={setModel} placeholder="Corolla"/></div><Submit busy={working} label="Save vehicle"/></form></Modal>}
      {showInvite&&<Modal title="Invite Driver" onClose={()=>setShowInvite(false)}><form onSubmit={inviteDriver} className="space-y-3"><p className="text-sm leading-6 text-slate-600">Enter the Driver’s registered MatMove phone number. Their MatMove Driver app will show the invitation, and they must accept before becoming part of this fleet.</p><Field label="Registered phone number" value={phone} onChange={setPhone} placeholder="+232 76 000 000" required/><label className="block text-sm font-semibold">Fleet vehicle<select required value={vehicleId} onChange={e=>setVehicleId(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3"><option value="">Select vehicle</option>{vehicles.filter(v=>v.status==='active').map(v=><option key={v.id} value={v.id}>{v.registration_number} · {v.vehicle_type}</option>)}</select></label><Submit busy={working} label="Send invitation"/></form></Modal>}
    </div>
  );
}

function ReportMetric({label,value}:{label:string;value:string}){
  return <div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-black">{value}</p></div>;
}
function Metric({icon,label,value}:{icon:ReactNode;label:string;value:string|number}){
  return <div className="flex items-center gap-3 rounded-2xl border bg-white p-4"><span className="rounded-xl bg-emerald-50 p-3 text-emerald-700">{icon}</span><div><p className="text-xs text-slate-500">{label}</p><p className="text-2xl font-black tabular-nums">{value}</p></div></div>;
}
function Toolbar({title,action,onClick}:{title:string;action:string;onClick:()=>void}){
  return <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{title}</h3><button type="button" onClick={onClick} className="min-h-10 rounded-lg border px-3 text-sm font-bold">{action}</button></div>;
}
function Status({value}:{value:string}){
  const positive=['active','online','completed','accepted'].includes(value);
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold capitalize " + (positive?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-600')}>{value.replace(/_/g, ' ')}</span>;
}
function Empty({text}:{text:string}){return <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">{text}</p>;}
function Modal({title,children,onClose}:{title:string;children:ReactNode;onClose:()=>void}){
  return <div className="fixed inset-0 z-[180] flex items-center justify-center bg-slate-950/50 p-4"><div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500">✕</button></div>{children}</div></div>;
}
function Field({label,value,onChange,placeholder,type='text',required=false}:{label:string;value:string;onChange:(value:string)=>void;placeholder:string;type?:string;required?:boolean}){
  return <label className="block text-sm font-semibold">{label}<input type={type} required={required} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"/></label>;
}
function Submit({busy,label}:{busy:boolean;label:string}){
  return <button disabled={busy} className="mt-2 min-h-11 w-full rounded-xl bg-emerald-700 px-4 font-bold text-white disabled:opacity-50">{busy?'Saving…':label}</button>;
}
