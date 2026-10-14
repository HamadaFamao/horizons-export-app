import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createIdentityOwnerAPI} from '../../src/features/competitions/identity-owner-api.js';
import {isPublicAPIKey,projectRef} from '../../server/security/hosted-candidate/project.mjs';
const viewer='11111111-1111-4111-8111-111111111111',sid='22222222-2222-4222-8222-222222222222';
const api=extra=>createIdentityOwnerAPI({accessToken:'member-token',viewerId:viewer,origin:'https://getfamo.com',...extra});
const json=(x,status=200)=>new Response(JSON.stringify(x),{status,headers:{'content-type':'application/json'}});
test('legacy public anon identifier accepted; server authority and wrong project rejected',()=>{
 const jwt=p=>'e30.'+Buffer.from(JSON.stringify({role:'anon',ref:projectRef,iss:'supabase',exp:Math.floor(Date.now()/1000)+3600,...p})).toString('base64url')+'.signature';
 assert.equal(isPublicAPIKey(jwt({})),true);assert.equal(isPublicAPIKey('sb_publishable_fixture'),true);
 for(const p of [{role:'service_role'},{ref:'other'},{exp:1}])assert.equal(isPublicAPIKey(jwt(p)),false);
 assert.equal(isPublicAPIKey('sb_secret_fixture'),false);
});
test('owner reads require matching current verified session and exact owner',async t=>{
 let other=false,mismatch=false;
 t.mock.method(globalThis,'fetch',async(url,o)=>{
  assert.equal(o.cache,'no-store');assert.equal(o.redirect,'error');assert.equal(o.headers.Authorization,'Bearer member-token');
  return json({viewer_id:other?sid:viewer,session_id:mismatch&&url.endsWith('/avatar')?viewer:sid,settings:{audience:'nobody',display:'hidden'}});
 });
 assert.equal((await api().read()).session_id,sid);
 mismatch=true;await assert.rejects(api().read(),/session changed/);mismatch=false;other=true;await assert.rejects(api().read(),/owner changed/);
});
test('denial clears owning session; conflict remains retryable with unchanged key',async t=>{
 let status=409,denied=0;
 t.mock.method(globalThis,'fetch',async(url,o)=>{assert.equal(o.headers['Idempotency-Key'],sid);assert.equal(o.headers['If-Match'],'"none"');return json({},status);});
 const client=api({onDenied:()=>denied++}),cmd={kind:'delete',key:sid,revision:null};
 await assert.rejects(client.mutate(cmd),{status:409});assert.equal(denied,0);
 status=403;await assert.rejects(client.mutate(cmd),{status:403});assert.equal(denied,1);
});
test('late response cannot cross an aborted account, oversized replies rejected',async t=>{
 const c=new AbortController();t.mock.method(globalThis,'fetch',async()=>{c.abort();return json({viewer_id:viewer,session_id:sid});});
 await assert.rejects(api().read({signal:c.signal}),{name:'AbortError'});
 t.mock.method(globalThis,'fetch',async()=>json({viewer_id:viewer,padding:'x'.repeat(17000)}));
 await assert.rejects(api().read(),/too large/);
});
