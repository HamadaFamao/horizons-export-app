import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServer, request as httpRequest } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import fs from 'node:fs';
import { authenticatedFixture, uid } from './authenticated-fixture.mjs';
import { createLocalCompetitionHTTP } from '../../server/competitions/local-candidate/authenticated-http.mjs';
const out=process.env.COMPETITION_AUTH_EVIDENCE_DIR || 'docs/competitions/evidence/auth-admin-2026-10-12';
test('Verified local sessions / real Staff guard / HTTP boundary',{timeout:180000},async t=>{
 const f=await authenticatedFixture(),checks=[];
 let handler;
 const server=createServer((req,res)=>handler(req,res));
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 handler=createLocalCompetitionHTTP({...f,pool:f.db.pool,origin});
 const request=async (path,token,{data,headers={},method=data===undefined?'GET':'POST'}={})=>{
   const r=await fetch(origin+'/__competition_local/api'+path,{method,headers:{Origin:origin,...(token?{Authorization:'Bearer '+token}:{}),...(data===undefined?{}:{'Content-Type':'application/json'}),...headers},body:data===undefined?undefined:JSON.stringify(data)});
   return {status:r.status,headers:r.headers,data:await r.json()};
 };
 const check=(name,fn)=>t.test(name,async()=>{try{await fn();checks.push({name,passed:true});}catch(e){checks.push({name,passed:false,error:e.message});throw e;}});
 const editor=await f.issue(4),viewer=await f.issue(3);
 const edit=async()=>{
   const r=await request('/workspace',editor);assert.equal(r.status,200);
   const draft=r.data.competitions.find(d=>d.id===f.draft.id);
   return {draft:{...draft,gift_pool:r.data.gift_pool},expectedRevision:draft.revision,expectedPool:r.data.gift_pool};
 };
 try {
  await check('missing, unsigned, forged and tampered tokens receive 401',async()=>{
   const invalid=[null,'e30.e30.',editor.slice(0,-10)+'AAAAAAAAAA'];
   for(const token of invalid)assert.equal((await request('/permissions',token)).status,401);
  });
  await check('issuer, audience, expiry, future issuance, session and subject are validated',async()=>{
   for(const claims of [{iss:'https://wrong.invalid/auth/v1'},{aud:'anon'},{exp:1},{iat:Math.floor(Date.now()/1000)+600},{session_id:null},{sub:'not-a-user'},{role:'service_role'},{is_anonymous:true},{nbf:Math.floor(Date.now()/1000)+600}])
    assert.equal((await request('/permissions',await f.issue(4,claims))).status,401);
   assert.equal((await request('/permissions',await f.issue(4,{}, {header:{kid:'untrusted'}}))).status,401);
  });
  await check('valid signature with a different session owner cannot impersonate an editor',async()=>{
   assert.equal((await request('/workspace',await f.issue(2,{session_id:uid(204)}))).status,401);
   assert.equal((await request('/workspace',await f.issue(4,{session_id:uid(999)}))).status,401);
  });
  await check('real resolver gives exact view/manage flags; no claims-based Admin fallback',async()=>{
   const v=await request('/permissions',viewer),e=await request('/permissions',editor);
   assert.equal(v.status,200);assert.equal(v.data.permissions.can_view_competitions,true);assert.equal(v.data.permissions.can_manage_competitions,false);
   assert.equal(e.data.permissions.can_manage_competitions,true);
   assert.equal(e.data.user_id,uid(4));assert.equal(e.data.session_id,uid(204));
   assert.equal(v.data.user_id,uid(3));assert.equal(v.data.session_id,uid(203));
   const forged=await f.issue(2,{user_metadata:{isadmin:true,can_manage_competitions:true},app_metadata:{staff_role:'manager'}});
   assert.equal((await request('/workspace',forged)).status,403);
   assert.equal((await request('/workspace',await f.issue(1))).status,403);
  });
  await check('workspace DTO comes from PostgreSQL and grants view-only access accurately',async()=>{
   const r=await request('/workspace',viewer);
   assert.equal(r.status,200);assert.equal(r.data.can_edit_drafts,false);assert.equal(r.data.contract_version,'gift_acceptance_v1');
   assert.equal(r.data.competitions.length,1);assert.equal(r.data.competitions[0].title,'Weekly Gift Championship');
   assert.deepEqual(r.data.reward_catalog,[]);assert.equal(r.headers.get('cache-control'),'no-store');
   assert.equal('database_actor' in r.data.competitions[0],false);
  });
  await check('viewer and review/publish-only cannot create or save drafts',async()=>{
   const data=await edit();
   for(const token of [viewer,await f.issue(5)]) {
    assert.equal((await request('/drafts',token,{data:{cycleDate:'2030-01-13'}})).status,403);
    assert.equal((await request('/save',token,{data})).status,403);
   }
  });
  await check('editor saves an aggregate; stale revision returns 409',async()=>{
   const data=await edit();data.draft.title='Authenticated local save';
   const r=await request('/save',editor,{data});assert.equal(r.status,200);assert.equal(r.data.draft.title,data.draft.title);
   assert.equal(r.data.draft.revision,data.expectedRevision+1);
   assert.equal((await request('/save',editor,{data})).status,409);
  });
  await check('weekly draft creation and retry reuse the stored rotation and identity',async()=>{
   const data={cycleDate:'2030-01-13'},a=await request('/drafts',editor,{data}),b=await request('/drafts',editor,{data});
   assert.equal(a.status,200);assert.equal(a.data.draft.id,b.data.draft.id);assert.equal(a.data.draft.featured_gift_id,2);
  });
  await check('origin, Host, unknown paths, query tokens and actor injection fail closed',async()=>{
   assert.equal((await request('/workspace',editor,{headers:{Origin:'https://evil.invalid'}})).status,403);
   const badHost = await new Promise((resolve,reject)=>{
    const req=httpRequest(origin+'/__competition_local/api/workspace',{headers:{Host:'evil.invalid',Origin:origin,Authorization:'Bearer '+editor}},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});
    req.on('error',reject);req.end();
   });
   assert.equal(badHost,403);
   for(const path of ['/publish','/freeze','/grant','/staff'])assert.equal((await request(path,editor,{data:{}})).status,404);
   assert.equal((await request('/permissions?token='+encodeURIComponent(editor),null)).status,400);
   assert.equal((await request('/drafts',editor,{data:{cycleDate:'2030-01-20',actor_id:uid(1)}})).status,400);
  });
  await check('session deletion, not_after expiry and absent session source are denied',async()=>{
   await f.db.pool.query('update auth.sessions set not_after=clock_timestamp()-interval \'1 second\' where id=$1',[uid(203)]);
   assert.equal((await request('/workspace',viewer)).status,401);
   await f.db.pool.query('update auth.sessions set not_after=null where id=$1',[uid(203)]);
   await f.db.pool.query('delete from auth.sessions where id=$1',[uid(206)]);
   assert.equal((await request('/permissions',await f.issue(6))).status,401);
   await f.db.pool.query('alter table auth.sessions rename to sessions_unavailable_probe');
   try {assert.equal((await request('/permissions',editor)).status,503);}
   finally {await f.db.pool.query('alter table auth.sessions_unavailable_probe rename to sessions');}
  });
  await check('permission revocation and account bans affect the next HTTP command',async()=>{
   await f.setPermission(4,{can_manage_competitions:false});
   assert.equal((await request('/save',editor,{data:await edit()})).status,403);
   await f.setPermission(4,{can_manage_competitions:true});
   await f.db.pool.query('update auth.users set banned_until=clock_timestamp()+interval \'1 hour\' where id=$1',[uid(4)]);
   assert.equal((await request('/workspace',editor)).status,403);
   await f.db.pool.query('update auth.users set banned_until=null where id=$1',[uid(4)]);
  });
  await check('session revoked during lock wait rolls back the draft before COMMIT',async()=>{
   const data=await edit(),before=data.draft.title,c=await f.db.pool.connect();let pending;
   try {
    await c.query('begin');await c.query('select id from famo_competitions.series where id=$1 for update',[f.seriesId]);
    data.draft.title='Must roll back after session revoke';
    pending=request('/save',editor,{data});
    let waiting=false;
    for(let i=0;i<200;i++){
     const r=await f.db.pool.query("select 1 from pg_stat_activity where wait_event_type='Lock' and query like 'select id from famo_competitions.series%for update'");
     if(r.rowCount){waiting=true;break;}await delay(10);
    }
    assert.ok(waiting);
    await f.db.pool.query('delete from auth.sessions where id=$1',[uid(204)]);
    await c.query('commit');
    assert.equal((await pending).status,401);
    assert.equal((await f.db.pool.query('select title from famo_competitions.cycles where id=$1',[f.draft.id])).rows[0].title,before);
   } finally {await c.query('rollback');c.release();if(pending)await pending;await f.db.pool.query('insert into auth.sessions(id,user_id) values($1,$2) on conflict do nothing',[uid(204),uid(4)]);}
  });
  await check('pooled connections retain no principal after success or failure',async()=>{
   const connections=[];
   try{
    for(let i=0;i<6;i++)connections.push(await f.db.pool.connect());
    for(const c of connections)assert.equal((await c.query('select auth.uid() as id')).rows[0].id,null);
   }finally{connections.forEach(c=>c.release());}
   assert.equal((await f.db.pool.query('select count(*)::int as n from famo_competitions.grants')).rows[0].n,0);
  });
 } finally {
  await new Promise(resolve=>server.close(resolve));await f.db.stop();fs.mkdirSync(out,{recursive:true});
  fs.writeFileSync(out+'/http-results.json',JSON.stringify({passed:checks.filter(x=>x.passed).length,failed:checks.filter(x=>!x.passed).length,checks,actualJOSE:true,actualStaffGuard:true,authProvider:'synthetic signed issuer + relevant session-schema fixture; GoTrue not running',productionMutations:0},null,2)+'\n');
 }
});
