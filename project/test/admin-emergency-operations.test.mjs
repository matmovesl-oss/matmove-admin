import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');

test('Admin Safety & Emergency is isolated behind the existing Customer Support permission', async () => {
  const [app, layout, page] = await Promise.all([
    read('../src/App.tsx'),
    read('../src/components/AdminLayout.tsx'),
    read('../src/pages/EmergencyOperationsPage.tsx'),
  ]);
  assert.match(app, /EmergencyOperationsPage = lazy\(\(\) => import\('\.\/pages\/EmergencyOperationsPage'\)\)/);
  assert.match(app, /path="\/emergency".*section="support"/);
  assert.match(layout, /name: 'Safety & Emergency', path: '\/emergency'/);
  assert.match(layout, /key: 'support', name: 'Safety & Emergency', path: '\/emergency'/);
  assert.match(layout, /listen\(liveCanSupport, 'matmove_emergency_incidents'/);
  assert.match(page, /canAccess\(access,'support'\)/);
  assert.match(page, /matmove_emergency_admin_list/);
  assert.match(page, /matmove_emergency_admin_messages/);
  assert.match(page, /matmove_emergency_admin_events/);
  assert.match(page, /matmove_emergency_admin_update/);
  assert.match(page, /matmove_emergency_admin_reply/);
  assert.match(page, /actor_id!==access\?\.id/);
});

test('Admin Realtime notices for profile and KYC events retain their minimal payload projection', async () => {
  const layout = await read('../src/components/AdminLayout.tsx');
  assert.match(layout, /table === 'profiles' \|\| table === 'kyc_submissions' \? \{ select: \['id'\] \} : \{\}/);
  assert.match(layout, /channel\.on\('postgres_changes', filter/);
});
