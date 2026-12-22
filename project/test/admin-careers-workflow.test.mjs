import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { createAdminCareersHandler } from '../server/careers-admin.js';

test('Careers recruitment has a dedicated staff permission and protected route',async()=>{
  const permissions=await readFile(new URL('../shared/admin-permissions.js',import.meta.url),'utf8');
  const app=await readFile(new URL('../src/App.tsx',import.meta.url),'utf8');
  const layout=await readFile(new URL('../src/components/AdminLayout.tsx',import.meta.url),'utf8');
  assert.match(permissions,/\['careers', 'Careers & Recruitment', '\/careers'\]/);
  assert.match(app,/<Route path="\/careers" element={<Gate access={access} section="careers">/);
  assert.match(layout,/name: 'Careers & Recruitment', path: '\/careers', icon:/);
  assert.match(layout,/paths: \['\/careers'\]/);
});

test('Recruitment API is multiplexed through the existing staff function and keeps CV preview links inline by default',async()=>{
  const api=await readFile(new URL('../server/careers-admin.js',import.meta.url),'utf8');
  const dispatcher=await readFile(new URL('../api/admin-staff.js',import.meta.url),'utf8');
  const apiFiles=(await readdir(new URL('../api/',import.meta.url))).filter(name=>['.js','.ts','.mjs','.cjs'].some(extension=>name.endsWith(extension)));
  const page=await readFile(new URL('../src/pages/CareersPage.tsx',import.meta.url),'utf8');
  assert.equal(apiFiles.length,12);
  assert.match(dispatcher,/createAdminCareersHandler/);
  assert.match(dispatcher,/searchParams\.get\('careers'\)/);
  assert.match(page,/\/api\/admin-staff\?careers=1/);
  assert.match(page,/new URLSearchParams\(\{careers:'1',view:'applications'/);
  assert.match(page,/adminFetch\('\/api\/admin-staff\?'\+q\.toString\(\)\)/);
  assert.doesNotMatch(page,/careers=1\?\+/);
  assert.doesNotMatch(page,/\/api\/admin-careers/);
  assert.ok(!apiFiles.includes('admin-careers.js'));
  assert.match(api,/authorize\(req, \['careers'\]/);
  assert.match(api,/createSignedUrl\(application\.cv_storage_path, 60/);
  assert.match(api,/req\\.query\\?\\.download === '1'/);
  assert.match(page,/Preview CV/);
  assert.match(page,/Download CV/);
  assert.match(page,/&download=1/);
  assert.match(page,/window\\.location\\.assign\\(b\\.url\\)/);
  assert.match(api,/matmove_career_admin_update_status/);
  assert.match(api,/matmove_career_admin_add_event/);
  assert.match(api,/view === 'export'/);
  assert.match(api,/if \(search\) query = query\.or/);
  assert.doesNotMatch(api,/getPublicUrl/);
});


test('CV endpoint serves inline preview URLs by default and only requests attachment disposition for explicit downloads',async()=>{
  const calls=[];
  const application={cv_storage_path:'private/candidate.pdf',cv_file_name:'candidate.pdf'};
  const client={
    from(table){
      assert.equal(table,'matmove_career_applications');
      const query={
        select(){return query;},
        eq(){return query;},
        async maybeSingle(){return {data:application,error:null};}
      };
      return query;
    },
    storage:{
      from(bucket){
        assert.equal(bucket,'matmove-career-documents');
        return {
          async createSignedUrl(...args){
            calls.push(args);
            return {data:{signedUrl:'https://storage.example/signed-cv'},error:null};
          }
        };
      }
    }
  };
  const handler=createAdminCareersHandler({
    authorize:async()=>({client,user:{id:'00000000-0000-4000-8000-000000000002'}}),
    env:{}
  });
  async function invoke(download){
    const response={
      statusCode:200,
      headers:{},
      setHeader(name,value){this.headers[name]=value;return this;},
      status(code){this.statusCode=code;return this;},
      json(body){this.body=body;return this;}
    };
    const query={view:'cv',id:'00000000-0000-4000-8000-000000000001'};
    if(download)query.download='1';
    await handler({method:'GET',query,url:'/api/admin-staff?careers=1&view=cv'},response);
    return response;
  }
  const preview=await invoke(false);
  assert.equal(preview.statusCode,200);
  assert.equal(preview.body.url,'https://storage.example/signed-cv');
  assert.deepEqual(calls[0],['private/candidate.pdf',60]);
  const download=await invoke(true);
  assert.equal(download.statusCode,200);
  assert.deepEqual(calls[1],['private/candidate.pdf',60,{download:'candidate.pdf'}]);
});

test('Admin Careers workspace provides candidate statuses, contact history, vacancy editing and Excel-compatible CSV export',async()=>{
  const page=await readFile(new URL('../src/pages/CareersPage.tsx',import.meta.url),'utf8');
  assert.match(page,/Interview Scheduled/);
  assert.match(page,/Shortlisted/);
  assert.match(page,/Log candidate contact/);
  assert.match(page,/Internal note/);
  assert.match(page,/Vacancy management/);
  assert.match(page,/Excel CSV/);
  assert.match(page,/matmove-careers-applications-/);
  assert.match(page,/Spreadsheet-safe export/);
  assert.ok(page.includes('[=+@-]'));
  assert.match(page,/if\(search\.trim\(\)\)q\.set\('search',search\.trim\(\)\)/);
});


test('Careers workspace and Admin shell remain usable on narrow phones, tablets and desktop viewports',async()=>{
  const page=await readFile(new URL('../src/pages/CareersPage.tsx',import.meta.url),'utf8');
  const layout=await readFile(new URL('../src/components/AdminLayout.tsx',import.meta.url),'utf8');
  const css=await readFile(new URL('../src/index.css',import.meta.url),'utf8');
  assert.match(page,/min-w-0/);
  assert.match(page,/overflow-x-auto/);
  assert.match(page,/lg:grid-cols-\[minmax\(0,1fr\)_190px_210px\]/);
  assert.match(page,/xl:grid-cols-3/);
  assert.match(page,/sm:grid-cols-2/);
  assert.match(page,/xl:grid-cols-\[\.9fr_1\.1fr\]/);
  assert.match(page,/xl:grid-cols-2/);
  assert.match(page,/lg:grid-cols-2/);
  assert.match(layout,/mm-admin-shell flex h-screen min-w-0 w-full overflow-hidden/);
  assert.match(layout,/mm-admin-main min-w-0 flex-1 overflow-auto overscroll-y-contain/);
  assert.match(layout,/truncate text-xl font-bold/);
  assert.match(css,/@supports \(height: 100dvh\)/);
  assert.match(css,/env\(safe-area-inset-bottom\)/);
  assert.match(css,/@media \(max-width: 1023px\)/);
  assert.match(css,/min-height: 44px/);
});
