import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {Check,ExternalLink,MapPin,MessageCircle,RefreshCw,Send,ShieldAlert,UserRound} from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import {canAccess,useAdminAccess} from '@/lib/adminAccess';
import {supabase} from '@/lib/supabase';

type IncidentStatus='new'|'acknowledged'|'in_progress'|'resolved';
type IncidentCategory='personal_safety'|'medical'|'accident'|'harassment'|'other';
type Incident={
 id:string;incident_number:string;customer_id:string;customer_name:string;customer_email:string|null;customer_phone:string|null;
 customer_role:string;booking_id:string|null;category:IncidentCategory;description:string;latitude:number|null;longitude:number|null;
 priority:'high'|'critical';status:IncidentStatus;assigned_to:string|null;created_at:string;updated_at:string;resolved_at:string|null;
 pickup_location:string|null;destination_location:string|null;ride_status:string|null;last_message:string;unread_count:number;
};
type Message={id:string;sender_type:'customer'|'admin';body:string;created_at:string;read_at:string|null};
type IncidentEvent={id:string;actor_id:string|null;actor_type:'customer'|'admin'|'system';event_type:string;old_status:string|null;new_status:string|null;old_assigned_to:string|null;new_assigned_to:string|null;details:Record<string,unknown>;created_at:string};
const filters:{value:'all'|IncidentStatus;label:string}[]=[
 {value:'all',label:'All incidents'},{value:'new',label:'New'},{value:'acknowledged',label:'Acknowledged'},
 {value:'in_progress',label:'In progress'},{value:'resolved',label:'Resolved'}
];
const statusLabel=(s:IncidentStatus)=>({new:'New',acknowledged:'Acknowledged',in_progress:'In progress',resolved:'Resolved'}[s]);
const categoryLabel=(c:IncidentCategory)=>({personal_safety:'Personal safety',medical:'Medical assistance',accident:'Road accident',harassment:'Harassment or threat',other:'Other urgent issue'}[c]);
const pretty=(value:string)=>{const d=new Date(value);return Number.isFinite(d.getTime())?d.toLocaleString():'Time unavailable';};
const uuid=()=>crypto.randomUUID();
const validUuid=(value:unknown):value is string=>typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

export default function EmergencyOperationsPage(){
 const access=useAdminAccess();
 const allowed=Boolean(access&&canAccess(access,'support'));
 const [status,setStatus]=useState<'all'|IncidentStatus>('all');
 const [incidents,setIncidents]=useState<Incident[]>([]);
 const [selected,setSelected]=useState<string|null>(null);
 const [messages,setMessages]=useState<Message[]>([]);
 const [events,setEvents]=useState<IncidentEvent[]>([]);
 const [reply,setReply]=useState('');
 const [replyStatus,setReplyStatus]=useState<'acknowledged'|'in_progress'|'resolved'>('acknowledged');
 const [loading,setLoading]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[notice,setNotice]=useState('');
 const [search,setSearch]=useState('');
 const listSequence=useRef(0),messageSequence=useRef(0);
 const currentSelected=useRef<string|null>(null);currentSelected.current=selected;

 const loadIncidents=useCallback(async()=>{
  if(!allowed)return;
  const sequence=++listSequence.current;
  setLoading(true);setError('');
  try{
   const {data,error}=await supabase.rpc('matmove_emergency_admin_list',{p_status:status});
   if(error)throw error;
   if(!Array.isArray(data?.items))throw new Error('Emergency incident queue could not be verified.');
   const rows=data.items.filter((item:any)=>validUuid(item.id)&&validUuid(item.customer_id)&&['new','acknowledged','in_progress','resolved'].includes(item.status));
   if(sequence===listSequence.current)setIncidents(rows as Incident[]);
  }catch(e){if(sequence===listSequence.current)setError(e instanceof Error?e.message:'Emergency queue is unavailable.');}
  finally{if(sequence===listSequence.current)setLoading(false);}
 },[allowed,status]);

 const loadMessages=useCallback(async(id:string)=>{
  const sequence=++messageSequence.current;
  const {data,error}=await supabase.rpc('matmove_emergency_admin_messages',{p_incident_id:id});
  if(error)throw error;
  if(data?.incident?.id!==id||!Array.isArray(data.messages))throw new Error('Emergency conversation could not be verified.');
  if(sequence===messageSequence.current&&currentSelected.current===id)setMessages(data.messages as Message[]);
 },[]);

 const loadEvents=useCallback(async(id:string)=>{
  const {data,error}=await supabase.rpc('matmove_emergency_admin_events',{p_incident_id:id});
  if(error)throw error;
  if(data?.actor_id!==access?.id||!Array.isArray(data.items))throw new Error('Incident audit history could not be verified.');
  if(currentSelected.current===id)setEvents(data.items as IncidentEvent[]);
 },[access?.id]);

 useEffect(()=>{
  if(!allowed)return;
  let live=true;
  void loadIncidents();
  const timer=window.setInterval(()=>{
   if(document.visibilityState!=='visible')return;
   void loadIncidents();
   const id=currentSelected.current;if(id)void loadMessages(id).catch(()=>{});
  },15000);
  const channel=supabase.channel('matmove-admin-emergency-ops')
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'matmove_emergency_incidents'},payload=>{
    if(!live)return;
    const incoming=payload.new as Record<string,unknown>;
    setNotice(typeof incoming.incident_number==='number'?'New safety incident received':'New safety incident received');
    void loadIncidents();
   })
   .on('postgres_changes',{event:'UPDATE',schema:'public',table:'matmove_emergency_incidents'},()=>{if(live)void loadIncidents();})
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'matmove_emergency_messages'},()=>{
    if(!live)return;
    const id=currentSelected.current;if(id)void loadMessages(id).catch(()=>{});
    void loadIncidents();
   }).subscribe();
  return()=>{live=false;window.clearInterval(timer);void supabase.removeChannel(channel);};
 },[allowed,loadIncidents,loadMessages]);

 const selectedIncident=useMemo(()=>incidents.find(i=>i.id===selected)||null,[incidents,selected]);
 const visible=useMemo(()=>incidents.filter(i=>[
  i.incident_number,i.customer_name,i.customer_email,i.customer_phone,i.customer_role,i.category,i.description,i.booking_id
 ].some(v=>String(v||'').toLowerCase().includes(search.trim().toLowerCase()))),[incidents,search]);

 const openIncident=async(id:string)=>{
  setSelected(id);currentSelected.current=id;setMessages([]);setEvents([]);setError('');setNotice('');
  try{await Promise.all([loadMessages(id),loadEvents(id)]);}catch(e){setError(e instanceof Error?e.message:'Conversation could not be loaded.');}
 };

 const changeStatus=async(next:IncidentStatus)=>{
  if(!selected||busy)return;setBusy(true);setError('');setNotice('');
  try{
   const {data,error}=await supabase.rpc('matmove_emergency_admin_update',{p_incident_id:selected,p_status:next,p_assigned_to:selectedIncident?.assigned_to||null});
   if(error)throw error;
   if(data?.id!==selected||data.status!==next)throw new Error('Incident status update was not confirmed.');
   setNotice('Incident status updated.');await Promise.all([loadIncidents(),loadEvents(selected)]);
  }catch(e){setError(e instanceof Error?e.message:'Unable to update the incident.');}
  finally{setBusy(false);}
 };

 const assignToMe=async()=>{
  if(!selected||!access?.id||busy)return;setBusy(true);setError('');setNotice('');
  try{
   const {data,error}=await supabase.rpc('matmove_emergency_admin_update',{
    p_incident_id:selected,p_status:selectedIncident?.status||'acknowledged',p_assigned_to:access.id
   });
   if(error)throw error;
   if(data?.id!==selected||data.assigned_to!==access.id)throw new Error('Assignment was not confirmed.');
   setNotice('Incident assigned to your Support account.');await Promise.all([loadIncidents(),loadEvents(selected)]);
  }catch(e){setError(e instanceof Error?e.message:'Unable to assign this incident.');}
  finally{setBusy(false);}
 };

 const sendReply=async(e:React.FormEvent)=>{
  e.preventDefault();if(!selected||!reply.trim()||busy)return;
  setBusy(true);setError('');setNotice('');
  try{
   const {data,error}=await supabase.rpc('matmove_emergency_admin_reply',{
    p_incident_id:selected,p_request_key:uuid(),p_body:reply.trim(),p_status:replyStatus
   });
   if(error)throw error;
   if(data?.incident_id!==selected||!validUuid(data.id))throw new Error('Reply delivery was not confirmed.');
   setReply('');setNotice('Emergency response sent to the customer.');
   await Promise.all([loadMessages(selected),loadIncidents(),loadEvents(selected)]);
  }catch(e){setError(e instanceof Error?e.message:'Emergency reply could not be sent.');}
  finally{setBusy(false);}
 };

 if(!allowed)return <AdminLayout title="Safety & Emergency"><p role="alert" className="rounded-2xl bg-rose-50 p-4 text-rose-800">This workspace requires the Customer Support permission.</p></AdminLayout>;
 const critical=incidents.filter(i=>i.priority==='critical'&&i.status!=='resolved').length;
 return <AdminLayout title="Safety & Emergency" subtitle="Triage urgent incidents, respond to customers and document every resolution.">
  <main className="mm-admin-emergency space-y-4">
   <section className="mm-emergency-ops-hero">
    <div><span>MATMOVE SAFETY OPERATIONS</span><h2>Emergency incident queue</h2><p>Priority incidents are sorted first. Keep customer communication and status updates inside this workspace.</p></div>
    <div className="mm-emergency-ops-stats"><b>{critical}</b><small>Critical unresolved</small></div>
   </section>
   {notice&&<p role="status" className="mm-emergency-ops-notice"><Check size={17}/>{notice}<button type="button" onClick={()=>setNotice('')} aria-label="Dismiss notification">×</button></p>}
   {error&&<p role="alert" className="mm-emergency-ops-error">{error}</p>}
   <div className="mm-emergency-ops-toolbar">
    <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search incident, customer, phone or ride"/>
    <select value={status} onChange={e=>{setSelected(null);currentSelected.current=null;setMessages([]);setStatus(e.target.value as any);}}>{filters.map(f=><option key={f.value} value={f.value}>{f.label}</option>)}</select>
    <button type="button" onClick={()=>void loadIncidents()} disabled={loading}><RefreshCw size={16}/>{loading?'Refreshing':'Refresh'}</button>
   </div>
   <div className="mm-emergency-ops-layout">
    <section className="mm-emergency-ops-list" aria-label="Emergency incidents">
     <header><b>Incident queue</b><span>{visible.length} shown</span></header>
     {loading&&<p className="mm-emergency-ops-muted">Refreshing incidents…</p>}
     {!loading&&!visible.length&&<p className="mm-emergency-ops-empty">No incidents match this filter.</p>}
     {visible.map(item=><button type="button" key={item.id} onClick={()=>void openIncident(item.id)} className={selected===item.id?'is-selected':''}>
      <div><strong>#{item.incident_number} · {categoryLabel(item.category)}</strong><span className={item.priority==='critical'?'is-critical':'is-high'}>{item.priority}</span></div>
      <b>{item.customer_name} <small>({item.customer_role})</small></b>
      <p>{item.description}</p>
      <footer><span>{statusLabel(item.status)}</span><span>{pretty(item.created_at)}</span>{item.unread_count>0&&<em>{item.unread_count} unread</em>}</footer>
     </button>)}
    </section>
    <section className="mm-emergency-ops-detail">
     {!selectedIncident?<div className="mm-emergency-ops-empty mm-emergency-ops-empty-detail"><ShieldAlert size={32}/><b>Select an incident</b><span>Customer details, location and emergency conversation appear here.</span></div>:<>
      <header className="mm-emergency-ops-detail-head">
       <div><span>INCIDENT #{selectedIncident.incident_number}</span><h3>{categoryLabel(selectedIncident.category)}</h3><p>{pretty(selectedIncident.created_at)} · {selectedIncident.priority.toUpperCase()} priority</p></div>
       <select disabled={busy} value={selectedIncident.status} onChange={e=>void changeStatus(e.target.value as IncidentStatus)}>{filters.filter(f=>f.value!=='all').map(f=><option key={f.value} value={f.value}>{f.label}</option>)}</select>
      </header>
      <div className="mm-emergency-ops-customer">
       <UserRound size={19}/><div><b>{selectedIncident.customer_name}</b><span>{selectedIncident.customer_role} · {selectedIncident.customer_email||'No email'} · {selectedIncident.customer_phone||'No phone'}</span></div>
      </div>
      <div className="mm-emergency-ops-description"><b>Customer report</b><p>{selectedIncident.description}</p></div>
      {selectedIncident.booking_id&&<div className="mm-emergency-ops-ride"><b>Linked ride</b><span>{selectedIncident.pickup_location||'Pickup'} → {selectedIncident.destination_location||'Destination'}</span><small>Booking {selectedIncident.booking_id} · {selectedIncident.ride_status||'Status unavailable'}</small></div>}
      {selectedIncident.latitude!==null&&selectedIncident.longitude!==null&&<a className="mm-emergency-ops-location" href={'https://www.google.com/maps?q='+selectedIncident.latitude+','+selectedIncident.longitude} target="_blank" rel="noreferrer"><MapPin size={16}/> Open shared customer location <ExternalLink size={14}/></a>}
      <div className="mm-emergency-ops-assignment"><span>Assigned administrator: {selectedIncident.assigned_to?selectedIncident.assigned_to===access?.id?'You':selectedIncident.assigned_to.slice(0,8):'Unassigned'}</span><button type="button" disabled={busy||selectedIncident.assigned_to===access?.id} onClick={()=>void assignToMe()}>{selectedIncident.assigned_to===access?.id?'Assigned to you':'Assign to me'}</button></div>
      <section className="mm-emergency-ops-chat"><header><div><b>Customer conversation</b><small>Use clear, calm updates. The customer sees your replies in MatMove.</small></div><MessageCircle size={18}/></header>
       <div className="mm-emergency-ops-messages">{messages.map(m=><article key={m.id} data-sender={m.sender_type}><b>{m.sender_type==='admin'?'MatMove Support':'Customer'}</b><p>{m.body}</p><small>{pretty(m.created_at)}</small></article>)}</div>
       <form onSubmit={sendReply}><textarea value={reply} onChange={e=>setReply(e.target.value)} rows={3} maxLength={2000} placeholder="Send a response to the customer…"/><div><select value={replyStatus} onChange={e=>setReplyStatus(e.target.value as any)}><option value="acknowledged">Acknowledge incident</option><option value="in_progress">Mark in progress</option><option value="resolved">Resolve incident</option></select><button type="submit" disabled={busy||!reply.trim()}><Send size={16}/>{busy?'Sending…':'Send response'}</button></div></form>
      </section>
      <section className="mm-emergency-ops-audit"><header><b>Incident action history</b><span>{events.length} recorded events</span></header>
       {events.length===0?<p>No action history is available yet.</p>:events.map(event=><article key={event.id}><span data-actor={event.actor_type}>{event.actor_type==='admin'?'Admin':event.actor_type==='customer'?'Customer':'System'}</span><div><b>{event.event_type==='incident_reported'?'Incident submitted':event.event_type==='status_changed'?'Status changed':event.event_type==='assignment_changed'?'Assignment changed':event.event_type==='admin_reply'?'Admin response sent':'Customer response sent'}</b><small>{event.old_status&&event.new_status?event.old_status.replace('_',' ')+' → '+event.new_status.replace('_',' '):event.new_assigned_to?'Assigned to '+event.new_assigned_to.slice(0,8):''}</small><time>{pretty(event.created_at)}</time></div></article>)}
      </section>
     </>}
    </section>
   </div>
  </main>
 </AdminLayout>;
}
