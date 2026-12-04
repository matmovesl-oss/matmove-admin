import test from 'node:test';
import assert from 'node:assert/strict';
import { requireAdmin } from '../server/admin-auth.js';
import { readFile } from 'node:fs/promises';
const userId='11111111-1111-4111-8111-111111111111';
const sessionId='22222222-2222-4222-8222-222222222222';
function token(claims){return 'header.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.signature';}
function fixture({claims={sub:userId,role:'authenticated',aal:'aal1',amr:[{method:'password',timestamp:1795860000}],session_id:sessionId},row={id:userId,is_active:true,removed_at:null,is_owner:true,permissions:[]},sessionValid=true,sessionError=null}={}){
 const calls=[];const client={auth:{getUser:async()=>({data:{user:{id:userId}},error:null})},rpc:async(name,args)=>{calls.push({name,args});if(name==='matmove_admin_server_session_valid')return {data:sessionValid,error:sessionError};if(name==='matmove_admin_access')return {data:row,error:null};throw Error('Unexpected RPC '+name);}};
 return {client,calls,token:token(claims)};
}
function request(t){return {headers:{authorization:'Bearer '+t}};}
test('password-only AAL1 Admin session is accepted when its live registry and staff access are valid',async()=>{
 const f=fixture();const result=await requireAdmin(request(f.token),['financials'],{client:f.client});
 assert.equal(result.user.id,userId);assert.equal(result.sessionId,sessionId);
 assert.deepEqual(f.calls.map(x=>x.name),['matmove_admin_server_session_valid','matmove_admin_access']);
});
test('Admin does not require TOTP or AAL2, including for formerly sensitive step-up routes',async()=>{
 const now=Math.floor(Date.now()/1000);
 const f=fixture({claims:{sub:userId,role:'authenticated',aal:'aal1',amr:[{method:'password',timestamp:now-3600}],session_id:sessionId}});
 await requireAdmin(request(f.token),['financials'],{client:f.client,maxTotpAgeSeconds:1});
 assert.deepEqual(f.calls.map(x=>x.name),['matmove_admin_server_session_valid','matmove_admin_access']);
});
test('invalid, revoked or missing live sessions remain denied',async()=>{
 for(const sessionValid of [false,null]){const f=fixture({sessionValid});await assert.rejects(requireAdmin(request(f.token),['financials'],{client:f.client}),e=>e.status===401);assert.deepEqual(f.calls.map(x=>x.name),['matmove_admin_server_session_valid']);}
 const f=fixture({sessionError:{code:'PGRST202',message:'unavailable'}});await assert.rejects(requireAdmin(request(f.token),['financials'],{client:f.client}),e=>e.status===503);
});
test('staff membership and exact section permissions remain mandatory',async()=>{
 const f=fixture({row:{id:userId,is_active:true,removed_at:null,is_owner:false,permissions:['dashboard']}});
 await assert.rejects(requireAdmin(request(f.token),['financials'],{client:f.client}),e=>e.status===403);
});
test('Admin UI bypasses MFA gate but retains password login and session timeout controls',async()=>{
 const app=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8');
 const login=await readFile(new URL('../src/pages/LoginPage.tsx',import.meta.url),'utf8');
 const security=await readFile(new URL('../src/pages/AdminSecurityPage.tsx',import.meta.url),'utf8');
 assert.doesNotMatch(app,/StaffMfaGate|auth\.mfa|Authenticator|TOTP/i);
 assert.match(app,/matmove_admin_session_touch/);assert.match(app,/matmove_admin_session_valid/);
 assert.match(app,/matmove_fleet_manager_me/);assert.match(app,/matmove_fleet_session_touch/);
 assert.match(app,/13\*60\*1000/);assert.match(app,/15\*60\*1000/);
 assert.match(login,/signInWithPassword/);assert.match(login,/autoComplete="email"/);
 assert.doesNotMatch(security,/auth\.mfa|passkey|authenticator|TOTP|one-time-code/i);
});
test('database migration removes AAL2/TOTP checks but preserves staff and session registry validation',async()=>{
 const migration=await readFile(new URL('../supabase/migrations/20261129190000_matmove_admin_password_only_sessions_v1.sql',import.meta.url),'utf8');
 assert.doesNotMatch(migration,/auth\.jwt\(\)->>'aal'.*aal2|totp|MFA_REQUIRED|auth_session\.aal/i);
 assert.match(migration,/registry\.revoked_at is null/);assert.match(migration,/15 minutes/);assert.match(migration,/24 hours/);
 assert.match(migration,/staff\.is_active = true/);assert.match(migration,/staff\.removed_at is null/);
});
