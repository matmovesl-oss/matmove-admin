import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const read = (path) => readFile(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const [permissions, layout, app, page, migration, staffPermissionMigration] = await Promise.all([
  read('../shared/admin-permissions.js'),
  read('../src/components/AdminLayout.tsx'),
  read('../src/App.tsx'),
  read('../src/pages/MarketplacePage.tsx'),
  read('../supabase/migrations/20261224080649_matmove_admin_marketplace_management_v1.sql'),
  read('../supabase/migrations/20261224081900_matmove_admin_marketplace_staff_permission_v1.sql'),
]);

test('Marketplace is a separately assignable Admin permission and a staff-gated route', () => {
  assert.match(permissions, /\['marketplace',\s*'Marketplace Management',\s*'\/marketplace'\]/);
  assert.match(layout, /key: 'marketplace', name: 'Marketplace Management', path: '\/marketplace'/);
  assert.match(layout, /key: 'marketplace',[\s\S]*?name: 'Marketplace & Commerce'/);
  assert.match(app, /<Route path="\/marketplace" element={<Gate access=\{access\} section="marketplace"><MarketplacePage\/><\/Gate>}\/>/);
});

test('Admin storefront suspension remains separate from merchant publication', () => {
  assert.match(migration, /entity_type text not null check \(entity_type in \('storefront','product'\)\)/);
  assert.match(migration, /is_published is true[\s\S]*?private\.matmove_marketplace_is_blocked\('storefront', merchant_id\)/);
  assert.match(migration, /Storefront suspension removed\. Merchant publication settings are unchanged/);
  assert.match(page, /admin_suspended/);
  assert.match(page, /published and visible/i);
  assert.match(page, /matmove_marketplace_admin_set_storefront_suspension/);
});

test('Admin product pause remains separate from merchant availability', () => {
  assert.match(migration, /private\.matmove_marketplace_is_blocked\('product', id\)/);
  assert.match(migration, /Merchant availability has not been changed/);
  assert.match(page, /admin_paused/);
  assert.match(page, /Shop orders/);
  assert.match(page, /completedOrderTotal/);
  assert.match(page, /Merchant unavailable/);
  assert.match(page, /matmove_marketplace_admin_set_product_pause/);
});

test('Marketplace snapshot and moderation RPCs enforce active Admin session and Marketplace permission', () => {
  assert.match(migration, /matmove_admin_session_valid\(\)/);
  assert.match(migration, /matmove_admin_can\('marketplace'\)/);
  assert.match(migration, /count\(\*\) filter \(where lower\(coalesce\(status,''\)\) = 'completed'\)/);
  assert.match(migration, /Only aggregate marketplace order counts are exposed/);
  assert.match(migration, /insert into public\.admin_audit_logs/);
  assert.match(migration, /revoke all on function public\.matmove_marketplace_admin_snapshot\(integer\) from public, anon, authenticated/);
  assert.match(migration, /revoke all on function public\.matmove_marketplace_admin_set_storefront_suspension[\s\S]*?from public, anon, authenticated/);
  assert.match(migration, /revoke all on function public\.matmove_marketplace_admin_set_product_pause[\s\S]*?from public, anon, authenticated/);
  assert.match(migration, /grant execute on function public\.matmove_marketplace_admin_snapshot\(integer\) to authenticated/);
  assert.match(migration, /enable row level security/);
  assert.match(migration, /revoke all on table private\.matmove_marketplace_moderation from public, anon, authenticated/);
});

test('Marketplace is included in the database staff whitelist as the 33rd assignment', () => {
  assert.match(staffPermissionMigration, /jsonb_array_length\(p_permissions\) between 1 and 33/);
  assert.match(staffPermissionMigration, /'dashboard','dispatch','orders','marketplace','concierge'/);
  assert.match(staffPermissionMigration, /customers\.payroll_conversion/);
});

test('Marketplace exports do not include customer contact, delivery address or payment identifiers', () => {
  assert.match(page, /matmove_marketplace_storefronts\.csv/);
  assert.match(page, /matmove_marketplace_products\.csv/);
  assert.doesNotMatch(page, /customer_phone|delivery_location|wallet_payment_id|source_account/);
});
