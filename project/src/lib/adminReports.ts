
import {adminFetch} from './adminFetch';
import {supabase} from './supabase';

export type ReportPeriod='daily'|'weekly'|'monthly';
export type ReportInsightPoint={
 date:string;total?:string;completed?:string;cancelled?:string;
 grossMinor?:string;platformFeeMinor?:string;driverEarningsMinor?:string;merchantSalesMinor?:string;
};
export type ReportLeaderboardRow={id:string;name:string;role?:string;turnover_minor?:string;transactions?:string;earnings_minor?:string;completed_trips?:string;sales_minor?:string;completed_orders?:string};
export type ReportInsights={
 actor:string;period:ReportPeriod;generatedAt:string;windowStart:string;windowEnd:string;
 metrics:{
  grossTurnoverMinor:string|null;platformFeesMinor:string|null;driverEarningsMinor:string|null;
  merchantSalesMinor:string|null;activityCount:string|null;completedRides:string|null;
  merchantOrders:string|null;activeCustomers:string|null;newCustomers:string|null;
 };
 trends:{bookings:ReportInsightPoint[]|null;registrations:ReportInsightPoint[]|null;activity:ReportInsightPoint[]|null};
 leaderboards:{customers:ReportLeaderboardRow[]|null;drivers:ReportLeaderboardRow[]|null;merchants:ReportLeaderboardRow[]|null};
};

export type ReportDefinition={id:string;title:string;permission:string;columns:string[];available:boolean;note:string;source?:'database'|'gateway'};
export type ReportRow=Record<string,string|number|boolean|null>;
export type CompleteReport={actor:string;report:string;columns:string[];rows:ReportRow[];cutoff:string;note:string;source?:'database'|'gateway';complete:true};
async function identity(expected:string){
 const {data,error}=await supabase.auth.getSession();
 if(error||data.session?.user.id!==expected)throw new Error('Your signed-in account changed. Reopen Reports.');
}
async function get(parameters:Record<string,string>,userId:string,signal?:AbortSignal){
 await identity(userId);
 const response=await adminFetch('/api/admin-staff?'+new URLSearchParams({...parameters,actor:userId}),{signal});
 const result=await response.json();
 if(!response.ok)throw new Error(result.error||'Report request failed.');
 await identity(userId);
 if(result.actor!==userId)throw new Error('Report identity was not confirmed.');
 return result;
}
export async function loadReportCatalog(userId:string,signal?:AbortSignal):Promise<ReportDefinition[]>{
 const body=await get({view:'report-catalog'},userId,signal);
 if(!Array.isArray(body.reports))throw new Error('Report catalog unavailable.');
 return body.reports;
}

export async function loadReportInsights(userId:string,period:ReportPeriod,signal?:AbortSignal):Promise<ReportInsights>{
 const body=await get({view:'report-insights',period},userId,signal);
 const expected=period==='daily'?30:12;
 const validCount=(value:unknown)=>typeof value==='string'&&/^[0-9]+$/.test(value);
 const validDate=(value:unknown)=>{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const timestamp=Date.parse(value+'T00:00:00Z');
  return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===value;
 };
 const series=(value:unknown,check:(point:any)=>boolean)=>Array.isArray(value)&&value.length===expected&&value.every(check);
 const base=(point:any)=>point&&validDate(point.date);
 const baseIssues:string[]=[];
 if(!body||typeof body!=='object'||Array.isArray(body))baseIssues.push('a JSON object');
 else{
  if(body.actor!==userId)baseIssues.push('the current Admin identity');
  if(body.period!==period)baseIssues.push('the selected reporting period');
  if(!Number.isFinite(Date.parse(body.generatedAt)))baseIssues.push('a valid generation timestamp');
  if(!validDate(body.windowStart))baseIssues.push('a valid reporting start date');
  if(!validDate(body.windowEnd))baseIssues.push('a valid reporting end date');
  if(!body.metrics||typeof body.metrics!=='object'||Array.isArray(body.metrics))baseIssues.push('the metrics object');
  if(!body.trends||typeof body.trends!=='object'||Array.isArray(body.trends))baseIssues.push('the trends object');
  if(!body.leaderboards||typeof body.leaderboards!=='object'||Array.isArray(body.leaderboards))baseIssues.push('the rankings object');
 }
 if(baseIssues.length)throw new Error('Analytics response is missing or invalid: '+baseIssues.join(', ')+'.');
 const metricKeys=['grossTurnoverMinor','platformFeesMinor','driverEarningsMinor','merchantSalesMinor','activityCount','completedRides','merchantOrders','activeCustomers','newCustomers'];
 if(metricKeys.some(key=>body.metrics[key]!==null&&!validCount(body.metrics[key])))throw new Error('Analytics metrics were not confirmed.');
 if(body.trends.bookings!==null&&!series(body.trends.bookings,p=>base(p)&&validCount(p.total)&&validCount(p.completed)&&validCount(p.cancelled)))throw new Error('Booking chart data was not confirmed.');
 if(body.trends.registrations!==null&&!series(body.trends.registrations,p=>base(p)&&validCount(p.total)))throw new Error('Registration chart data was not confirmed.');
 if(body.trends.activity!==null&&!series(body.trends.activity,p=>base(p)&&validCount(p.grossMinor)&&validCount(p.platformFeeMinor)&&validCount(p.driverEarningsMinor)&&validCount(p.merchantSalesMinor)))throw new Error('Turnover chart data was not confirmed.');
 await identity(userId);
 return body as ReportInsights;
}

// Returns ONLY after the server confirms the final page. A failed, cancelled or
// revoked request never returns partial rows as a complete report.
export async function loadCompleteReport({userId,report,signal,onProgress}: {
 userId:string;report:ReportDefinition;signal?:AbortSignal;onProgress?:(count:number)=>void;
}):Promise<CompleteReport>{
 const rows:ReportRow[]=[];const cursors=new Set<string>();const ids=new Set<string>();
 const source=report.source||'database';let cursor='';let cutoff='';let note='';
 for(;;){
  if(signal?.aborted)throw new DOMException('Export cancelled.','AbortError');
  const page=await get({view:'report-page',report:report.id,...(cursor?{cursor}:{})},userId,signal);
  if((page.source||'database')!==source||page.report!==report.id||JSON.stringify(page.columns)!==JSON.stringify(report.columns)||!Array.isArray(page.rows)||
   typeof page.complete!=='boolean'||!Number.isFinite(Date.parse(page.cutoff))||
   (cutoff&&page.cutoff!==cutoff)||page.rows.some((r:unknown)=>!r||typeof r!=='object'||Array.isArray(r)))throw new Error('Report page changed. Start this export again.');
  if(page.complete?page.cursor!==null:typeof page.cursor!=='string'||!page.cursor||cursors.has(page.cursor)||!page.rows.length)throw new Error('Report continuation was not confirmed.');
  if(source==='gateway'){
   for(const row of page.rows){if(typeof row.id!=='string'||!row.id||ids.has(row.id))throw new Error('Gateway returned duplicate or invalid record IDs. Restart the export; no complete CSV was generated.');ids.add(row.id);}
  }
  cutoff=page.cutoff;note=page.note||'';rows.push(...page.rows);onProgress?.(rows.length);
  if(signal?.aborted)throw new DOMException('Export cancelled.','AbortError');
  // A practical browser memory limit is explicit, never silent truncation.
  if(rows.length>1000000)throw new Error('This report exceeds the browser export limit. No partial CSV was generated.');
  if(page.complete){await identity(userId);return {actor:userId,report:report.id,columns:report.columns,rows,cutoff,note,source,complete:true};}
  cursor=page.cursor;cursors.add(cursor);
  if(source==='gateway')await pause(250,signal);
 }
}

function pause(ms:number,signal?:AbortSignal):Promise<void>{
 if(signal?.aborted)return Promise.reject(new DOMException('Export cancelled.','AbortError'));
 return new Promise((resolve,reject)=>{
  const aborted=()=>{clearTimeout(timer);signal?.removeEventListener('abort',aborted);reject(new DOMException('Export cancelled.','AbortError'));};
  const timer=setTimeout(()=>{signal?.removeEventListener('abort',aborted);resolve();},ms);
  signal?.addEventListener('abort',aborted,{once:true});
 });
}
