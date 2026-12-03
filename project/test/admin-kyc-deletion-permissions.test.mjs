import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { validPermissions, canAdminAccess, PERMISSION_KEYS, SECTION_GROUPS } from '../shared/admin-permissions.js';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('KYC review queue is database paginated and defaults to new submissions', async () => {
  const page = await read('../src/pages/KycPage.tsx');
  const migration = await read('../supabase/migrations/20261130141941_matmove_admin_kyc_queue_pagination_v1.sql');
  assert.match(page, /matmove_admin_kyc_queue_page/);
  assert.match(page, /p_limit:25/);
  assert.match(page, /p_offset:offset/);
  assert.match(page, /Load 25 more/);
  assert.match(page, /useState<'all' \| KycStatus>\('pending'\)/);
  assert.match(migration, /SECURITY DEFINER/);
  assert.match(migration, /public\.matmove_admin_any\(ARRAY\['kyc'\]::text\[\]\)/);
  assert.match(migration, /LIMIT v_limit OFFSET v_offset/);
  assert.match(migration, /'status_counts'/);
});

test('database permissions keep deletion review and payroll conversion separate', async () => {
  const accessMigration = await read('../supabase/migrations/20261130141524_matmove_admin_kyc_deletion_payroll_permissions_v1.sql');
  assert.match(accessMigration, /'account-deletions'/);
  assert.ok(accessMigration.includes("'customers.payroll_conversion'"));
  assert.ok(accessMigration.includes("matmove_admin_can('customers.payroll_conversion')"));
  assert.ok(accessMigration.includes("matmove_admin_can('account-deletions')"));
  assert.ok(accessMigration.includes('jsonb_array_length(p_permissions) between 1 and 30'));
});

test('KYC server queue returns only real submissions for stable pages', async () => {
  const submissionsOnly = await read('../supabase/migrations/20261130142146_matmove_admin_kyc_queue_submissions_only_v1.sql');
  assert.equal((submissionsOnly.match(/s\.id IS NOT NULL/g)||[]).length,3);
});

test('submitted profile status is treated as Pending in the server filter and totals', async () => {
  const migration = await read('../supabase/migrations/20261130143622_matmove_admin_kyc_submitted_pending_filter_v1.sql');
  assert.ok(migration.includes("case when p.kyc_status::text='submitted' then 'pending'"));
});
test('KYC images resolve from the exact submission and can be viewed alone in a private viewer', async () => {
  const page = await read('../src/pages/KycPage.tsx');
  const api = await read('../api/admin-kyc-document.js');
  assert.equal((page.match(/submissionId=\{selected\.submission_id\}/g) || []).length, 5);
  assert.match(api, /requireAdmin\(req,\['kyc','customers'\]/);
  assert.match(api, /\.eq\('id', submissionId\)/);
  assert.match(api, /\.eq\('profile_id', userId\)/);
  assert.match(api, /\.eq\('submission_id', submissionId\)/);
  assert.match(page, /role="dialog" aria-modal="true"/);
  assert.match(page, /Open document in new tab/);
  assert.match(page, /Open in new tab/);
});

test('KYC document service never substitutes an older profile ID for a newer submission', async () => {
  const api = await read('../api/admin-kyc-document.js');
  assert.ok(api.includes("let reference = submissionId ? null : profile[documentType]"));
  assert.ok(api.includes(".eq('submission_id', submissionId)"));
  assert.ok(api.includes("This document is not attached to the selected KYC submission."));
  assert.ok(api.includes("if (!submissionId && !reference)"));
  assert.ok(api.includes("resolvedLegacyReference"));
});
test('account deletion has its own Admin route and is not embedded in Customer Governance', async () => {
  const page = await read('../src/pages/AccountDeletionPage.tsx');
  const users = await read('../src/pages/UsersPage.tsx');
  const app = await read('../src/App.tsx');
  const nav = await read('../src/components/AdminLayout.tsx');
  assert.match(page, /matmove_admin_account_deletion_requests/);
  assert.match(page, /not a permanent-delete control/);
  assert.match(page, /Start review/);
  assert.match(page, /Reject request/);
  assert.match(app, /path="\/account-deletions"/);
  assert.match(nav, /key: 'account-deletions'.*path: '\/account-deletions'/);
  assert.doesNotMatch(users, /matmove_admin_account_deletion_requests/);
  assert.doesNotMatch(users, /Account deletion requests/);
});

test('payroll conversion needs its own invitation capability in addition to Customer Governance', async () => {
  const staff = await read('../src/pages/StaffGovernancePage.tsx');
  const users = await read('../src/pages/UsersPage.tsx');
  assert.ok(PERMISSION_KEYS.includes('customers'));
  assert.ok(PERMISSION_KEYS.includes('customers.payroll_conversion'));
  assert.ok(SECTION_GROUPS.some(group => group.items.some(([key]) => key === 'account-deletions')));
  assert.match(staff, /Can convert customers to Payroll staff/);
  assert.match(staff, /customers\.payroll_conversion/);
  assert.match(users, /canConvertPayroll/);
  assert.match(users, /matmove_admin_set_staff_role/);
  assert.equal(validPermissions(['customers','customers.payroll_conversion']).includes('customers.payroll_conversion'),true);
  assert.throws(()=>validPermissions(['customers.payroll_conversion']));
});

test('deletion reviewer and payroll conversion capabilities cannot grant each other', () => {
  const reviewer = {id:'a',is_active:true,is_owner:false,permissions:['account-deletions']};
  const payroll = {id:'b',is_active:true,is_owner:false,permissions:['customers','customers.payroll_conversion']};
  assert.equal(canAdminAccess(reviewer,'account-deletions'),true);
  assert.equal(canAdminAccess(reviewer,'customers.payroll_conversion'),false);
  assert.equal(canAdminAccess(payroll,'customers.payroll_conversion'),true);
  assert.equal(canAdminAccess(payroll,'account-deletions'),false);
});


test('KYC CSV export retrieves all filtered authorised pages and excludes private identity documents', async () => {
  const page = await read('../src/pages/KycPage.tsx');
  const csv = await read('../src/lib/csvExport.ts');
  const exportBlock = page.slice(page.indexOf('async function downloadFilteredKyc'), page.indexOf('const profile = selected?.profile'));
  assert.match(page, /Export filtered KYC records/);
  assert.match(exportBlock, /p_status:statusFilter/);
  assert.match(exportBlock, /p_role:roleFilter/);
  assert.match(exportBlock, /p_search:debouncedSearch\.trim\(\)/);
  assert.match(exportBlock, /p_limit:pageSize/);
  assert.match(exportBlock, /p_offset:offset/);
  assert.match(exportBlock, /const pageSize=100/);
  assert.match(exportBlock, /data\.total_count!==expectedTotal/);
  assert.match(exportBlock, /data\.has_more!==expectedHasMore/);
  assert.match(exportBlock, /seen\.has\(id\)/);
  assert.match(exportBlock, /scope:'filtered'/);
  assert.match(exportBlock, /section:'kyc'/);
  assert.match(exportBlock, /matmove_kyc_submissions/);
  assert.match(exportBlock, /Submission ID/);
  assert.match(exportBlock, /Submitted at/);
  assert.doesNotMatch(exportBlock, /id_card_url|id_card_back_url|selfie_url|license_doc_url|business_doc_url|date_of_birth|driver_license_no|tax_id|passcode/);
  assert.ok(csv.includes('[=+\\-@]'));
  assert.match(csv, /canAdminAccess\(body\.access, section\)/);
});
