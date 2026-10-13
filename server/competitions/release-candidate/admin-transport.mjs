// Trusted server-only Admin transport. A restricted credential plus verified provider Auth.
import assert from 'node:assert/strict';
import {importJWK} from 'jose';
import {cycleDTO} from '../local-candidate/authenticated-http.mjs';
import {normalizePool,validateDraft} from '../repository.mjs';
import {adminLogin,verifyAdminBoundary} from './admin-boundary.mjs';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
function keys(x,allowed){if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).some(k=>!allowed.includes(k)))fail(400,'competition_request_invalid');}
async function body(req){
 if(req.headers['content-type']?.split(';')[0]!=='application/json')fail(415,'competition_json_required');
 // Vercel's Node runtime may have consumed and parsed the request stream already.
 let parsed;try{parsed=req.body;}catch{fail(400,'competition_invalid_json');}
 if(parsed!==undefined){
  let raw;try{raw=Buffer.isBuffer(parsed)?parsed.toString('utf8'):typeof parsed==='string'?parsed:JSON.stringify(parsed);}catch{fail(400,'competition_invalid_json');}
  if(typeof raw!=='string')fail(400,'competition_invalid_json');
  if(Buffer.byteLength(raw,'utf8')>256000)fail(413,'competition_request_too_large');
  try{return JSON.parse(raw);}catch{fail(400,'competition_invalid_json');}
 }
 let size=0;const chunks=[];for await(const c of req){size+=c.length;if(size>256000)fail(413,'competition_request_too_large');chunks.push(c);}
 try{return JSON.parse(Buffer.concat(chunks).toString('utf8'));}catch{fail(400,'competition_invalid_json');}
}
export function createAdminTransport({pool,seriesId,verify,origin,base,validateRequest,validateConnection,allowInstallerManagement=false,allowOperations=true,onDatabaseError=()=>{}}){
 assert.match(seriesId,uuid);assert.equal(typeof verify,'function');assert.equal(typeof validateRequest,'function');assert.equal(typeof validateConnection,'function');assert.match(base,/^\/[a-z_/-]+$/i);
 let active=0;
 return async(req,res)=>{
  res.setHeader('Cache-Control','no-store');res.setHeader('Vary','Authorization, Origin');res.setHeader('X-Content-Type-Options','nosniff');
  const respond=(status,value)=>{if(!res.destroyed){res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(value));}};
  let c,broken,entered=false;
  try{
   if(!validateRequest(req))fail(403,'competition_origin_denied');
   const path=new URL(req.url,origin);if(path.search)fail(400,'competition_query_not_allowed');
   const route=path.pathname.startsWith(base+'/')?path.pathname.slice(base.length):'';
   let op,input={};
   const status=req.method==='GET'&&route.match(/^\/operations\/([0-9a-f-]{36})$/i);
   if(status){op='status';input={competitionId:status[1]};}
   else if(req.method==='GET'&&['/permissions','/workspace'].includes(route))op=route.slice(1);
   else if(req.method==='POST'&&['/drafts','/save','/defaults','/operations','/machines'].includes(route))op=route.slice(1);
   else fail(404,'competition_route_unavailable');
   if(!allowOperations&&['operations','machines','status'].includes(op))fail(404,'competition_route_unavailable');
   const principal=await verify(req.headers.authorization);
   if(active>=4)fail(429,'competition_busy_retry');active++;entered=true;
   if(req.method==='POST')input=await body(req);
   if(op==='defaults'){keys(input,['configuration','gift_pool','expectedRevision','expectedPool']);normalizePool(input.gift_pool);normalizePool(input.expectedPool);if(!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<0||input.expectedRevision>2147483646)fail(400,'competition_request_invalid');}
   if(op==='drafts')keys(input,['cycleDate','overrideId']);
   if(op==='save'){keys(input,['draft','expectedRevision','expectedPool']);validateDraft(input.draft);normalizePool(input.expectedPool);if(!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1||input.expectedRevision>2147483646)fail(400,'competition_request_invalid');}
   if(op==='machines'){
    const fields={machine_register:['machineId','keyId','jwk','expiresAt'],machine_delegate:['delegationId','machineId','competitionId','expiresAt'],machine_revoke:['machineId','delegationId']};
    if(!Object.hasOwn(fields,input.operation))fail(400,'competition_request_invalid');keys(input,['operation',...fields[input.operation]]);op=input.operation;
    if(!uuid.test(input.machineId)||(op==='machine_register'&&!uuid.test(input.keyId))||(op==='machine_delegate'&&!uuid.test(input.delegationId))||(input.delegationId!=null&&!uuid.test(input.delegationId)))fail(400,'competition_request_invalid');
    if(op!=='machine_revoke'&&(!input.expiresAt||!Number.isFinite(Date.parse(input.expiresAt))))fail(400,'competition_request_invalid');
    if(op==='machine_register'){
     keys(input.jwk,['kty','crv','x','y','alg']);if(input.jwk.kty!=='EC'||input.jwk.crv!=='P-256'||input.jwk.alg!=='ES256')fail(400,'competition_request_invalid');
     try{await importJWK(input.jwk,'ES256');}catch{fail(400,'competition_request_invalid');}
    }
   }
   if(op==='operations'){
    keys(input,['competitionId','operation','expectedRevision','coinsLimit','grantId']);op=input.operation;
    if(!['approve_budget','publish','start','freeze','prepare','grant','finish','archive'].includes(op))fail(400,'competition_request_invalid');
    if(['approve_budget','publish'].includes(op)&&(!Number.isSafeInteger(input.expectedRevision)||input.expectedRevision<1))fail(400,'competition_request_invalid');
    if(op==='approve_budget'&&!/^\d{1,18}$/.test(String(input.coinsLimit)))fail(400,'competition_request_invalid');
    if(op==='grant'&&!uuid.test(input.grantId))fail(400,'competition_request_invalid');
   }
   if(input.competitionId!==undefined&&!uuid.test(input.competitionId))fail(400,'competition_request_invalid');
   c=await pool.connect();
   const identity=(await c.query('select session_user::text,current_user::text,inet_server_addr()::text host')).rows[0];
   assert.equal(identity.session_user,adminLogin);assert.equal(identity.current_user,adminLogin);await validateConnection(c,identity);
   await verifyAdminBoundary(c,{loginEnabled:true,allowInstallerManagement});
   await c.query("begin isolation level read committed;set local time zone 'UTC';set local lock_timeout='1s';set local statement_timeout='10s'");
   let value=(await c.query('select famo_competition_admin.request($1,$2,$3,$4,$5,$6::jsonb) value',
    [principal.userId,principal.sessionId,new Date(principal.expiresAt*1000),seriesId,op,JSON.stringify(input)])).rows[0].value;
   assert.deepEqual(await verify(req.headers.authorization),principal);
   await c.query('commit'); // deferred live-session/permission seal completes before any response
   if(op==='permissions')value={user_id:principal.userId,session_id:principal.sessionId,permissions:value};
   else if(op==='workspace')value={available:true,user_id:principal.userId,server_time:value.server_time,
    can_edit_drafts:value.permissions.can_manage_competitions===true,permissions:value.permissions,
    series:Object.fromEntries(['id','title','timezone','week_day','start_local'].map(k=>[k,value.series[k]])),
    weekly_settings:value.weekly_settings??null,gift_pool:value.gift_pool,gift_catalog:value.gift_catalog,contract_version:'gift_acceptance_v1',operations_available:allowOperations,reward_catalog:value.reward_catalog??[],competitions:value.competitions.map(cycleDTO)};
   else if(op==='drafts'||op==='save')value={draft:{...cycleDTO(value.draft),gift_pool:value.gift_pool??value.draft.gift_pool}};
   respond(200,value);
  }catch(e){
   if(e.code)try{onDatabaseError({code:e.code,where:e.where??null,detail:e.detail??null,message:e.message});}catch{/* Diagnostics must never prevent rollback. */}
   if(c)try{await c.query('rollback');}catch(r){broken=r;}
   const status=e.status||(e.code==='28000'&&e.message==='competition_session_invalid'?401:e.code==='42501'?403:['40001','40P01','55P03'].includes(e.code)?409:e.code==='P0002'?404:/^competition_/.test(e.code||'')||['P0001','22007','22023','22P02','22003','23514','23P01'].includes(e.code)?400:503);
   const allowed=['competition_launch_paused','competition_oslo_week_required','competition_reward_catalog_not_connected','competition_defaults_invalid','competition_budget_insufficient','competition_budget_approval_required','competition_budget_conflict','competition_publication_start_passed','competition_gift_snapshot_stale','competition_reward_adapter_unavailable','competition_reward_configuration_required','competition_rewards_incomplete','competition_not_ended','competition_activation_time_invalid','competition_revision_conflict','competition_state_invalid'];
   const reason=['40P01','55P03'].includes(e.code)?'competition_busy_retry':allowed.includes(e.message)?e.message:null;
   respond(status,{error:status===401?'competition_session_invalid':status===403?'competition_not_authorized':status===409?'competition_conflict_reload':status===503?'competition_service_unavailable':status===404?'competition_route_unavailable':'competition_request_invalid',...(reason?{reason}:{})});
  }finally{if(c)c.release(broken);if(entered)active--;}
 };
}
