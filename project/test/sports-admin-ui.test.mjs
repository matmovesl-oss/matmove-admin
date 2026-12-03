import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');

test('Sports is a dedicated staff permission and protected Admin route', () => {
  const permissions = read('../shared/admin-permissions.js');
  const app = read('../src/App.tsx');
  const layout = read('../src/components/AdminLayout.tsx');
  assert.match(permissions, /\['sports',\s*'Sports tournament management',\s*'\/sports'\]/);
  assert.match(app, /path="\/sports".*section="sports"/);
  assert.match(layout, /key: 'sports'.*path: '\/sports'/);
});

test('Sports workspace uses protected database actions and keeps the actual game room ID', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.match(page, /matmove_sports_admin_snapshot/);
  assert.match(page, /matmove_sports_admin_action/);
  assert.match(page, /game_tournament_id/);
  assert.match(page, /save only three game IDs/);
  assert.match(page, /Grand Final Friend Match/);
  assert.match(page, /invitation_url/);
  assert.match(page, /matmove-sports-evidence/);
});

test('Sports MVP includes the 16-player bracket, match statistics, evidence and payout audit trail', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.match(page, /Generate 15-match bracket/);
  assert.match(page, /registrationOpen/);
  assert.match(page, /lock after the bracket is generated/);
  assert.match(page, /quarter_final/);
  assert.match(page, /semi_final/);
  assert.match(page, /group_final/);
  assert.match(page, /grand_final/);
  assert.match(page, /Goals scored/);
  assert.match(page, /Goal difference/);
  assert.match(page, /transaction_reference/);
  assert.match(page, /Winner available after Grand Final/);
  assert.match(page, /Only the overall champion receives the cash prize/);
  assert.match(page, /Share on WhatsApp/);
  assert.ok(page.includes('image/png'));
  assert.match(page, /Top scorer/);
  assert.match(page, /does not initiate a Monime transfer/);
});


test('Gala applications use one Sports-admin review queue for landing submissions and manual entries', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.match(page, /matmove_sports_applications_admin_snapshot/);
  assert.match(page, /matmove_sports_application_admin_action/);
  assert.match(page, /id:'applications',label:'Applications'/);
  assert.match(page, /Gala application queue/);
  assert.match(page, /source==='admin_manual'\?'Admin entered':'Landing page'/);
  assert.match(page, /manual_submit/);
  assert.match(page, /Approve & add to roster/);
  assert.match(page, /request_info/);
  assert.match(page, /terms_accepted/);
  assert.match(page, /rules_accepted/);
});

test('Gala Admin manual entry collects the complete player application and fixed country', () => {
  const page = read('../src/pages/SportsPage.tsx');
  for (const value of ['MatMove Wallet ID (SLE or USD)','Legal name','Country','Sierra Leone','Contact phone','WhatsApp number','Email address','eFootball User ID','eFootball team name']) {
    assert.ok(page.includes(value), 'Missing Admin application field: ' + value);
  }
  assert.match(page, /galaRegistrationOpen/);
  assert.match(page, /galaReviewOpen/);
  assert.match(page, /matmove_sports_update_registration_window/);
});

test('Gala Admin roster no longer has a separate direct-add intake that bypasses the application record', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.match(page, /Need to add a player\?/);
  assert.doesNotMatch(page, /async function addPlayer/);
  assert.doesNotMatch(page, /onSubmit=\{addPlayer\}/);
});

test('Gala review exposes live MatMove account activity and still rechecks eligibility server-side', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.match(page, /account_active:boolean/);
  assert.match(page, /!a\.user_id\?<Pill value="not_linked"\/>:a\.account_active\?/);
  assert.match(page, /!a\.account_active/);
  assert.match(page, /matmove_sports_application_admin_action/);
});


test('Sports Admin controls customer landing-page visibility separately from deleting competition records', () => {
  const page = read('../src/pages/SportsPage.tsx');
  const migration = read('../supabase/migrations/20261203070000_matmove_sports_homepage_visibility_v1.sql');
  assert.match(page, /matmove_sports_set_homepage_visibility/);
  assert.match(page, /publish_to_homepage/);
  assert.match(page, /Publish on customer homepage/);
  assert.match(page, /Remove from customer homepage/);
  assert.match(page, /Hidden from customer landing page/);
  assert.match(page, /Permanently delete competition/);
  assert.match(migration, /publish_to_homepage boolean NOT NULL DEFAULT false/i);
  assert.match(migration, /publish_to_homepage IS TRUE/i);
  assert.match(migration, /matmove_sports_set_homepage_visibility/);
  assert.match(migration, /matmove_admin_can\('sports'\)/);
  assert.match(migration, /SPORTS_HOMEPAGE/);
  assert.match(migration, /admin_audit_logs/);
});

test('Sports Admin can start player registration directly from the Players roster and accept either wallet currency ID', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.match(page, /Need to add a player\?/);
  assert.match(page, /onClick=\{\(\)=>setTab\('applications'\)\}/);
  assert.match(page, /MatMove Wallet ID \(SLE or USD\)/);
  assert.ok(page.includes('Wallet ID later from Sports → Players'));
  assert.match(page, /Submit player for approval/);
  assert.match(page, /matmove_sports_application_admin_action/);
});


test('Admin manual eFootball registration allows a missing MatMove wallet ID', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.ok(page.includes('MatMove Wallet ID (SLE or USD) — Optional'));
  assert.ok(page.includes('A wallet ID is optional, so you can register and approve a player now'));
  assert.ok(page.includes('Wallet ID later from Sports → Players'));
  assert.ok(page.includes('!!a.user_id&&(!a.account_active'));
});

test('Sports Players supports linking and explicitly verifying an account after registration', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.ok(page.includes('walletLinkInputs'));
  assert.ok(page.includes('walletLinkChecks'));
  assert.ok(page.includes('I checked this player’s identity against their MatMove account and ID documents.'));
  assert.ok(page.includes("action('link_player_wallet'"));
  assert.ok(page.includes('Link & verify wallet'));
  assert.ok(page.includes('p.identity_verified_at'));
  assert.ok(page.includes('p.wallet_lookup||"Not linked yet"'));
});

test('Sports Winners explains that a champion waits for wallet and identity verification', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.ok(page.includes('overall champion will not be announced until'));
  assert.ok(page.includes('active unfrozen account'));
  assert.ok(page.includes('confirm the Grand Final result'));
});

test('Match Result selector explains bracket readiness and only enables scoreable matches', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.match(page, /const resultMatches=data\.matches\.filter\(m=>m\.player1_id&&m\.player2_id&&m\.status!=='confirmed'\)/);
  assert.match(page, /No matches have been generated yet/);
  assert.match(page, /Current roster: \{approvedPlayerCount\}\/16 approved/);
  assert.match(page, /Open bracket setup/);
  assert.match(page, /disabled=\{!resultMatches\.length\|\|busy\}/);
  assert.match(page, /resultMatches\.map\(m=>/);
  assert.match(page, /disabled=\{busy\|\|!resultMatches\.length\|\|!result\.match_id\}/);
  assert.ok(page.includes('MatMove Wallet ID (SLE or USD) — Optional'));
});

test('Sports Players can view, edit and save the full Gala registration details through the protected backend RPC', () => {
  const page = read('../src/pages/SportsPage.tsx');
  assert.match(page, /applicationByPlayerId/);
  assert.match(page, /Edit player info/);
  assert.match(page, /Edit player registration details/);
  assert.match(page, /supabase\.rpc\('matmove_sports_update_player_details'/);
  for (const field of ['Legal name','Contact phone','WhatsApp number','Email address','eFootball User ID','eFootball team name','Country']) {
    assert.ok(page.includes(field), 'Missing player editor field: ' + field);
  }
  assert.match(page, /Player details saved to the Sports roster and any linked application/);
  assert.match(page, /identity_verification_reset/);
  assert.match(page, /The player’s main MatMove account profile is not changed/);
});


test('Sports Admin can permanently delete one selected competition and its linked records safely', () => {
  const page = read('../src/pages/SportsPage.tsx');
  const migration = read('../supabase/migrations/20261202141208_matmove_sports_competition_delete_player_edit_v1.sql');
  assert.match(page, /matmove_sports_delete_competition/);
  assert.match(page, /Type “/);
  assert.match(page, /Permanently delete competition/);
  assert.match(page, /pendingEvidenceCleanup/);
  assert.match(page, /competitionWindowLabel/);
  assert.match(migration, /matmove_sports_delete_competition/);
  assert.match(migration, /FINANCIAL_HISTORY_PROTECTED/);
  assert.match(migration, /CREATE POLICY matmove_sports_evidence_delete/);
  assert.match(migration, /public\.matmove_admin_can\('sports'\)/);
  assert.match(migration, /DELETE FROM public\.matmove_sports_prizes/);
  assert.match(migration, /DELETE FROM public\.matmove_sports_matches/);
  assert.match(migration, /DELETE FROM public\.matmove_sports_applications/);
  assert.match(migration, /DELETE FROM public\.matmove_sports_rooms/);
  assert.match(migration, /DELETE FROM public\.matmove_sports_players/);
  assert.match(migration, /DELETE FROM public\.matmove_sports_competitions/);
  assert.match(migration, /SPORTS_DELETE_COMPETITION/);
  assert.match(migration, /REVOKE ALL ON FUNCTION public\.matmove_sports_delete_competition/);
});

test('Sports player editing supports roster entries without a linked application', () => {
  const page = read('../src/pages/SportsPage.tsx');
  const migration = read('../supabase/migrations/20261202141208_matmove_sports_competition_delete_player_edit_v1.sql');
  assert.match(page, /application\?\.legal_name\|\|player\.legal_name/);
  assert.match(page, /disabled=\{busy\|\|editingPlayerId===p\.id\}/);
  assert.match(page, /saved directly to this competition’s roster/);
  assert.match(migration, /ADD COLUMN IF NOT EXISTS legal_name text/);
  assert.match(migration, /v_has_application boolean := false/);
  assert.match(migration, /standalone_roster_entry/);
  assert.match(migration, /identity_verification_reset/);
  assert.match(migration, /SPORTS_UPDATE_PLAYER_DETAILS/);
});
