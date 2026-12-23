import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const source = async (relativePath) =>
  readFile(fileURLToPath(new URL(relativePath, import.meta.url)), 'utf8');

const [kycPage, usersPage] = await Promise.all([
  source('../src/pages/KycPage.tsx'),
  source('../src/pages/UsersPage.tsx'),
]);

test('Admin KYC queue is paged from role-specific submissions, not the active profile role', () => {
  assert.match(kycPage, /matmove_admin_kyc_queue_page/);
  assert.match(kycPage, /p_status:\s*statusFilter/);
  assert.match(kycPage, /p_role:\s*roleFilter/);
  assert.match(kycPage, /p_limit:\s*25/);
  assert.match(kycPage, /p_offset:\s*offset/);
  assert.match(kycPage, /target_role:\s*TargetRole\s*\|\s*null/);
  assert.match(kycPage, /setHasMore\(data\.has_more\s*===\s*true\)/);
});

test('KYC review uses application-owned details and the submission review version', () => {
  assert.match(kycPage, /review_version:\s*number/);
  assert.match(kycPage, /details:\s*Record<string,\s*unknown>\s*\|\s*null/);
  assert.match(kycPage, /const applicationDetails = selected\?\.details \?\? \{\}/);
  assert.match(kycPage, /applicationDetails\.vehicleType/);
  assert.match(kycPage, /applicationDetails\.businessName/);
  assert.match(kycPage, /applicationDetails\.businessCategory/);
  assert.match(kycPage, /applicationDetails\.businessSubcategory/);
  assert.match(kycPage, /Business format/);
  assert.match(kycPage, /label:'Business category'/);
  assert.match(kycPage, /label:'Business subcategory'/);
  assert.match(kycPage, /p_expected_version:\s*selected\.review_version\s*\?\?\s*0/);
});

test('KYC approval requires a verified National ID receipt for the exact submission', () => {
  assert.match(kycPage, /nationalId\.trim\(\)\.length < 5/);
  assert.match(kycPage, /matmove_admin_record_verified_identity/);
  assert.match(kycPage, /p_profile:\s*selected\.profile_id/);
  assert.match(kycPage, /p_submission:\s*selected\.submission_id/);
  assert.match(kycPage, /identityReceipt\?\.success !== true \|\| identityReceipt\?\.verified !== true/);
  assert.match(kycPage, /matmove_review_customer_kyc/);
});

test('Customer governance reads, displays and filters each account role membership', () => {
  assert.match(usersPage, /matmove_admin_customer_role_summaries/);
  assert.match(usersPage, /roleMemberships/);
  assert.match(usersPage, /roleMemberships\?\.some/);
  assert.match(usersPage, /activeRoleKycStatus/);
});
