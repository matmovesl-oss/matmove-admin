import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = readFileSync(new URL('../src/pages/CustomerSupportPage.tsx', import.meta.url), 'utf8');

test('support conversation polling does not trigger a second inbox refresh', () => {
  const start = source.indexOf('const loadMessages=useCallback(async(id:string)=>{');
  const end = source.indexOf('\n },[]);', start);
  assert.ok(start >= 0 && end > start, 'loadMessages should be an independent callback');
  const callback = source.slice(start, end);
  assert.equal(callback.includes('loadTickets'), false);
  assert.ok(source.includes("if(document.visibilityState==='visible'){void loadTickets();if(selected)void loadMessages(selected);}"));
});

test('a successful admin reply refreshes the conversation and inbox explicitly', () => {
  assert.ok(source.includes('await Promise.all([loadMessages(selected),loadTickets()])'));
});

test('late responses cannot replace a newer selected support conversation', () => {
  assert.ok(source.includes('const ticketRequest=useRef(0),messageRequest=useRef(0)'));
  assert.ok(source.includes('if(request===messageRequest.current)setMessages(data.messages as Message[])'));
  assert.ok(source.includes('if(request===ticketRequest.current)setTickets(data.items as Ticket[])'));
});


test('Safety & Emergency has a dedicated filtered queue and real-time priority alert', () => {
  assert.ok(source.includes("useState<'inbox'|'safety'|'links'>('inbox')"));
  assert.ok(source.includes("category==='safety'"));
  assert.ok(source.includes("filter:'category=eq.safety'"));
  assert.ok(source.includes("New safety report received."));
  assert.ok(source.includes("Safety & Emergency"));
  assert.ok(source.includes("Safety priority"));
  assert.ok(source.includes("safetyOpenCount"));
  assert.ok(source.includes("matmove_support_admin_list"));
  assert.ok(source.includes("matmove_support_admin_reply"));
  assert.ok(source.includes("matmove_support_admin_status"));
});

test('Safety & Emergency queue count stays accurate while the shared status filter is changed', () => {
  assert.ok(source.includes("matmove_support_admin_list',{p_status:'all'}"));
  assert.ok(source.includes("const safetyQueue=tickets.filter(t=>t.category==='safety')"));
  assert.ok(source.includes("const safetyOpenCount=safetyQueue.filter(t=>t.status!=='resolved').length"));
  assert.ok(source.includes("(status==='all'||t.status===status)&&(activeTab!=='safety'||t.category==='safety')"));
});
