import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import {
 Activity,BarChart3,CalendarDays,Car,CheckCircle2,Clock3,Database,
 Download,FileSpreadsheet,Filter,RefreshCw,Search,ShieldCheck,ShoppingBag,TrendingUp,Users,Wallet,X
} from 'lucide-react';
import AdminLayout from '@/components/AdminLayout';
import {canAccess,sections,useAdminAccess} from '@/lib/adminAccess';
import {
 loadReportCatalog,loadReportInsights,loadCompleteReport,
 type CompleteReport,type ReportDefinition,type ReportInsights,type ReportPeriod
} from '@/lib/adminReports';
import {exportCompleteCsv} from '@/lib/csvExport';

const currency='SLE';
function count(value:string|null|undefined){return value==null?'—':BigInt(value).toLocaleString();}
function money(value:string|null|undefined){
 if(value==null)return 'Not assigned';
 const minor=BigInt(value),whole=minor/100n,cents=String(minor%100n).padStart(2,'0');
 return currency+' '+whole.toLocaleString()+'.'+cents;
}
function label(key:string){return key.replace(/_/g,' ')+(key.endsWith('_minor')?' (SLE cents)':'');}
function message(error:unknown){return error instanceof Error?error.message:'Report request failed. Retry this section.';}
function reportGroup(permission:string){
 if(permission==='customers')return 'Customers';
 if(permission==='dispatch'||permission==='pricing')return 'Rides & delivery';
 if(['financials','transactions','payouts','special'].includes(permission))return 'Finance & payments';
 if(permission==='kyc'||permission==='account-deletions')return 'Compliance';
 if(permission.startsWith('games'))return 'Games';
 if(['staff','logs'].includes(permission))return 'Governance';
 return 'Operations';
}
function formatPeriod(period:ReportPeriod){return period==='daily'?'Last 30 days':period==='weekly'?'Last 12 weeks':'Last 12 months';}
function displayDate(value:string){return new Date(value+'T12:00:00').toLocaleDateString(undefined,{day:'numeric',month:'short'});}
function ChartPanel({title,subtitle,points,series,unit='count'}:{
 title:string;subtitle:string;points:NonNullable<ReportInsights['trends']['activity']>;series:{key:string;label:string;color:string}[];unit?:'count'|'money';
}){
 const max=points.reduce((highest,point)=>series.reduce((inner,item)=>{
  const value=BigInt(String((point as Record<string,unknown>)[item.key]??'0'));
  return value>inner?value:inner;
 },highest),0n);
 const safeMax=max>0n?max:1n;
 const xAt=(index:number)=>points.length<=1?320:24+index*(592/(points.length-1));
 const yAt=(value:string)=>166-Number((BigInt(value||'0')*132n)/safeMax);
 const dateLabel=(value:string)=>formatPeriodDate(value,points.length);
 return <article className="min-w-0 rounded-2xl border border-white/90 bg-white/80 p-4 shadow-sm sm:p-5">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700">Visual report</p><h3 className="mt-1 text-base font-bold text-slate-900">{title}</h3><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div>
   <span className="rounded-full border border-slate-200 bg-white/80 px-3 py-1 text-[11px] font-bold text-slate-500">{points.length} data points</span>
  </div>
  <div className="mt-4 overflow-x-auto">
   <svg viewBox="0 0 640 196" role="img" aria-label={title+' chart'} className="h-48 min-w-[520px] w-full overflow-visible">
    {[34,78,122,166].map(y=><line key={y} x1="24" x2="616" y1={y} y2={y} stroke="#dbe7ee" strokeDasharray="4 6" strokeWidth="1"/>)}
    {series.map(item=>{
     const pts=points.map((point,index)=>xAt(index)+','+yAt(String((point as Record<string,unknown>)[item.key]??'0'))).join(' ');
     return <g key={item.key}>
      <polyline points={pts} fill="none" stroke={item.color} strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"/>
      {points.map((point,index)=>{
       const value=String((point as Record<string,unknown>)[item.key]??'0');
       return <circle key={point.date+'-'+item.key} cx={xAt(index)} cy={yAt(value)} r="3.4" fill={item.color} stroke="white" strokeWidth="1.5"><title>{point.date}: {unit==='money'?money(value):count(value)}</title></circle>;
      })}
     </g>;
    })}
   </svg>
  </div>
  <div className="mt-1 flex flex-wrap gap-x-4 gap-y-2">
   {series.map(item=><span key={item.key} className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600"><span className="h-2.5 w-2.5 rounded-full" style={{backgroundColor:item.color}}/>{item.label}</span>)}
  </div>
  <div className="mt-3 flex justify-between text-[10px] font-medium text-slate-400"><span>{points[0]?dateLabel(points[0].date):''}</span><span>{points[Math.floor(points.length/2)]?dateLabel(points[Math.floor(points.length/2)].date):''}</span><span>{points[points.length-1]?dateLabel(points[points.length-1].date):''}</span></div>
 </article>;
}
function formatPeriodDate(value:string,length:number){
 const d=new Date(value+'T12:00:00');
 return length===30?d.toLocaleDateString(undefined,{day:'numeric',month:'short'}):d.toLocaleDateString(undefined,{month:'short',year:'2-digit'});
}
function BookingBars({points}:{points:NonNullable<ReportInsights['trends']['bookings']>}){
 const max=points.reduce((best,p)=>BigInt(p.total||'0')>best?BigInt(p.total||'0'):best,0n)||1n;
 return <article className="min-w-0 rounded-2xl border border-white/90 bg-white/80 p-4 shadow-sm sm:p-5">
  <div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold uppercase tracking-[.16em] text-sky-700">Operations</p><h3 className="mt-1 text-base font-bold text-slate-900">Booking activity</h3><p className="mt-1 text-xs text-slate-500">Requests created, completed and cancelled</p></div><Car size={19} className="text-sky-700"/></div>
  <div className="mt-5 flex h-36 items-end gap-[3px] overflow-x-auto pb-1" role="img" aria-label="Booking activity chart">
   {points.map(point=>{
    const total=BigInt(point.total||'0'),completed=BigInt(point.completed||'0'),cancelled=BigInt(point.cancelled||'0');
    const totalHeight=total===0n?2:Math.max(5,Number(total*100n/max));
    const completedHeight=total===0n?0:Number(completed*BigInt(totalHeight)/total);
    const cancelledHeight=total===0n?0:Number(cancelled*BigInt(totalHeight)/total);
    return <div key={point.date} title={point.date+': '+count(point.total)+' total · '+count(point.completed)+' completed · '+count(point.cancelled)+' cancelled'} className="flex h-full min-w-[8px] flex-1 items-end justify-center">
     <div className="flex w-full max-w-3 flex-col overflow-hidden rounded-t-sm bg-slate-100" style={{height:totalHeight+'%'}}>
      <span className="w-full bg-emerald-500" style={{height:completedHeight+'%'}}/>
      <span className="w-full bg-rose-400" style={{height:cancelledHeight+'%'}}/>
     </div>
    </div>;
   })}
  </div>
  <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs font-semibold text-slate-600"><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-emerald-500"/>Completed</span><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-rose-400"/>Cancelled</span><span className="inline-flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-sm bg-slate-200"/>Other / pending</span></div>
  <div className="mt-3 flex justify-between text-[10px] font-medium text-slate-400"><span>{points[0]?formatPeriodDate(points[0].date,points.length):''}</span><span>{points[points.length-1]?formatPeriodDate(points[points.length-1].date,points.length):''}</span></div>
 </article>;
}

function BookingOutcomeCard({points}:{points:NonNullable<ReportInsights['trends']['bookings']>}){
 const totals=points.reduce((sum,point)=>({
  total:sum.total+BigInt(point.total||'0'),
  completed:sum.completed+BigInt(point.completed||'0'),
  cancelled:sum.cancelled+BigInt(point.cancelled||'0')
 }),{total:0n,completed:0n,cancelled:0n});
 const completed=totals.completed>totals.total?totals.total:totals.completed;
 const remaining=totals.total-completed;
 const cancelled=totals.cancelled>remaining?remaining:totals.cancelled;
 const other=remaining-cancelled;
 const denominator=totals.total>0n?totals.total:1n;
 const completedPct=Number(completed*10000n/denominator)/100;
 const cancelledPct=Number(cancelled*10000n/denominator)/100;
 const otherPct=Math.max(0,100-completedPct-cancelledPct);
 const gradient='conic-gradient(#059669 0% '+completedPct+'%, #f59e0b '+completedPct+'% '+(completedPct+cancelledPct)+'%, #cbd5e1 '+(completedPct+cancelledPct)+'% 100%)';
 return <article className="min-w-0 rounded-2xl border border-white/90 bg-white/85 p-4 shadow-sm sm:p-5">
  <div><p className="text-xs font-bold uppercase tracking-[.16em] text-emerald-700">Service quality</p><h3 className="mt-1 text-base font-bold text-slate-900">Booking outcomes</h3><p className="mt-1 text-xs text-slate-500">Completed, cancelled and other booking states in the selected period.</p></div>
  {totals.total===0n?<p className="mt-5 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No booking outcomes recorded in this period.</p>:<div className="mt-5 flex flex-wrap items-center gap-5">
   <div className="relative h-36 w-36 shrink-0 rounded-full" role="img" aria-label={count(String(totals.total))+' bookings: '+completedPct.toFixed(1)+'% completed, '+cancelledPct.toFixed(1)+'% cancelled'} style={{background:gradient}}>
    <div className="absolute inset-[17px] grid place-items-center rounded-full bg-white text-center"><div><p className="text-2xl font-black tabular-nums text-slate-900">{count(String(totals.total))}</p><p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Bookings</p></div></div>
   </div>
   <div className="min-w-[150px] flex-1 space-y-3">
    {[{label:'Completed',value:completed,color:'bg-emerald-600',pct:completedPct},{label:'Cancelled',value:cancelled,color:'bg-amber-500',pct:cancelledPct},{label:'Other / pending',value:other,color:'bg-slate-300',pct:otherPct}].map(item=><div key={item.label}><div className="flex items-center justify-between gap-3 text-xs"><span className="inline-flex items-center gap-2 font-semibold text-slate-700"><i className={'h-2.5 w-2.5 rounded-full '+item.color}/>{item.label}</span><b className="tabular-nums text-slate-900">{count(String(item.value))} · {item.pct.toFixed(1)}%</b></div><div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={'h-full rounded-full '+item.color} style={{width:item.pct+'%'}}/></div></div>)}
   </div>
  </div>}
 </article>;
}
function ReportedValueComparison({metrics}:{metrics:ReportInsights['metrics']}){
 const rows=[
  {label:'Gross turnover',value:metrics.grossTurnoverMinor},
  {label:'Platform fees',value:metrics.platformFeesMinor},
  {label:'Driver earnings',value:metrics.driverEarningsMinor},
  {label:'Merchant sales',value:metrics.merchantSalesMinor}
 ].filter((row):row is {label:string;value:string}=>row.value!==null);
 const max=rows.reduce((best,row)=>BigInt(row.value)>best?BigInt(row.value):best,0n)||1n;
 return <article className="min-w-0 rounded-2xl border border-white/90 bg-white/85 p-4 shadow-sm sm:p-5">
  <div><p className="text-xs font-bold uppercase tracking-[.16em] text-violet-700">Financial performance</p><h3 className="mt-1 text-base font-bold text-slate-900">Reported value comparison</h3><p className="mt-1 text-xs text-slate-500">Separate confirmed measures shown on the same scale. These categories are not added together.</p></div>
  {!rows.length?<p className="mt-5 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No financial measures are assigned to this view.</p>:<div className="mt-5 space-y-4">
   {rows.map((row,index)=>{const value=BigInt(row.value),width=Number(value*10000n/max)/100;const tones=['from-emerald-600 to-emerald-400','from-sky-600 to-sky-400','from-violet-600 to-violet-400','from-amber-600 to-amber-400'];return <div key={row.label}><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-semibold text-slate-700">{row.label}</span><strong className="text-sm font-black tabular-nums text-slate-900">{money(row.value)}</strong></div><div className="mt-2 h-2.5 overflow-hidden rounded-full bg-slate-100"><div className={'h-full rounded-full bg-gradient-to-r '+tones[index]} style={{width:width+'%'}}/></div></div>})}
  </div>}
  <p className="mt-4 border-t border-slate-100 pt-3 text-[10px] leading-4 text-slate-500">Turnover is gross customer spend. Platform fees are not net profit, and driver earnings or merchant sales are reported separately.</p>
 </article>;
}
function OperationalActivityBars({metrics}:{metrics:ReportInsights['metrics']}){
 const rows=[
  {label:'Active customers',value:metrics.activeCustomers},
  {label:'New accounts',value:metrics.newCustomers},
  {label:'Completed rides',value:metrics.completedRides},
  {label:'Merchant orders',value:metrics.merchantOrders},
  {label:'Confirmed activities',value:metrics.activityCount}
 ].filter((row):row is {label:string;value:string}=>row.value!==null);
 const max=rows.reduce((best,row)=>BigInt(row.value)>best?BigInt(row.value):best,0n)||1n;
 return <article className="min-w-0 rounded-2xl border border-white/90 bg-white/85 p-4 shadow-sm sm:p-5">
  <div><p className="text-xs font-bold uppercase tracking-[.16em] text-sky-700">Platform activity</p><h3 className="mt-1 text-base font-bold text-slate-900">Activity by area</h3><p className="mt-1 text-xs text-slate-500">Confirmed counts for the selected reporting window.</p></div>
  {!rows.length?<p className="mt-5 rounded-xl bg-slate-50 p-5 text-center text-sm text-slate-500">No activity counts are assigned to this view.</p>:<div className="mt-5 space-y-3">
   {rows.map((row,index)=>{const width=Number(BigInt(row.value)*10000n/max)/100;const fills=['bg-sky-600','bg-cyan-500','bg-emerald-600','bg-amber-500','bg-violet-600'];return <div key={row.label}><div className="mb-1 flex items-center justify-between gap-3 text-xs"><span className="font-semibold text-slate-700">{row.label}</span><b className="tabular-nums text-slate-900">{count(row.value)}</b></div><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={'h-full rounded-full '+fills[index]} style={{width:width+'%'}}/></div></div>})}
  </div>}
 </article>;
}

function RankingCard({title,subtitle,rows,valueKey,countKey}:{title:string;subtitle:string;rows:NonNullable<ReportInsights['leaderboards']['customers']>;valueKey:'turnover_minor'|'earnings_minor'|'sales_minor';countKey:'transactions'|'completed_trips'|'completed_orders'}){
 const max=rows.reduce((best,row)=>BigInt(String(row[valueKey]||'0'))>best?BigInt(String(row[valueKey]||'0')):best,0n)||1n;
 return <article className="min-w-0 overflow-hidden rounded-2xl border border-white/90 bg-white/85 shadow-sm">
  <div className="border-b border-slate-100 px-4 py-4 sm:px-5"><h3 className="font-bold text-slate-900">{title}</h3><p className="mt-1 text-xs text-slate-500">{subtitle}</p></div>
  {!rows.length?<p className="px-5 py-8 text-sm text-slate-500">No confirmed activity in this period.</p>:<div className="divide-y divide-slate-100">
   {rows.map((row,index)=>{
    const amount=String(row[valueKey]||'0'),width=Number(BigInt(amount)*10000n/max)/100;
    return <div key={row.id} className="px-4 py-3 sm:px-5">
     <div className="flex items-center gap-3">
      <span className={'grid h-8 w-8 shrink-0 place-items-center rounded-xl text-xs font-black '+(index===0?'bg-emerald-100 text-emerald-800':'bg-slate-100 text-slate-500')}>{index+1}</span>
      <div className="min-w-0 flex-1"><p className="truncate text-sm font-bold text-slate-800">{row.name}</p><p className="mt-0.5 text-[11px] text-slate-500">{count(row[countKey])} {countKey==='transactions'?'transactions':countKey==='completed_trips'?'settled trips':'completed orders'}</p></div>
      <p className="shrink-0 text-right text-sm font-extrabold tabular-nums text-slate-900">{money(amount)}</p>
     </div>
     <div className="ml-11 mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-sky-500" style={{width:width+'%'}}/></div>
    </div>;
   })}
  </div>}
 </article>;
}
function MetricCard({title,value,note,icon,accent}:{title:string;value:string;note:string;icon:ReactNode;accent:string}){
 return <article className="min-w-0 rounded-2xl border border-white/90 bg-white/85 p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg sm:p-5">
  <div className="flex items-start justify-between gap-3"><span className="text-xs font-bold uppercase tracking-[.12em] text-slate-500">{title}</span><span className={'grid h-9 w-9 place-items-center rounded-xl '+accent}>{icon}</span></div>
  <p className="mt-4 break-words text-[clamp(1.2rem,2vw,1.7rem)] font-black tracking-tight text-slate-900 tabular-nums">{value}</p>
  <p className="mt-1 text-[11px] leading-5 text-slate-500">{note}</p>
 </article>;
}
function ReportCategory({title,items,selected,onSelect}:{title:string;items:ReportDefinition[];selected:string;onSelect:(id:string)=>void}){
 return <section className="min-w-0 rounded-2xl border border-white/90 bg-white/75 p-4 shadow-sm sm:p-5">
  <div className="mb-3 flex items-center justify-between gap-3"><div><h3 className="font-bold text-slate-900">{title}</h3><p className="mt-0.5 text-xs text-slate-500">{items.length} report{items.length===1?'':'s'}</p></div><FileSpreadsheet size={18} className="text-emerald-700"/></div>
  <div className="space-y-2">
   {items.map(item=><button key={item.id} type="button" onClick={()=>onSelect(item.id)} className={'flex w-full items-center gap-3 rounded-xl border p-3 text-left transition '+(selected===item.id?'border-sky-300 bg-sky-50/80 shadow-sm':'border-slate-100 bg-white/70 hover:border-slate-200 hover:bg-slate-50')}>
    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-100 text-slate-600"><FileSpreadsheet size={16}/></span>
    <span className="min-w-0 flex-1"><span className="block truncate text-sm font-bold text-slate-800">{item.title}</span><span className="mt-0.5 block text-[11px] text-slate-500">{item.columns.length} fields · {item.source==='gateway'?'Monime gateway':'Database history'}</span></span>
    <span className={'shrink-0 rounded-full px-2 py-1 text-[10px] font-bold '+(item.available?'bg-emerald-50 text-emerald-700':'bg-amber-50 text-amber-800')}>{item.available?'Ready':'Setup needed'}</span>
   </button>)}
  </div>
 </section>;
}
export default function ReportsPage(){
 const access=useAdminAccess();
 const allowed=Boolean(access&&sections.some(([key])=>canAccess(access,key)));
 const financial=canAccess(access,'financials');
 const customerAccess=canAccess(access,'customers');
 const dispatchAccess=canAccess(access,'dispatch');
 const transactionAccess=canAccess(access,'transactions');
 const stamp=JSON.stringify([access?.id,access?.is_active,access?.is_owner,[...(access?.permissions||[])].sort()]);
 const current=useRef(stamp);current.current=stamp;
 const alive=useRef(true),generation=useRef(0),operation=useRef<AbortController|null>(null),locked=useRef(false);
 const [loadedStamp,setLoadedStamp]=useState('');
 const [reload,setReload]=useState(0),[period,setPeriod]=useState<ReportPeriod>('daily');
 const [reports,setReports]=useState<ReportDefinition[]>([]),[selected,setSelected]=useState('');
 const [loading,setLoading]=useState(true),[catalogError,setCatalogError]=useState('');
 const [insights,setInsights]=useState<ReportInsights|null>(null),[insightsError,setInsightsError]=useState('');
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState(0),[notice,setNotice]=useState(''),[error,setError]=useState('');
 const [completed,setCompleted]=useState<CompleteReport|null>(null),[search,setSearch]=useState(''),[category,setCategory]=useState('All reports');
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;generation.current++;operation.current?.abort();locked.current=false;};},[]);
 useEffect(()=>{
  const controller=new AbortController(),version=++generation.current;
  operation.current?.abort();operation.current=controller;locked.current=false;
  setLoadedStamp(stamp);setBusy(false);setProgress(0);setCompleted(null);setNotice('');setError('');
  setReports([]);setSelected('');setCatalogError('');setInsights(null);setInsightsError('');
  setLoading(allowed);
  if(!allowed)return()=>controller.abort();
  const valid=()=>alive.current&&current.current===stamp&&generation.current===version&&!controller.signal.aborted;
  const identity=access!.id;
  void Promise.allSettled([
   loadReportCatalog(identity,controller.signal),
   loadReportInsights(identity,period,controller.signal)
  ]).then(([catalogResult,insightsResult])=>{
   if(!valid())return;
   if(catalogResult.status==='fulfilled'){
    const assigned=catalogResult.value.filter(report=>canAccess(access,report.permission));
    setReports(assigned);setSelected(assigned.find(r=>r.available)?.id||assigned[0]?.id||'');
   }else setCatalogError(message(catalogResult.reason));
   if(insightsResult.status==='fulfilled')setInsights(insightsResult.value);
   else setInsightsError(message(insightsResult.reason));
  }).finally(()=>{if(valid())setLoading(false);});
  return()=>controller.abort();
 },[stamp,reload,allowed,period]);
 const selectedReport=reports.find(r=>r.id===selected);
 const grouped=useMemo(()=>{
  const filtered=reports.filter(item=>{
   const matches=item.title.toLowerCase().includes(search.toLowerCase())||item.id.toLowerCase().includes(search.toLowerCase());
   return matches&&(category==='All reports'||reportGroup(item.permission)===category);
  });
  const order=['Customers','Rides & delivery','Finance & payments','Compliance','Games','Governance','Operations'];
  return order.map(title=>({title,items:filtered.filter(item=>reportGroup(item.permission)===title)})).filter(group=>group.items.length);
 },[reports,search,category]);
 function cancel(){generation.current++;operation.current?.abort();locked.current=false;setBusy(false);setProgress(0);setCompleted(null);setError('');setNotice('Export cancelled. No CSV was downloaded.');}
 async function exportHistory(){
  if(locked.current||!access||!selectedReport||!selectedReport.available||!canAccess(access,selectedReport.permission)||loading||catalogError)return;
  locked.current=true;const controller=new AbortController();operation.current?.abort();operation.current=controller;
  const version=++generation.current,identity=access.id,chosen=selectedReport;
  const valid=()=>alive.current&&current.current===stamp&&generation.current===version&&!controller.signal.aborted;
  setBusy(true);setProgress(0);setCompleted(null);setNotice('');setError('');
  try{
   const result=await loadCompleteReport({userId:identity,report:chosen,signal:controller.signal,onProgress:n=>{if(valid())setProgress(n);}});
   if(!valid())return;
   const total=await exportCompleteCsv({userId:identity,section:chosen.permission,filename:'matmove-'+chosen.id,report:result,signal:controller.signal,isCurrent:valid});
   if(!valid())return;
   setCompleted(result);setNotice('Export started: '+total.toLocaleString()+' records. '+(result.source==='gateway'?'All Monime pages loaded successfully.':'All database pages loaded successfully.'));
  }catch(e){if(valid())setError(message(e));}
  finally{if(valid()){locked.current=false;setBusy(false);}}
 }
 const metrics=insights?.metrics;
 const topCustomers=insights?.leaderboards.customers;
 const topDrivers=insights?.leaderboards.drivers;
 const topMerchants=insights?.leaderboards.merchants;
 const periodLabel=insights?insights.windowStart+' — '+insights.windowEnd:formatPeriod(period);
 const reportCount=reports.length,readyCount=reports.filter(report=>report.available).length;
 return <AdminLayout title="Reports & analytics" subtitle="Live business performance, customer value, operational trends and complete report exports.">
  {!allowed?<p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-700">Access denied. An active section assignment is required.</p>:<div className="mx-auto max-w-[1500px] space-y-6">
   <section className="overflow-hidden rounded-3xl border border-white/90 bg-[linear-gradient(115deg,rgba(6,72,58,.98),rgba(8,100,91,.94)_52%,rgba(19,91,139,.94))] p-5 text-white shadow-[0_20px_60px_rgba(10,54,75,.16)] sm:p-7">
    <div className="flex flex-wrap items-start justify-between gap-5">
     <div className="max-w-2xl"><div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-[10px] font-black uppercase tracking-[.18em]"><BarChart3 size={13}/>MatMove business intelligence</div><h2 className="mt-4 text-2xl font-black tracking-tight text-white sm:text-3xl">Know what is moving the business.</h2><p className="mt-2 max-w-xl text-sm leading-6 text-emerald-50/90">Review customer accounts, rides, merchant checkouts and orders, wallet activity, payments, KYC, travel, games and audit records. Export complete history from one reporting workspace.</p></div>
     <div className="flex flex-wrap items-center gap-2">
      <label className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 text-xs font-semibold text-white"><CalendarDays size={15}/><span className="sr-only">Reporting period</span><select aria-label="Reporting period" value={period} onChange={e=>setPeriod(e.target.value as ReportPeriod)} className="border-0 bg-transparent py-2 text-sm font-bold text-white outline-none"><option className="text-slate-900" value="daily">Daily · 30 days</option><option className="text-slate-900" value="weekly">Weekly · 12 weeks</option><option className="text-slate-900" value="monthly">Monthly · 12 months</option></select></label>
      <button type="button" disabled={loading} onClick={()=>setReload(n=>n+1)} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 text-sm font-bold text-white hover:bg-white/20 disabled:opacity-50"><RefreshCw size={15}/>Refresh</button>
     </div>
    </div>
    <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/15 pt-4 text-xs text-emerald-50/85"><span className="inline-flex items-center gap-2"><ShieldCheck size={14}/> Permission-scoped data</span><span className="inline-flex items-center gap-2"><Database size={14}/> Live Supabase records</span><span className="inline-flex items-center gap-2"><Clock3 size={14}/>{periodLabel}</span><span className="inline-flex items-center gap-2"><FileSpreadsheet size={14}/>{readyCount} of {reportCount} exports ready</span></div>
   </section>
   <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/85 p-4 shadow-sm">
    <div className="min-w-0"><h2 className="font-bold text-slate-900">Live Customer app order operations</h2><p className="mt-1 text-xs leading-5 text-slate-500">View paid, pending, delivered and cancelled merchant orders. Refunds are audited separately and require a confirmed provider receipt.</p></div>
    <a href="/orders" className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-bold text-white">Open order management <ShoppingBag size={15}/></a>
   </section>
   {insightsError&&<div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><span>{insightsError} The report library is still available below.</span><button type="button" onClick={()=>setReload(n=>n+1)} className="rounded-lg border border-amber-300 bg-white px-3 py-2 text-xs font-bold">Retry analytics</button></div>}
   {catalogError&&<div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{catalogError}<button type="button" onClick={()=>setReload(n=>n+1)} className="ml-3 underline">Retry reports</button></div>}
   <section className="space-y-3">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.16em] text-emerald-700">Executive snapshot</p><h2 className="mt-1 text-xl font-black text-slate-900">Business at a glance</h2><p className="mt-1 text-xs text-slate-500">{formatPeriod(period)} · values in SLE unless shown as counts</p></div><p className="text-[11px] text-slate-500">{insights?'Updated '+new Date(insights.generatedAt).toLocaleString():'Waiting for verified analytics'}</p></div>
    {loading&&!insights?<div role="status" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{Array.from({length:6},(_,i)=><div key={i} className="mm-admin-skeleton h-28 rounded-2xl"/> )}</div>:!metrics?<p className="rounded-2xl border border-slate-200 bg-white/70 p-5 text-sm text-slate-500">Analytics are not available yet. Refresh to retry the verified data source.</p>:<div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
     {financial&&<MetricCard title="Gross turnover" value={money(metrics.grossTurnoverMinor)} note="Customer spend across released rides, settled cash rides and completed merchant checkouts." icon={<TrendingUp size={18}/>} accent="bg-emerald-50 text-emerald-700"/>}
     {financial&&<MetricCard title="MatMove platform fees" value={money(metrics.platformFeesMinor)} note="Recorded platform fees only; this is not net profit or escrow balance." icon={<Wallet size={18}/>} accent="bg-sky-50 text-sky-700"/>}
     {financial&&<MetricCard title="Driver earnings" value={money(metrics.driverEarningsMinor)} note="Recorded driver share from released digital rides and settled cash rides." icon={<Car size={18}/>} accent="bg-violet-50 text-violet-700"/>}
     {financial&&transactionAccess&&<MetricCard title="Merchant product sales" value={money(metrics.merchantSalesMinor)} note="Completed product value; delivery and platform fees are shown separately." icon={<ShoppingBag size={18}/>} accent="bg-amber-50 text-amber-700"/>}
     {financial&&dispatchAccess&&<MetricCard title="Confirmed ride settlements" value={count(metrics.completedRides)} note="Released digital and settled cash ride payments in the selected period." icon={<CheckCircle2 size={18}/>} accent="bg-teal-50 text-teal-700"/>}
     {customerAccess&&financial&&<MetricCard title="Active customers" value={count(metrics.activeCustomers)} note="Unique customers with confirmed paid activity in this period." icon={<Users size={18}/>} accent="bg-blue-50 text-blue-700"/>}
     {customerAccess&&<MetricCard title="New customer accounts" value={count(metrics.newCustomers)} note="New rider, driver and merchant profiles registered in this period." icon={<Users size={18}/>} accent="bg-cyan-50 text-cyan-700"/>}
     {financial&&<MetricCard title="Completed financial activity" value={count(metrics.activityCount)} note="Released rides, settled cash rides and completed merchant checkouts." icon={<Activity size={18}/>} accent="bg-indigo-50 text-indigo-700"/>}
    </div>}
    {financial&&<p className="text-[11px] leading-5 text-slate-500">Turnover is gross activity, not MatMove revenue. Platform fees are not net profit. Refunds, pending transfers, review cases, cached wallet balances and unconfirmed Monime activity are excluded from these confirmed SLE totals.</p>}
   </section>
   <section className="space-y-3">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.16em] text-sky-700">Visual report</p><h2 className="mt-1 text-xl font-black text-slate-900">Trends, outcomes and performance</h2><p className="mt-1 text-xs text-slate-500">A visual view of verified platform activity for {formatPeriod(period).toLowerCase()}. Change the reporting period above to update every chart.</p></div><span className="rounded-full border border-slate-200 bg-white/80 px-3 py-1.5 text-[11px] font-bold text-slate-500">{periodLabel}</span></div>
    {!insights?<p className="rounded-2xl border border-slate-200 bg-white/70 p-5 text-sm text-slate-500">Visual reports will appear when analytics data is confirmed.</p>:<div className="grid gap-4 xl:grid-cols-2">
     {financial&&insights.trends.activity&&<ChartPanel title="Turnover and fee performance" subtitle="Confirmed gross customer spend compared with MatMove fees, driver earnings and merchant sales." points={insights.trends.activity} unit="money" series={[{key:'grossMinor',label:'Gross turnover',color:'#059669'},{key:'platformFeeMinor',label:'Platform fees',color:'#0284c7'},{key:'driverEarningsMinor',label:'Driver earnings',color:'#7c3aed'},{key:'merchantSalesMinor',label:'Merchant sales',color:'#d97706'}]}/>}
     {dispatchAccess&&insights.trends.bookings&&<BookingBars points={insights.trends.bookings}/>}
     {customerAccess&&insights.trends.registrations&&<ChartPanel title="Customer growth" subtitle="New rider, driver and merchant accounts created per period." points={insights.trends.registrations} series={[{key:'total',label:'New accounts',color:'#0284c7'}]}/>}
     {dispatchAccess&&insights.trends.bookings&&<BookingOutcomeCard points={insights.trends.bookings}/>}
     {financial&&<ReportedValueComparison metrics={insights.metrics}/>}
     {(customerAccess||dispatchAccess||transactionAccess)&&<OperationalActivityBars metrics={insights.metrics}/>}
    </div>}
   </section>
   {(topCustomers||topDrivers||topMerchants)&&<section className="space-y-3">
    <div><p className="text-xs font-black uppercase tracking-[.16em] text-emerald-700">Rankings</p><h2 className="mt-1 text-xl font-black text-slate-900">Who is driving the value?</h2><p className="mt-1 text-xs text-slate-500">Top 10 within {formatPeriod(period).toLowerCase()}, ranked by recorded SLE activity.</p></div>
    <div className="grid gap-4 xl:grid-cols-3">
     {topCustomers&&<RankingCard title="Highest-value customers" subtitle="Customer turnover from confirmed rides and completed checkouts." rows={topCustomers} valueKey="turnover_minor" countKey="transactions"/>}
     {topDrivers&&<RankingCard title="Top driver earnings" subtitle="Recorded driver share, not total ride fares." rows={topDrivers} valueKey="earnings_minor" countKey="completed_trips"/>}
     {topMerchants&&<RankingCard title="Top merchant sales" subtitle="Product value on completed orders, excluding delivery and fees." rows={topMerchants} valueKey="sales_minor" countKey="completed_orders"/>}
    </div>
   </section>}
   <section id="report-library" className="space-y-3 scroll-mt-24">
    <div className="flex flex-wrap items-end justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.16em] text-sky-700">Export centre</p><h2 className="mt-1 text-xl font-black text-slate-900">Report library</h2><p className="mt-1 text-xs text-slate-500">Choose a report by business area. Only sections assigned to your staff account are shown.</p></div><span className="rounded-full border border-slate-200 bg-white/80 px-3 py-1.5 text-xs font-bold text-slate-600">{readyCount} ready · {reportCount-readyCount} unavailable</span></div>
    <div className="flex flex-col gap-3 sm:flex-row">
     <label className="relative min-w-0 flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"/><span className="sr-only">Search reports</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search customers, rides, wallets, payments…" className="w-full rounded-xl border border-slate-200 bg-white/85 py-3 pl-10 pr-3 text-sm"/></label>
     <label className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white/85 px-3 text-xs font-bold text-slate-600"><Filter size={15}/><span className="sr-only">Filter report category</span><select aria-label="Report category" value={category} onChange={e=>setCategory(e.target.value)} className="border-0 bg-transparent py-2 text-sm font-bold"><option>All reports</option>{['Customers','Rides & delivery','Finance & payments','Compliance','Games','Governance','Operations'].map(name=><option key={name}>{name}</option>)}</select></label>
    </div>
    {loading&&!reports.length?<p role="status" className="rounded-2xl border bg-white/70 p-5 text-sm text-slate-500">Loading your assigned report library…</p>:!grouped.length?<p className="rounded-2xl border border-slate-200 bg-white/70 p-5 text-sm text-slate-500">No reports match this filter or your current assignments.</p>:<div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">{grouped.map(group=><ReportCategory key={group.title} title={group.title} items={group.items} selected={selected} onSelect={id=>{setSelected(id);setCompleted(null);setNotice('');setError('');}}/>)}</div>}
   </section>
   <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white/85 shadow-sm">
    <div className="border-b border-slate-100 p-4 sm:p-5"><div className="flex flex-wrap items-start justify-between gap-3"><div><p className="text-xs font-black uppercase tracking-[.16em] text-emerald-700">Selected report</p><h2 className="mt-1 text-lg font-black text-slate-900">{selectedReport?.title||'Choose a report from the library'}</h2><p className="mt-1 max-w-3xl text-xs leading-5 text-slate-500">{selectedReport?.note||'Select a report above to see its description and available export action.'}</p></div>{selectedReport&&<span className={'rounded-full px-3 py-1.5 text-[11px] font-bold '+(selectedReport.available?'bg-emerald-50 text-emerald-800':'bg-amber-50 text-amber-800')}>{selectedReport.available?'Source verified':'Setup required'}</span>}</div></div>
    <div className="flex flex-wrap items-center gap-3 p-4 sm:p-5">
     <div className="mr-auto flex items-center gap-2 text-xs text-slate-500"><Database size={15}/>Complete paginated history · CSV export</div>
     <button type="button" disabled={!selectedReport||!selectedReport.available||busy||loading} onClick={()=>void exportHistory()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-700 px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-emerald-800 disabled:cursor-not-allowed disabled:opacity-50"><Download size={16}/>{busy?'Preparing export…':'Export complete CSV'}</button>
     {busy&&<button type="button" onClick={cancel} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 py-3 text-sm font-bold text-slate-700"><X size={16}/>Cancel export</button>}
    </div>
    {busy&&<div className="px-4 pb-4 sm:px-5"><div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full animate-pulse rounded-full bg-gradient-to-r from-emerald-600 to-sky-500 transition-all" style={{width:'58%'}}/></div><p role="status" aria-live="polite" className="mt-2 text-xs font-semibold text-sky-700">{progress.toLocaleString()} records loaded. Waiting for all remaining pages…</p></div>}
    {error&&<p role="alert" className="mx-4 mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700 sm:mx-5">{error} No complete CSV was downloaded. Retry the complete export.</p>}
    {notice&&<p role="status" className="mx-4 mb-4 rounded-xl bg-slate-50 p-3 text-sm text-slate-700 sm:mx-5">{notice}</p>}
   </section>
   {loadedStamp===stamp&&completed&&completed.actor===access?.id&&selectedReport&&canAccess(access,selectedReport.permission)&&<section className="min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white/90 shadow-sm">
    <div className="space-y-1 border-b border-slate-100 p-4 sm:p-5"><div className="flex items-center gap-2"><CheckCircle2 size={18} className="text-emerald-600"/><h2 className="font-bold text-slate-900">Completed export preview</h2></div><p className="text-sm text-slate-600">{completed.rows.length.toLocaleString()} records confirmed and sent to CSV. Preview shows the first 20 records.</p><p className="text-xs text-slate-500">{completed.source==='gateway'?'Gateway read started':'Creation cutoff'}: {new Date(completed.cutoff).toLocaleString()}. {completed.source==='gateway'?'Provider pages reflect the gateway when each page was read.':'Database rows use a creation cutoff; status and mutable fields reflect when each page was read.'}</p></div>
    {!completed.rows.length?<p className="p-4 text-sm text-slate-600">No records found. The CSV contains column headings only.</p>:<div className="max-h-[440px] overflow-auto"><table className="w-full min-w-[620px] text-left text-xs"><thead className="sticky top-0 bg-slate-50 text-slate-600"><tr>{completed.columns.map(column=><th key={column} className="whitespace-nowrap px-4 py-3 font-semibold capitalize">{label(column)}</th>)}</tr></thead><tbody>{completed.rows.slice(0,20).map((row,index)=><tr key={index} className="border-t border-slate-100"><td className="hidden">{index}</td>{completed.columns.map(column=><td key={column} className="max-w-xs break-words px-4 py-3 align-top text-slate-700">{row[column]==null?'—':String(row[column])}</td>)}</tr>)}</tbody></table></div>}
   </section>}
   <p className="text-[11px] leading-5 text-slate-500">Reports show operational fields only. Private KYC documents and security credentials are excluded. Full-history exports do not download until the server confirms every page and current staff permissions. Monime transactions and payouts remain in provider-supplied currencies and minor units; they are not combined with SLE turnover. Cached wallet balances are not live provider balances.</p>
  </div>}
 </AdminLayout>;
}
