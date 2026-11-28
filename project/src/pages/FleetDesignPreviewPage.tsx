import { useState } from 'react';
import { Building2, CarFront, Users, MapPin, Route, ShieldCheck, Lock, ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from '@/components/AdminLayout';

const sampleFleets = [
  {id:'internal',name:'MatMove Internal Fleet',kind:'Internal fleet',vehicles:32,drivers:24,online:18,trips:42,city:'Freetown'},
  {id:'alpha',name:'Lumley Mobility Partners',kind:'Partner fleet',vehicles:20,drivers:16,online:12,trips:36,city:'Freetown'},
  {id:'bravo',name:'Western Area Transport',kind:'Partner fleet',vehicles:14,drivers:10,online:7,trips:24,city:'Waterloo'},
];
const sampleVehicles = [
  {reg:'AAB 104',type:'Keke',name:'TVS King',status:'Active',driver:'Mohamed K.'},
  {reg:'AAE 231',type:'Car',name:'Toyota Corolla',status:'On trip',driver:'Ibrahim B.'},
  {reg:'AAK 077',type:'Motorbike',name:'Bajaj Boxer',status:'Maintenance',driver:'Unassigned'},
  {reg:'ABL 502',type:'SUV',name:'Toyota RAV4',status:'Active',driver:'Abdul S.'},
];
const sampleDrivers = [
  {name:'Mohamed Kamara',phone:'+232 76 *** 104',vehicle:'AAB 104 · Keke',status:'Online',location:'Lumley, Freetown',coords:'8.4458, -13.2805'},
  {name:'Ibrahim Bangura',phone:'+232 77 *** 231',vehicle:'AAE 231 · Car',status:'On trip',location:'Aberdeen, Freetown',coords:'8.4871, -13.2342'},
  {name:'Abdul Sesay',phone:'+232 30 *** 502',vehicle:'ABL 502 · SUV',status:'Offline',location:'Hidden while offline',coords:'—'},
];

export default function FleetDesignPreviewPage(){
 const navigate=useNavigate();
 const [view,setView]=useState<'owner'|'partner'>('owner');
 const [fleetId,setFleetId]=useState('alpha');
 const fleet=sampleFleets.find(item=>item.id===fleetId)||sampleFleets[1];
 return (
  <AdminLayout title="Fleet Design Preview" subtitle="Read-only walkthrough · illustrative information only">
   <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
    <div><span className="inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-800"><Lock size={13}/> Preview only · No live data or actions</span><p className="mt-2 text-sm text-slate-600">Review the two separate Fleet experiences before the backend is enabled.</p></div>
    <button type="button" onClick={()=>navigate('/fleet')} className="inline-flex min-h-10 items-center gap-2 rounded-lg border bg-white px-3 text-sm font-semibold"><ArrowLeft size={15}/>Back to Fleet Management</button>
   </div>
   <div className="mb-5 flex flex-wrap gap-2 rounded-xl border bg-white p-2">
    <button type="button" onClick={()=>setView('owner')} className={"min-h-11 rounded-lg px-4 text-sm font-bold "+(view==='owner'?'bg-[#17233b] text-white':'text-slate-600 hover:bg-slate-100')}>Main Owner view</button>
    <button type="button" onClick={()=>setView('partner')} className={"min-h-11 rounded-lg px-4 text-sm font-bold "+(view==='partner'?'bg-emerald-800 text-white':'text-slate-600 hover:bg-slate-100')}>Partner Fleet Manager view</button>
   </div>
   {view==='owner'?(
    <div className="space-y-5">
     <section className="rounded-2xl bg-[#172033] p-5 text-white sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.18em] text-emerald-200">MATMOVE FLEET · MAIN OWNER</p><h2 className="mt-2 text-2xl font-black">Fleet Command Center</h2><p className="mt-1 text-sm text-slate-300">Company-wide fleet operations across internal and partner organisations</p></div><span className="rounded-full border border-emerald-300/30 bg-emerald-300/10 px-3 py-1 text-xs font-bold text-emerald-100">Owner access</span></div>
      <div className="mt-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
       <DarkMetric icon={<Building2 size={17}/>} label="Organisations" value="7"/>
       <DarkMetric icon={<CarFront size={17}/>} label="Registered vehicles" value="86"/>
       <DarkMetric icon={<Users size={17}/>} label="Online drivers" value="54"/>
       <DarkMetric icon={<Route size={17}/>} label="Active trips" value="18"/>
      </div>
     </section>
     <div className="grid gap-5 xl:grid-cols-[330px_minmax(0,1fr)]">
      <section className="rounded-2xl border bg-white p-4"><div className="mb-3 flex items-center justify-between"><h3 className="font-bold">Fleet organisations</h3><button type="button" disabled className="rounded-lg bg-emerald-800 px-3 py-2 text-xs font-bold text-white opacity-50">+ Create fleet</button></div><div className="space-y-2">{sampleFleets.map(item=><button type="button" key={item.id} onClick={()=>setFleetId(item.id)} className={"w-full rounded-xl border p-3 text-left "+(fleetId===item.id?'border-emerald-300 bg-emerald-50':'border-slate-200')}><div className="flex items-center justify-between gap-2"><span className="text-sm font-bold">{item.name}</span><span className="rounded-full bg-emerald-100 px-2 py-1 text-[10px] font-bold text-emerald-800">Active</span></div><p className="mt-1 text-xs text-slate-500">{item.kind} · {item.vehicles} vehicles</p></button>)}</div><p className="mt-4 text-xs leading-5 text-slate-500">The owner can choose any organisation and inspect its records. Partner managers cannot see this list.</p></section>
      <section className="rounded-2xl border bg-white p-4 sm:p-5">
       <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-wide text-emerald-700">{fleet.kind}</p><h3 className="mt-1 text-xl font-black">{fleet.name}</h3><p className="mt-1 text-sm text-slate-500">{fleet.city} · Example fleet record</p></div><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">Active</span></div>
       <div className="mt-4 flex flex-wrap gap-2 border-b pb-3">{['Overview','Vehicles','Drivers','Trips','Managers'].map((t,i)=><span key={t} className={"rounded-lg px-3 py-2 text-xs font-bold "+(i===0?'bg-emerald-800 text-white':'bg-slate-100 text-slate-600')}>{t}</span>)}</div>
       <div className="mt-4 grid gap-3 sm:grid-cols-3"><LightMetric label="Vehicles" value={String(fleet.vehicles)}/><LightMetric label="Assigned drivers" value={String(fleet.drivers)}/><LightMetric label="Online now" value={String(fleet.online)}/></div>
       <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border p-3"><h4 className="text-sm font-bold">Selected fleet operations</h4><div className="mt-3 space-y-2 text-sm"><Line label="Trips today" value={String(fleet.trips)}/><Line label="Fleet location" value={fleet.city}/><Line label="Manager access" value="Owner controlled"/></div></div>
        <div className="rounded-xl border p-3"><h4 className="text-sm font-bold">Company-wide visibility</h4><p className="mt-2 text-sm leading-6 text-slate-600">You can switch between MatMove internal vehicles and each partner fleet. Partner managers never receive this company-wide view.</p><p className="mt-3 text-xs font-bold text-emerald-800">Main Owner · All organisations</p></div>
       </div>
      </section>
     </div>
     <section className="rounded-2xl border bg-white p-4 sm:p-5"><div className="flex items-center justify-between gap-3"><h3 className="font-bold">Company-wide fleet map</h3><span className="text-xs text-slate-500">Illustrative only</span></div><MapIllustration/><p className="mt-2 text-xs text-slate-500">This is a map layout sample, not live GPS data. The connected view will use driver location sharing and the authorised live map layer.</p></section>
    </div>
   ):(
    <div className="mx-auto max-w-5xl space-y-5">
     <section className="rounded-2xl border bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><span className="rounded-xl bg-emerald-800 p-3 text-white"><Building2 size={21}/></span><div><p className="text-xs font-black uppercase tracking-wider text-emerald-700">MATMOVE FLEET</p><h2 className="text-xl font-black">Partner Operations</h2></div></div><span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-800">Restricted workspace</span></div>
      <div className="mt-5 rounded-xl bg-emerald-50 p-4"><p className="text-xs font-bold uppercase tracking-wide text-emerald-800">Your assigned organisation</p><h3 className="mt-1 text-xl font-black text-slate-900">Lumley Mobility Partners</h3><p className="mt-1 text-sm text-slate-600">Partner fleet · Freetown</p></div>
      <div className="mt-4 grid grid-cols-2 gap-3 xl:grid-cols-4"><LightMetric label="My vehicles" value="20"/><LightMetric label="Online drivers" value="12"/><LightMetric label="Active trips" value="7"/><LightMetric label="Trips today" value="36"/></div>
     </section>
     <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border bg-white p-4"><h3 className="font-bold">My vehicle list</h3><div className="mt-3 space-y-2">{sampleVehicles.slice(0,3).map(v=><div key={v.reg} className="flex items-center justify-between gap-3 rounded-xl border p-3"><div><p className="text-sm font-bold">{v.reg} · {v.type}</p><p className="text-xs text-slate-500">{v.name}</p></div><StatePill value={v.status}/></div>)}</div></section>
      <section className="rounded-2xl border bg-white p-4"><h3 className="font-bold">My fleet drivers</h3><div className="mt-3 space-y-2">{sampleDrivers.map(d=><div key={d.name} className="rounded-xl border p-3"><div className="flex items-center justify-between gap-2"><p className="text-sm font-bold">{d.name}</p><StatePill value={d.status}/></div><p className="mt-1 text-xs text-slate-500">{d.vehicle} · {d.phone}</p><p className="mt-1 text-xs text-slate-600">{d.location}</p></div>)}</div></section>
     </div>
     <section className="rounded-2xl border bg-white p-4"><div className="flex items-center justify-between gap-3"><h3 className="font-bold">My fleet map</h3><span className="text-xs text-slate-500">Only your organisation</span></div><MapIllustration/><p className="mt-2 text-xs text-slate-500">Partner map contains only the Driver locations belonging to the selected fleet.</p></section>
     <section className="rounded-2xl border border-rose-200 bg-rose-50 p-4"><div className="flex items-center gap-2 text-rose-900"><ShieldCheck size={18}/><h3 className="font-bold">Your access boundary</h3></div><p className="mt-2 text-sm leading-6 text-rose-900">You cannot view MatMove Internal Fleet, another partner organisation, customer governance or MatMove platform financial settings.</p></section>
    </div>
   )}
   <p className="mt-6 text-center text-xs text-slate-500">Every name, figure, vehicle and location on this page is sample data for a design review only.</p>
  </AdminLayout>
 );
}

function DarkMetric({icon,label,value}:{icon:React.ReactNode;label:string;value:string}){
 return <div className="rounded-xl bg-white/10 p-3"><div className="flex items-center gap-2 text-emerald-200">{icon}<span className="text-[11px] font-semibold text-slate-300">{label}</span></div><p className="mt-2 text-2xl font-black tabular-nums">{value}</p></div>;
}
function LightMetric({label,value}:{label:string;value:string}){
 return <div className="rounded-xl border bg-slate-50 p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-2xl font-black text-slate-900">{value}</p></div>;
}
function Line({label,value}:{label:string;value:string}){
 return <div className="flex items-center justify-between border-b pb-2 last:border-0"><span className="text-slate-500">{label}</span><strong>{value}</strong></div>;
}
function StatePill({value}:{value:string}){
 return <span className="rounded-full bg-slate-100 px-2.5 py-1 text-[10px] font-bold text-slate-700">{value}</span>;
}
function MapIllustration(){
 return <div className="relative mt-3 h-56 overflow-hidden rounded-xl border bg-[#edf3ef]">
  <svg viewBox="0 0 800 300" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
   <path d="M0 65 C180 20 220 150 370 120 S610 15 800 70 M-20 240 C130 160 250 280 410 230 S650 120 820 200 M140 -20 C170 80 100 190 170 330 M520 -30 C490 90 620 180 570 330" stroke="#d3ddd7" strokeWidth="22" fill="none"/>
   <path d="M0 65 C180 20 220 150 370 120 S610 15 800 70 M-20 240 C130 160 250 280 410 230 S650 120 820 200 M140 -20 C170 80 100 190 170 330 M520 -30 C490 90 620 180 570 330" stroke="#ffffff" strokeWidth="3" fill="none"/>
   <path d="M90 230 C170 170 240 190 310 155 S480 40 560 105 S660 220 760 100" stroke="#15805a" strokeWidth="5" fill="none" strokeDasharray="9 10" strokeLinecap="round"/>
   {[[135,205],[315,153],[555,105],[690,176]].map(([x,y],i)=><g key={i}><circle cx={x} cy={y} r="14" fill="#08744d" stroke="#fff" strokeWidth="4"/><circle cx={x} cy={y} r="4" fill="#fff"/></g>)}
   <g fill="#415d50" fontSize="13" fontWeight="700"><text x="38" y="38">ABERDEEN</text><text x="595" y="42">LUMLEY</text><text x="620" y="270">CENTRAL</text><text x="195" y="280">FREETOWN</text></g>
  </svg>
  <span className="absolute bottom-3 left-3 rounded-lg bg-white/90 px-2.5 py-1.5 text-[10px] font-bold text-slate-700">Illustrative route map · not live location</span>
 </div>;
}
