
import {GATEWAY_REPORTS,gatewayConfigured,gatewayScope,fetchGatewayPage} from './monime-reports.js';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {requireAdmin,failure} from './admin-auth.js';
import {PERMISSION_KEYS,canAdminAccess} from '../shared/admin-permissions.js';
const TTL=30*60*1000;
const fields=/^[a-z][a-z0-9_]*$/;
function key(env){if(!env.SUPABASE_SERVICE_ROLE_KEY)throw failure(503,'Reporting server configuration is missing.');return env.SUPABASE_SERVICE_ROLE_KEY;}
function signature(value,env){return createHmac('sha256',key(env)).update('matmove-admin-report-v1\n'+value).digest();}
export function signCursor(payload,env){const body=Buffer.from(JSON.stringify(payload)).toString('base64url');return body+'.'+signature(body,env).toString('base64url');}
export function readCursor(value,{actor,report,env,now}){
 try{
  if(typeof value!=='string'||value.length>20000)throw new Error();
  const [body,sig,...extra]=value.split('.');const supplied=Buffer.from(sig||'','base64url');const expected=signature(body,env);
  if(extra.length||supplied.length!==expected.length||!timingSafeEqual(supplied,expected))throw new Error();
  const p=JSON.parse(Buffer.from(body,'base64url').toString());
  if(p.actor!==actor||p.report!==report||typeof p.after!=='string'||!p.after||p.after.length>(GATEWAY_REPORTS.some(r=>r.id===report)?2000:200)||
   !Number.isFinite(Date.parse(p.cutoff))||!Number.isFinite(p.expires)||p.expires<=now||p.expires>now+TTL+1000)throw new Error();
  return p;
 }catch{throw failure(400,'Report continuation expired or changed. Start this export again.');}
}
function rpcError(error){
 const message=String(error?.message||'');
 if(message.startsWith('FORBIDDEN:'))throw failure(403,'Access denied. Your current assignment does not allow this report.');
 if(message.startsWith('INVALID:'))throw failure(400,'Invalid report request.');
 throw failure(503,'Report source unavailable. Run ADMIN_REPORTS_SETUP.sql successfully and retry.');
}
function query(req){
 const url=new URL(req.url||'/api/admin-staff','https://admin.invalid');
 for(const name of url.searchParams.keys())if(url.searchParams.getAll(name).length!==1)throw failure(400,'Duplicate report query parameters are not allowed.');
 const result={...Object.fromEntries(url.searchParams),...(req.query||{})};
 for(const [name,value] of Object.entries(result))if(!['view','report','cursor','actor','period'].includes(name)||typeof value!=='string')throw failure(400,'Invalid report query.');
 return result;
}
function catalogRows(value){
 if(!Array.isArray(value)||value.some(r=>!r||typeof r.id!=='string'||!fields.test(r.id)||typeof r.title!=='string'||typeof r.permission!=='string'||
 !Array.isArray(r.columns)||!r.columns.length||r.columns.some(c=>typeof c!=='string'||!fields.test(c))||typeof r.available!=='boolean'))throw failure(503,'Report catalog was not confirmed.');
 return value;
}
function insightRows(value, userId, period, access) {
 const count=v=>typeof v==='string'&&/^[0-9]+$/.test(v);
 const date=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v+'T00:00:00Z'));
 const array=(items,length,check)=>Array.isArray(items)&&items.length===length&&items.every(check);
 const uuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
 const financial=canAdminAccess(access,'financials');
 const customerAccess=financial&&canAdminAccess(access,'customers');
 const driverAccess=financial&&canAdminAccess(access,'dispatch');
 const merchantAccess=financial&&canAdminAccess(access,'transactions');
 const periods=period==='daily'?30:12;
 const baseIssues=[];
 if(!value||typeof value!=='object'||Array.isArray(value))baseIssues.push('a JSON object');
 else{
  if(value.actor!==userId)baseIssues.push('the current Admin identity');
  if(value.period!==period)baseIssues.push('the selected reporting period');
  if(!Number.isFinite(Date.parse(value.generatedAt)))baseIssues.push('a valid generation timestamp');
  if(!date(value.windowStart))baseIssues.push('a valid reporting start date');
  if(!date(value.windowEnd))baseIssues.push('a valid reporting end date');
  if(!value.metrics||typeof value.metrics!=='object'||Array.isArray(value.metrics))baseIssues.push('the metrics object');
  if(!value.trends||typeof value.trends!=='object'||Array.isArray(value.trends))baseIssues.push('the trends object');
  if(!value.leaderboards||typeof value.leaderboards!=='object'||Array.isArray(value.leaderboards))baseIssues.push('the rankings object');
 }
 if(baseIssues.length)throw failure(503,'Analytics response is missing or invalid: '+baseIssues.join(', ')+'.');
 const metricFields=['grossTurnoverMinor','platformFeesMinor','driverEarningsMinor','merchantSalesMinor','activityCount','completedRides','merchantOrders','activeCustomers','newCustomers'];
 for(const field of metricFields)if(value.metrics[field]!==null&&!count(value.metrics[field]))throw failure(503,'An analytics metric was not confirmed.');
 for(const field of ['grossTurnoverMinor','platformFeesMinor','driverEarningsMinor','activityCount']){
  if(financial?(value.metrics[field]===null):value.metrics[field]!==null)throw failure(503,'Analytics permissions were not confirmed.');
 }
 if((customerAccess?value.metrics.activeCustomers===null:value.metrics.activeCustomers!==null)||
  (canAdminAccess(access,'customers')?value.metrics.newCustomers===null:value.metrics.newCustomers!==null)||
  (financial&&canAdminAccess(access,'dispatch')?value.metrics.completedRides===null:value.metrics.completedRides!==null)||
  (merchantAccess?(value.metrics.merchantSalesMinor===null||value.metrics.merchantOrders===null):(value.metrics.merchantSalesMinor!==null||value.metrics.merchantOrders!==null))) {
  throw failure(503,'Analytics permissions were not confirmed.');
 }
 const trends=value.trends;
 const bookingPoint=p=>p&&date(p.date)&&count(p.total)&&count(p.completed)&&count(p.cancelled);
 const registrationPoint=p=>p&&date(p.date)&&count(p.total);
 const activityPoint=p=>p&&date(p.date)&&count(p.grossMinor)&&count(p.platformFeeMinor)&&count(p.driverEarningsMinor)&&count(p.merchantSalesMinor);
 if((canAdminAccess(access,'dispatch')?!array(trends.bookings,periods,bookingPoint):trends.bookings!==null)||
  (canAdminAccess(access,'customers')?!array(trends.registrations,periods,registrationPoint):trends.registrations!==null)||
  (financial?!array(trends.activity,periods,activityPoint):trends.activity!==null))throw failure(503,'Analytics chart data was not confirmed.');
 const leaders=value.leaderboards;
 const customerRow=r=>r&&uuid(r.id)&&typeof r.name==='string'&&r.name.length>0&&typeof r.role==='string'&&count(r.turnover_minor)&&count(r.transactions);
 const driverRow=r=>r&&uuid(r.id)&&typeof r.name==='string'&&r.name.length>0&&count(r.earnings_minor)&&count(r.completed_trips);
 const merchantRow=r=>r&&uuid(r.id)&&typeof r.name==='string'&&r.name.length>0&&count(r.sales_minor)&&count(r.completed_orders);
 const validLeaders=(items,enabled,check)=>enabled
  ?Array.isArray(items)&&items.length<=10&&items.every(check)
  :items===null;
 if(!validLeaders(leaders.customers,customerAccess,customerRow)||
  !validLeaders(leaders.drivers,driverAccess,driverRow)||
  !validLeaders(leaders.merchants,merchantAccess,merchantRow)) {
  throw failure(503,'Analytics rankings were not confirmed.');
 }
 return value;
}

export function createReportHandler({authorize=requireAdmin,env=process.env,now=()=>Date.now(),fetcher=fetch}={}){
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  try{
   if(req.method!=='GET')throw failure(405,'Use GET for reports.');
   const q=query(req);
   if(!['report-catalog','report-page','report-overview','report-insights'].includes(q.view))throw failure(400,'Unknown report view.');
   if(['report-overview','report-insights'].includes(q.view)&&q.period&&!['daily','weekly','monthly'].includes(q.period))throw failure(400,'Choose a daily, weekly or monthly reporting period.');
   if(!['report-overview','report-insights'].includes(q.view)&&q.period)throw failure(400,'Chart periods are only valid for analytics views.');
   const {client,user,access}=await authorize(req,PERMISSION_KEYS,{env,maxTotpAgeSeconds:req.method==='POST'?300:undefined});
   if(q.actor&&q.actor!==user.id)throw failure(409,'Your signed-in account changed. Reopen Reports.');
   const catalog=await client.rpc('matmove_admin_report_catalog',{p_actor:user.id});if(catalog.error)rpcError(catalog.error);
   // Check authoritative assignments again; never use a requested permission as a grant.
   const reports=catalogRows(catalog.data).filter(r=>canAdminAccess(access,r.permission));
   const gatewayReports=GATEWAY_REPORTS.filter(r=>gatewayConfigured(env)&&canAdminAccess(access,r.permission)&&reports.some(d=>d.permission===r.permission)).map(r=>({...r,available:gatewayConfigured(env)}));

   if(q.view==='report-insights'){
    if(q.report||q.cursor)throw failure(400,'Invalid analytics request.');
    const period=q.period||'daily';
    const result=await client.rpc('matmove_admin_report_insights',{p_actor:user.id,p_period:period});
    if(result.error)rpcError(result.error);
    return res.status(200).json(insightRows(result.data,user.id,period,access));
   }
   if(q.view==='report-overview'){
    if(q.report||q.cursor)throw failure(400,'Invalid monitoring request.');
    const period=q.period||'daily';
    if(!['daily','weekly','monthly'].includes(period))throw failure(400,'Choose a daily, weekly or monthly dashboard period.');
    const result=await client.rpc('matmove_admin_report_overview',{p_actor:user.id});
    if(result.error){
     if(String(result.error.message||'').startsWith('FORBIDDEN:'))rpcError(result.error);
     throw failure(503,'Monitoring unavailable. Run ADMIN_MONITORING_SETUP.sql successfully and retry.');
    }
    const overview=result.data;
    const count=value=>typeof value==='string'&&/^[0-9]+$/.test(value);
    if(!overview||overview.actor!==user.id||!Number.isFinite(Date.parse(overview.generatedAt))||!Array.isArray(overview.modules)||!Array.isArray(overview.recentBookings))throw failure(503,'Monitoring response was not confirmed.');
    const seen=new Set();
    for(const module of overview.modules){
     const definition=reports.find(r=>r.id===module?.id);
     if(!definition||seen.has(module.id)||module.permission!==definition.permission||!['ok','unavailable','error'].includes(module.status))throw failure(503,'Monitoring assignments were not confirmed.');
     seen.add(module.id);
     if(module.status==='ok'&&(!count(module.count)||!Array.isArray(module.groups)||module.groups.some(g=>typeof g?.value!=='string'||!count(g.count))||
      (module.completedMoney!==null&&(!['spin_entries','spin_winnings','arcade_entries','arcade_winnings'].includes(module.id)||module.completedMoney?.currency!=='SLE'||!count(module.completedMoney.minor)||!count(module.unverifiedCompleted)))))throw failure(503,'Monitoring amounts were not confirmed.');
     if(module.status!=='ok'&&(module.count!==null||module.completedMoney!==null))throw failure(503,'An unavailable module cannot return a successful count.');
    }
    if(seen.size!==reports.length)throw failure(503,'Monitoring modules were incomplete. Retry monitoring.');
    // A dashboard assignment alone never reveals another section's records.
    if(!canAdminAccess(access,'dispatch'))overview.recentBookings=[];
    if(overview.recentBookings.length>5||overview.recentBookings.some(b=>!b||typeof b.id!=='string'||Object.keys(b).some(k=>!['id','service_type','status','fare_amount','created_at','pickup_location','destination_location'].includes(k))))throw failure(503,'Recent booking data was not confirmed.');
    const trendResult=await client.rpc('matmove_admin_dashboard_trends',{p_actor:user.id,p_period:period});
    if(trendResult.error){
     if(String(trendResult.error.message||'').startsWith('FORBIDDEN:'))rpcError(trendResult.error);
     throw failure(503,'Dashboard trends are unavailable. Apply the dashboard trends migration and retry.');
    }
    const trends=trendResult.data;
    const dateKey=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'));
    const points=(value,kind)=>Array.isArray(value)&&value.length===(period==='daily'?30:12)&&value.every(point=>
     point&&dateKey(point.date)&&count(kind==='fees'?point.minor:point.total)&&
     (kind!=='fees'||point.currency==='SLE')&&
     (kind!=='bookings'||count(point.completed)&&count(point.cancelled)));
    if(!trends||trends.actor!==user.id||trends.period!==period||!Number.isFinite(Date.parse(trends.generatedAt))||
     !points(trends.bookings,'bookings')||!points(trends.registrations,'registrations')||
     (canAdminAccess(access,'financials')?!points(trends.platformFees,'fees'):trends.platformFees!==null)){
     throw failure(503,'Dashboard trend data was not confirmed.');
    }
    overview.trends=trends;
    return res.status(200).json(overview);
   }
   if(q.view==='report-catalog'){
    if(q.report||q.cursor)throw failure(400,'Invalid catalog request.');
    return res.status(200).json({actor:user.id,reports:[...reports,...gatewayReports],generatedAt:new Date(now()).toISOString()});
   }
   if(!q.report||![...reports,...gatewayReports].some(r=>r.id===q.report))throw failure(403,'Access denied. This report has not been assigned.');
   const definition=[...reports,...gatewayReports].find(r=>r.id===q.report);if(!definition.available)throw failure(503,'This report source is not installed.');
   key(env);
   const continuation=q.cursor?readCursor(q.cursor,{actor:user.id,report:q.report,env,now:now()}):null;
   const cutoff=continuation?.cutoff||new Date(now()).toISOString();
   if(definition.source==='gateway'){
    const scope=gatewayScope(env);
    if(continuation&&continuation.scope!==scope)throw failure(400,'Gateway configuration changed. Start the export again.');
    const page=await fetchGatewayPage({report:q.report,after:continuation?.after||null,env,fetcher});
    const cursor=page.complete?null:signCursor({actor:user.id,report:q.report,after:page.nextAfter,cutoff,scope,expires:continuation?.expires||now()+TTL},env);
    return res.status(200).json({actor:user.id,report:q.report,source:'gateway',columns:definition.columns,rows:page.rows,cursor,complete:page.complete,cutoff,note:definition.note,
     consistency:'Gateway records reflect the time each page was read; the export start time is not a creation cutoff.'});
   }
   const result=await client.rpc('matmove_admin_report_page',{p_actor:user.id,p_report:q.report,p_after:continuation?.after||null,p_cutoff:cutoff,p_limit:250});
   if(result.error)rpcError(result.error);
   const page=result.data;
   if(!page||page.report!==q.report||!Array.isArray(page.rows)||page.rows.length>250||
    JSON.stringify(page.columns)!==JSON.stringify(definition.columns)||typeof page.complete!=='boolean'||
    !Number.isFinite(Date.parse(page.cutoff))||Date.parse(page.cutoff)!==Date.parse(cutoff)||
    (page.complete?page.nextAfter!==null:typeof page.nextAfter!=='string'||!page.nextAfter||page.nextAfter===continuation?.after)||
    page.rows.some(row=>!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).some(c=>!definition.columns.includes(c))||
     Object.values(row).some(v=>v!==null&&typeof v==='object')))throw failure(503,'Report page was not confirmed. No complete export is available.');
   const cursor=page.complete?null:signCursor({actor:user.id,report:q.report,after:page.nextAfter,cutoff,expires:continuation?.expires||now()+TTL},env);
   return res.status(200).json({actor:user.id,report:q.report,columns:page.columns,rows:page.rows,cursor,complete:page.complete,cutoff,
    consistency:page.consistency,note:definition.note});
  }catch(error){return res.status(error.status||500).json({error:error.status?error.message:'Report request failed.'});}
 };
}
