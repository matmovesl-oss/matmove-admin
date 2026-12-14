import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {createAdminFeatureManagementHandler, spinBackendReady} from '../server/admin-feature-management.js';

const ownerId='11111111-1111-4111-8111-111111111111';
const staffId='22222222-2222-4222-8222-222222222222';
const baseConfig={id:4,enabled:true,tiers:[{entryMinor:500}],six_tiers:null,bundle_tiers:null};
const readyEnv={
  MATMOVE_SPIN_ACTIVATION_READY:'true',
  MATMOVE_SPIN_ENABLED:'true',
  MONIME_API_KEY:'mon_test_fixture',
  MONIME_SPACE_ID:'space-fixture',
  MONIME_SPIN_ACCOUNT_ID:'fac-spin',
  MONIME_ESCROW_ACCOUNT_ID:'fac-escrow',
  MONIME_PLATFORM_FEE_ACCOUNT_ID:'fac-fees',
};

function response(){
  return {
    headers:{},
    setHeader(name,value){this.headers[name]=value;},
    status(code){this.code=code;return this;},
    json(body){this.body=body;return this;},
  };
}

function clientFixture({flagEnabled=false,config=baseConfig}={}){
  let stored=flagEnabled;
  const calls=[];
  const client={
    from(table){
      const query={
        select(){return query;},
        eq(){return query;},
        order(){return query;},
        limit(){return query;},
        async maybeSingle(){
          if(table==='matmove_admin_feature_flags')return {data:stored?{feature_key:'spin_win',enabled:true,updated_at:'2026-12-14T12:00:00Z'}:{feature_key:'spin_win',enabled:false,updated_at:null},error:null};
          if(table==='matmove_spin_configs')return {data:config,error:null};
          throw new Error('Unexpected table '+table);
        },
      };
      return query;
    },
    async rpc(name,args){
      calls.push({name,args});
      if(name!=='matmove_admin_set_feature_flag')return {data:null,error:{message:'Unexpected RPC'}};
      if(args.p_actor_id!==ownerId)return {data:null,error:{message:'FORBIDDEN: Invalid actor.'}};
      const changed=stored!==args.p_enabled;
      stored=args.p_enabled;
      return {data:{featureKey:'spin_win',enabled:stored,changed},error:null};
    },
  };
  return {client,calls,get stored(){return stored;}};
}

function authorizeFor(fixture,{owner=true,active=true,id=ownerId}={}){
  return async()=>({
    client:fixture.client,
    user:{id},
    access:{id,is_owner:owner,is_active:active,removed_at:null},
  });
}

async function call(handler,method='GET',body){
  const res=response();
  await handler({method,headers:{},body},res);
  return res;
}

test('backend readiness requires the explicit operator gate, existing spin server gate, distinct accounts and a published config',()=>{
  assert.equal(spinBackendReady(readyEnv,baseConfig),true);
  assert.equal(spinBackendReady({...readyEnv,MATMOVE_SPIN_ACTIVATION_READY:'false'},baseConfig),false);
  assert.equal(spinBackendReady({...readyEnv,MATMOVE_SPIN_ENABLED:'false'},baseConfig),false);
  assert.equal(spinBackendReady({...readyEnv,MONIME_SPIN_ACCOUNT_ID:'fac-escrow'},baseConfig),false);
  assert.equal(spinBackendReady(readyEnv,{...baseConfig,enabled:false}),false);
  assert.equal(spinBackendReady(readyEnv,{...baseConfig,tiers:[]}),false);
});

test('Owner API starts OFF and keeps activation locked when backend readiness is missing',async()=>{
  const fixture=clientFixture();
  const handler=createAdminFeatureManagementHandler({authorize:authorizeFor(fixture),env:{...readyEnv,MATMOVE_SPIN_ACTIVATION_READY:'false'}});
  const res=await call(handler);
  assert.equal(res.code,200);
  assert.equal(res.body.storedEnabled,false);
  assert.equal(res.body.enabled,false);
  assert.equal(res.body.backendReady,false);
  assert.equal(res.body.canEnable,false);
  assert.equal(res.headers['Cache-Control'],'no-store');
});

test('an ordinary active admin cannot read or change Main Owner feature controls',async()=>{
  const fixture=clientFixture();
  const handler=createAdminFeatureManagementHandler({authorize:authorizeFor(fixture,{owner:false}),env:readyEnv});
  const res=await call(handler,'POST',{enabled:true});
  assert.equal(res.code,403);
  assert.equal(fixture.calls.length,0);
});

test('owner activation is rejected until the backend readiness gate passes',async()=>{
  const fixture=clientFixture();
  const handler=createAdminFeatureManagementHandler({authorize:authorizeFor(fixture),env:{...readyEnv,MATMOVE_SPIN_ACTIVATION_READY:'false'}});
  const res=await call(handler,'POST',{enabled:true});
  assert.equal(res.code,409);
  assert.equal(fixture.stored,false);
  assert.equal(fixture.calls.length,0);
});

test('verified Main Owner can enable only after readiness checks and the database RPC records the actor',async()=>{
  const fixture=clientFixture();
  const handler=createAdminFeatureManagementHandler({authorize:authorizeFor(fixture),env:readyEnv});
  const res=await call(handler,'POST',{enabled:true});
  assert.equal(res.code,200);
  assert.equal(res.body.enabled,true);
  assert.equal(res.body.storedEnabled,true);
  assert.equal(res.body.backendReady,true);
  assert.equal(res.body.changed,true);
  assert.equal(fixture.calls.length,1);
  assert.deepEqual(fixture.calls[0],{
    name:'matmove_admin_set_feature_flag',
    args:{p_actor_id:ownerId,p_feature_key:'spin_win',p_enabled:true},
  });
});

test('Owner can always switch the saved feature OFF even when backend readiness has been lost',async()=>{
  const fixture=clientFixture({flagEnabled:true});
  const handler=createAdminFeatureManagementHandler({authorize:authorizeFor(fixture),env:{...readyEnv,MATMOVE_SPIN_ACTIVATION_READY:'false'}});
  const res=await call(handler,'POST',{enabled:false});
  assert.equal(res.code,200);
  assert.equal(res.body.enabled,false);
  assert.equal(res.body.storedEnabled,false);
  assert.equal(res.body.backendReady,false);
  assert.equal(fixture.calls[0].args.p_enabled,false);
});

test('invalid requests and unsupported methods fail without changing the feature',async()=>{
  const fixture=clientFixture();
  const handler=createAdminFeatureManagementHandler({authorize:authorizeFor(fixture),env:readyEnv});
  const invalid=await call(handler,'POST',{enabled:'true'});
  assert.equal(invalid.code,400);
  const wrongMethod=await call(handler,'DELETE');
  assert.equal(wrongMethod.code,405);
  assert.equal(fixture.calls.length,0);
});

test('feature-management page and route are Main Owner-only and require an explicit confirmation',async()=>{
  const page=await readFile(new URL('../src/pages/FeatureManagementPage.tsx',import.meta.url),'utf8');
  const app=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8');
  const layout=await readFile(new URL('../src/components/AdminLayout.tsx',import.meta.url),'utf8');
  const staffApi=await readFile(new URL('../api/admin-staff.js',import.meta.url),'utf8');
  assert.match(page,/access\?\.is_active === true && access\?\.is_owner === true/);
  assert.match(page,/role="dialog"/);
  assert.match(page,/Confirm activation/);
  assert.match(page,/adminFetch\('\/api\/admin-staff\?view=feature-management'/);
  assert.match(staffApi,/view==='feature-management'\)return featureManagement\(req,res\)/);
  assert.match(app,/path="\/feature-management".*access\.is_owner === true/);
  assert.match(layout,/item\.key === 'owner-controls'\) return owner/);
});

test('feature migration uses default OFF, denies browser table/function access, and writes immutable actor audit events',async()=>{
  const sql=await readFile(new URL('../supabase/migrations/20261214151312_matmove_owner_feature_management_v1.sql',import.meta.url),'utf8');
  const pg=new PGlite({postgresqlconf:['shared_buffers=16MB','max_connections=10','work_mem=1MB']});
  try{
    await pg.exec(`
      create schema auth;
      create role anon;
      create role authenticated;
      create role service_role bypassrls;
      create table auth.users(id uuid primary key);
      create table public.matmove_staff_access(
        id uuid primary key,
        is_active boolean not null,
        is_owner boolean not null,
        removed_at timestamptz
      );
      insert into auth.users(id) values ('${ownerId}'),('${staffId}');
      insert into public.matmove_staff_access(id,is_active,is_owner,removed_at)
        values ('${ownerId}',true,true,null),('${staffId}',true,false,null);
      grant usage on schema public,auth to anon,authenticated,service_role;
    `);
    await pg.exec(sql);

    const flag=await pg.query("select enabled from public.matmove_admin_feature_flags where feature_key='spin_win'");
    assert.equal(flag.rows[0].enabled,false);
    const access=await pg.query(`
      select
        (select relrowsecurity from pg_class where oid='public.matmove_admin_feature_flags'::regclass) as flags_rls,
        (select relrowsecurity from pg_class where oid='public.matmove_admin_feature_flag_audit'::regclass) as audit_rls,
        has_table_privilege('anon','public.matmove_admin_feature_flags','select') as anon_can_read,
        has_table_privilege('authenticated','public.matmove_admin_feature_flags','update') as customer_can_update,
        has_table_privilege('service_role','public.matmove_admin_feature_flags','select') as server_can_read,
        has_function_privilege('anon','public.matmove_admin_set_feature_flag(uuid,text,boolean)','execute') as anon_can_execute,
        has_function_privilege('authenticated','public.matmove_admin_set_feature_flag(uuid,text,boolean)','execute') as user_can_execute,
        has_function_privilege('service_role','public.matmove_admin_set_feature_flag(uuid,text,boolean)','execute') as server_can_execute
    `);
    assert.deepEqual(access.rows[0],{
      flags_rls:true,audit_rls:true,anon_can_read:false,customer_can_update:false,
      server_can_read:true,anon_can_execute:false,user_can_execute:false,server_can_execute:true,
    });

    const enabled=await pg.query(
      'select public.matmove_admin_set_feature_flag($1,$2,$3) as result',
      [ownerId,'spin_win',true],
    );
    assert.deepEqual(enabled.rows[0].result,{featureKey:'spin_win',enabled:true,changed:true});
    const audit=await pg.query('select feature_key,previous_enabled,next_enabled,actor_id from public.matmove_admin_feature_flag_audit');
    assert.equal(audit.rows.length,1);
    assert.deepEqual(audit.rows[0],{feature_key:'spin_win',previous_enabled:false,next_enabled:true,actor_id:ownerId});

    await assert.rejects(
      () => pg.query('select public.matmove_admin_set_feature_flag($1,$2,$3)',[staffId,'spin_win',false]),
      /FORBIDDEN: Only the active Main Owner/
    );
    await assert.rejects(
      () => pg.query("update public.matmove_admin_feature_flag_audit set next_enabled=false"),
      /append-only/
    );
  }finally{
    await pg.close();
  }
});
