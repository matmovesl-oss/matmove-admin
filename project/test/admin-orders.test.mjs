import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

test('Order Management is permission-scoped and uses the existing refund API route',async()=>{
 const app=await readFile('src/App.tsx','utf8');
 const layout=await readFile('src/components/AdminLayout.tsx','utf8');
 const permissions=await readFile('shared/admin-permissions.js','utf8');
 const page=await readFile('src/pages/OrdersPage.tsx','utf8');
 const server=await readFile('server/admin-money.js','utf8');
 assert.match(permissions,/\['orders',\s*'Order Management & Refunds',\s*'\/orders'\]/);
 assert.match(app,/<Route path="\/orders" element={<Gate access={access} section="orders">/);
 assert.match(layout,/name: 'Orders & Refunds', path: '\/orders'/);
 assert.match(page,/\/api\/admin-refund\?view=orders/);
 assert.match(page,/JSON\.stringify\(\{orderId:first\.id\}\)/);
 assert.match(server,/matmove_merchant_payments/);
 assert.match(server,/wallet_payment_status/);
 assert.match(server,/finishOrderCancellation/);
 assert.match(server,/orderRefundRequestKey/);
 assert.match(server,/if\(orderContext&&result\.success\)await finishOrderCancellation/);
});

test('paid order cancellation occurs only after a verified refund result',async()=>{
 const server=await readFile('server/admin-money.js','utf8');
 const finishIndex=server.indexOf('async function finishOrderCancellation');
 const transferIndex=server.indexOf("provider('internal-transfers','POST'");
 const resultIndex=server.indexOf("const result=rowResult(kind,row);if(orderContext&&result.success)");
 assert.ok(finishIndex>=0&&transferIndex>=0&&resultIndex>transferIndex);
 assert.match(server,/\.update\(\{status:'cancelled'\}\)/);
 assert.match(server,/\.eq\('wallet_payment_status','paid'\)/);
 assert.match(server,/\.neq\('status','completed'\)/);
});
