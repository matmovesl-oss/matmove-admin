import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Download, ExternalLink, FileText, Mail, MapPin, MessageSquare, Phone, Plus, RefreshCw, Search, ShieldCheck, UserRound, X } from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import { adminFetch } from '@/lib/adminFetch';

type Vacancy = { id:string; title:string; location:string; employment_type:string; summary:string; description:string; responsibilities:string[]; qualifications:string[]; preferred_qualifications:string[]; status:'draft'|'open'|'closed'; closing_at:string|null; published_at:string|null; };
type Application = { id:string; reference_code:string; vacancy_id:string; full_name:string; email:string; phone:string; country:string; city:string; years_experience:number; current_position:string|null; education:string; motivation?:string; linkedin_url?:string|null; portfolio_url?:string|null; cv_file_name:string; cv_size_bytes:number; status:string; submitted_at:string; updated_at:string; vacancy?:{id:string;title:string}|null; };
type EventRow = { id:string; event_type:string; previous_status:string|null; new_status:string|null; contact_method:string|null; note:string; created_at:string; };
type Draft = { id?:string; title:string; summary:string; description:string; responsibilities:string; qualifications:string; preferredQualifications:string; status:'draft'|'open'|'closed'; closingAt:string; };
const BLANK:Draft={title:'',summary:'',description:'',responsibilities:'',qualifications:'',preferredQualifications:'',status:'draft',closingAt:''};
const STATUSES=[['new','New'],['under_review','Under Review'],['shortlisted','Shortlisted'],['interview_scheduled','Interview Scheduled'],['interviewed','Interviewed'],['selected','Selected'],['rejected','Rejected'],['withdrawn','Withdrawn']] as const;
const STATUS_LABEL:Record<string,string>=Object.fromEntries(STATUSES);
const STATUS_STYLE:Record<string,string>={new:'bg-sky-50 text-sky-800',under_review:'bg-amber-50 text-amber-800',shortlisted:'bg-emerald-50 text-emerald-800',interview_scheduled:'bg-violet-50 text-violet-800',interviewed:'bg-blue-50 text-blue-800',selected:'bg-green-100 text-green-800',rejected:'bg-rose-50 text-rose-800',withdrawn:'bg-slate-100 text-slate-600'};
const showDate=(v?:string|null)=>{if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleString('en-GB',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'});};
const inputDate=(v?:string|null)=>{if(!v)return '';const d=new Date(v);return Number.isNaN(d.getTime())?'':new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);};
const csvCell=(v:unknown)=>{
 const raw=String(v==null?'':v);
 // Spreadsheet-safe export: neutralise cells that Excel/LibreOffice could
 // otherwise interpret as formulas after leading whitespace/control chars.
  const safe=/^[\s\x00-\x1f]*[=+@-]/.test(raw)?"'"+raw:raw;
 return '"'+safe.replace(/"/g,'""')+'"';
};
const errText=(e:unknown)=>e instanceof Error&&e.message?e.message:'The recruitment request could not be completed.';

function exportCsv(rows:Record<string,unknown>[]){
 const columns=[['Application reference','reference_code'],['Candidate name','full_name'],['Position','position'],['Email','email'],['Phone','phone'],['Country','country'],['City','city'],['Years experience','years_experience'],['Current role','current_position'],['Education','education'],['Motivation','motivation'],['LinkedIn','linkedin_url'],['Portfolio','portfolio_url'],['Status','status'],['Submitted at','submitted_at'],['Last updated','updated_at'],['CV file','cv_file_name']];
 const content='\uFEFF'+[columns.map(c=>csvCell(c[0])).join(','),...rows.map(row=>columns.map(c=>csvCell(row[c[1]])).join(','))].join('\r\n');
 const url=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
 const a=document.createElement('a');a.href=url;a.download='matmove-careers-applications-'+new Date().toISOString().slice(0,10)+'.csv';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}

export default function CareersPage(){
 const [section,setSection]=useState<'applications'|'vacancies'>('applications');
 const [vacancies,setVacancies]=useState<Vacancy[]>([]);
 const [applications,setApplications]=useState<Application[]>([]);
 const [total,setTotal]=useState(0);
 const [page,setPage]=useState(1);
 const [statusFilter,setStatusFilter]=useState('');
 const [vacancyFilter,setVacancyFilter]=useState('');
 const [search,setSearch]=useState('');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [exportBusy,setExportBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const [selectedId,setSelectedId]=useState('');
 const [detail,setDetail]=useState<Application|null>(null);
 const [events,setEvents]=useState<EventRow[]>([]);
 const [statusChoice,setStatusChoice]=useState('new');
 const [statusNote,setStatusNote]=useState('');
 const [internalNote,setInternalNote]=useState('');
 const [contactNote,setContactNote]=useState('');
 const [contactMethod,setContactMethod]=useState('email');
 const [draft,setDraft]=useState<Draft>(BLANK);
 const [editorOpen,setEditorOpen]=useState(false);
 const pageSize=25;

 const loadVacancies=useCallback(async()=>{
  const r=await adminFetch('/api/admin-staff?careers=1&view=vacancies');const b=await r.json().catch(()=>({}));
  if(!r.ok||!Array.isArray(b.vacancies))throw new Error(b.error||'Vacancies could not be loaded.');
  setVacancies(b.vacancies);
 },[]);
 const loadApplications=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const q=new URLSearchParams({careers:'1',view:'applications',page:String(page),pageSize:String(pageSize)});
   if(statusFilter)q.set('status',statusFilter);if(vacancyFilter)q.set('vacancyId',vacancyFilter);if(search.trim())q.set('search',search.trim());
   const r=await adminFetch('/api/admin-staff?'+q.toString());const b=await r.json().catch(()=>({}));
   if(!r.ok||!Array.isArray(b.applications))throw new Error(b.error||'Candidate applications could not be loaded.');
   setApplications(b.applications);setTotal(Number(b.total)||0);
  }catch(e){setError(errText(e));}finally{setLoading(false);}
 },[page,statusFilter,vacancyFilter,search]);
 const loadDetail=useCallback(async(id:string)=>{
  if(!id){setDetail(null);setEvents([]);return;}
  const r=await adminFetch('/api/admin-staff?careers=1&view=application&id='+encodeURIComponent(id));const b=await r.json().catch(()=>({}));
  if(!r.ok||!b.application)throw new Error(b.error||'Candidate details could not be loaded.');
  setDetail(b.application);setEvents(Array.isArray(b.events)?b.events:[]);setStatusChoice(b.application.status||'new');
 },[]);
 useEffect(()=>{void loadVacancies().catch(e=>setError(errText(e)));},[loadVacancies]);
 useEffect(()=>{void loadApplications();},[loadApplications]);
 useEffect(()=>{if(selectedId)void loadDetail(selectedId).catch(e=>setError(errText(e)));else{setDetail(null);setEvents([]);}},[selectedId,loadDetail]);

 const stats=useMemo(()=>({total:total,new:applications.filter(x=>x.status==='new').length,review:applications.filter(x=>['under_review','shortlisted','interview_scheduled','interviewed'].includes(x.status)).length,selected:applications.filter(x=>x.status==='selected').length}),[applications,total]);

 async function refresh(){
  setBusy(true);setError('');
  try{await Promise.all([loadVacancies(),loadApplications()]);if(selectedId)await loadDetail(selectedId);setNotice('Recruitment records refreshed.');}
  catch(e){setError(errText(e));}finally{setBusy(false);}
 }
 async function mutate(action:string,payload:Record<string,unknown>){
  if(busy)return;setBusy(true);setError('');setNotice('');
  try{
   const r=await adminFetch('/api/admin-staff?careers=1',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});const b=await r.json().catch(()=>({}));
   if(!r.ok||b.success!==true)throw new Error(b.error||'Recruitment change could not be confirmed.');
   setNotice('Recruitment record updated.');
   if(action==='save_vacancy'){setEditorOpen(false);setDraft(BLANK);await loadVacancies();}
   if(selectedId)await loadDetail(selectedId);await loadApplications();
  }catch(e){setError(errText(e));}finally{setBusy(false);}
 }
 async function exportApplications(){
  if(exportBusy)return;setExportBusy(true);setError('');
  try{
   const q=new URLSearchParams({careers:'1',view:'export'});if(statusFilter)q.set('status',statusFilter);if(vacancyFilter)q.set('vacancyId',vacancyFilter);if(search.trim())q.set('search',search.trim());
   const r=await adminFetch('/api/admin-staff?'+q.toString());const b=await r.json().catch(()=>({}));
   if(!r.ok||!Array.isArray(b.applications))throw new Error(b.error||'Application export failed.');
   exportCsv(b.applications);setNotice('Exported '+b.applications.length.toLocaleString()+' application(s) to an Excel-compatible CSV file.');
  }catch(e){setError(errText(e));}finally{setExportBusy(false);}
 }
 async function openCv(){
  if(!detail)return;setError('');
  if(!/\.pdf$/i.test(detail.cv_file_name)){
   setNotice('This CV is a Word document. Download it to review in Microsoft Word or a compatible app.');
   return;
  }
  const popup=window.open('about:blank','_blank');
  if(!popup){setError('Your browser blocked the CV tab. Allow pop-ups for MatMove Admin and retry.');return;}
  popup.opener=null;
  try{
   const r=await adminFetch('/api/admin-staff?careers=1&view=cv&id='+encodeURIComponent(detail.id));const b=await r.json().catch(()=>({}));
   if(!r.ok||!b.url)throw new Error(b.error||'Secure CV preview could not be created.');
   popup.location.replace(b.url);
  }catch(e){popup.close();setError(errText(e));}
 }
 async function downloadCv(){
  if(!detail)return;setError('');
  try{
   const r=await adminFetch('/api/admin-staff?careers=1&view=cv&id='+encodeURIComponent(detail.id)+'&download=1');const b=await r.json().catch(()=>({}));
   if(!r.ok||!b.url)throw new Error(b.error||'Secure CV download could not be created.');
   window.location.assign(b.url);
  }catch(e){setError(errText(e));}
 }
 function openEditor(item?:Vacancy){
  if(!item){setDraft(BLANK);setEditorOpen(true);return;}
  setDraft({id:item.id,title:item.title,summary:item.summary,description:item.description,responsibilities:(item.responsibilities||[]).join('\n'),qualifications:(item.qualifications||[]).join('\n'),preferredQualifications:(item.preferred_qualifications||[]).join('\n'),status:item.status,closingAt:inputDate(item.closing_at)});
  setEditorOpen(true);
 }
 async function saveVacancy(event:FormEvent<HTMLFormElement>){
  event.preventDefault();
  await mutate('save_vacancy',{id:draft.id,title:draft.title,summary:draft.summary,description:draft.description,responsibilities:draft.responsibilities.split('\n').map(x=>x.trim()).filter(Boolean),qualifications:draft.qualifications.split('\n').map(x=>x.trim()).filter(Boolean),preferredQualifications:draft.preferredQualifications.split('\n').map(x=>x.trim()).filter(Boolean),status:draft.status,closingAt:draft.closingAt?new Date(draft.closingAt).toISOString():null});
 }

 return <AdminLayout title="Careers & Recruitment" subtitle="Manage vacancies, review candidates and keep a record of recruitment activity">
  <div className="mb-5 flex min-w-0 flex-wrap items-center justify-between gap-3">
   <div className="flex min-w-0 flex-wrap gap-2">
    <button type="button" onClick={()=>setSection('applications')} className={section==='applications'?'rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white':'rounded-xl border border-white bg-white/80 px-4 py-2.5 text-sm font-bold text-slate-600'}>Applications</button>
    <button type="button" onClick={()=>setSection('vacancies')} className={section==='vacancies'?'rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-bold text-white':'rounded-xl border border-white bg-white/80 px-4 py-2.5 text-sm font-bold text-slate-600'}>Vacancies</button>
   </div>
   <div className="flex flex-wrap gap-2">
    {section==='applications'&&<button type="button" disabled={exportBusy||total===0} onClick={()=>void exportApplications()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-sky-100 bg-white px-3 text-xs font-bold text-sky-800 disabled:opacity-50"><Download size={15}/>{exportBusy?'Preparing…':'Export Excel CSV'}</button>}
    <button type="button" disabled={busy} onClick={()=>void refresh()} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-white bg-white/80 px-3 text-xs font-bold text-slate-600"><RefreshCw size={15}/>{' '}Refresh</button>
   </div>
  </div>
  {error&&<p role="alert" className="mb-4 rounded-xl border border-red-100 bg-red-50 p-4 text-sm text-red-800">{error}</p>}
  {notice&&<p role="status" className="mb-4 rounded-xl border border-emerald-100 bg-emerald-50 p-4 text-sm text-emerald-800">{notice}</p>}
  {section==='applications'?<>
   <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
    {([['Applications matching filters',stats.total],['New on this page',stats.new],['Under review / interview',stats.review],['Selected on this page',stats.selected]] as [string,number][]).map(([label,value])=><article key={label} className="rounded-2xl border border-white bg-white/80 p-4 shadow-sm"><p className="text-xs font-semibold text-slate-500">{label}</p><p className="mt-2 text-2xl font-black tabular-nums text-[#16364b]">{value}</p></article>)}
   </div>
   <div className="mb-4 grid min-w-0 gap-3 rounded-2xl border border-white bg-white/80 p-4 lg:grid-cols-[minmax(0,1fr)_190px_210px]">
    <label className="relative block min-w-0"><Search size={17} className="absolute left-3 top-3.5 text-slate-400"/><input value={search} onChange={e=>{setSearch(e.target.value);setPage(1);}} placeholder="Search name, email, phone or reference" className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm"/></label>
    <select value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(1);}} className="min-h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">All statuses</option>{STATUSES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select>
    <select value={vacancyFilter} onChange={e=>{setVacancyFilter(e.target.value);setPage(1);}} className="min-h-11 rounded-xl border border-slate-200 bg-white px-3 text-sm"><option value="">All positions</option>{vacancies.map(v=><option key={v.id} value={v.id}>{v.title}</option>)}</select>
   </div>
   <div className="min-w-0 overflow-hidden rounded-2xl border border-white bg-white/90 shadow-sm">
    <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3"><div><h2 className="font-extrabold text-[#16364b]">Candidate applications</h2><p className="mt-0.5 text-xs text-slate-500">{total.toLocaleString()} matching record(s)</p></div><ShieldCheck size={19} className="text-emerald-700"/></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[850px] text-left text-sm">
     <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500"><tr><th className="p-3">Candidate</th><th className="p-3">Position</th><th className="p-3">Experience</th><th className="p-3">Status</th><th className="p-3">Received</th><th className="p-3">Reference</th></tr></thead>
     <tbody>
      {applications.map(item=><tr key={item.id} onClick={()=>setSelectedId(item.id)} className={'cursor-pointer border-t border-slate-100 transition hover:bg-sky-50/70 '+(selectedId===item.id?'bg-sky-50':'')}>
       <td className="p-3"><b className="block text-[#16364b]">{item.full_name}</b><span className="text-xs text-slate-500">{item.email}</span></td><td className="p-3">{item.vacancy?.title||'—'}</td><td className="p-3">{item.years_experience} year(s)</td><td className="p-3"><span className={'rounded-full px-2.5 py-1 text-[10px] font-extrabold '+(STATUS_STYLE[item.status]||'bg-slate-100 text-slate-600')}>{STATUS_LABEL[item.status]||item.status}</span></td><td className="p-3 text-xs text-slate-500">{showDate(item.submitted_at)}</td><td className="p-3 font-mono text-xs text-sky-800">{item.reference_code}</td>
      </tr>)}
      {!loading&&applications.length===0&&<tr><td colSpan={6} className="p-8 text-center text-sm text-slate-500">No applications match those filters.</td></tr>}
     </tbody>
    </table></div>
    {loading&&<p className="p-4 text-sm text-slate-500">Loading applications…</p>}
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-xs text-slate-500"><span>Page {page} of {Math.max(1,Math.ceil(total/pageSize))}</span><div className="flex gap-2"><button type="button" disabled={page<=1||loading} onClick={()=>setPage(x=>Math.max(1,x-1))} className="min-h-9 rounded-lg border px-3 font-bold disabled:opacity-40">Previous</button><button type="button" disabled={page>=Math.ceil(total/pageSize)||loading} onClick={()=>setPage(x=>x+1)} className="min-h-9 rounded-lg border px-3 font-bold disabled:opacity-40">Next</button></div></div>
   </div>
   {selectedId&&<section className="mt-5 rounded-2xl border border-white bg-white/90 p-5 shadow-sm sm:p-6">
    {!detail?<p className="text-sm text-slate-500">Loading candidate details…</p>:<>
     <div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-[10px] font-black uppercase tracking-[.16em] text-emerald-700">Candidate profile</p><h2 className="mt-2 text-xl font-black text-[#16364b]">{detail.full_name}</h2><p className="mt-1 text-xs text-slate-500">{detail.reference_code} · {detail.vacancy?.title}</p></div><button type="button" onClick={()=>setSelectedId('')} className="rounded-lg border p-2 text-slate-500" aria-label="Close candidate details"><X size={17}/></button></div>
     <div className="mt-5 grid min-w-0 gap-5 xl:grid-cols-[.9fr_1.1fr]">
      <div className="space-y-4">
       <div className="grid gap-2 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
        <p className="flex items-center gap-2 break-all"><Mail size={15} className="shrink-0 text-sky-700"/><a href={'mailto:'+detail.email} className="font-semibold text-sky-800 hover:underline">{detail.email}</a></p>
        <p className="flex min-w-0 items-center gap-2 break-all"><Phone size={15} className="shrink-0 text-emerald-700"/><a href={'tel:'+detail.phone} className="font-semibold text-sky-800 hover:underline">{detail.phone}</a></p>
        <p className="flex min-w-0 items-center gap-2 break-words"><MapPin size={15} className="shrink-0 text-sky-700"/>{detail.city}, {detail.country}</p>
        <p className="flex items-center gap-2"><UserRound size={15} className="shrink-0 text-emerald-700"/>{detail.years_experience} year(s) experience</p>
       </div>
       <div className="rounded-xl border border-sky-100 bg-sky-50/60 p-4"><p className="text-xs font-black uppercase tracking-wide text-sky-900">Application documents</p><p className="mt-2 break-all text-sm font-semibold text-[#35546a]">{detail.cv_file_name}</p><p className="mt-1 text-xs text-slate-500">{(detail.cv_size_bytes/1024/1024).toFixed(2)} MB · Private storage</p><div className="mt-3 flex flex-wrap gap-2">{detail.cv_file_name.toLowerCase().endsWith('.pdf')?<button type="button" onClick={()=>void openCv()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-sky-700 px-3 text-xs font-bold text-white"><FileText size={15}/> Preview CV <ExternalLink size={13}/></button>:<p className="w-full text-xs leading-5 text-slate-600">Word documents cannot be previewed directly in most browsers. Download the file to review it.</p>}<button type="button" onClick={()=>void downloadCv()} className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-sky-200 bg-white px-3 text-xs font-bold text-sky-800"><Download size={15}/> Download CV</button></div></div>
       <div className="rounded-xl border border-slate-100 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-600">Education / professional training</p><p className="mt-2 text-sm leading-6 text-slate-700">{detail.education}</p>{detail.current_position&&<><p className="mt-4 text-xs font-black uppercase tracking-wide text-slate-600">Current role</p><p className="mt-2 text-sm text-slate-700">{detail.current_position}</p></>}{detail.linkedin_url&&<p className="mt-3 text-sm"><a target="_blank" rel="noreferrer" href={detail.linkedin_url} className="font-semibold text-sky-800 hover:underline">LinkedIn profile</a></p>}{detail.portfolio_url&&<p className="mt-2 text-sm"><a target="_blank" rel="noreferrer" href={detail.portfolio_url} className="font-semibold text-sky-800 hover:underline">Portfolio / website</a></p>}</div>
      </div>
      <div className="space-y-4">
       <div className="rounded-xl border border-slate-100 p-4"><h3 className="text-sm font-black text-[#16364b]">Candidate motivation</h3><p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-600">{detail.motivation}</p></div>
       <div className="rounded-xl border border-slate-100 p-4"><h3 className="text-sm font-black text-[#16364b]">Recruitment decision</h3><form className="mt-3 grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]" onSubmit={e=>{e.preventDefault();void mutate('update_status',{applicationId:detail.id,status:statusChoice,note:statusNote.trim()||undefined});setStatusNote('');}}><select value={statusChoice} onChange={e=>setStatusChoice(e.target.value)} className="min-h-10 rounded-lg border border-slate-200 px-2 text-xs">{STATUSES.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><input value={statusNote} onChange={e=>setStatusNote(e.target.value)} placeholder="Decision note (optional)" maxLength={3000} className="min-h-10 rounded-lg border border-slate-200 px-3 text-xs"/><button type="submit" disabled={busy||statusChoice===detail.status} className="min-h-10 rounded-lg bg-emerald-700 px-3 text-xs font-bold text-white disabled:opacity-50">Update</button></form></div>
       <div className="grid min-w-0 gap-3 xl:grid-cols-2">
        <form className="rounded-xl border border-slate-100 p-4" onSubmit={e=>{e.preventDefault();void mutate('add_note',{applicationId:detail.id,note:internalNote});setInternalNote('');}}><h3 className="flex items-center gap-2 text-xs font-black text-[#16364b]"><MessageSquare size={15}/> Internal note</h3><textarea required minLength={2} maxLength={3000} rows={3} value={internalNote} onChange={e=>setInternalNote(e.target.value)} placeholder="Recruitment-only note…" className="mt-3 w-full rounded-lg border border-slate-200 p-2.5 text-xs"/><button type="submit" disabled={busy||internalNote.trim().length<2} className="mt-2 min-h-9 w-full rounded-lg border border-sky-100 bg-sky-50 text-xs font-bold text-sky-800 disabled:opacity-50">Save internal note</button></form>
        <form className="rounded-xl border border-slate-100 p-4" onSubmit={e=>{e.preventDefault();void mutate('log_contact',{applicationId:detail.id,note:contactNote,contactMethod});setContactNote('');}}><h3 className="flex items-center gap-2 text-xs font-black text-[#16364b]"><Phone size={15}/> Log candidate contact</h3><select value={contactMethod} onChange={e=>setContactMethod(e.target.value)} className="mt-3 min-h-9 w-full rounded-lg border border-slate-200 px-2 text-xs"><option value="email">Email</option><option value="phone">Phone call</option><option value="whatsapp">WhatsApp</option><option value="meeting">Meeting</option><option value="other">Other</option></select><textarea required minLength={2} maxLength={3000} rows={2} value={contactNote} onChange={e=>setContactNote(e.target.value)} placeholder="Record outcome or next action…" className="mt-2 w-full rounded-lg border border-slate-200 p-2.5 text-xs"/><button type="submit" disabled={busy||contactNote.trim().length<2} className="mt-2 min-h-9 w-full rounded-lg bg-sky-700 text-xs font-bold text-white disabled:opacity-50">Save contact record</button></form>
       </div>
       <div className="rounded-xl border border-slate-100 p-4"><h3 className="text-sm font-black text-[#16364b]">Recruitment activity</h3><div className="mt-4 space-y-3">{events.map(item=><div key={item.id} className="border-l-2 border-sky-200 pl-3"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-xs text-[#35546a]">{item.event_type==='status_change'?'Status update':item.event_type==='contact'?'Contact · '+item.contact_method:'Internal note'}</b><time className="text-[10px] text-slate-400">{showDate(item.created_at)}</time></div>{item.previous_status!==null&&<p className="mt-1 text-[11px] text-slate-500">{STATUS_LABEL[item.previous_status]||item.previous_status} → {STATUS_LABEL[item.new_status||'']||item.new_status}</p>}<p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-slate-600">{item.note}</p></div>)}{events.length===0&&<p className="text-xs text-slate-500">No recruitment activity recorded yet.</p>}</div></div>
      </div>
     </div>
     <p className="mt-5 text-[11px] text-slate-400">Submitted {showDate(detail.submitted_at)} · Last updated {showDate(detail.updated_at)}</p>
    </>}
   </section>}
  </>:<>
   <div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><h2 className="text-xl font-black text-[#16364b]">Vacancy management</h2><p className="mt-1 text-xs text-slate-500">Draft, publish, edit or close positions on matmove.space/careers.</p></div><button type="button" onClick={()=>openEditor()} className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-700 px-4 text-xs font-bold text-white"><Plus size={16}/> Add vacancy</button></div>
   {editorOpen&&<form onSubmit={saveVacancy} className="mb-5 space-y-4 rounded-2xl border border-sky-100 bg-white p-5 shadow-sm">
    <div className="flex items-center justify-between gap-3"><h3 className="font-black text-[#16364b]">{draft.id?'Edit vacancy':'Create vacancy'}</h3><button type="button" onClick={()=>{setEditorOpen(false);setDraft(BLANK);}} className="rounded-lg border p-2 text-slate-500"><X size={16}/></button></div>
    <div className="grid min-w-0 gap-3 lg:grid-cols-2"><label className="text-xs font-bold text-slate-600">Role title *<input required minLength={2} maxLength={120} value={draft.title} onChange={e=>setDraft({...draft,title:e.target.value})} className="mt-2 min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"/></label><label className="text-xs font-bold text-slate-600">Publication status<select value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value as Draft['status']})} className="mt-2 min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"><option value="draft">Draft — not public</option><option value="open">Open — accepting applications</option><option value="closed">Closed — no new applications</option></select></label></div>
    <label className="block text-xs font-bold text-slate-600">Public summary *<textarea required minLength={10} maxLength={400} rows={2} value={draft.summary} onChange={e=>setDraft({...draft,summary:e.target.value})} className="mt-2 w-full rounded-lg border border-slate-200 p-3 text-sm"/></label>
    <label className="block text-xs font-bold text-slate-600">Full role description *<textarea required minLength={20} maxLength={5000} rows={4} value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})} className="mt-2 w-full rounded-lg border border-slate-200 p-3 text-sm"/></label>
    <div className="grid min-w-0 gap-3 xl:grid-cols-3"><label className="text-xs font-bold text-slate-600">Responsibilities *<textarea required rows={5} value={draft.responsibilities} onChange={e=>setDraft({...draft,responsibilities:e.target.value})} placeholder="One responsibility per line" className="mt-2 w-full rounded-lg border border-slate-200 p-3 text-sm"/></label><label className="text-xs font-bold text-slate-600">Qualifications *<textarea required rows={5} value={draft.qualifications} onChange={e=>setDraft({...draft,qualifications:e.target.value})} placeholder="One qualification per line" className="mt-2 w-full rounded-lg border border-slate-200 p-3 text-sm"/></label><label className="text-xs font-bold text-slate-600">Preferred experience<textarea rows={5} value={draft.preferredQualifications} onChange={e=>setDraft({...draft,preferredQualifications:e.target.value})} placeholder="One item per line" className="mt-2 w-full rounded-lg border border-slate-200 p-3 text-sm"/></label></div>
    <div className="grid gap-3 lg:grid-cols-2"><label className="text-xs font-bold text-slate-600">Application closing date (optional)<input type="datetime-local" value={draft.closingAt} onChange={e=>setDraft({...draft,closingAt:e.target.value})} className="mt-2 min-h-10 w-full rounded-lg border border-slate-200 px-3 text-sm"/></label><div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600"><b>Location:</b> Freetown, Sierra Leone<br/><b>Employment:</b> Full-time<br/><b>Salary:</b> Discussed with shortlisted candidates.</div></div>
    <div className="flex flex-wrap gap-2"><button type="submit" disabled={busy} className="min-h-10 rounded-lg bg-emerald-700 px-5 text-xs font-bold text-white disabled:opacity-50">{busy?'Saving…':'Save vacancy'}</button><button type="button" disabled={busy} onClick={()=>{setEditorOpen(false);setDraft(BLANK);}} className="min-h-10 rounded-lg border px-4 text-xs font-bold text-slate-600">Cancel</button></div>
   </form>}
   <div className="grid min-w-0 gap-4 lg:grid-cols-2">
    {vacancies.map(item=><article key={item.id} className="rounded-2xl border border-white bg-white/85 p-5 shadow-sm"><div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="text-lg font-black text-[#16364b]">{item.title}</h3><p className="mt-1 flex items-center gap-1.5 text-xs text-slate-500"><MapPin size={13}/>{item.location} · {item.employment_type}</p></div><span className={'rounded-full px-3 py-1.5 text-[10px] font-black uppercase '+(item.status==='open'?'bg-emerald-50 text-emerald-800':item.status==='draft'?'bg-amber-50 text-amber-800':'bg-slate-100 text-slate-600')}>{item.status}</span></div><p className="mt-4 text-sm leading-6 text-slate-600">{item.summary}</p><p className="mt-3 text-[11px] text-slate-400">Published {showDate(item.published_at)} {item.closing_at?'· Closes '+showDate(item.closing_at):''}</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={()=>openEditor(item)} className="min-h-9 rounded-lg border border-sky-100 px-3 text-xs font-bold text-sky-800">Edit details</button><button type="button" onClick={()=>void mutate('save_vacancy',{id:item.id,title:item.title,summary:item.summary,description:item.description,responsibilities:item.responsibilities,qualifications:item.qualifications,preferredQualifications:item.preferred_qualifications,status:item.status==='open'?'closed':'open',closingAt:item.closing_at})} disabled={busy} className="min-h-9 rounded-lg border px-3 text-xs font-bold text-slate-600 disabled:opacity-50">{item.status==='open'?'Close applications':item.status==='closed'?'Reopen vacancy':'Publish vacancy'}</button></div></article>)}
    {!vacancies.length&&<p className="rounded-xl bg-white p-5 text-sm text-slate-500">No vacancies are configured yet. Add a vacancy to publish an opportunity.</p>}
   </div>
  </>}
 </AdminLayout>;
}
