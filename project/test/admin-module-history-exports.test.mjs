import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read=path=>readFile(new URL(path,import.meta.url),'utf8');

test('operational Admin modules expose permission-scoped complete history exports',async()=>{
 const [dispatch,financials,withdrawals,staff,audit,component]=await Promise.all([
  read('../src/pages/DispatchRadarPage.tsx'),
  read('../src/pages/FinancialsPage.tsx'),
  read('../src/pages/WithdrawalsPage.tsx'),
  read('../src/pages/StaffGovernancePage.tsx'),
  read('../src/pages/AuditPage.tsx'),
  read('../src/components/FullHistoryExports.tsx')
 ]);
 assert.match(dispatch,/reportId:'dispatch',permission:'dispatch'/);
 assert.match(financials,/reportId:'wallets',permission:'financials'/);
 assert.match(withdrawals,/reportId:'withdrawals',permission:'payouts'/);
 assert.match(staff,/reportId:'staff',permission:'staff'/);
 assert.match(staff,/reportId:'staff_audit',permission:'logs'/);
 assert.match(audit,/reportId:'logs',permission:'logs'/);
 assert.match(audit,/reportId:'staff_audit',permission:'logs'/);
 assert.match(component,/canAccess\(access,item\.permission\)/);
 assert.match(component,/loadCompleteReport/);
 assert.match(component,/exportCompleteCsv/);
});
