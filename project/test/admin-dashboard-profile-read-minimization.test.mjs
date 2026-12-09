import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const source = await readFile(
  new URL('../src/pages/AdminDashboard.tsx', import.meta.url),
  'utf8'
);

test('Admin dashboard reads only the profile fields its customer verification UI uses', () => {
  const match = source.match(/const ADMIN_DASHBOARD_PROFILE_COLUMNS = '([^']+)';/);
  assert.ok(match, 'a named, reviewable profile projection must be declared');

  const columns = match[1].split(',');
  assert.deepEqual(columns, [
    'id',
    'email',
    'full_name',
    'phone_number',
    'phone',
    'role',
    'kyc_status',
    'created_at',
    'business_name',
    'plate_number',
    'driver_license_no',
  ]);
});

test('Admin dashboard profile fetch uses the explicit projection, not select-star', () => {
  assert.match(
    source,
    /supabase\.from\('profiles'\)\.select\(ADMIN_DASHBOARD_PROFILE_COLUMNS\)/
  );
  assert.doesNotMatch(
    source,
    /supabase\.from\('profiles'\)\.select\(['"]\*['"]\)/
  );
});

test('Admin dashboard fetches only the KYC submission metadata it renders', () => {
  assert.match(
    source,
    /supabase\\.from\\('kyc_submissions'\\)\\.select\\('id, profile_id, status, rejection_reason, submitted_at, created_at'\\)/
  );
  assert.doesNotMatch(
    source,
    /supabase\\.from\\('kyc_submissions'\\)\\.select\\(['"]\\*['"]\\)/
  );
});

test('retired broad-read KYC helper stays absent while active KYC uses the authorised queue RPC', async () => {
  const { access } = await import('node:fs/promises');
  await assert.rejects(
    access(new URL('../src/services/adminService.ts', import.meta.url)),
    { code: 'ENOENT' }
  );

  const kycPage = await readFile(
    new URL('../src/pages/KycPage.tsx', import.meta.url),
    'utf8'
  );
  assert.match(kycPage, /rpc\(['"]matmove_admin_kyc_queue_page['"]/);
  assert.match(kycPage, /rpc\(['"]matmove_review_customer_kyc['"]/);
});
