import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Building2, CarFront, Users, MapPin, Plus, RefreshCw, PauseCircle, PlayCircle } from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import { supabase } from '@/lib/supabase';
import { adminFetch } from '@/lib/adminFetch';
import { useAdminAccess } from '@/lib/adminAccess';

type Fleet = {
  id: string; fleet_code: string; name: string; fleet_kind: 'internal' | 'partner';
  status: 'active' | 'suspended' | 'closed'; contact_name?: string | null;
  contact_email?: string | null; contact_phone?: string | null; city?: string | null;
  created_at: string;
};
type Vehicle = {
  id: string; fleet_id: string; registration_number: string; vehicle_type: string;
  make?: string | null; model?: string | null; colour?: string | null; status: string;
};
type Manager = {
  id: string; fleet_id: string; user_id: string; email?: string | null; full_name?: string | null;
  phone?: string | null; status: string; requires_password_setup: boolean;
};
type InviteRow = {
  id: string; fleet_id: string; driver_id: string; vehicle_id: string;
  driver_phone_snapshot: string; status: string; created_at: string; responded_at?: string | null;
};
type DriverRow = {
  assignmentId: string; driverId: string; name: string; phone?: string | null;
  isOnline: boolean; lastSeenAt?: string | null; latitude?: number | null; longitude?: number | null;
  registrationNumber: string; vehicleType: string; vehicleStatus: string; activeBookingId?: string | null;
};
type TripRow = {
  bookingId: string; driverName: string; registrationNumber: string; serviceType: string;
  pickup: string; destination: string; status: string; createdAt: string;
  completedAt?: string | null; fareSle?: number | null; driverEarningsSle?: number | null;
};
const tabs = [
  ['overview','Overview'],['vehicles','Vehicles'],['drivers','Drivers'],['trips','Trips'],['reports','Reports'],['managers','Managers']
] as const;

function downloadFleetCsv(filename:string, headers:string[], rows:(string|number|null|undefined)[][]) {
  const escape = (value:any) => '"' + String(value ?? '').replace(/"/g,'""') + '"';
  const csv = [headers, ...rows].map(row => row.map(escape).join(',')).join('\\r\\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
const money = (value?: number | null) =>
  value == null || !Number.isFinite(Number(value))
    ? '—'
    : 'SLE ' + Number(value).toLocaleString('en-SL', {minimumFractionDigits:2,maximumFractionDigits:2});

export default function FleetManagementPage() {
  const access = useAdminAccess();
  const [fleets,setFleets] = useState<Fleet[]>([]);
  const [vehicles,setVehicles] = useState<Vehicle[]>([]);
  const [managers,setManagers] = useState<Manager[]>([]);
  const [assignments,setAssignments] = useState<any[]>([]);
  const [invitations,setInvitations] = useState<InviteRow[]>([]);
  const [drivers,setDrivers] = useState<DriverRow[]>([]);
  const [trips,setTrips] = useState<TripRow[]>([]);
  const [selectedFleetId,setSelectedFleetId] = useState('');
  const [tab,setTab] = useState<typeof tabs[number][0]>('overview');
  const [loading,setLoading] = useState(true);
  const [working,setWorking] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');
  const [showCreate,setShowCreate] = useState(false);
  const [showVehicle,setShowVehicle] = useState(false);
  const [showDriver,setShowDriver] = useState(false);
  const [showManager,setShowManager] = useState(false);
  const [fleetName,setFleetName] = useState('');
  const [fleetKind,setFleetKind] = useState<'internal'|'partner'>('partner');
  const [fleetCity,setFleetCity] = useState('Freetown');
  const [fleetContact,setFleetContact] = useState('');
  const [fleetEmail,setFleetEmail] = useState('');
  const [fleetPhone,setFleetPhone] = useState('');
  const [registration,setRegistration] = useState('');
  const [vehicleType,setVehicleType] = useState('Keke');
  const [vehicleMake,setVehicleMake] = useState('');
  const [vehicleModel,setVehicleModel] = useState('');
  const [vehicleColour,setVehicleColour] = useState('');
  const [driverPhone,setDriverPhone] = useState('');
  const [driverVehicleId,setDriverVehicleId] = useState('');
  const [managerEmail,setManagerEmail] = useState('');

  const selectedFleet = fleets.find(fleet => fleet.id === selectedFleetId) || null;
  const fleetVehicles = useMemo(()=>vehicles.filter(vehicle=>vehicle.fleet_id===selectedFleetId),[vehicles,selectedFleetId]);
  const fleetManagers = useMemo(()=>managers.filter(manager=>manager.fleet_id===selectedFleetId),[managers,selectedFleetId]);
  const fleetAssignments = useMemo(()=>assignments.filter(item=>item.fleet_id===selectedFleetId),[assignments,selectedFleetId]);
  const fleetInvitations = useMemo(()=>invitations.filter(item=>item.fleet_id===selectedFleetId),[invitations,selectedFleetId]);
  const onlineDrivers = drivers.filter(driver=>driver.isOnline).length;

  const refresh = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const response = await adminFetch('/api/admin-staff?view=fleet');
      const body = await response.json();
      if (!response.ok || !Array.isArray(body.fleets)) throw new Error(body.error || 'Fleet organisations could not be loaded.');
      setFleets(body.fleets);
      setVehicles(Array.isArray(body.vehicles)?body.vehicles:[]);
      setManagers(Array.isArray(body.managers)?body.managers:[]);
      setAssignments(Array.isArray(body.assignments)?body.assignments:[]);
      setInvitations(Array.isArray(body.invitations)?body.invitations:[]);
      setSelectedFleetId(current => current && body.fleets.some((fleet:Fleet)=>fleet.id===current)
        ? current
        : body.fleets[0]?.id || '');
    } catch(e) {
      setError(e instanceof Error?e.message:'Fleet organisations could not be loaded.');
    } finally {
      setLoading(false);
    }
  },[]);

  useEffect(()=>{void refresh();},[refresh]);

  const loadFleetDetails = useCallback(async () => {
    if(!selectedFleetId){setDrivers([]);setTrips([]);return;}
    try {
      const [driverResult,tripResult]=await Promise.all([
        supabase.rpc('matmove_fleet_driver_status',{p_fleet_id:selectedFleetId}),
        supabase.rpc('matmove_fleet_trips',{p_fleet_id:selectedFleetId,p_limit:100})
      ]);
      if(driverResult.error)throw driverResult.error;
      if(tripResult.error)throw tripResult.error;
      setDrivers(Array.isArray(driverResult.data)?driverResult.data:[]);
      setTrips(Array.isArray(tripResult.data)?tripResult.data:[]);
    } catch(e) {
      setError(e instanceof Error?e.message:'Fleet activity could not be loaded.');
    }
  },[selectedFleetId]);

  useEffect(()=>{void loadFleetDetails();},[loadFleetDetails]);

  async function run(action:()=>Promise<void>, success?:string){
    setWorking(true);setError('');setNotice('');
    try{await action();if(success)setNotice(success);await refresh();await loadFleetDetails();}
    catch(e){setError(e instanceof Error?e.message:'Fleet action could not be completed.');}
    finally{setWorking(false);}
  }

  async function createFleet(event:React.FormEvent){
    event.preventDefault();
    await run(async()=>{
      const result=await supabase.rpc('matmove_fleet_create',{
        p_name:fleetName.trim(),p_fleet_kind:fleetKind,p_contact_name:fleetContact.trim()||null,
        p_contact_email:fleetEmail.trim()||null,p_contact_phone:fleetPhone.trim()||null,
        p_address:null,p_city:fleetCity.trim()||null
      });
      if(result.error)throw result.error;
      setSelectedFleetId(result.data?.id||'');
      setFleetName('');setFleetContact('');setFleetEmail('');setFleetPhone('');
      setShowCreate(false);
    },'Fleet organisation created.');
  }

  async function addVehicle(event:React.FormEvent){
    event.preventDefault();
    if(!selectedFleetId)throw new Error('Select a fleet first.');
    await run(async()=>{
      const result=await supabase.from('matmove_fleet_vehicles').insert({
        fleet_id:selectedFleetId,registration_number:registration.trim().toUpperCase(),vehicle_type:vehicleType,
        make:vehicleMake.trim()||null,model:vehicleModel.trim()||null,colour:vehicleColour.trim()||null,
        created_by:access?.id
      });
      if(result.error)throw result.error;
      setRegistration('');setVehicleMake('');setVehicleModel('');setVehicleColour('');setShowVehicle(false);setTab('vehicles');
    },'Vehicle added to the selected fleet.');
  }

  async function inviteDriver(event:React.FormEvent){
    event.preventDefault();
    if(!selectedFleetId||!driverVehicleId)throw new Error('Select a vehicle for this Driver.');
    await run(async()=>{
      const result=await supabase.rpc('matmove_fleet_invite_driver',{
        p_fleet_id:selectedFleetId,p_vehicle_id:driverVehicleId,p_driver_phone:driverPhone.trim()
      });
      if(result.error)throw result.error;
      setDriverPhone('');setDriverVehicleId('');setShowDriver(false);setTab('drivers');
    },'Driver invitation created. The Driver must accept it in the MatMove Driver app before assignment.');
  }

  async function inviteManager(event:React.FormEvent){
    event.preventDefault();
    if(!selectedFleetId)throw new Error('Select a fleet first.');
    await run(async()=>{
      const response=await adminFetch('/api/admin-staff?view=fleet',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'inviteManager',fleetId:selectedFleetId,email:managerEmail.trim()})
      });
      const body=await response.json();
      if(!response.ok)throw new Error(body.error||'Fleet Manager could not be invited.');
      setManagerEmail('');setShowManager(false);setTab('managers');
      setNotice(body.message||'Fleet Manager membership saved.');
    });
  }

  async function managerStatus(manager:Manager,status:'active'|'suspended'|'removed'){
    await run(async()=>{
      const response=await adminFetch('/api/admin-staff?view=fleet',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'changeManagerStatus',fleetId:selectedFleetId,membershipId:manager.id,status})
      });
      const body=await response.json();if(!response.ok)throw new Error(body.error||'Fleet Manager access could not be changed.');
    },status==='removed'?'Fleet Manager removed.':'Fleet Manager status updated.');
  }

  async function fleetStatus(status:'active'|'suspended'|'closed'){
    if(!selectedFleet)return;
    await run(async()=>{
      const response=await adminFetch('/api/admin-staff?view=fleet',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'changeFleetStatus',fleetId:selectedFleetId,status})
      });
      const body=await response.json();if(!response.ok)throw new Error(body.error||'Fleet status could not be changed.');
    },'Fleet marked ' + status + '.');
  }

  if(!access?.is_owner) return <AdminLayout title="Fleet Management"><p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">Only the Main Owner can manage fleet organisations.</p></AdminLayout>;

  return (
    <AdminLayout title="Fleet Management" subtitle="Manage MatMove internal operations and isolated partner fleet organisations">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><p className="text-sm text-slate-600">Your company-wide fleet control centre. Partner managers only see the organisations assigned to them.</p></div>
        <div className="flex gap-2">
          <Link to="/fleet-preview" className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold">View design preview</Link>
          <button type="button" onClick={()=>void refresh()} disabled={loading||working} className="inline-flex min-h-11 items-center gap-2 rounded-xl border bg-white px-4 text-sm font-bold"><RefreshCw size={15}/>Refresh</button>
          <button type="button" onClick={()=>setShowCreate(true)} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white"><Plus size={16}/>Create fleet</button>
        </div>
      </div>
      {error&&<p role="alert" className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      {notice&&<p role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}

      {showCreate&&<form onSubmit={createFleet} className="mb-5 rounded-2xl border bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between"><h2 className="font-bold">Create fleet organisation</h2><button type="button" onClick={()=>setShowCreate(false)} className="text-sm text-slate-500">Close</button></div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm font-semibold text-slate-700">Organisation name<input required minLength={2} maxLength={120} value={fleetName} onChange={e=>setFleetName(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"/></label>
          <label className="text-sm font-semibold text-slate-700">Fleet type<select value={fleetKind} onChange={e=>setFleetKind(e.target.value as 'internal'|'partner')} className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3 font-normal"><option value="internal">MatMove internal fleet</option><option value="partner">Partner fleet</option></select></label>
          <label className="text-sm font-semibold text-slate-700">City<input value={fleetCity} onChange={e=>setFleetCity(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"/></label>
          <label className="text-sm font-semibold text-slate-700">Contact person<input value={fleetContact} onChange={e=>setFleetContact(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"/></label>
          <label className="text-sm font-semibold text-slate-700">Contact email<input type="email" value={fleetEmail} onChange={e=>setFleetEmail(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"/></label>
          <label className="text-sm font-semibold text-slate-700">Contact phone<input type="tel" value={fleetPhone} onChange={e=>setFleetPhone(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"/></label>
        </div>
        <button disabled={working} className="mt-4 min-h-11 rounded-xl bg-emerald-700 px-5 font-bold text-white disabled:opacity-50">{working?'Creating…':'Create organisation'}</button>
      </form>}

      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Metric icon={<Building2 size={18}/>} label="Fleet organisations" value={fleets.length}/>
        <Metric icon={<CarFront size={18}/>} label="Vehicles registered" value={vehicles.length}/>
        <Metric icon={<Users size={18}/>} label="Active Driver assignments" value={assignments.filter(row=>row.status==='active').length}/>
        <Metric icon={<MapPin size={18}/>} label="Selected fleet online drivers" value={onlineDrivers}/>
      </div>

      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)]">
        <section className="rounded-2xl border bg-white p-3">
          <div className="mb-2 flex items-center justify-between px-2"><h2 className="text-sm font-bold text-slate-900">Fleet organisations</h2><span className="text-xs text-slate-500">{fleets.length}</span></div>
          <div className="space-y-2">
            {fleets.map(fleet=><button key={fleet.id} type="button" onClick={()=>{setSelectedFleetId(fleet.id);setTab('overview');}} className={"w-full rounded-xl border p-3 text-left transition " + (fleet.id===selectedFleetId?'border-emerald-300 bg-emerald-50':'border-slate-200 hover:bg-slate-50')}>
              <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-bold">{fleet.name}</span><span className={"rounded-full px-2 py-0.5 text-[10px] font-bold " + (fleet.status==='active'?'bg-emerald-100 text-emerald-800':'bg-amber-100 text-amber-800')}>{fleet.status}</span></div>
              <p className="mt-1 text-xs text-slate-500">{fleet.fleet_kind==='internal'?'MatMove internal':'Partner fleet'} · {fleet.fleet_code}</p>
            </button>)}
            {!loading&&!fleets.length&&<p className="px-2 py-5 text-sm text-slate-500">No fleet organisations have been created yet.</p>}
          </div>
        </section>

        <section className="min-w-0 rounded-2xl border bg-white p-4 sm:p-5">
          {selectedFleet?<>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-xs font-bold uppercase tracking-wider text-emerald-700">{selectedFleet.fleet_kind==='internal'?'Internal fleet':'Partner fleet'} · {selectedFleet.fleet_code}</p><h2 className="mt-1 text-xl font-black text-slate-900">{selectedFleet.name}</h2><p className="mt-1 text-sm text-slate-500">{selectedFleet.city||'Location not specified'} · {selectedFleet.contact_name||'No contact person'}</p></div>
              <button type="button" disabled={working} onClick={()=>void fleetStatus(selectedFleet.status==='active'?'suspended':'active')} className="inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 text-xs font-bold">{selectedFleet.status==='active'?<PauseCircle size={15}/>:<PlayCircle size={15}/ >}{selectedFleet.status==='active'?'Suspend fleet':'Activate fleet'}</button>
            </div>
            <div className="mt-5 flex flex-wrap gap-2 border-b pb-3">{tabs.map(([key,label])=><button key={key} type="button" onClick={()=>setTab(key)} className={"min-h-10 rounded-lg px-3 text-sm font-bold " + (tab===key?'bg-emerald-700 text-white':'bg-slate-100 text-slate-600 hover:bg-slate-200')}>{label}</button>)}</div>

            {tab==='overview'&&<div className="mt-5 grid gap-4 md:grid-cols-2">
              <Summary title="Fleet summary" rows={[
                ['Vehicles',String(fleetVehicles.length)],
                ['Active vehicles',String(fleetVehicles.filter(v=>v.status==='active').length)],
                ['Assigned drivers',String(fleetAssignments.filter(a=>a.status==='active').length)],
                ['Online drivers',String(onlineDrivers)],
                ['Trips recorded',String(trips.length)]
              ]}/>
              <div className="rounded-xl border bg-slate-50 p-4"><h3 className="font-bold text-slate-900">Fleet data boundary</h3><p className="mt-2 text-sm leading-6 text-slate-600">Managers invited to this organisation will only be able to read and manage this fleet's records. They cannot open MatMove's main finance, customer governance or any other partner fleet.</p><p className="mt-3 text-xs font-semibold text-emerald-800">Main Owner retains the company-wide view.</p></div>
              <div className="md:col-span-2 rounded-xl border p-4">
                <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-slate-900">Quick actions</h3><span className="text-xs text-slate-500">Selected organisation only</span></div>
                <div className="mt-3 flex flex-wrap gap-2"><button type="button" onClick={()=>setShowVehicle(true)} className="min-h-10 rounded-lg bg-emerald-700 px-3 text-sm font-bold text-white">Add vehicle</button><button type="button" onClick={()=>setShowDriver(true)} className="min-h-10 rounded-lg border px-3 text-sm font-bold">Invite Driver</button><button type="button" onClick={()=>setShowManager(true)} className="min-h-10 rounded-lg border px-3 text-sm font-bold">Invite manager</button></div>
              </div>
            </div>}

            {tab==='vehicles'&&<div className="mt-5">
              <Toolbar title="Fleet vehicles" onClick={()=>setShowVehicle(true)} action="Add vehicle"/>
              <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-3">Registration</th><th>Category</th><th>Make / model</th><th>Status</th></tr></thead><tbody>{fleetVehicles.map(v=><tr key={v.id} className="border-b last:border-0"><td className="py-3 font-bold">{v.registration_number}</td><td>{v.vehicle_type}</td><td>{[v.make,v.model].filter(Boolean).join(' ')||'—'}</td><td><Status value={v.status}/></td></tr>)}</tbody></table></div>
              {!fleetVehicles.length&&<Empty text="No vehicles registered for this fleet yet."/>}
            </div>}

            {tab==='drivers'&&<div className="mt-5">
              <Toolbar title="Assigned Drivers" onClick={()=>setShowDriver(true)} action="Invite Driver"/>
              <div className="overflow-x-auto"><table className="w-full min-w-[780px] text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-3">Driver</th><th>Vehicle</th><th>Availability</th><th>Location</th><th>Active trip</th></tr></thead><tbody>{drivers.map(d=><tr key={d.assignmentId} className="border-b last:border-0"><td className="py-3"><div className="font-bold">{d.name||'Driver'}</div><div className="text-xs text-slate-500">{d.phone||'—'}</div></td><td>{d.registrationNumber}<div className="text-xs text-slate-500">{d.vehicleType}</div></td><td><Status value={d.isOnline?'online':'offline'}/></td><td className="text-xs">{d.isOnline&&d.latitude!=null&&d.longitude!=null?Number(d.latitude).toFixed(4)+', '+Number(d.longitude).toFixed(4):'Location hidden'}</td><td className="text-xs">{d.activeBookingId?'Active':'—'}</td></tr>)}</tbody></table></div>
              {!drivers.length&&<Empty text="No Drivers have accepted a fleet assignment yet. Invite them using their registered MatMove phone number."/>}
              <div className="mt-6 border-t pt-4">
                <h3 className="mb-3 font-bold text-slate-900">Driver invitations</h3>
                <div className="overflow-x-auto"><table className="w-full min-w-[600px] text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-3">Driver phone</th><th>Vehicle</th><th>Invitation sent</th><th>Status</th></tr></thead><tbody>{fleetInvitations.map(invite=>{const vehicle=fleetVehicles.find(v=>v.id===invite.vehicle_id);return <tr key={invite.id} className="border-b last:border-0"><td className="py-3 font-semibold">{invite.driver_phone_snapshot}</td><td>{vehicle?.registration_number||'Vehicle unavailable'}<div className="text-xs text-slate-500">{vehicle?.vehicle_type||''}</div></td><td className="text-xs">{new Date(invite.created_at).toLocaleString()}</td><td><Status value={invite.status}/></td></tr>;})}</tbody></table></div>
                {!fleetInvitations.length&&<Empty text="No invitations have been sent for this fleet."/>}
              </div>
            </div>}

            {tab==='trips'&&<div className="mt-5">
              <Toolbar title="Fleet trip history" onClick={()=>void loadFleetDetails()} action="Refresh trips"/>
              <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm"><thead><tr className="border-b text-xs text-slate-500"><th className="py-3">Date</th><th>Driver / Vehicle</th><th>Route</th><th>Status</th><th>Fare</th><th>Driver earnings</th></tr></thead><tbody>{trips.map(t=><tr key={t.bookingId} className="border-b last:border-0"><td className="py-3 text-xs">{new Date(t.createdAt).toLocaleString()}</td><td><div className="font-bold">{t.driverName}</div><div className="text-xs text-slate-500">{t.registrationNumber}</div></td><td><div className="max-w-[280px] truncate text-xs">{t.pickup} → {t.destination}</div></td><td><Status value={t.status}/></td><td>{money(t.fareSle)}</td><td>{money(t.driverEarningsSle)}</td></tr>)}</tbody></table></div>
              {!trips.length&&<Empty text="Fleet trip history will appear when a fleet-assigned Driver accepts a MatMove trip."/>}
            </div>}

            {tab==='reports'&&<div className="mt-5 space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <Summary title="Fleet activity" rows={[
                  ['Trips recorded',String(trips.length)],
                  ['Completed trips',String(trips.filter(t=>t.status==='completed').length)],
                  ['Active assignments',String(fleetAssignments.filter(a=>a.status==='active').length)]
                ]}/>
                <Summary title="Fleet assets" rows={[
                  ['Vehicles',String(fleetVehicles.length)],
                  ['Active vehicles',String(fleetVehicles.filter(v=>v.status==='active').length)],
                  ['In maintenance',String(fleetVehicles.filter(v=>v.status==='maintenance').length)]
                ]}/>
                <Summary title="Driver operations" rows={[
                  ['Assigned drivers',String(fleetAssignments.filter(a=>a.status==='active').length)],
                  ['Online drivers',String(onlineDrivers)],
                  ['Pending invitations',String(fleetInvitations.filter(i=>i.status==='pending').length)]
                ]}/>
              </div>
              <section className="rounded-xl border p-4">
                <h3 className="font-bold">Export fleet reports</h3>
                <p className="mt-1 text-sm text-slate-500">Download records for the selected fleet only. Sampled customer information is not included.</p>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button type="button" disabled={!trips.length} onClick={()=>downloadFleetCsv(selectedFleet?.fleet_code+'-trips.csv',['Booking','Date','Driver','Vehicle','Pickup','Destination','Status','Fare SLE','Driver earnings SLE'],trips.map(t=>[t.bookingId,t.createdAt,t.driverName,t.registrationNumber,t.pickup,t.destination,t.status,t.fareSle,t.driverEarningsSle]))} className="min-h-10 rounded-lg bg-emerald-800 px-4 text-sm font-bold text-white disabled:opacity-50">Export trips CSV</button>
                  <button type="button" disabled={!fleetVehicles.length} onClick={()=>downloadFleetCsv(selectedFleet?.fleet_code+'-vehicles.csv',['Registration','Type','Make','Model','Colour','Status'],fleetVehicles.map(v=>[v.registration_number,v.vehicle_type,v.make,v.model,v.colour,v.status]))} className="min-h-10 rounded-lg border px-4 text-sm font-bold disabled:opacity-50">Export vehicles CSV</button>
                  <button type="button" disabled={!fleetManagers.length} onClick={()=>downloadFleetCsv(selectedFleet?.fleet_code+'-managers.csv',['Name','Email','Phone','Status'],fleetManagers.map(m=>[m.full_name,m.email,m.phone,m.status]))} className="min-h-10 rounded-lg border px-4 text-sm font-bold disabled:opacity-50">Export managers CSV</button>
                </div>
              </section>
            </div>}
            {tab==='managers'&&<div className="mt-5">
              <Toolbar title="Fleet Managers" onClick={()=>setShowManager(true)} action="Invite manager"/>
              <div className="space-y-3">{fleetManagers.map(manager=><div key={manager.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3"><div><p className="font-bold">{manager.full_name||manager.email||'Fleet Manager'}</p><p className="text-xs text-slate-500">{manager.email} · {manager.phone||'Phone not supplied'}</p></div><div className="flex items-center gap-2"><Status value={manager.status}/>{manager.status!=='removed'&&<button type="button" disabled={working} onClick={()=>void managerStatus(manager,manager.status==='active'?'suspended':'active')} className="min-h-9 rounded-lg border px-3 text-xs font-bold">{manager.status==='active'?'Suspend':'Reactivate'}</button>}{manager.status!=='removed'&&<button type="button" disabled={working} onClick={()=>void managerStatus(manager,'removed')} className="min-h-9 rounded-lg border border-red-200 px-3 text-xs font-bold text-red-700">Remove</button>}</div></div>)}</div>
              {!fleetManagers.length&&<Empty text="No Fleet Managers assigned yet."/>}
            </div>}
          </>:<div className="py-16 text-center"><Building2 className="mx-auto text-slate-300" size={40}/><h2 className="mt-3 font-bold">Create your first fleet</h2><p className="mt-1 text-sm text-slate-500">Add MatMove internal vehicles or a partner fleet organisation to get started.</p></div>}
        </section>
      </div>

      {showVehicle&&selectedFleet&&<Modal title="Add vehicle to fleet" onClose={()=>setShowVehicle(false)}><form onSubmit={addVehicle} className="space-y-3">
        <Field label="Registration number" value={registration} onChange={setRegistration} required placeholder="e.g. AAE 123"/>
        <label className="block text-sm font-semibold">Vehicle category<select value={vehicleType} onChange={e=>setVehicleType(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3"><option>Keke</option><option>Car</option><option>Motorbike</option><option>SUV</option><option>Van</option><option>Mini Bus</option><option>Bus</option></select></label>
        <div className="grid grid-cols-2 gap-3"><Field label="Make" value={vehicleMake} onChange={setVehicleMake} placeholder="Toyota"/><Field label="Model" value={vehicleModel} onChange={setVehicleModel} placeholder="Corolla"/></div>
        <Field label="Colour" value={vehicleColour} onChange={setVehicleColour} placeholder="White"/>
        <Submit busy={working} label="Save vehicle"/>
      </form></Modal>}

      {showDriver&&selectedFleet&&<Modal title="Invite MatMove Driver" onClose={()=>setShowDriver(false)}><form onSubmit={inviteDriver} className="space-y-3">
        <p className="text-sm leading-6 text-slate-600">Enter the Driver's registered MatMove phone number. They will receive an invitation in the Driver app and must accept before the vehicle is assigned.</p>
        <Field label="Registered phone number" value={driverPhone} onChange={setDriverPhone} required placeholder="+232 76 000 000"/>
        <label className="block text-sm font-semibold">Vehicle to assign<select required value={driverVehicleId} onChange={e=>setDriverVehicleId(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border bg-white px-3"><option value="">Select vehicle</option>{fleetVehicles.filter(v=>v.status==='active').map(v=><option key={v.id} value={v.id}>{v.registration_number} · {v.vehicle_type}</option>)}</select></label>
        <Submit busy={working} label="Send Driver invitation"/>
      </form></Modal>}

      {showManager&&selectedFleet&&<Modal title="Invite Fleet Manager" onClose={()=>setShowManager(false)}><form onSubmit={inviteManager} className="space-y-3">
        <p className="text-sm leading-6 text-slate-600">The manager will receive access to this fleet only. An existing MatMove user keeps their current login and Customer/Driver account.</p>
        <Field label="Manager email address" value={managerEmail} onChange={setManagerEmail} type="email" required placeholder="manager@company.com"/>
        <Submit busy={working} label="Invite Fleet Manager"/>
      </form></Modal>}
    </AdminLayout>
  );
}

function Metric({icon,label,value}:{icon:React.ReactNode;label:string;value:number}){
  return <div className="flex items-center gap-3 rounded-2xl border bg-white p-4"><span className="rounded-xl bg-emerald-50 p-3 text-emerald-700">{icon}</span><div><p className="text-xs text-slate-500">{label}</p><p className="text-2xl font-black tabular-nums text-slate-900">{value}</p></div></div>;
}
function Summary({title,rows}:{title:string;rows:[string,string][]}){
  return <div className="rounded-xl border p-4"><h3 className="font-bold">{title}</h3><div className="mt-3 space-y-2">{rows.map(([name,value])=><div key={name} className="flex justify-between gap-3 text-sm"><span className="text-slate-500">{name}</span><strong>{value}</strong></div>)}</div></div>;
}
function Toolbar({title,action,onClick}:{title:string;action:string;onClick:()=>void}){
  return <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{title}</h3><button type="button" onClick={onClick} className="min-h-10 rounded-lg border px-3 text-sm font-bold">{action}</button></div>;
}
function Status({value}:{value:string}){
  const active=['active','online','accepted','completed'].includes(value);
  return <span className={"inline-flex rounded-full px-2.5 py-1 text-[10px] font-bold capitalize " + (active?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-600')}>{value.replace(/_/g, ' ')}</span>;
}
function Empty({text}:{text:string}){return <p className="rounded-xl bg-slate-50 p-5 text-sm text-slate-500">{text}</p>;}
function Modal({title,children,onClose}:{title:string;children:React.ReactNode;onClose:()=>void}){
  return <div className="fixed inset-0 z-[180] flex items-center justify-center bg-slate-950/50 p-4"><div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><button type="button" onClick={onClose} className="rounded-lg p-2 text-slate-500">✕</button></div>{children}</div></div>;
}
function Field({label,value,onChange,placeholder,type='text',required=false}:{label:string;value:string;onChange:(value:string)=>void;placeholder:string;type?:string;required?:boolean}){
 return <label className="block text-sm font-semibold">{label}<input type={type} required={required} value={value} onChange={e=>onChange(e.target.value)} placeholder={placeholder} className="mt-1 min-h-11 w-full rounded-xl border px-3 font-normal"/></label>;
}
function Submit({busy,label}:{busy:boolean;label:string}){
 return <button disabled={busy} className="mt-2 min-h-11 w-full rounded-xl bg-emerald-700 px-4 font-bold text-white disabled:opacity-50">{busy?'Saving…':label}</button>;
}
