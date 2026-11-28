import test from 'node:test';
import assert from 'node:assert/strict';
import { createFleetAdminHandler } from '../server/admin-fleet.js';
import { readFile } from 'node:fs/promises';

const ownerId='11111111-1111-4111-8111-111111111111';
const fleetId='22222222-2222-4222-8222-222222222222';
const managerId='33333333-3333-4333-8333-333333333333';

function response(){
  return {
    statusCode:200,headers:{},body:null,
    setHeader(name,value){this.headers[name]=value;},
    status(code){this.statusCode=code;return this;},
    json(body){this.body=body;return this;}
  };
}

test('Fleet Manager access is a separate membership model and never changes Customer/Driver profile roles',async()=>{
  const migration=await readFile(new URL('../supabase/migrations/20261128140000_matmove_fleet_management_foundation_v1.sql',import.meta.url),'utf8');
  assert.match(migration,/create table if not exists public\.matmove_fleets/);
  assert.match(migration,/create table if not exists public\.matmove_fleet_memberships/);
  assert.match(migration,/create table if not exists public\.matmove_fleet_manager_sessions/);
  assert.match(migration,/alter table public\.matmove_fleets enable row level security/);
  assert.match(migration,/matmove_fleet_manager_can_access/);
  assert.match(migration,/matmove_fleet_session_valid/);
  assert.match(migration,/registry\.last_activity_at > now\(\) - interval '15 minutes'/);
  assert.match(migration,/registry\.started_at > now\(\) - interval '24 hours'/);
  assert.match(migration,/auth\.jwt\(\)->>'aal'.*'aal2'/s);
  assert.match(migration,/method->>'method' = 'totp'/);
  assert.doesNotMatch(migration,/update public\.profiles set role\s*=\s*'staff'/i);
  assert.doesNotMatch(migration,/matmove_fleet_driver_search/);
  assert.match(migration,/driver_id=v_user_id and booking\.status in \('accepted','in_progress'\)/);
});

test('fleet manager API rejects any account that is not the active Main Owner',async()=>{
  let queried=false;
  const handler=createFleetAdminHandler({
    authorize:async()=>({client:{from(){queried=true;throw new Error('must not query');}},user:{id:managerId},access:{id:managerId,is_owner:false,is_active:true}})
  });
  const res=response();
  await handler({method:'GET',headers:{},query:{view:'fleet'}},res);
  assert.equal(res.statusCode,403);
  assert.match(res.body.error,/Main Owner/);
  assert.equal(queried,false);
});

test('inviting an existing MatMove account grants only a fleet membership and does not change profiles',async()=>{
  const tableOps=[];
  const fleet={id:fleetId,name:'Partner Fleet A',fleet_kind:'partner',status:'active'};
  const membership={id:'44444444-4444-4444-8444-444444444444',fleet_id:fleetId,user_id:managerId,status:'active',requires_password_setup:false};
  function query(table){
    let selected=null,filters={};
    const q={
      select(columns){selected=columns;tableOps.push({table,op:'select',columns});return q;},
      ilike(key,value){filters[key]=value;return q;},
      eq(key,value){filters[key]=value;return q;},
      maybeSingle(){
        tableOps.push({table,op:'maybeSingle',selected,filters});
        if(table==='matmove_fleets')return Promise.resolve({data:fleet,error:null});
        if(table==='profiles')return Promise.resolve({data:{id:managerId,email:'manager@example.com',full_name:'Fleet Manager'},error:null});
        if(table==='matmove_staff_access')return Promise.resolve({data:null,error:null});
        if(table==='matmove_fleet_memberships')return Promise.resolve({data:null,error:null});
        throw new Error('Unexpected maybeSingle table '+table);
      },
      upsert(value,options){
        tableOps.push({table,op:'upsert',value,options});
        return {select(columns){tableOps.push({table,op:'select-after-upsert',columns});return {single:async()=>({data:membership,error:null})};}};
      },
      insert(value){
        tableOps.push({table,op:'insert',value});
        return Promise.resolve({data:null,error:null});
      }
    };
    return q;
  }
  const client={from:query,auth:{admin:{listUsers:async()=>({data:{users:[]},error:null}),inviteUserByEmail:async()=>{throw new Error('existing user must not be invited as a new identity');}}}};
  const handler=createFleetAdminHandler({
    authorize:async(_req,_keys,options)=>{
      assert.equal(options.maxTotpAgeSeconds,300);
      return {client,user:{id:ownerId},access:{id:ownerId,is_owner:true,is_active:true}};
    }
  });
  const res=response();
  await handler({method:'POST',headers:{},body:{action:'inviteManager',fleetId,email:'MANAGER@example.com'}},res);
  assert.equal(res.statusCode,200);
  assert.equal(res.body.success,true);
  assert.equal(res.body.emailSent,false);
  assert.deepEqual(
    tableOps.filter(op=>op.table==='profiles').map(op=>op.op),
    ['select','maybeSingle']
  );
  const save=tableOps.find(op=>op.table==='matmove_fleet_memberships'&&op.op==='upsert');
  assert.equal(save.value.fleet_id,fleetId);
  assert.equal(save.value.user_id,managerId);
  assert.equal(save.value.role,'manager');
  assert.equal(save.value.status,'active');
  assert.equal(save.value.requires_password_setup,false);
  assert.equal(save.value.invited_by,ownerId);
  const audit=tableOps.find(op=>op.table==='matmove_fleet_audit_events'&&op.op==='insert');
  assert.equal(audit.value.actor_id,ownerId);
  assert.equal(audit.value.action,'FLEET_MANAGER_INVITED');
  assert.equal(tableOps.some(op=>op.table==='profiles'&&['update','upsert','insert','delete'].includes(op.op)),false);
});

test('Fleet Manager workspace cannot fall through to the Admin Console and is protected by the fleet TOTP gate',async()=>{
  const app=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8');
  const gate=await readFile(new URL('../src/components/StaffMfaGate.tsx',import.meta.url),'utf8');
  const ownerPage=await readFile(new URL('../src/pages/FleetManagementPage.tsx',import.meta.url),'utf8');
  const managerPage=await readFile(new URL('../src/pages/FleetManagerConsole.tsx',import.meta.url),'utf8');
  assert.match(app,/matmove_admin_me/);
  assert.match(app,/matmove_fleet_manager_me/);
  assert.match(app,/workspace="fleet"/);
  assert.match(app,/if\(workspace==='admin'\)/);
  assert.match(app,/FleetManagerConsole/);
  assert.match(gate,/workspace\?: 'admin' \| 'fleet'/);
  assert.match(gate,/matmove_fleet_manager_me/);
  assert.match(gate,/method\?\.method === 'totp'/);
  assert.match(ownerPage,/if\(!access\?\.is_owner\)/);
  assert.match(ownerPage,/api\/admin-staff\?view=fleet/);
  assert.match(managerPage,/matmove_fleet_session_valid/);
  assert.match(managerPage,/matmove_fleet_session_touch/);
  assert.match(managerPage,/15\*60\*1000/);
  assert.match(managerPage,/Driver invitations/);
  assert.match(ownerPage,/Driver invitations/);
});

test('Main Owner can open a read-only Fleet design preview without any Fleet database tables',async()=>{
  const app=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8');
  const preview=await readFile(new URL('../src/pages/FleetDesignPreviewPage.tsx',import.meta.url),'utf8');
  const ownerPage=await readFile(new URL('../src/pages/FleetManagementPage.tsx',import.meta.url),'utf8');
  assert.match(app,/path="\/fleet-preview"/);
  assert.match(app,/access\.is_owner\?<FleetDesignPreviewPage\/>/);
  assert.match(preview,/Read-only walkthrough/);
  assert.match(preview,/Main Owner view/);
  assert.match(preview,/Partner Fleet Manager view/);
  assert.match(preview,/Every name, figure, vehicle and location on this page is sample data/);
  assert.match(preview,/Illustrative only/);
  assert.match(ownerPage,/to="\/fleet-preview"/);
});

test('owner and partner Fleet workspaces expose scoped CSV reports without platform-wide financial exports',async()=>{
  const owner=await readFile(new URL('../src/pages/FleetManagementPage.tsx',import.meta.url),'utf8');
  const manager=await readFile(new URL('../src/pages/FleetManagerConsole.tsx',import.meta.url),'utf8');
  assert.match(owner,/\['reports','Reports'\]/);
  assert.match(owner,/Export trips CSV/);
  assert.match(owner,/Export vehicles CSV/);
  assert.match(owner,/Export managers CSV/);
  assert.match(manager,/\['reports','Reports'\]/);
  assert.match(manager,/Export trips CSV/);
  assert.match(manager,/Export vehicles CSV/);
  assert.match(manager,/Export drivers CSV/);
  assert.match(manager,/platform-wide financial reports remain restricted/i);
});
