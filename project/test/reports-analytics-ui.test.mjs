import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createReportHandler} from '../server/admin-reports.js';

const actor='11111111-1111-4111-8111-111111111111';
const staffAccess={id:actor,is_active:true,is_owner:false,removed_at:null,permissions:['financials','customers','dispatch','transactions']};
const dates=(length)=>Array.from({length},(_,index)=>new Date(Date.UTC(2026,9,1+index* (length===12?30:1))).toISOString().slice(0,10));
function payload(period='daily',overrides={}){
 const length=period==='daily'?30:12;
 return {
  actor,period,generatedAt:'2026-11-30T18:00:00.000Z',windowStart:'2026-11-01',windowEnd:'2026-11-30',
  metrics:{grossTurnoverMinor:'150000',platformFeesMinor:'18000',driverEarningsMinor:'102000',merchantSalesMinor:'25000',activityCount:'9',completedRides:'7',merchantOrders:'2',activeCustomers:'4',newCustomers:'5'},
  trends:{
   bookings:dates(length).map(date=>({date,total:'5',completed:'3',cancelled:'1'})),
   registrations:dates(length).map(date=>({date,total:'2'})),
   activity:dates(length).map(date=>({date,grossMinor:'10000',platformFeeMinor:'1200',driverEarningsMinor:'7000',merchantSalesMinor:'2000'}))
  },
  leaderboards:{
   customers:[{id:'22222222-2222-4222-8222-222222222222',name:'Customer One',role:'rider',turnover_minor:'50000',transactions:'3'}],
   drivers:[{id:'33333333-3333-4333-8333-333333333333',name:'Driver One',earnings_minor:'35000',completed_trips:'3'}],
   merchants:[{id:'44444444-4444-4444-8444-444444444444',name:'Merchant One',sales_minor:'25000',completed_orders:'2'}]
  },
  ...overrides
 };
}
function harness({access=staffAccess,insights=payload(),catalog=[]}={}){
 const calls=[];
 const authorize=async()=>({user:{id:actor},access,client:{rpc:async(name,args)=>{
  calls.push({name,args});
  if(name==='matmove_admin_report_catalog')return {data:catalog};
  if(name==='matmove_admin_report_insights')return {data:insights};
  return {error:new Error('Unexpected RPC')};
 }}});
 const handler=createReportHandler({authorize,env:{SUPABASE_SERVICE_ROLE_KEY:'test-report-signing-key'}});
 const response=()=>({headers:{},setHeader(key,value){this.headers[key]=value;},status(code){this.code=code;return this;},json(body){this.body=body;return this;}});
 const call=async(query={})=>{const res=response();await handler({method:'GET',url:'/api/admin-staff',query:{view:'report-insights',actor,...query}},res);return res;};
 return {call,calls};
}

test('analytics API returns real period series and top customer, driver and merchant rows',async()=>{
 const {call,calls}=harness();
 const response=await call({period:'daily'});
 assert.equal(response.code,200);
 assert.equal(response.body.metrics.grossTurnoverMinor,'150000');
 assert.equal(response.body.leaderboards.customers[0].turnover_minor,'50000');
 assert.equal(response.body.leaderboards.drivers[0].earnings_minor,'35000');
 assert.equal(response.body.leaderboards.merchants[0].sales_minor,'25000');
 assert.equal(response.body.trends.bookings.length,30);
 assert.deepEqual(calls.map(call=>call.name),['matmove_admin_report_catalog','matmove_admin_report_insights']);
 assert.deepEqual(calls[1].args,{p_actor:actor,p_period:'daily'});
});

test('analytics API accepts monthly series only at the monthly cadence',async()=>{
 const {call}=harness({insights:payload('monthly')});
 const response=await call({period:'monthly'});
 assert.equal(response.code,200);
 assert.equal(response.body.trends.activity.length,12);
});

test('staff without financial permission receives only assigned registration reporting',async()=>{
 const access={...staffAccess,permissions:['customers']};
 const limited=payload('daily',{
  metrics:{grossTurnoverMinor:null,platformFeesMinor:null,driverEarningsMinor:null,merchantSalesMinor:null,activityCount:null,completedRides:null,merchantOrders:null,activeCustomers:null,newCustomers:'5'},
  trends:{bookings:null,registrations:dates(30).map(date=>({date,total:'2'})),activity:null},
  leaderboards:{customers:null,drivers:null,merchants:null}
 });
 const {call}=harness({access,insights:limited});
 const response=await call({period:'daily'});
 assert.equal(response.code,200);
 assert.equal(response.body.metrics.grossTurnoverMinor,null);
 assert.equal(response.body.leaderboards.customers,null);
 assert.equal(response.body.trends.registrations.length,30);
});

test('analytics API rejects a financial leaderboard outside the assigned permission scope',async()=>{
 const access={...staffAccess,permissions:['customers']};
 const leaked=payload('daily',{
  metrics:{grossTurnoverMinor:null,platformFeesMinor:null,driverEarningsMinor:null,merchantSalesMinor:null,activityCount:null,completedRides:null,merchantOrders:null,activeCustomers:null,newCustomers:'5'},
  trends:{bookings:null,registrations:dates(30).map(date=>({date,total:'2'})),activity:null}
 });
 const {call}=harness({access,insights:leaked});
 const response=await call({period:'daily'});
 assert.equal(response.code,503);
 assert.match(response.body.error,/Analytics rankings were not confirmed/);
});

test('analytics API rejects unsupported reporting periods before querying the database',async()=>{
 const {call,calls}=harness();
 const response=await call({period:'quarterly'});
 assert.equal(response.code,400);
 assert.equal(calls.length,0);
});

test('reports page includes analytics visuals, permission-scoped rankings and full-history exports',async()=>{
 const page=await readFile(new URL('../src/pages/ReportsPage.tsx',import.meta.url),'utf8');
 const library=await readFile(new URL('../src/lib/adminReports.ts',import.meta.url),'utf8');
 assert.match(page,/Business at a glance/);
 assert.match(page,/Turnover and fee performance/);
 assert.match(page,/Booking activity/);
 assert.match(page,/Highest-value customers/);
 assert.match(page,/Top driver earnings/);
 assert.match(page,/Top merchant sales/);
 assert.match(page,/Report library/);
 assert.match(page,/Export complete CSV/);
 assert.match(page,/loadReportInsights/);
 assert.match(library,/loadCompleteReport/);
});


test('Reports provides a visual performance report alongside the independent CSV export centre',async()=>{
 const page=await readFile(new URL('../src/pages/ReportsPage.tsx',import.meta.url),'utf8');
 const styles=await readFile(new URL('../src/index.css',import.meta.url),'utf8');
 assert.match(page,/Visual report/);
 assert.match(page,/BookingOutcomeCard/);
 assert.match(page,/ReportedValueComparison/);
 assert.match(page,/OperationalActivityBars/);
 assert.match(page,/Export complete CSV/);
 assert.match(page,/exportCompleteCsv/);
 assert.match(page,/Permission-scoped data/);
 assert.match(styles,/mm-admin-page-enter/);
 assert.match(styles,/prefers-reduced-motion/);
});


test('analytics response failures identify the missing server contract fields without exposing records',async()=>{
 const {call}=harness({insights:{actor,period:'daily',generatedAt:'invalid',windowStart:'bad',windowEnd:'bad',metrics:null,trends:null,leaderboards:null}});
 const response=await call({period:'daily'});
 assert.equal(response.code,503);
 assert.match(response.body.error,/valid generation timestamp/);
 assert.match(response.body.error,/valid reporting start date/);
 assert.match(response.body.error,/metrics object/);
 assert.ok(!JSON.stringify(response.body).includes('Customer One'));
});
