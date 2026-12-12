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
    /supabase\.from\('kyc_submissions'\)\.select\('id, profile_id, target_role, status, rejection_reason, submitted_at, created_at, review_version'\)/
  );
  assert.doesNotMatch(
    source,
    /supabase\.from\('kyc_submissions'\)\.select\(['"]\*['"]\)/
  );
});


test('Admin dashboard KYC decisions use the current versioned, permission-guarded review RPC', () => {
  assert.match(source, /rpc\(['"]matmove_review_customer_kyc['"]/);
  assert.match(source, /p_profile:\s*userId/);
  assert.match(source, /p_submission:\s*submission\.id/);
  assert.match(source, /p_expected_version:\s*submission\.review_version/);
  assert.match(source, /Number\.isSafeInteger\(submission\.review_version\)/);
  assert.match(source, /submission\?\.target_role \|\| user\.role/);
  assert.doesNotMatch(source, /rpc\(['"]review_kyc_submission['"]/);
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


test('Admin wallet enrichment reads only the profile fields it uses', async () => {
  const hooks = await readFile(
    new URL('../src/lib/hooks.ts', import.meta.url),
    'utf8'
  );
  assert.match(
    hooks,
    /\.from\('profiles'\)\s*\.select\('id,full_name,first_name,last_name,phone,phone_number,role,kyc_status'\)/
  );
  assert.doesNotMatch(
    hooks,
    /\.from\('profiles'\)\s*\.select\(['"]\*['"]\)/
  );
  assert.doesNotMatch(hooks, /\.select\(['"]\*, driver_profiles\(\*\)['"]\)/);
});

test('other Admin profile entry points keep explicit column projections', async () => {
  const paths = [
    '../src/pages/UsersPage.tsx',
    '../src/pages/FinancialsPage.tsx',
    '../src/pages/CivitasAdministrativePage.tsx',
    '../src/pages/ComplianceDashboard.tsx',
  ];
  for (const path of paths) {
    const page = await readFile(new URL(path, import.meta.url), 'utf8');
    assert.doesNotMatch(
      page,
      /\.from\(['"]profiles['"]\)\s*\.select\(['"]\*['"]\)/,
      `${path} must not read every profile column`
    );
  }
});

test('Admin profile and KYC realtime subscriptions select only row identifiers', async () => {
  assert.match(source, /table: 'profiles', select: \['id'\]/);
  assert.match(source, /table: 'kyc_submissions', select: \['id'\]/);

  const layout = await readFile(
    new URL('../src/components/AdminLayout.tsx', import.meta.url),
    'utf8'
  );
  assert.match(
    layout,
    /table === 'profiles' \|\| table === 'kyc_submissions' \? \{ select: \['id'\] \} : \{\}/
  );

  const moneyOperations = await readFile(
    new URL('../src/components/AdminMoneyOperations.tsx', import.meta.url),
    'utf8'
  );
  assert.match(
    moneyOperations,
    /table:'profiles',select:\['id'\]/
  );
});
