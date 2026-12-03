import {useEffect,useRef,useState} from 'react';
import {Download,Loader2,XCircle} from 'lucide-react';
import {useAdminAccess,canAccess} from '@/lib/adminAccess';
import {loadCompleteReport,loadReportCatalog} from '@/lib/adminReports';
import {exportCompleteCsv} from '@/lib/csvExport';

export type FullHistoryExportItem={
  reportId:string;
  permission:string;
  filename:string;
  title:string;
  description:string;
};

export default function FullHistoryExports({items}:{items:FullHistoryExportItem[]}) {
  const access=useAdminAccess();
  const stamp=JSON.stringify([access?.id,access?.is_active,access?.is_owner,[...(access?.permissions||[])].sort()]);
  const current=useRef(stamp);current.current=stamp;
  const active=useRef<AbortController|null>(null);
  const busy=useRef(false);
  const [exporting,setExporting]=useState('');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');

  useEffect(()=>()=>{active.current?.abort();active.current=null;busy.current=false;},[]);
  useEffect(()=>{
    active.current?.abort();
    active.current=null;
    busy.current=false;
    setExporting('');
    setError('');
    setNotice('');
  },[stamp]);

  async function run(item:FullHistoryExportItem) {
    if(busy.current||!access?.id||!canAccess(access,item.permission))return;
    busy.current=true;
    const actor=access.id;
    const operationStamp=stamp;
    const controller=new AbortController();
    active.current?.abort();
    active.current=controller;
    const valid=()=>current.current===operationStamp&&!controller.signal.aborted;
    setExporting(item.reportId);
    setError('');
    setNotice('');
    try {
      const catalog=await loadReportCatalog(actor,controller.signal);
      if(!valid())return;
      const definition=catalog.find(report=>
        report.id===item.reportId&&report.permission===item.permission&&report.available,
      );
      if(!definition)throw new Error('This complete history is not available to your current Admin assignment.');
      const report=await loadCompleteReport({
        userId:actor,
        report:definition,
        signal:controller.signal,
      });
      if(!valid())return;
      const count=await exportCompleteCsv({
        userId:actor,
        section:item.permission,
        filename:item.filename,
        report,
        signal:controller.signal,
        isCurrent:valid,
      });
      if(valid())setNotice('Downloaded '+count.toLocaleString()+' complete records: '+item.title+'.');
    } catch(reason) {
      if(valid())setError(reason instanceof Error?reason.message:'The complete history export could not be confirmed.');
    } finally {
      if(active.current===controller)active.current=null;
      if(valid())setExporting('');
      if(current.current===operationStamp)busy.current=false;
    }
  }

  function cancel() {
    active.current?.abort();
    active.current=null;
    busy.current=false;
    setExporting('');
    setNotice('Export cancelled. No partial CSV was downloaded.');
  }

  const available=items.filter(item=>access&&canAccess(access,item.permission));
  if(!available.length)return null;

  return <section aria-label="Complete database history exports" className="my-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div>
      <h2 className="text-sm font-bold text-slate-900">Complete database history</h2>
      <p className="mt-1 text-xs leading-5 text-slate-600">These exports collect every authorised database page and verify the final page before creating a CSV. They are separate from limited live-provider batches shown elsewhere on this screen.</p>
    </div>
    <div className="grid gap-2 md:grid-cols-2">
      {available.map(item=><div key={item.reportId} className="flex min-w-0 items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-slate-800">{item.title}</p>
          <p className="mt-1 text-[11px] leading-4 text-slate-500">{item.description}</p>
        </div>
        <button type="button" onClick={()=>void run(item)} disabled={!!exporting} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-50">
          {exporting===item.reportId?<Loader2 size={14} className="animate-spin"/>:<Download size={14}/>}
          {exporting===item.reportId?'Exporting…':'Export CSV'}
        </button>
      </div>)}
    </div>
    {exporting&&<div className="flex items-center justify-between gap-3 rounded-lg bg-indigo-50 px-3 py-2 text-xs text-indigo-900"><span>Retrieving and verifying all pages…</span><button type="button" onClick={cancel} className="inline-flex min-h-8 items-center gap-1 font-bold"><XCircle size={13}/>Cancel</button></div>}
    {error&&<p role="alert" className="text-xs text-red-800">{error}</p>}
    {notice&&<p role="status" className="text-xs text-emerald-800">{notice}</p>}
  </section>;
}
