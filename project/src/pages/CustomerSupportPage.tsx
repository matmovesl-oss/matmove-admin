import {useCallback,useEffect,useRef,useState} from 'react';
import {MessageCircle,RefreshCw,Send,Search,Globe,Inbox,ShieldAlert} from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import {canAccess,useAdminAccess} from '@/lib/adminAccess';
import {supabase} from '@/lib/supabase';
import AdminSupportLinksManager from '@/components/AdminSupportLinksManager';
type Ticket={id:string;ticket_number:string;customer_id:string;customer_name:string;customer_email:string|null;customer_phone:string|null;subject:string;category:string;status:string;created_at:string;last_message_at:string;last_message:string;unread_count:number};
type Message={id:string;sender_type:'customer'|'admin';body:string;created_at:string;read_at:string|null};
const statuses=['all','open','in_review','waiting_customer','resolved'];
const pretty=(v:string)=>{const d=new Date(v);return Number.isFinite(d.getTime())?d.toLocaleString():'Date unavailable';};
export default function CustomerSupportPage(){
 const access=useAdminAccess(),allowed=canAccess(access,'support')||access?.permissions?.includes('*');
 const [activeTab,setActiveTab]=useState<'inbox'|'safety'|'links'>('inbox');
 const [safetyAlert,setSafetyAlert]=useState('');
 const [status,setStatus]=useState('all'),[tickets,setTickets]=useState<Ticket[]>([]),[selected,setSelected]=useState<string|null>(null),[messages,setMessages]=useState<Message[]>([]);
 const [loading,setLoading]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState(''),[reply,setReply]=useState(''),[search,setSearch]=useState('');
 const ticketRequest=useRef(0),messageRequest=useRef(0);
 const loadTickets=useCallback(async()=>{
  if(!allowed)return;
  const request=++ticketRequest.current;
  setLoading(true);setError('');
  try{
   const {data,error}=await supabase.rpc('matmove_support_admin_list',{p_status:'all'});
   if(error)throw error;
   if(!Array.isArray(data?.items))throw new Error('Support inbox response could not be verified.');
   if(request===ticketRequest.current)setTickets(data.items as Ticket[]);
  }catch(e){
   if(request===ticketRequest.current)setError(e instanceof Error?e.message:'Support inbox is unavailable.');
  }finally{
   if(request===ticketRequest.current)setLoading(false);
  }
 },[allowed,status]);
 const loadMessages=useCallback(async(id:string)=>{
  const request=++messageRequest.current;
  try{
   const {data,error}=await supabase.rpc('matmove_support_admin_messages',{p_conversation_id:id});
   if(error)throw error;
   if(data?.conversation?.id!==id||!Array.isArray(data.messages))throw new Error('Conversation could not be verified.');
   if(request===messageRequest.current)setMessages(data.messages as Message[]);
  }catch(e){
   if(request===messageRequest.current)setError(e instanceof Error?e.message:'Conversation could not be loaded.');
  }
 },[]);
 useEffect(()=>{
  if(!allowed)return;
  void loadTickets();
  const channel=supabase.channel('admin-safety-emergency-feed')
   .on('postgres_changes',{event:'INSERT',schema:'public',table:'matmove_support_conversations',filter:'category=eq.safety'},()=>{
    setSafetyAlert('New safety report received. The Safety & Emergency queue has been refreshed.');
    void loadTickets();
   })
   .subscribe();
  const timer=window.setInterval(()=>{if(document.visibilityState==='visible'){void loadTickets();if(selected)void loadMessages(selected);}},15000);
  return()=>{window.clearInterval(timer);void supabase.removeChannel(channel);};
 },[allowed,loadTickets,loadMessages,selected]);
 async function sendReply(e:React.FormEvent){e.preventDefault();if(!selected||!reply.trim()||busy)return;setBusy(true);setError('');setNotice('');try{const {data,error}=await supabase.rpc('matmove_support_admin_reply',{p_conversation_id:selected,p_request_key:crypto.randomUUID(),p_body:reply.trim(),p_status:'waiting_customer'});if(error)throw error;if(data?.conversation_id!==selected||typeof data.id!=='string')throw new Error('Reply delivery was not confirmed.');setReply('');setNotice('Reply sent to the customer.');await Promise.all([loadMessages(selected),loadTickets()]);}catch(e){setError(e instanceof Error?e.message:'Reply could not be sent.');}finally{setBusy(false);}}
 async function changeStatus(next:string){if(!selected||busy)return;setBusy(true);setError('');setNotice('');try{const {data,error}=await supabase.rpc('matmove_support_admin_status',{p_conversation_id:selected,p_status:next});if(error)throw error;if(data?.id!==selected||data.status!==next)throw new Error('Status update was not confirmed.');setNotice('Support status updated.');await loadTickets();}catch(e){setError(e instanceof Error?e.message:'Status could not be updated.');}finally{setBusy(false);}}
 const safetyQueue=tickets.filter(t=>t.category==='safety');
 const safetyOpenCount=safetyQueue.filter(t=>t.status!=='resolved').length;
 const visible=tickets.filter(t=>(status==='all'||t.status===status)&&(activeTab!=='safety'||t.category==='safety')&&[t.ticket_number,t.subject,t.customer_name,t.customer_email,t.customer_phone,t.last_message].some(v=>String(v||'').toLowerCase().includes(search.toLowerCase().trim())));
 if(!allowed)return <AdminLayout title="Customer Support"><p role="alert" className="rounded-xl bg-rose-50 p-4 text-rose-800">This section requires the Customer Support permission.</p></AdminLayout>;
 return <AdminLayout title={activeTab==='safety'?'Safety & Emergency':'Customer Support'} subtitle={activeTab==='safety'?'Review and respond to safety reports from customers.':'Manage customer conversations, official social profiles and WhatsApp support.'}>
 <div className="space-y-4">
 <div role="tablist" aria-label="Customer support sections" className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2">
  <button type="button" role="tab" aria-selected={activeTab==='inbox'} onClick={()=>setActiveTab('inbox')} className={activeTab==='inbox'?'inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-bold text-white shadow-sm':'inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold text-slate-600 hover:bg-slate-100'}><Inbox size={16}/> Support inbox</button>
  <button type="button" role="tab" aria-selected={activeTab==='safety'} onClick={()=>{setActiveTab('safety');setSelected(null);setMessages([]);setSafetyAlert('');}} className={activeTab==='safety'?'inline-flex min-h-10 items-center gap-2 rounded-xl bg-rose-700 px-4 text-sm font-bold text-white shadow-sm':'inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold text-rose-700 hover:bg-rose-50'}><ShieldAlert size={16}/> Safety & Emergency {safetyOpenCount>0&&<span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-black">{safetyOpenCount}</span>}</button>
  <button type="button" role="tab" aria-selected={activeTab==='links'} onClick={()=>setActiveTab('links')} className={activeTab==='links'?'inline-flex min-h-10 items-center gap-2 rounded-xl bg-sky-500 px-4 text-sm font-bold text-white shadow-sm':'inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-sm font-bold text-slate-600 hover:bg-slate-100'}><Globe size={16}/> Socials & WhatsApp</button>
 </div>
 {activeTab==='links'?<AdminSupportLinksManager/>:<>
 <div className="flex flex-wrap items-center gap-2"><div className="relative min-w-[220px] flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-slate-400"/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search ticket, customer or message" className="min-h-11 w-full rounded-xl border bg-white pl-9 pr-3 text-sm"/></div><select value={status} onChange={e=>{messageRequest.current++;setStatus(e.target.value);setSelected(null);setMessages([]);}} className="min-h-11 rounded-xl border bg-white px-3 text-sm">{statuses.map(s=><option key={s} value={s}>{s==='all'?'All requests':s.replace('_',' ')}</option>)}</select><button type="button" onClick={()=>void loadTickets()} disabled={loading} className="flex min-h-11 items-center gap-2 rounded-xl border bg-white px-3 text-sm font-bold"><RefreshCw size={15}/> Refresh</button></div>
 {safetyAlert&&<p role="alert" className="flex items-center gap-2 rounded-xl bg-rose-100 p-3 text-sm font-bold text-rose-900"><ShieldAlert size={18}/>{safetyAlert}</p>}
  {error&&<p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error}</p>}{notice&&<p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</p>}
 <div className="grid gap-4 lg:grid-cols-[minmax(260px,0.9fr)_minmax(0,1.5fr)]"><section className="space-y-2">{loading&&<p className="text-xs text-slate-500">Refreshing inbox…</p>}{visible.length===0?<p className="rounded-xl border bg-white p-5 text-sm text-slate-500">No customer support requests found.</p>:visible.map(t=><button key={t.id} type="button" onClick={()=>{setSelected(t.id);setMessages([]);setError('');void loadMessages(t.id);}} className={`w-full rounded-xl border p-3 text-left ${t.category==='safety'?'border-rose-200 bg-rose-50':selected===t.id?'border-emerald-500 bg-emerald-50':'border-slate-200 bg-white hover:border-slate-300'}`}><div className="flex items-center justify-between gap-2"><span className="text-xs font-black text-slate-500">#{t.ticket_number}</span><span className="rounded-full bg-slate-100 px-2 py-1 text-[10px] font-bold">{t.status.replace('_',' ')}</span></div><p className="mt-1 font-bold text-slate-900">{t.subject}</p><p className="mt-1 flex items-center gap-2 text-xs text-slate-600">{t.customer_name} · {t.category}{t.category==='safety'&&<span className="rounded-full bg-rose-700 px-2 py-0.5 text-[9px] font-black uppercase text-white">Safety priority</span>}</p><p className="mt-2 line-clamp-2 text-xs text-slate-500">{t.last_message}</p>{Number(t.unread_count)>0&&<p className="mt-2 text-[10px] font-black text-rose-700">{t.unread_count} unread customer message(s)</p>}</button>)}</section>
 <section className="min-h-[420px] rounded-2xl border border-slate-200 bg-white p-4">{!selected?<div className="flex h-full min-h-[380px] flex-col items-center justify-center text-center text-slate-400"><MessageCircle size={32}/><p className="mt-3 text-sm font-semibold">Select a support request</p><p className="mt-1 text-xs">Customer messages and replies will appear here.</p></div>:<><div className="flex flex-wrap items-start justify-between gap-3 border-b pb-3"><div><p className={`text-[10px] font-black uppercase tracking-wider ${tickets.find(t=>t.id===selected)?.category==='safety'?'text-rose-700':'text-emerald-700'}`}>{tickets.find(t=>t.id===selected)?.category==='safety'?'Safety & Emergency':'Customer Support'}</p><h2 className="mt-1 font-black text-slate-950">{tickets.find(t=>t.id===selected)?.subject||'Support conversation'}</h2><p className="mt-1 text-xs text-slate-500">{tickets.find(t=>t.id===selected)?.customer_name} · {tickets.find(t=>t.id===selected)?.customer_email||tickets.find(t=>t.id===selected)?.customer_phone||''}</p></div><select value={tickets.find(t=>t.id===selected)?.status||'open'} disabled={busy} onChange={e=>void changeStatus(e.target.value)} className="min-h-10 rounded-lg border px-2 text-xs">{statuses.filter(s=>s!=='all').map(s=><option key={s} value={s}>{s.replace('_',' ')}</option>)}</select></div><div className="max-h-[52vh] min-h-[250px] space-y-3 overflow-y-auto py-4">{messages.map(m=><div key={m.id} className={m.sender_type==='admin'?'ml-8 rounded-2xl bg-indigo-50 p-3':'mr-8 rounded-2xl bg-slate-100 p-3'}><p className="mb-1 text-[10px] font-bold uppercase text-slate-500">{m.sender_type==='admin'?'Admin':'Customer'} · {pretty(m.created_at)}</p><p className="whitespace-pre-wrap break-words text-sm text-slate-800">{m.body}</p></div>)}</div><form onSubmit={sendReply} className="flex gap-2 border-t pt-3"><textarea value={reply} onChange={e=>setReply(e.target.value)} maxLength={2000} rows={2} placeholder="Reply to customer…" className="min-h-12 min-w-0 flex-1 rounded-xl border p-3 text-sm"/><button disabled={busy||!reply.trim()} className="flex min-h-12 items-center gap-2 rounded-xl bg-indigo-700 px-4 font-bold text-white disabled:opacity-50"><Send size={16}/><span className="hidden sm:inline">Send reply</span></button></form></>}</section></div>
 </>}
 </div>
 </AdminLayout>;
}
