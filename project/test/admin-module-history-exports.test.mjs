import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('operational Admin modules expose permission-scoped complete history exports',async()=>{
 const [dispatch,financials,withdrawals,staff,audit,transactions,component]=await Promise.all([
  read('../src/pages/DispatchRadarPage.tsx'),
  read('../src/pages/FinancialsPage.tsx'),
  read('../src/pages/WithdrawalsPage.tsx'),
  read('../src/pages/StaffGovernancePage.tsx'),
  read('../src/pages/AuditPage.tsx'),
  read('../src/pages/TransactionsPage.tsx'),
  read('../src/components/FullHistoryExports.tsx')
 ]);
 assert.match(dispatch,/reportId:'dispatch',permission:'dispatch'/);
 assert.match(dispatch,/reportId:'orders',permission:'dispatch'/);
 assert.match(transactions,/reportId:'products',permission:'transactions'/);
 assert.match(financials,/reportId:'wallets',permission:'financials'/);
 assert.match(withdrawals,/reportId:'withdrawals',permission:'payouts'/);
 assert.match(staff,/reportId:'staff',permission:'staff'/);
 assert.match(staff,/reportId:'staff_audit',permission:'logs'/);
 assert.match(audit,/reportId:'logs',permission:'logs'/);
 assert.match(audit,/reportId:'staff_audit',permission:'logs'/);
 assert.match(component,/canAccess\(access,item\.permission\)/);
 assert.match(component,/loadCompleteReport/);
 assert.match(component,/exportCompleteCsv/);
 const travel=await read('../src/pages/AdminTravelPage.tsx');
 assert.match(travel,/reportId:'travel_bookings',permission:'travel\\.manifest'/);
});


test('commerce and Travel export migration preserves scoped report definitions and excludes private contact fields',async()=>{
 const migration=await read('../supabase/migrations/20261203182000_matmove_admin_commerce_travel_exports_v1.sql');
 assert.match(migration,/\('products','Merchant products','transactions','products'/);
 assert.match(migration,/\('orders','Merchant orders','dispatch','app_orders'/);
 assert.match(migration,/\('travel_bookings','Travel booking manifest','travel\.manifest','travel_bookings'/);
 assert.doesNotMatch(migration,/customer_phone/);
 assert.doesNotMatch(migration,/emergency_phone|passenger_address/);
});
